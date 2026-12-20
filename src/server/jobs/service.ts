import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  JobInputError,
  jobCandidateTabs,
  jobLimits,
  jobObject,
  jobUuid,
  jobWorkTimes,
  readExpectedVersion,
  readJobAdInput,
  readJobProfileInput,
} from "../../lib/jobs";
import { contactBlocked } from "../account-blocks";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { countAttempt } from "../auth/attempt-limit";
import type { AuthService } from "../auth/service";
import { businessMediaOf } from "../business-media/service";
import { foldedSearch, publicBusinessWhere, searchPattern } from "../directory/read-service";
import { openConsentedPersonThread } from "../messaging/service";
import { shortName } from "../offers/service";
import { businessReviewsProjection } from "../reviews/projection";

/**
 * Poslovi (docs/PROIZVOD.md 9c, migration 0112). A published business announces a job ad that
 * anyone may read for thirty days; a member keeps one job profile, applies with it, and the ad's
 * owner answers ("Piši", which opens their conversation) or declines. The bell rows are written
 * by the database triggers of 0112. No money, no membership rule, no mark.
 */

/** A refusal that may name the one bad field. */
export class JobsError extends AccountAccessError {
  constructor(
    status: number,
    code: string,
    readonly field?: string,
  ) {
    super(status, code);
  }
}
const fail = (status: number, code: string, field?: string): never => {
  throw new JobsError(status, code, field);
};
const notFound = () => fail(404, "NOT_FOUND");
/** Input is read inside the transaction, after the account: its refusal must pass through it. */
function read<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof JobInputError) fail(400, error.code, error.field);
    throw error;
  }
}
const id = (value: string) => (jobUuid.test(value) ? value.toLowerCase() : notFound());

type Query = Pick<PoolClient, "query">;
type User = { id: string; name: string; role: string };
type Page = { page: number };
const size = jobLimits.pageSize;
const paged = <T>(rows: T[], page: number) => ({
  items: rows.slice(0, size),
  page,
  hasMore: rows.length > size,
});
const range = (page: number) => [size + 1, (page - 1) * size];

// The business's public pictures (logo, cover, gallery), null while it is not published.
const businessMedia = `'media',CASE WHEN b.status='published' THEN ${businessMediaOf("b")} END`;
const activeSql = "a.closed_at IS NULL AND a.hidden_at IS NULL AND a.expires_at > now()";
const adColumns = `a.id,a.version,a.title,a.work_time AS "workTime",a.hours_note AS "hoursNote",a.experience,
  a.salary,a.description,a.women_only AS "womenOnly",a.published_at AS "publishedAt",a.expires_at AS "expiresAt",
  json_build_object('id',b.id,'title',b.title,'city',b.city,'addressLine',b.address_line,
    'latitude',b.latitude,'longitude',b.longitude,'categoryId',b.category_id,${businessMedia},
    'reviews',${businessReviewsProjection("b").replace(/ AS reviews$/, "")}) AS business`;
const adFrom = `FROM job_ad a JOIN directory_business b ON b.id=a.business_id
  JOIN auth_user u ON u.id=b.owner_user_id`;
/** What anyone may read: an active ad of a business the public sees. */
const publicAdWhere = `${activeSql} AND ${publicBusinessWhere}`;
// An applicant the owner may see: not a blocked pair, and her account still stands (a suspended
// account's profile is shown to nobody).
const visibleApplicant = `NOT people_contact_blocked(ja.user_id,b.owner_user_id)
  AND EXISTS (SELECT 1 FROM auth_user au WHERE au.id=ja.user_id AND au.approval='approved')`;
const count = (status: string) =>
  `(SELECT count(*)::integer FROM job_application ja WHERE ja.ad_id=a.id AND ja.status='${status}' AND ${visibleApplicant})`;
