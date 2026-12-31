// Opens key pages on a running production server and fails on any render error.
// Usage: node scripts/smoke-routes.mjs http://127.0.0.1:3099 [open|before-opening|closed] [behind-guard]
//
// "open" (the default): the server must be open (AHIBIZZ_OPENING_AT=off).
// "before-opening": the server must have an opening day ahead (AHIBIZZ_OPENING_AT=<instant>).
// "closed": the server must be closed with no day (AHIBIZZ_OPENING_AT=closed).
// In the last two a guest still reaches the landing page, the pages beside it, signing in and
// joining, and is sent to "Uskoro otvaramo" from every page of the app; so is a request with a
// session cookie that is nobody's, by the server at the page. Only the first of them shows the
// countdown.
// No account exists on this server, so what a signed-in person and the administration get is
// not opened here: that takes one check by hand on a server with a database before a release
// (docs/handover/ARHITEKTURA.md).
// "behind-guard": the server stands behind the ingress guard (scripts/ingress-start.mjs), as
// the live one does. The guard hands the app a different address of itself than a bare server
// sees, so a page that works bare can still fail there. It did on 2026-11-26, which is why both
// kinds of server are opened.
const [base, mode = "open", stance = "bare"] = process.argv.slice(2);
if (
  !base ||
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) ||
  !["open", "before-opening", "closed"].includes(mode) ||
  !["bare", "behind-guard"].includes(stance)
) {
  console.error("Pass the loopback base URL of an isolated smoke-test server.");
  process.exit(2);
}

// Public pages must render for a guest.
const publicPages = [
  "/",
  "/pocetna",
  "/ekosistem",
  "/zajednica",
  "/investment",
  "/pretraga",
  "/mapa",
  "/akcije",
  "/reels",
  "/ljudi",
  "/blog",
  "/pomoc",
  "/o-nama",
  "/privatnost",
  "/pravila-zajednice",
  "/prijava",
  "/registracija",
];
// Account and admin pages must send a guest to sign in, never render or crash.
const privatePages = ["/nalog", "/administracija", "/sadrzaj"];
// Removed purchase pages must stay gone rather than render or crash.
const retiredPages = ["/istakni", "/oglasavanje", "/paketi"];
// While the app is closed a guest still reaches these; from every other page they are sent to
// "Uskoro otvaramo". The list in src/lib/opening.ts is the rule; this is what is opened here.
const openWhileClosed = [
  "/",
  "/ekosistem",
  "/zajednica",
  "/investment",
  "/pomoc",
  "/o-nama",
  "/privatnost",
  "/pravila-zajednice",
  "/prijava",
  "/registracija",
  "/zaboravljena-lozinka",
  "/nova-lozinka",
  "/brisanje-naloga",
  "/jezik",
  "/instaliraj",
];
// Pages of the app that the open pages' own frame and texts must not link to while it is closed.
const closedLinks = ["/pocetna", "/pretraga", "/blog", "/meni", "/podrzi", "/nalog"];
const countdown = /role="timer"/;
// A session cookie that belongs to nobody: it passes the proxy, and the server at the page
// must still keep the app closed.
const nobody = { Cookie: "better-auth.session_token=smoke" };
// The guard only lets through a request that names the visitor's address, as its proxy does.
const always = stance === "behind-guard" ? { "X-Real-IP": "203.0.113.9" } : {};

const failures = [];
async function open(path, headers = {}) {
  const response = await fetch(base + path, {
    redirect: "manual",
    headers: { Accept: "text/html", Host: new URL(base).host, ...always, ...headers },
    signal: AbortSignal.timeout(15000),
  });
  const body = response.status === 200 ? await response.text() : "";
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    policy: response.headers.get("content-security-policy") ?? "",
    sniffing: response.headers.get("x-content-type-options"),
    body,
  };
}
/** A page that rendered: 200, with the main content and no error screen. Returns its text. */
async function rendered(path, headers) {
  const page = await open(path, headers);
  if (page.status !== 200) failures.push(`${path}: expected 200, got ${page.status}`);
  else if (!/id="glavni-sadrzaj"/.test(page.body)) failures.push(`${path}: main content missing`);
  else if (/Application error|Internal Server Error/i.test(page.body))
    failures.push(`${path}: error page rendered`);
  return page.body;
}
/**
 * A page that sends the visitor on to a path of this site. The path is compared whole: a full
 * address here would carry the server's own name for itself, which no browser can reach.
 */
