import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppNewsAdminScreen } from "../../../../components/admin/AppNewsAdmin";
import {
  type AppNewsAdmin,
  type AppNewsNotice,
  appNewsFields,
  appNewsId,
  appNewsLocales,
  appNewsNotice,
  appNewsPath,
  readAppNewsInput,
} from "../../../../lib/app-news";
import { getAppNewsStore } from "../../../../server/app-news";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { titled } from "../../../../server/i18n";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";
import { siteOrigin } from "../../../../server/site-origin";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Novosti u aplikaciji");

/** Back to the announcement named in the form, to a new one, or to the list. */
const back = (id: unknown, fresh = false) => {
  const found = appNewsId(id);
  return found ? `${appNewsPath}?uredi=${found}&` : `${appNewsPath}?${fresh ? "nova=1&" : ""}`;
};

/** What the page says when the store refuses an action. */
function refused(error: unknown): AppNewsNotice {
  const code = error instanceof AccountAccessError ? error.code : "";
  return code === "NEWS_CHANGED"
    ? "izmijenjena"
    : code === "TARGET_NOT_FOUND"
      ? "odrediste"
      : code === "NEWS_EXPIRED"
        ? "istekla"
        : code === "NEWS_STATE" || code === "NEWS_NOT_FOUND"
          ? "stanje"
          : "provjeri";
}

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : undefined);

/**
 * Saves the form as a draft or as changes to an announcement. With the form's "Objavi" the saved
 * draft is published in the same step, so what was just typed is what goes out.
 */
async function save(form: FormData) {
  "use server";
  const id = form.get("id");
  const editing = appNewsId(id);
  const read = readAppNewsInput(
    {
      title: text(form.get("title")),
      body: text(form.get("body")),
      button: text(form.get("button")),
      target: text(form.get("target")),
      targetPath: text(form.get("targetPath")),
      showsUntil: text(form.get("showsUntil")),
      ...Object.fromEntries(
        appNewsLocales.flatMap((locale) =>
          (["title", "body", "button"] as const).map((name) => [
            `${name}_${locale}`,
            text(form.get(`${name}_${locale}`)),
          ]),
        ),
      ),
    },
    siteOrigin(),
  );
  if (!read.ok) redirect(`${back(id, true)}poruka=provjeri&polja=${read.fields.join(",")}`);
  let saved: string | null = null;
  const publishing = form.get("intent") === "publish";
  try {
    const store = getAppNewsStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    const operator = boundToOperator(await headers(), form.get("operator"));
    ({ id: saved } = await store.save(operator, {
      ...read.value,
      id: editing,
      expectedVersion: editing ? (text(form.get("version")) ?? null) : null,
    }));
    if (publishing) await store.publish(operator, saved);
  } catch (error) {
    // A draft that was saved but not published stays open, with the reason.
    redirect(`${back(saved ?? id, true)}poruka=${refused(error)}`);
  }
  redirect(`${back(saved)}poruka=${publishing ? "objavljeno" : "sacuvano"}`);
}

async function withdraw(form: FormData) {
  "use server";
  const id = form.get("id");
  try {
    const store = getAppNewsStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.withdraw(
      boundToOperator(await headers(), form.get("operator")),
      id,
      text(form.get("version")),
    );
  } catch (error) {
    redirect(`${back(id)}poruka=${refused(error)}`);
  }
  redirect(`${back(id)}poruka=povuceno`);
}

async function remove(form: FormData) {
  "use server";
  const id = form.get("id");
  // The confirmation is the sheet's own button; without it nothing is deleted.
  if (form.get("confirm") !== "on") redirect(`${back(id)}poruka=potvrdi`);
  try {
    const store = getAppNewsStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.remove(boundToOperator(await headers(), form.get("operator")), id);
  } catch (error) {
    redirect(`${back(id)}poruka=${refused(error)}`);
  }
  redirect(`${appNewsPath}?poruka=obrisano`);
}

/**
 * "Novosti u aplikaciji", for the administration only: the store asks for the administrator's
 * account, as the other administration pages do; the address grants nothing.
 */
export default async function AppNewsPage({
  searchParams,
}: {
  searchParams: Promise<{ uredi?: string; nova?: string; poruka?: string; polja?: string }>;
}) {
  await requireOpen();
  const params = await searchParams;
  let data: { operatorId: string; news: AppNewsAdmin[] } | null = null;
  try {
    data = (await getAppNewsStore()?.list(await headers())) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(appNewsPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
    // Anything else (the database, most likely) leaves `data` empty: said as unavailable.
  }
  const wanted = appNewsId(params.uredi);
  const editing = (wanted && data?.news.find((news) => news.id === wanted)) || null;
  return (
    <AppNewsAdminScreen
      key={editing ? `${editing.id}:${editing.version}` : "list"}
      data={data}
      editing={editing}
      // An address that names an announcement which is no longer there shows the list.
      fresh={!editing && !wanted && params.nova === "1"}
      notice={appNewsNotice(params.poruka)}
      fields={appNewsFields(params.polja)}
      save={save}
      withdraw={withdraw}
      remove={remove}
    />
  );
}