const ownerAdColumns = `${adColumns},
  CASE WHEN a.hidden_at IS NOT NULL THEN 'hidden' WHEN a.closed_at IS NOT NULL THEN 'closed'
       WHEN a.expires_at <= now() THEN 'expired' ELSE 'active' END AS state,
  json_build_object('new',${count("waiting")},'talking',${count("talking")},'declined',${count("declined")}) AS counts`;

const applicationColumns = `ja.id,ja.version,ja.status,ja.created_at AS "appliedAt",
  json_build_object('id',a.id,'title',a.title,'open',(${activeSql})) AS ad,
  json_build_object('id',b.id,'title',b.title,'city',b.city,${businessMedia}) AS business`;
const applicationFrom = `FROM job_application ja JOIN job_ad a ON a.id=ja.ad_id
  JOIN directory_business b ON b.id=a.business_id`;

const profileColumns = `p.version,p.visible,p.headline,p.city,p.experience,p.availability,
  p.category_id AS "categoryId",p.about`;

// A person as others see her: first name and initial, the photo only of a public profile.
const personColumns = `u.id AS "userId",u.name,photo.version AS "photoVersion",p.headline,p.experience,p.city,p.availability`;
const personJoins = `JOIN auth_user u ON u.id=p.user_id
  LEFT JOIN personal_profile pp ON pp.user_id=u.id AND pp.is_public
  LEFT JOIN personal_profile_image photo ON photo.user_id=pp.user_id AND photo.kind='photo'`;
type PersonRow = { userId: string; name: string; photoVersion: number | null; about?: string };
function person<T extends PersonRow>({ photoVersion, name, ...row }: T) {
  return {
    ...row,
    name: shortName(name),
    photo:
      photoVersion === null
        ? null
        : `/api/connections/people/${encodeURIComponent(row.userId)}/media/photo?v=${photoVersion}`,
  };
}

function pageOf(value: string | null): number {
  if (value === null) return 1;
  if (!/^[1-9]\d{0,3}$/.test(value)) fail(400, "INVALID_REQUEST", "page");
  return Number(value);
}
/** A place as the directory matches it: folded letters, anywhere in the town's name. */
function cityFilter(column: string, city: string | null, values: unknown[]): string {
  if (city === null || !city.trim()) return "";
  if (city.length > 80) fail(400, "INVALID_REQUEST", "city");
  return ` AND ${foldedSearch(column)} ILIKE $${values.push(searchPattern(city.trim()))}`;
}

export type PublicAdQuery = {
  city: string | null;
  workTime: string | null;
  womenOnly: string | null;
  page: string | null;
};

/** J1: active ads of businesses the public sees, newest first. The same for every caller. */
export async function readPublicJobAds(database: Query, query: PublicAdQuery) {
  const page = pageOf(query.page);
  const values: unknown[] = range(page);
  let where = cityFilter("b.city", query.city, values);
  if (query.workTime !== null) {
    if (!jobWorkTimes.includes(query.workTime as never)) fail(400, "INVALID_REQUEST", "workTime");
    where += ` AND a.work_time=$${values.push(query.workTime)}`;
  }
  if (query.womenOnly !== null) {
    if (query.womenOnly !== "1") fail(400, "INVALID_REQUEST", "womenOnly");
    where += " AND a.women_only";
  }
  const { rows } = await database.query(
    `SELECT ${adColumns} ${adFrom} WHERE ${publicAdWhere}${where}
     ORDER BY a.published_at DESC,a.id LIMIT $1 OFFSET $2`,
    values,
  );
  return paged(rows, page);
}

/** J2: one ad, while it is active. */
export async function readPublicJobAd(database: Query, adId: string) {
  const { rows } = await database.query(
    `SELECT ${adColumns} ${adFrom} WHERE a.id=$1 AND ${publicAdWhere}`,
    [id(adId)],
  );
  return { ad: rows[0] ?? notFound() };
}