async function leadsTo(path, expected, headers) {
  const page = await open(path, headers);
  if (page.status !== 307 || page.location !== expected)
    failures.push(
      `${path}${headers ? " (with a cookie)" : ""}: expected 307 to ${expected}, got ${page.status} ${page.location}`,
    );
}
/**
 * A page asked for as data, the way the browser asks when a visitor moves between pages without
 * a full load. The framework draws a layout and its page side by side, so a gate in the layout
 * alone would still send the page's content beside the redirect; each page of the app asks the
 * gate itself. Returns everything that was sent, whatever the status. The empty "_rsc" is the
 * check value Next expects for a request with no other router headers.
 */
async function asData(path, headers = {}) {
  const response = await fetch(`${base}${path}?_rsc=`, {
    redirect: "manual",
    // In Bosnian, so the marks below are the texts the page draws.
    headers: {
      RSC: "1",
      Host: new URL(base).host,
      "Accept-Language": "bs",
      ...always,
      ...headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, body: await response.text() };
}
/**
 * Text that only the page itself draws, per page. The name of the main part ("glavni-sadrzaj") is
 * no mark of it: the link that skips to the content and the loading frame carry it too, and they
 * are sent before the page has decided anything.
 */
// The search page's results section is named by the page itself (its title follows the drawing since 2026-12-14).
const pageContent = { "/pretraga": "Rezultati pretrage", "/blog": "Najnoviji članci" };
const veiled = (path) => (path === "/" ? "/uskoro" : `/uskoro?od=${encodeURIComponent(path)}`);

for (const path of publicPages) {
  if (mode !== "open" && !openWhileClosed.includes(path)) {
    await leadsTo(path, veiled(path));
    continue;
  }
  const body = await rendered(path);
  if (body && countdown.test(body))
    failures.push(
      mode === "open"
        ? `${path}: shows the countdown on an open server`
        : `${path}: must stay reachable while the app is closed`,
    );
}
if (mode === "open") {
  for (const path of privatePages) {
    const page = await open(path);
    if (![303, 307, 308].includes(page.status) || !page.location.includes("/prijava"))
      failures.push(
        `${path}: expected a redirect to /prijava, got ${page.status} ${page.location}`,
      );
  }
  // The guests' home is drawn once and shared (src/server/shared-home.ts): each copy must carry
  // the nonce of its own policy, or no script on it runs, and each language its own words.
  for (const path of ["/", "/pocetna"]) {
    const nonces = new Set();
    for (const language of ["bs", "bs", "de"]) {
      const page = await open(path, { "Accept-Language": language });
      const nonce = /'nonce-([^']+)'/.exec(page.policy)?.[1];
      const used = new Set([...page.body.matchAll(/nonce="([^"]*)"/g)].map((m) => m[1]));
      if (!nonce || nonces.has(nonce) || used.size !== 1 || !used.has(nonce))
        failures.push(`${path}: the scripts do not carry the page's own fresh nonce`);
      nonces.add(nonce);
      if (!page.body.includes(`<html lang="${language}"`))
        failures.push(`${path}: not in the visitor's language (${language})`);
      if (page.sniffing !== "nosniff") failures.push(`${path}: the security headers are missing`);
    }
    // Asked for as data, it is never answered with the shared HTML.
    if (/<html/i.test((await asData(path)).body)) failures.push(`${path} as data: HTML was sent`);
  }
  for (const path of retiredPages) {
    const page = await open(path);
    if (page.status !== 404) failures.push(`${path}: expected 404, got ${page.status}`);
  }
  // With the app open, the address of "Uskoro otvaramo" only leads on to where the visitor was
  // going, and never to another site.
  await leadsTo("/uskoro", "/");
  await leadsTo("/uskoro?od=%2Fpretraga%3Fq%3Dburek", "/pretraga?q=burek");
  await leadsTo("/uskoro?od=%2F%2Fdrugi.example%2Fput", "/");
  // The landing page leads into the app.
  const landing = await rendered("/");
  if (landing && !landing.includes('href="/pocetna"'))
    failures.push("/: the way into the app is missing on an open server");
  // The control for the closed check below: asked for as data, an open page sends its content.
  const data = await asData("/pretraga", nobody);
  if (!data.body.includes(pageContent["/pretraga"]))
    failures.push(
      `/pretraga as data: expected the page's content on an open server, got ${data.status} without it (${data.body.length} characters; texts sent: ${[
        ...data.body.matchAll(/"children":"([^"]{4,60})"/g),
      ]
        .map((m) => m[1])
        .slice(0, 30)
        .join(" | ")})`,
    );
} else {
  // Accounts and administration are pages of the app: a guest is sent to the page, not to
  // sign in.
  for (const path of privatePages) await leadsTo(path, veiled(path));
  // What the visitor was looking for travels along, and the page offers it back at sign-in.
  await leadsTo("/pretraga?q=burek", "/uskoro?od=%2Fpretraga%3Fq%3Dburek");
  // The installed app's front address is the directory home, so it is closed too.
  await leadsTo("/?source=pwa", "/uskoro");
  // An address that is no page at all answers "not found" with a real 404, also behind the
  // guard; it is never sent to the page (src/lib/opening.ts, isAppPath).
  for (const path of ["/nepostojeca-xyz", ...retiredPages]) {
    const missing = await open(path);
    if (missing.status !== 404) failures.push(`${path}: expected 404, got ${missing.status}`);
  }
  const page = await rendered("/uskoro?od=%2Fpretraga");
  if (page && mode === "before-opening" && !countdown.test(page))
    failures.push("/uskoro: countdown missing");
  if (page && mode === "closed" && countdown.test(page))
    failures.push("/uskoro: a countdown is shown although no day is set");
  if (page && !page.includes('href="/registracija"'))
    failures.push("/uskoro: the way to registration is missing");
  if (page && !page.includes('href="/prijava?nastavi=%2Fpretraga"'))
    failures.push("/uskoro: the sign-in link lost the way back");
  // The landing page leads to registration and sign-in, and nowhere into the closed app.
  const landing = await rendered("/");
  if (landing && !landing.includes('href="/registracija"'))
    failures.push("/: the way to registration is missing");
  if (landing && !landing.includes('href="/prijava"')) failures.push("/: sign-in is missing");
  for (const closed of ["/pocetna", "/pretraga", "/podrzi", "/nalog"])
    if (landing?.includes(`href="${closed}"`))
      failures.push(`/: links to ${closed}, which is closed`);
  // A session cookie no longer lifts the curtain: the server at the page reads whose it is,
  // and this one is nobody's. The gate must win over the page's own redirect to sign-in, and
  // the pages that stay open must not send such a visitor in a circle.
  for (const path of ["/pretraga", "/pocetna", "/nalog", "/administracija"])
    await leadsTo(path, "/uskoro", nobody);
  await leadsTo("/reels/89228c8a-5f41-4683-8607-8aed19eec875", "/uskoro", nobody);
  for (const path of ["/", "/uskoro", "/prijava", "/ekosistem", "/investment"])
    await rendered(path, nobody);
  // Nor does asking for a page as data get its content past the gate.
  for (const path of ["/pretraga", "/blog"]) {
    const data = await asData(path, nobody);
    if (data.body.includes(pageContent[path]))
      failures.push(`${path} as data (with a cookie): the closed page's content was sent`);
  }
  // The open pages stand in the landing pages' frame: nothing around or in them leads into the
  // closed app, with or without a cookie.
  for (const path of [
    "/pomoc",
    "/o-nama",
    "/privatnost",
    "/pravila-zajednice",
    "/brisanje-naloga",
    "/investment",
    "/instaliraj",
  ])
    for (const headers of [undefined, nobody]) {
      const body = await rendered(path, headers);
      for (const closed of closedLinks)
        if (body.includes(`href="${closed}"`))
          failures.push(
            `${path}${headers ? " (with a cookie)" : ""}: links to ${closed}, which is closed`,
          );
    }
  // "O nama" is shown to a guest, with its text, while the app is closed.
  const about = await rendered("/o-nama", { "Accept-Language": "bs" });
  if (about && !about.includes("O AhiBizzu")) failures.push("/o-nama: the page's text is missing");
  // Neither the page nor its description for search engines says that AhiBizz works today.
  const ecosystem = await rendered("/ekosistem");
  if (ecosystem.includes("AhiBizz radi danas"))
    failures.push("/ekosistem: says that AhiBizz works today although the app is closed");
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
const where = stance === "behind-guard" ? " behind the ingress guard" : "";
console.log(
  mode === "open"
    ? `Route smoke${where} passed: ${publicPages.length} public, ${privatePages.length} private and ${retiredPages.length} retired pages.`
    : `Route smoke of the closed app (${mode})${where} passed: ${publicPages.length} public and ${privatePages.length} private pages, with and without a session cookie.`,
);
