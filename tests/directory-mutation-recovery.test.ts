import assert from "node:assert/strict";
import test from "node:test";
import { directoryActorRequest, readDirectoryPage } from "../src/lib/directory-client";
import { DirectoryRequestError } from "../src/lib/directory-create-submission";
import {
  type DirectoryMutation,
  directoryMutationState,
  patchDirectoryBusinessCache,
  uncertainDirectoryMutation,
} from "../src/lib/directory-mutation-recovery";
import type { DirectoryBusiness } from "../src/server/directory/types";

const before: DirectoryBusiness = {
  id: "business-one",
  ownerId: "owner-A",
  title: "Old title",
  categoryId: "category-one",
  subcategoryId: null,
  description: null,
  contactEmail: null,
  contactPhone: null,
  websiteUrl: null,
  addressLine: null,
  city: null,
  countryCode: null,
  latitude: null,
  longitude: null,
  status: "published",
  version: 1,
  verified: false,
  featured: false,
  createdAt: "2026-11-16T00:00:00Z",
  updatedAt: "2026-11-16T00:00:00Z",
  publishedAt: "2026-11-16T00:00:00Z",
  archivedAt: null,
};

test("Odluke can open a pending business beyond page one without offering a returned draft for review", async () => {
  const first = { ...before, id: "other", status: "pending" as const };
  const target = { ...before, status: "pending" as const };
  const list = { items: [first], hasMore: true };
  const paths: string[] = [];
  let business: DirectoryBusiness = target;
  const request = directoryActorRequest("admin-A", async (path, options) => {
    assert.equal(new Headers(options?.headers).get("X-AhiBizz-Account-ID"), "admin-A");
    paths.push(path);
    return path === "review?page=1" ? list : { business };
  });
  const signal = new AbortController().signal;
  const page = await readDirectoryPage(request, "review?page=1", signal, target.id);
  assert.deepEqual(paths, ["review?page=1", "mine/business-one"]);
  assert.deepEqual(page, { items: [target, first], hasMore: true });
  business = { ...target, status: "draft" };
  assert.equal(await readDirectoryPage(request, "review?page=1", signal, target.id), list);
});

test("a focused business that cannot be read leaves the review queue in place", async () => {
  const list = { items: [{ ...before, id: "other", status: "pending" as const }], hasMore: false };
  let failure: unknown = new DirectoryRequestError("BUSINESS_NOT_FOUND", 404);
  let reply: { business?: DirectoryBusiness } | null = null;
  const request = async (path: string) => {
    if (path === "review?page=1") return list;
    if (reply) return reply;
    throw failure;
  };
  const read = (signal = new AbortController().signal) =>
    readDirectoryPage(request, "review?page=1", signal, "business-one");
  // Deleted since the link was made, a server fault on that one read, or an answer for another id.
  assert.equal(await read(), list);
  failure = new DirectoryRequestError("UNAVAILABLE");
  assert.equal(await read(), list);
  reply = {};
  assert.equal(await read(), list);
  reply = { business: { ...before, id: "another", status: "pending" } };
  assert.equal(await read(), list);
  reply = null;
  // An ended sign-in and an aborted or timed-out read stay errors of the whole read.
  failure = new DirectoryRequestError("AUTHENTICATION_REQUIRED", 401);
  await assert.rejects(read(), (error) => error === failure);
  failure = new DirectoryRequestError("UNAVAILABLE");
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(read(aborted.signal), (error) => error === failure);
  // The queue's own failure is never hidden.
  await assert.rejects(
    readDirectoryPage(
      async () => {
        throw failure;
      },
      "review?page=1",
      new AbortController().signal,
      "business-one",
    ),
    (error) => error === failure,
  );
});
const edit: DirectoryMutation = {
  before,
  action: "edit",
  desiredStatus: "published",
  fields: { ...before, title: "New title" },
};

test("a draft return needs the captured reason on the current audit version before confirmation", () => {
  const intent: DirectoryMutation = {
    before,
    action: "return-to-draft",
    desiredStatus: "draft",
    reason: "Dopuni kontakt",
  };
  const note = { reason: "Dopuni kontakt", createdAt: before.createdAt, version: 2 };
  const returned: DirectoryBusiness = {
    ...before,
    status: "draft",
    version: 2,
    moderationReturn: note,
  };
  assert.equal(directoryMutationState(intent, before), "pending");
  assert.equal(directoryMutationState(intent, returned), "matched");
  assert.equal(directoryMutationState(intent, { ...returned, moderationReturn: null }), "changed");
  assert.equal(
    directoryMutationState(intent, {
      ...returned,
      moderationReturn: { ...note, reason: "Drugi razlog" },
    }),
    "changed",
  );
  assert.equal(
    directoryMutationState(intent, {
      ...returned,
      moderationReturn: { ...note, version: 1 },
    }),
    "changed",
  );
});

