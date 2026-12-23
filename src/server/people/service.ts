import type { Pool, PoolClient } from "pg";
import type { PersonalProfile, ProfileImageKind } from "../../lib/people";
import { AccountAccessError, createAccountAccess } from "../auth/accounts";
import {
  type AuthService,
  type CurrentAuthUser,
  getAuthDatabasePool,
  getAuthService,
} from "../auth/service";
import { inTransaction } from "../transaction";
import { canCustomizeCoverSql } from "./cover-entitlement";
import { normalizeProfileImage } from "./media";
import { platformBadgeColumns, platformFounderJoin } from "./platform-badges";
import { fail, mediaKind, object, PeopleAccessError, profileInput, version } from "./validation";

type Image = { bytes: Buffer; mime: "image/webp"; width: number; height: number; version: number };
type ProfileRow = Omit<PersonalProfile, "canCustomizeCover">;

async function safe<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof PeopleAccessError) throw error;
    if (error instanceof AccountAccessError) throw new PeopleAccessError(error.status, error.code);
    throw new PeopleAccessError(503, "PROFILE_UNAVAILABLE");
  }
}
const transaction = <T>(pool: Pool, body: (client: PoolClient) => Promise<T>): Promise<T> =>
  safe(() => inTransaction(pool, body));
async function entitled(client: PoolClient, user: CurrentAuthUser): Promise<boolean> {
  if (user.role === "owner") return true;
  return (
    (
      await client.query<{ canCustomizeCover: boolean }>(
        `SELECT ${canCustomizeCoverSql} AS "canCustomizeCover" FROM auth_user u WHERE u.id=$1`,
        [user.id],
      )
    ).rows[0]?.canCustomizeCover === true
  );
}
async function profile(client: PoolClient, user: CurrentAuthUser): Promise<PersonalProfile> {
  const value = (
    await client.query<ProfileRow>(
      `SELECT u.id,u.name,${platformBadgeColumns},p.birth_date::text AS "birthDate",p.city,p.country_code AS "countryCode",p.bio,COALESCE(p.skills,'{}'::text[]) AS skills,COALESCE(p.work_status,'not_specified') AS "workStatus",COALESCE(p.version,0) AS version,photo.version AS "photoVersion",cover.version AS "coverVersion" FROM auth_user u ${platformFounderJoin} LEFT JOIN personal_profile p ON p.user_id=u.id LEFT JOIN personal_profile_image photo ON photo.user_id=u.id AND photo.kind='photo' LEFT JOIN personal_profile_image cover ON cover.user_id=u.id AND cover.kind='cover' WHERE u.id=$1`,
      [user.id],
    )
  ).rows[0];
  if (!value) fail(401, "AUTHENTICATION_REQUIRED");
  const canCustomizeCover = await entitled(client, user);
  return {
    ...value,
    coverVersion: canCustomizeCover ? value.coverVersion : null,
    canCustomizeCover,
  };
}
async function bumpVersion(client: PoolClient, id: string, expected: number): Promise<number> {
  const saved = (
    await client.query<{ version: number }>(
      "INSERT INTO personal_profile(user_id,version) VALUES($1,1) ON CONFLICT(user_id) DO UPDATE SET version=personal_profile.version+1,updated_at=now() WHERE personal_profile.version=$2 RETURNING version",
      [id, expected],
    )
  ).rows[0];
  if (!saved) fail(409, "VERSION_CONFLICT");
  return saved.version;
}
async function expected(client: PoolClient, id: string, wanted: number) {
  const current =
    (
      await client.query<{ version: number }>(
        "SELECT version FROM personal_profile WHERE user_id=$1 FOR UPDATE",
        [id],
      )
    ).rows[0]?.version ?? 0;
  if (current !== wanted) fail(409, "VERSION_CONFLICT");
}