export function createJobsService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  async function signedIn<T>(
    headers: Headers,
    lock: "read" | "write",
    body: (client: PoolClient, user: User) => Promise<T>,
    administration = false,
  ) {
    const session = await access.session(headers);
    return accountTransaction(pool, async (client) =>
      body(client, await access.authority(client, session, administration, lock)),
    );
  }

  /** The caller's own business; anyone else's is not found. */
  async function ownBusiness(client: Query, user: User, businessId: string, lock: boolean) {
    const row = (
      await client.query<{ id: string; title: string; published: boolean }>(
        `SELECT id,title,(status='published') AS published FROM directory_business
         WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL AND status<>'archived' ${lock ? "FOR UPDATE" : ""}`,
        [id(businessId), user.id],
      )
    ).rows[0];
    return row ?? notFound();
  }
  type OwnAd = { id: string; version: number; active: boolean; closed: boolean };
  /** The caller's own ad, locked for a change. */
  async function ownAd(client: Query, user: User, adId: string, lock: boolean): Promise<OwnAd> {
    const row = (
      await client.query<OwnAd>(
        `SELECT a.id,a.version,(${activeSql}) AS active,(a.closed_at IS NOT NULL) AS closed
         FROM job_ad a JOIN directory_business b ON b.id=a.business_id
         WHERE a.id=$1 AND b.owner_user_id=$2 AND b.deleted_at IS NULL ${lock ? "FOR UPDATE OF a" : ""}`,
        [id(adId), user.id],
      )
    ).rows[0];
    return row ?? notFound();
  }
  const ownerAd = async (client: Query, adId: string) =>
    (await client.query(`SELECT ${ownerAdColumns} ${adFrom} WHERE a.id=$1`, [adId])).rows[0];
  const application = async (client: Query, applicationId: string) =>
    (
      await client.query(`SELECT ${applicationColumns} ${applicationFrom} WHERE ja.id=$1`, [
        applicationId,
      ])
    ).rows[0];

  type Candidate = { id: string; version: number; status: string; userId: string };
  /** An application to the caller's own ad, locked for his decision. */
  async function candidate(client: Query, user: User, applicationId: string): Promise<Candidate> {
    const row = (
      await client.query<Candidate>(
        `SELECT ja.id,ja.version,ja.status,ja.user_id AS "userId" ${applicationFrom}
         WHERE ja.id=$1 AND b.owner_user_id=$2 AND b.deleted_at IS NULL FOR UPDATE OF ja`,
        [id(applicationId), user.id],
      )
    ).rows[0];
    return row ?? notFound();
  }
  const moveApplication = (client: Query, applicationId: string, status: string) =>
    client.query(
      "UPDATE job_application SET status=$2,version=version+1,status_at=now() WHERE id=$1",
      [applicationId, status],
    );

  return {
    /** J3: what this ad is to the caller. */
    own(headers: Headers, adId: string) {
      return signedIn(headers, "read", async (client, user) => {
        const row = (
          await client.query<{ mine: boolean; open: boolean; saved: boolean; applied: string }>(
            `SELECT (b.owner_user_id=$2) AS mine,(${publicAdWhere}) AS open,
               EXISTS(SELECT 1 FROM job_ad_saved s WHERE s.ad_id=a.id AND s.user_id=$2) AS saved,
               (SELECT ja.id FROM job_application ja WHERE ja.ad_id=a.id AND ja.user_id=$2) AS applied
             ${adFrom} WHERE a.id=$1`,
            [id(adId), user.id],
          )
        ).rows[0];
        // A closed ad is still hers to read about if she applied, and its owner's always.
        if (!row || !(row.open || row.mine || row.applied)) return notFound();
        return {
          application: row.applied ? await application(client, row.applied) : null,
          saved: row.saved,
          mine: row.mine,
        };
      });
    },

    /** J4: keeps or drops an ad among the saved; a repeat changes nothing. */
    save(headers: Headers, adId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const saved = read(() => jobObject(input, ["saved"])).saved;
        if (typeof saved !== "boolean") fail(400, "INVALID_REQUEST", "saved");
        const ad = id(adId);
        if (!saved) {
          await client.query("DELETE FROM job_ad_saved WHERE user_id=$1 AND ad_id=$2", [
            user.id,
            ad,
          ]);
          return { saved: false };
        }
        const stored = await client.query(
          `INSERT INTO job_ad_saved(user_id,ad_id) SELECT $2::text,a.id ${adFrom}
           WHERE a.id=$1 AND ${publicAdWhere} ON CONFLICT DO NOTHING RETURNING ad_id`,
          [ad, user.id],
        );
        if (!stored.rowCount) await readPublicJobAd(client, ad);
        return { saved: true };
      });
    },

    /** J5: the saved ads that can still be read, last saved first. */
    saved(headers: Headers, query: Page) {
      return signedIn(headers, "read", async (client, user) => {
        const { rows } = await client.query(
          `SELECT ${adColumns} ${adFrom} JOIN job_ad_saved s ON s.ad_id=a.id AND s.user_id=$3
           WHERE ${publicAdWhere} ORDER BY s.created_at DESC,a.id LIMIT $1 OFFSET $2`,
          [...range(query.page), user.id],
        );
        return paged(rows, query.page);
      });
    },

    /**
     * J6: applies with the job profile as it stands. One application a person and ad: a repeat
     * returns it, and one withdrawn earlier waits again.
     */
    apply(headers: Headers, adId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        read(() => jobObject(input, []));
        const ad = (
          await client.query<{ id: string; ownerId: string; active: boolean }>(
            `SELECT a.id,b.owner_user_id AS "ownerId",(${activeSql}) AS active ${adFrom}
             WHERE a.id=$1 AND ${publicBusinessWhere} FOR SHARE OF a`,
            [id(adId)],
          )
        ).rows[0];
        if (!ad) return notFound();
        const existing = (
          await client.query<{ id: string; status: string }>(
            "SELECT id,status FROM job_application WHERE ad_id=$1 AND user_id=$2 FOR UPDATE",
            [ad.id, user.id],
          )
        ).rows[0];
        if (existing && existing.status !== "withdrawn")
          return { application: await application(client, existing.id), created: false };
        if (ad.ownerId === user.id) fail(409, "OWN_AD");
        if (!ad.active) fail(409, "JOB_AD_CLOSED");
        // To a person he blocked, or who blocked him, the ad is as good as gone.
        if (await contactBlocked(client, user.id, ad.ownerId)) return notFound();
        const profile = await client.query("SELECT 1 FROM job_profile WHERE user_id=$1", [user.id]);
        if (!profile.rowCount) fail(409, "JOB_PROFILE_REQUIRED");
        const limit = await countAttempt(client, `jobs:apply:${user.id}`, {
          windowSeconds: 86_400,
          max: jobLimits.applicationsPerDay,
        });
        if (!limit.allowed) fail(429, "TOO_MANY_REQUESTS");
        const applicationId = existing?.id ?? randomUUID();
        if (existing)
          await client.query(
            "UPDATE job_application SET status='waiting',version=version+1,created_at=now(),status_at=now() WHERE id=$1",
            [applicationId],
          );
        else
          await client.query("INSERT INTO job_application(id,ad_id,user_id) VALUES($1,$2,$3)", [
            applicationId,
            ad.id,
            user.id,
          ]);
        return { application: await application(client, applicationId), created: true };
      });
    },

    /** J7: the caller's own applications, newest first. */
    applications(headers: Headers, query: Page) {
      return signedIn(headers, "read", async (client, user) => {
        const { rows } = await client.query(
          `SELECT ${applicationColumns} ${applicationFrom} WHERE ja.user_id=$3
           ORDER BY ja.created_at DESC,ja.id LIMIT $1 OFFSET $2`,
          [...range(query.page), user.id],
        );
        return paged(rows, query.page);
      });
    },

    /** J8: the applicant takes her application back while it waits or is talked about. */
    withdraw(headers: Headers, applicationId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const expected = read(() => readExpectedVersion(input));
        const row = (
          await client.query<{ version: number; status: string }>(
            "SELECT version,status FROM job_application WHERE id=$1 AND user_id=$2 FOR UPDATE",
            [id(applicationId), user.id],
          )
        ).rows[0];
        if (!row) return notFound();
        if (row.status !== "withdrawn") {
          if (row.version !== expected || row.status === "declined") fail(409, "VERSION_CONFLICT");
          await moveApplication(client, applicationId, "withdrawn");
        }
        return { application: await application(client, applicationId) };
      });
    },

    /** J9: the caller's job profile, or null. */
    profile(headers: Headers) {
      return signedIn(headers, "read", async (client, user) => ({
        profile:
          (
            await client.query(`SELECT ${profileColumns} FROM job_profile p WHERE p.user_id=$1`, [
              user.id,
            ])
          ).rows[0] ?? null,
      }));
    },

    /** J10: makes (`expectedVersion` 0) or changes the caller's job profile. */
    saveProfile(headers: Headers, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const value = read(() => readJobProfileInput(input));
        if (value.categoryId) {
          const top = await client.query(
            "SELECT 1 FROM directory_category WHERE id=$1 AND parent_id IS NULL",
            [value.categoryId],
          );
          if (!top.rowCount) fail(400, "INVALID_REQUEST", "categoryId");
        }
        const limit = await countAttempt(client, `jobs:profile:${user.id}`, {
          windowSeconds: 3600,
          max: 30,
        });
        if (!limit.allowed) fail(429, "TOO_MANY_REQUESTS");
        const fields = [
          value.visible,
          value.headline,
          value.city,
          value.experience,
          value.availability,
          value.categoryId,
          value.about,
        ];
        const stored = value.expectedVersion
          ? await client.query(
              `UPDATE job_profile p SET visible=$3,headline=$4,city=$5,experience=$6,availability=$7,
                 category_id=$8,about=$9,version=version+1,updated_at=now()
               WHERE user_id=$1 AND version=$2 RETURNING ${profileColumns}`,
              [user.id, value.expectedVersion, ...fields],
            )
          : await client.query(
              `INSERT INTO job_profile AS p (user_id,visible,headline,city,experience,availability,category_id,about)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (user_id) DO NOTHING RETURNING ${profileColumns}`,
              [user.id, ...fields],
            );
        return { profile: stored.rows[0] ?? fail(409, "VERSION_CONFLICT") };
      });
    },

    /** J11: "Tražim posao": visible profiles of members, never the caller, never a blocked pair. */
    people(
      headers: Headers,
      query: Page & { city: string | null; now: string | null; categoryId: string | null },
    ) {
      return signedIn(headers, "read", async (client, user) => {
        const values: unknown[] = [...range(query.page), user.id];
        let where = cityFilter("p.city", query.city, values);
        if (query.now !== null) {
          if (query.now !== "1") fail(400, "INVALID_REQUEST", "now");
          where += " AND p.availability @> ARRAY['now']";
        }
        if (query.categoryId !== null) {
          if (!jobUuid.test(query.categoryId)) fail(400, "INVALID_REQUEST", "categoryId");
          where += ` AND p.category_id=$${values.push(query.categoryId)}`;
        }
        const { rows } = await client.query<PersonRow>(
          `SELECT ${personColumns} FROM job_profile p ${personJoins}
           WHERE p.visible AND u.id<>$3 AND u.approval='approved' AND u."emailVerified"=true
             AND u.role IN ('member','owner') AND NOT people_contact_blocked($3,u.id)${where}
           ORDER BY p.updated_at DESC,u.id LIMIT $1 OFFSET $2`,
          values,
        );
        return paged(rows.map(person), query.page);
      });
    },

    /** J12: the ads of one's business from the last 90 days. */
    businessAds(headers: Headers, businessId: string) {
      return signedIn(headers, "read", async (client, user) => {
        const business = await ownBusiness(client, user, businessId, false);
        const { rows } = await client.query(
          `SELECT ${ownerAdColumns} ${adFrom} WHERE a.business_id=$1
             AND a.published_at > now() - interval '90 days'
           ORDER BY a.published_at DESC,a.id LIMIT 100`,
          [business.id],
        );
        return { business: { id: business.id, title: business.title }, ads: rows };
      });
    },

    /** J13: publishes an ad for thirty days. The same key again is the same ad. */
    createAd(headers: Headers, businessId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const body = read(() => jobObject(input, ["key", "ad"]));
        if (typeof body.key !== "string" || !jobUuid.test(body.key))
          fail(400, "INVALID_REQUEST", "key");
        const key = (body.key as string).toLowerCase();
        const ad = read(() => readJobAdInput(body.ad));
        // The business row is locked, so two new ads cannot both pass the count.
        const business = await ownBusiness(client, user, businessId, true);
        const first = (
          await client.query<{ id: string }>(
            "SELECT id FROM job_ad WHERE business_id=$1 AND create_key=$2",
            [business.id, key],
          )
        ).rows[0];
        if (first) return { id: first.id, created: false };
        if (!business.published) fail(409, "BUSINESS_NOT_PUBLISHED");
        const active = await client.query(
          `SELECT 1 FROM job_ad a WHERE a.business_id=$1 AND ${activeSql}`,
          [business.id],
        );
        if ((active.rowCount ?? 0) >= jobLimits.activeAds) fail(429, "JOB_AD_LIMIT");
        // Closing and publishing again does not get around the bound on what the public is shown.
        const limit = await countAttempt(client, `jobs:ad:${business.id}`, {
          windowSeconds: 86_400,
          max: 30,
        });
        if (!limit.allowed) fail(429, "TOO_MANY_REQUESTS");
        const adId = randomUUID();
        await client.query(
          `INSERT INTO job_ad (id,business_id,create_key,title,work_time,hours_note,experience,salary,
             description,women_only,expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now() + make_interval(days => $11::integer))`,
          [
            adId,
            business.id,
            key,
            ad.title,
            ad.workTime,
            ad.hoursNote,
            ad.experience,
            ad.salary,
            ad.description,
            ad.womenOnly,
            jobLimits.adDays,
          ],
        );
        return { id: adId, created: true };
      });
    },

    /** J14: changes an active ad; its last day stays. */
    editAd(headers: Headers, adId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const body = read(() => jobObject(input, ["expectedVersion", "ad"]));
        const expected = read(() => readExpectedVersion({ expectedVersion: body.expectedVersion }));
        const ad = read(() => readJobAdInput(body.ad));
        const current = await ownAd(client, user, adId, true);
        if (!current.active) fail(409, "JOB_AD_CLOSED");
        if (current.version !== expected) fail(409, "VERSION_CONFLICT");
        await client.query(
          `UPDATE job_ad SET title=$2,work_time=$3,hours_note=$4,experience=$5,salary=$6,description=$7,
             women_only=$8,version=version+1 WHERE id=$1`,
          [
            current.id,
            ad.title,
            ad.workTime,
            ad.hoursNote,
            ad.experience,
            ad.salary,
            ad.description,
            ad.womenOnly,
          ],
        );
        return { ad: await ownerAd(client, current.id) };
      });
    },

    /** J15: closes an ad for good; a repeat changes nothing. */
    closeAd(headers: Headers, adId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const expected = read(() => readExpectedVersion(input));
        const current = await ownAd(client, user, adId, true);
        if (!current.closed) {
          if (current.version !== expected) fail(409, "VERSION_CONFLICT");
          await client.query("UPDATE job_ad SET closed_at=now(),version=version+1 WHERE id=$1", [
            current.id,
          ]);
        }
        return { closed: true };
      });
    },

    /** J16: who applied to one's ad, by tab. A candidate never sees this. */
    candidates(headers: Headers, adId: string, query: Page & { tab: string | null }) {
      return signedIn(headers, "read", async (client, user) => {
        const tab = query.tab ?? "new";
        if (!Object.hasOwn(jobCandidateTabs, tab)) fail(400, "INVALID_REQUEST", "tab");
        const ad = await ownAd(client, user, adId, false);
        const { rows } = await client.query<
          PersonRow & { applicationId: string; version: number; status: string; appliedAt: Date }
        >(
          `SELECT ja.id AS "applicationId",ja.version,ja.status,ja.created_at AS "appliedAt",
             ${personColumns},p.about
           FROM job_application ja JOIN job_ad a ON a.id=ja.ad_id
           JOIN directory_business b ON b.id=a.business_id
           JOIN job_profile p ON p.user_id=ja.user_id ${personJoins}
           WHERE ja.ad_id=$3 AND ja.status=$4 AND ${visibleApplicant}
           ORDER BY ja.created_at DESC,ja.id LIMIT $1 OFFSET $2`,
          [...range(query.page), ad.id, jobCandidateTabs[tab as keyof typeof jobCandidateTabs]],
        );
        return {
          ad: await ownerAd(client, ad.id),
          ...paged(
            rows.map(({ applicationId, version, status, appliedAt, ...who }) => ({
              applicationId,
              version,
              status,
              appliedAt,
              person: person(who),
            })),
            query.page,
          ),
        };
      });
    },

    /**
     * J17: "Piši" on a candidate. The application is talked about from now on and the
     * conversation between the two is found or opened; a repeat only returns both.
     */
    talk(headers: Headers, applicationId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const expected = read(() => readExpectedVersion(input));
        const row = await candidate(client, user, applicationId);
        if (row.status === "declined" || row.status === "withdrawn")
          fail(409, "APPLICATION_CLOSED");
        if (row.status === "waiting" && row.version !== expected) fail(409, "VERSION_CONFLICT");
        const threadId = await openConsentedPersonThread(client, user.id, row.userId);
        if (!threadId) fail(403, "CONTACT_BLOCKED");
        if (row.status === "waiting") await moveApplication(client, row.id, "talking");
        return { application: await application(client, row.id), threadId };
      });
    },

    /** J18: declines a candidate; she is told in the bell. A repeat changes nothing. */
    decline(headers: Headers, applicationId: string, input: unknown) {
      return signedIn(headers, "write", async (client, user) => {
        const expected = read(() => readExpectedVersion(input));
        const row = await candidate(client, user, applicationId);
        if (row.status === "withdrawn") fail(409, "APPLICATION_CLOSED");
        if (row.status !== "declined") {
          if (row.version !== expected) fail(409, "VERSION_CONFLICT");
          await moveApplication(client, row.id, "declined");
        }
        return { application: await application(client, row.id) };
      });
    },

    /**
     * J19: the administration hides an ad after a report, or shows it again. Never a delete; the
     * owner is told in the bell by the trigger of 0112.
     */
    adminHide(headers: Headers, input: unknown) {
      return signedIn(
        headers,
        "write",
        async (client) => {
          const body = read(() => jobObject(input, ["action", "adId"]));
          if (body.action !== "hide" && body.action !== "restore")
            fail(400, "INVALID_REQUEST", "action");
          if (typeof body.adId !== "string" || !jobUuid.test(body.adId))
            fail(400, "INVALID_REQUEST", "adId");
          const hide = body.action === "hide";
          const changed = await client.query(
            `UPDATE job_ad SET hidden_at=${hide ? "now()" : "NULL"},version=version+1
             WHERE id=$1 AND hidden_at IS ${hide ? "" : "NOT "}NULL`,
            [body.adId],
          );
          if (!changed.rowCount) {
            const known = await client.query("SELECT 1 FROM job_ad WHERE id=$1", [body.adId]);
            if (!known.rowCount) return notFound();
          }
          return {};
        },
        true,
      );
    },
  };
}
export type JobsService = ReturnType<typeof createJobsService>;