test("unknown directory writes require read-only recovery, unlike a definite rejection", () => {
  for (const failure of [
    new Error("network"),
    new DirectoryRequestError("TIMEOUT", 408),
    new DirectoryRequestError("UNAVAILABLE", 503),
  ])
    assert.equal(uncertainDirectoryMutation(failure), true);
  for (const status of [400, 401, 403, 404, 409, 422])
    assert.equal(uncertainDirectoryMutation(new DirectoryRequestError("REJECTED", status)), false);
});

test("an original-version read cannot release an unknown write; a newer snapshot is the barrier", () => {
  assert.equal(directoryMutationState(edit, before), "pending");
  assert.equal(
    directoryMutationState(edit, { ...before, version: 2, title: "New title" }),
    "matched",
  );
  assert.equal(
    directoryMutationState(edit, { ...before, version: 3, title: "Other edit" }),
    "changed",
  );
  assert.throws(() => directoryMutationState(edit, { ...before, id: "other", version: 2 }));
  assert.throws(() => directoryMutationState(edit, { ...before, version: 0 }));
});

test("member edit moderation and server-normalized fields must match before claiming success", () => {
  const intent: DirectoryMutation = {
    ...edit,
    desiredStatus: "pending",
    fields: {
      ...before,
      title: "New title",
      contactEmail: "HELLO@example.com",
      countryCode: "ba",
      websiteUrl: "https://example.com",
    },
  };
  const fresh = {
    ...before,
    version: 2,
    status: "pending" as const,
    title: "New title",
    contactEmail: "hello@example.com",
    countryCode: "BA",
    websiteUrl: "https://example.com/",
  };
  assert.equal(directoryMutationState(intent, fresh), "matched");
  assert.equal(directoryMutationState(intent, { ...fresh, status: "published" }), "changed");
});

test("staged edits reconcile against private proposals, while a no-op survives a lost reply", () => {
  const staged = { ...before, version: 2, editorialRevision: { fields: { title: "New title" } } };
  const proposedEdit = { ...edit, useProposedFields: true };
  assert.equal(directoryMutationState(edit, staged), "changed");
  assert.equal(directoryMutationState(proposedEdit, staged), "matched");
  assert.equal(directoryMutationState({ ...proposedEdit, before: staged }, staged), "matched");
  const approved = {
    ...staged,
    version: 3,
    title: "New title",
    editorialRevision: null,
    revisionDecision: "approve-changes" as const,
  };
  assert.equal(
    directoryMutationState(
      { before: staged, action: "approve-changes", desiredStatus: "published" },
      approved,
    ),
    "matched",
  );
  assert.equal(
    directoryMutationState(
      {
        before: staged,
        action: "reject-changes",
        desiredStatus: "published",
        reason: "Provjeri naziv",
      },
      approved,
    ),
    "changed",
  );
});

test("confirmed cached edits replace fields and CAS immediately and archive/recover remove the old selection", () => {
  const changed = { ...before, version: 2, title: "New title" };
  assert.deepEqual(patchDirectoryBusinessCache([before], changed, "active"), [changed]);
  const archived = { ...changed, version: 3, status: "archived" as const };
  assert.deepEqual(patchDirectoryBusinessCache([changed], archived, "active"), []);
  assert.deepEqual(
    patchDirectoryBusinessCache(
      [archived],
      { ...archived, version: 4, status: "draft" },
      "archived",
    ),
    [],
  );
  assert.deepEqual(patchDirectoryBusinessCache([changed], before, "active"), [changed]);
  assert.equal(patchDirectoryBusinessCache(null, changed, "active", true), null);
  assert.deepEqual(patchDirectoryBusinessCache([], changed, "active", true), [changed]);
  assert.deepEqual(patchDirectoryBusinessCache([], changed, "active"), []);
});

test("missing-map list uses published coordinates and removes the row when a pin is approved", () => {
  const proposed = {
    ...before,
    version: 3,
    editorialRevision: { fields: { latitude: 0, longitude: 0 } },
  };
  const approved = { ...before, version: 4, latitude: 0, longitude: 0 };
  assert.deepEqual(patchDirectoryBusinessCache([before], proposed, "missingMap"), [proposed]);
  assert.deepEqual(patchDirectoryBusinessCache([proposed], approved, "missingMap"), []);
  assert.deepEqual(patchDirectoryBusinessCache([proposed], approved, "review"), []);
  for (const status of ["pending", "draft", "archived"] as const) {
    assert.deepEqual(
      patchDirectoryBusinessCache([], { ...before, status }, "missingMap", true),
      [],
    );
  }
});