export function createPeopleService({
  auth,
  pool,
  now = () => new Date(),
}: {
  auth: AuthService;
  pool: Pool;
  now?: () => Date;
}) {
  const access = createAccountAccess(auth);
  const session = (headers: Headers) => safe(() => access.session(headers));
  async function read(headers: Headers): Promise<PersonalProfile> {
    const current = await session(headers);
    return transaction(pool, async (client) =>
      profile(client, await access.authority(client, current, false, "read")),
    );
  }
  return {
    read,
    async update(headers: Headers, input: unknown): Promise<PersonalProfile> {
      const clock = now();
      if (!(clock instanceof Date) || !Number.isFinite(clock.getTime()))
        fail(503, "PROFILE_UNAVAILABLE");
      const value = profileInput(input, clock),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const user = await access.authority(client, current);
        await expected(client, user.id, value.expectedVersion);
        const saved = await client.query(
          "INSERT INTO personal_profile(user_id,birth_date,city,country_code,bio,skills,work_status,version) VALUES($1,$2,$3,$4,$5,$6,$7,1) ON CONFLICT(user_id) DO UPDATE SET birth_date=EXCLUDED.birth_date,city=EXCLUDED.city,country_code=EXCLUDED.country_code,bio=EXCLUDED.bio,skills=EXCLUDED.skills,work_status=EXCLUDED.work_status,version=personal_profile.version+1,updated_at=now() WHERE personal_profile.version=$8",
          [
            user.id,
            value.birthDate,
            value.city,
            value.countryCode,
            value.bio,
            value.skills,
            value.workStatus,
            value.expectedVersion,
          ],
        );
        if (saved.rowCount !== 1) fail(409, "VERSION_CONFLICT");
        await client.query('UPDATE auth_user SET name=$1,"updatedAt"=now() WHERE id=$2', [
          value.name,
          user.id,
        ]);
        return profile(client, user);
      });
    },
    async readMedia(headers: Headers, inputKind: ProfileImageKind): Promise<Image | null> {
      const kind = mediaKind(inputKind),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const user = await access.authority(client, current, false, "read");
        if (kind === "cover" && !(await entitled(client, user))) fail(403, "COVER_NOT_ALLOWED");
        return (
          (
            await client.query<Image>(
              "SELECT bytes,mime,width,height,version FROM personal_profile_image WHERE user_id=$1 AND kind=$2",
              [user.id, kind],
            )
          ).rows[0] ?? null
        );
      });
    },
    async saveMedia(
      headers: Headers,
      inputKind: ProfileImageKind,
      input: unknown,
    ): Promise<PersonalProfile> {
      const kind = mediaKind(inputKind),
        value = object(input, ["expectedVersion", "bytes"]),
        wanted = version(value.expectedVersion);
      if (!(value.bytes instanceof Uint8Array)) fail(400, "MEDIA_INVALID");
      const before = await read(headers);
      if (kind === "cover" && !before.canCustomizeCover) fail(403, "COVER_NOT_ALLOWED");
      if (before.version !== wanted) fail(409, "VERSION_CONFLICT");
      const image = await normalizeProfileImage(value.bytes, kind),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const user = await access.authority(client, current);
        if (kind === "cover" && !(await entitled(client, user))) fail(403, "COVER_NOT_ALLOWED");
        await expected(client, user.id, wanted);
        const next = await bumpVersion(client, user.id, wanted);
        await client.query(
          "INSERT INTO personal_profile_image(user_id,kind,bytes,mime,width,height,version) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,kind) DO UPDATE SET bytes=EXCLUDED.bytes,mime=EXCLUDED.mime,width=EXCLUDED.width,height=EXCLUDED.height,version=EXCLUDED.version,updated_at=now()",
          [user.id, kind, image.bytes, image.mime, image.width, image.height, next],
        );
        return profile(client, user);
      });
    },
    async removeMedia(
      headers: Headers,
      inputKind: ProfileImageKind,
      input: unknown,
    ): Promise<PersonalProfile> {
      const kind = mediaKind(inputKind),
        value = object(input, ["expectedVersion"]),
        wanted = version(value.expectedVersion),
        current = await session(headers);
      return transaction(pool, async (client) => {
        const user = await access.authority(client, current);
        await expected(client, user.id, wanted);
        // Removing a private image remains allowed after an entitlement is revoked.
        await bumpVersion(client, user.id, wanted);
        await client.query("DELETE FROM personal_profile_image WHERE user_id=$1 AND kind=$2", [
          user.id,
          kind,
        ]);
        return profile(client, user);
      });
    },
  };
}
export type PeopleService = ReturnType<typeof createPeopleService>;
let service: PeopleService | undefined;
export function getPeopleService(): PeopleService | null {
  if (service) return service;
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) return null;
  service = createPeopleService({ auth, pool });
  return service;
}
