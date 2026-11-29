import assert from "node:assert/strict";
import test from "node:test";
import { accountReturnPath } from "../src/lib/account-return";
import { blogPath } from "../src/lib/content-hub";
import { helpLinks, helpTopicContent, helpTopicIds, matchHelpTopic } from "../src/lib/help-center";
import { openBeforeOpening } from "../src/lib/opening";
import { supportTarget } from "../src/lib/support-requests";

test("guide normalizes short natural-language questions and makes ambiguous prompts selectable", () => {
  assert.equal(matchHelpTopic("Kako da se prijavim?"), "nalog");
  assert.equal(matchHelpTopic("Sačuvaj mi noćenje"), "rezervacije");
  assert.equal(matchHelpTopic("Želim objaviti klip za djelatnost"), null);
  assert.equal(matchHelpTopic("Promjena odabrane usluge nešto drugo"), null);
  assert.equal(matchHelpTopic("Kome da prijavim sumnjiv sadržaj?"), "sigurnost");
});

test("help tickets and destinations accept only expected values", () => {
  assert.equal(
    supportTarget("help", "nalog--0a2b09a0-2f06-4b31-96e7-ca0f335d72d6")?.subject,
    "help",
  );
  assert.equal(supportTarget("help", "novosti--0a2b09a0-2f06-4b31-96e7-ca0f335d72d6"), null);
  assert.equal(accountReturnPath("/blog/siguran-razgovor"), "/blog/siguran-razgovor");
  assert.equal(accountReturnPath("/sadrzaj/clanci"), "/sadrzaj/clanci");
  assert.equal(accountReturnPath("/pomoc"), "/pomoc");
  assert.equal(accountReturnPath(blogPath({ saved: true })), "/blog?sacuvano=1");
  assert.equal(accountReturnPath("/blog//example.com"), "/nalog");
  assert.equal(accountReturnPath("/pomoc?redir=https://example.com"), "/nalog");
});

test("while the app is closed the answers keep only links to pages that stay open", () => {
  for (const id of helpTopicIds) {
    const { links } = helpTopicContent(id);
    assert.deepEqual(helpLinks(links, false), links);
    for (const link of helpLinks(links, true))
      assert.equal(openBeforeOpening(link.href.split(/[?#]/)[0] ?? ""), true, link.href);
  }
  assert.deepEqual(
    helpLinks(
      [{ href: "/prijava" }, { href: "/nalog?odjeljak=termini" }, { href: "/pomoc?tema=nalog" }],
      true,
    ),
    [{ href: "/prijava" }, { href: "/pomoc?tema=nalog" }],
  );
});
