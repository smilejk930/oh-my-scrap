// Firestore 규칙·공유 저장소 통합 테스트. 에뮬레이터 전용이며 `npm test`에는 포함되지 않습니다.
// Java 11 환경: npx firebase-tools@13 emulators:exec --only firestore --project demo-oh-my-scrap \
//   "node --test tests/firestore-rules.emulator.mjs"
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { deleteApp, initializeApp } from "firebase/app";
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  deleteField,
  disableNetwork,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { deleteOwnedDocuments } from "../src/services/accountDeletion.js";
import {
  migrateLegacySharedSpaces,
  publishSharedSpace,
  refreshSharedSpace,
  revokeSharedSpace,
} from "../src/services/sharedSpaceStore.js";
import { TERMS_VERSION } from "../src/services/consent.js";
import { buildSharedSpaceSnapshot, generateShareId } from "../src/utils/sharedSpaceSnapshot.js";

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
assert.ok(emulatorHost, "FIRESTORE_EMULATOR_HOST is required; never run this against production");
const [host, port] = [
  emulatorHost.slice(0, emulatorHost.lastIndexOf(":")),
  Number(emulatorHost.slice(emulatorHost.lastIndexOf(":") + 1)),
];
const projectId = process.env.GCLOUD_PROJECT || "demo-oh-my-scrap";
assert.match(projectId, /^demo-/);
setLogLevel("silent");

const apps = [];
const connect = (mockUserToken) => {
  const app = initializeApp({ projectId, apiKey: "demo" }, `app-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, port, mockUserToken ? { mockUserToken } : {});
  return db;
};
const asUser = (uid) => connect({ sub: uid, user_id: uid });
const admin = connect("owner"); // bypasses rules
const guest = connect();

after(() => Promise.all(apps.map((app) => deleteApp(app))));

const denied = (promise) =>
  assert.rejects(promise, (error) => {
    assert.equal(error.code, "permission-denied");
    return true;
  });

let seq = 0;
const newUid = (label) => `${label}-${(seq += 1)}-${Date.now()}`;
const agreedUid = async (label) => {
  const uid = newUid(label);
  await setDoc(doc(admin, "users", uid), { termsVersion: TERMS_VERSION });
  return uid;
};

const spaceDoc = (uid, shareId = null) => ({ userId: uid, name: "Trip", shareId });
const snapshotOf = (curatorName = "Kim", name = "Trip") =>
  buildSharedSpaceSnapshot({
    space: { id: "ignored", name },
    scraps: [{ url: "https://example.com/a", title: "A", status: "ready" }],
    curatorName,
  });
const legacyDoc = (uid, spaceId, curatorName = "Kim") => ({
  ...snapshotOf(curatorName),
  userId: uid,
  sourceSpaceId: spaceId,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

const publish = async (db, uid) => {
  const shareId = generateShareId();
  const spaceId = `space-${shareId}`;
  await setDoc(doc(db, "spaces", spaceId), spaceDoc(uid));
  await publishSharedSpace(db, { uid, spaceId, shareId, snapshot: snapshotOf() });
  return { shareId, spaceId };
};
const seedLegacy = async (uid, curatorName) => {
  const shareId = generateShareId();
  const spaceId = `space-${shareId}`;
  await setDoc(doc(admin, "spaces", spaceId), spaceDoc(uid, shareId));
  await setDoc(doc(admin, "sharedSpaces", shareId), legacyDoc(uid, spaceId, curatorName));
  return { shareId, spaceId };
};
const read = async (name, id) => (await getDoc(doc(admin, name, id))).data();

test("publish stores no owner fields publicly; only the owner can read the owner record", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const { shareId, spaceId } = await publish(db, uid);

  const publicData = (await getDoc(doc(guest, "sharedSpaces", shareId))).data();
  assert.equal(publicData.title, "Trip");
  assert.equal("userId" in publicData, false);
  assert.equal("sourceSpaceId" in publicData, false);
  assert.equal((await read("spaces", spaceId)).shareId, shareId);

  const owner = (await getDoc(doc(db, "sharedSpaceOwners", shareId))).data();
  assert.equal(owner.userId, uid);
  assert.equal(owner.sourceSpaceId, spaceId);
  await denied(getDoc(doc(guest, "sharedSpaceOwners", shareId)));
  await denied(getDoc(doc(asUser(await agreedUid("other")), "sharedSpaceOwners", shareId)));
});

test("listing is denied to guests and other users", async () => {
  const uid = await agreedUid("owner");
  await publish(asUser(uid), uid);
  const other = asUser(await agreedUid("other"));
  for (const name of ["sharedSpaces", "sharedSpaceOwners"]) {
    await denied(getDocs(collection(guest, name)));
    await denied(getDocs(collection(other, name)));
    await denied(getDocs(query(collection(other, name), where("userId", "==", uid))));
  }
});

test("a new public document cannot carry owner fields or lack an owner record", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  for (const extra of [{ userId: uid }, { sourceSpaceId: "s1" }]) {
    const shareId = generateShareId();
    const batch = writeBatch(db);
    batch.set(doc(db, "sharedSpaces", shareId), { ...snapshotOf(), ...extra });
    batch.set(doc(db, "sharedSpaceOwners", shareId), {
      userId: uid,
      sourceSpaceId: "s1",
      createdAt: serverTimestamp(),
    });
    await denied(batch.commit());
  }
  // Cached pre-migration client
  await denied(setDoc(doc(db, "sharedSpaces", generateShareId()), legacyDoc(uid, "s1")));
  await denied(setDoc(doc(db, "sharedSpaces", generateShareId()), snapshotOf()));
  // Owner record without a snapshot
  await denied(
    setDoc(doc(db, "sharedSpaceOwners", generateShareId()), {
      userId: uid,
      sourceSpaceId: "s1",
      createdAt: serverTimestamp(),
    })
  );
});

test("nobody can take over, modify, or delete another user's share", async () => {
  const uid = await agreedUid("victim");
  const attackerUid = await agreedUid("attacker");
  const attacker = asUser(attackerUid);
  const current = await publish(asUser(uid), uid);
  const legacy = await seedLegacy(uid);
  // A snapshot with no owner record must not be claimable either.
  const ownerless = { shareId: generateShareId() };
  await setDoc(doc(admin, "sharedSpaces", ownerless.shareId), snapshotOf());

  for (const { shareId } of [current, legacy, ownerless]) {
    const ownerRef = doc(attacker, "sharedSpaceOwners", shareId);
    const publicRef = doc(attacker, "sharedSpaces", shareId);
    const claim = { userId: attackerUid, sourceSpaceId: "x", createdAt: serverTimestamp() };

    await denied(setDoc(ownerRef, claim));
    const overwrite = writeBatch(attacker);
    overwrite.set(publicRef, snapshotOf("Evil"));
    overwrite.set(ownerRef, claim);
    await denied(overwrite.commit());
    const replace = writeBatch(attacker);
    replace.delete(publicRef);
    replace.set(ownerRef, claim);
    await denied(replace.commit());

    await denied(updateDoc(publicRef, { title: "Evil" }));
    await denied(deleteDoc(publicRef));
    await denied(updateDoc(doc(guest, "sharedSpaces", shareId), { title: "Evil" }));
    await denied(deleteDoc(doc(guest, "sharedSpaces", shareId)));
  }
  await denied(deleteDoc(doc(attacker, "sharedSpaceOwners", current.shareId)));
  assert.equal((await read("sharedSpaceOwners", current.shareId)).userId, uid);
  assert.equal((await read("sharedSpaces", legacy.shareId)).userId, uid);
});

test("ownership is immutable and outlives the snapshot", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const { shareId } = await publish(db, uid);
  await denied(updateDoc(doc(db, "sharedSpaceOwners", shareId), { sourceSpaceId: "x" }));
  await denied(deleteDoc(doc(db, "sharedSpaceOwners", shareId)));
  await denied(updateDoc(doc(db, "sharedSpaces", shareId), { userId: uid }));
});

test("refresh and revoke work, and revoking an already missing share succeeds", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const { shareId, spaceId } = await publish(db, uid);
  await refreshSharedSpace(db, { uid, email: "", shareId, snapshot: snapshotOf(null, "New") });
  assert.equal((await read("sharedSpaces", shareId)).title, "New");
  assert.equal((await read("sharedSpaces", shareId)).curatorName, null);

  await revokeSharedSpace(db, { spaceId, shareId });
  assert.equal(await read("sharedSpaces", shareId), undefined);
  assert.equal(await read("sharedSpaceOwners", shareId), undefined);
  assert.equal((await read("spaces", spaceId)).shareId, null);
  await revokeSharedSpace(db, { spaceId, shareId });
});

test("revoke reports real failures and keeps the link for a retry", async () => {
  const uid = await agreedUid("owner");
  const victim = await seedLegacy(await agreedUid("victim"));
  const spaceId = `space-${uid}`;
  await setDoc(doc(admin, "spaces", spaceId), spaceDoc(uid, victim.shareId));
  await denied(revokeSharedSpace(asUser(uid), { spaceId, shareId: victim.shareId }));
  assert.equal((await read("spaces", spaceId)).shareId, victim.shareId);
});

test("legacy shares migrate once, dropping only an email curator name", async () => {
  const uid = await agreedUid("owner");
  const email = "Owner@Example.com";
  const db = asUser(uid);
  const withEmail = await seedLegacy(uid, "owner@example.com");
  const withName = await seedLegacy(uid, "Kim");
  const before = await read("sharedSpaces", withName.shareId);
  assert.equal((await getDoc(doc(guest, "sharedSpaces", withName.shareId))).data().title, "Trip");

  assert.deepEqual(await migrateLegacySharedSpaces(db, { uid, email }), { migrated: 2, failed: 0 });
  assert.deepEqual(await migrateLegacySharedSpaces(db, { uid, email }), { migrated: 0, failed: 0 });

  for (const { shareId, spaceId } of [withEmail, withName]) {
    const publicData = (await getDoc(doc(guest, "sharedSpaces", shareId))).data();
    assert.equal("userId" in publicData, false);
    assert.equal("sourceSpaceId" in publicData, false);
    const owner = await read("sharedSpaceOwners", shareId);
    assert.equal(owner.userId, uid);
    assert.equal(owner.sourceSpaceId, spaceId);
  }
  assert.equal((await read("sharedSpaces", withEmail.shareId)).curatorName, null);
  const migrated = await read("sharedSpaces", withName.shareId);
  assert.equal(migrated.curatorName, "Kim");
  assert.ok(migrated.updatedAt.isEqual(before.updatedAt));

  await refreshSharedSpace(db, { uid, email, shareId: withName.shareId, snapshot: snapshotOf() });
});

test("concurrent migration from two tabs leaves a consistent result", async () => {
  const uid = await agreedUid("owner");
  const { shareId } = await seedLegacy(uid);
  await Promise.all([
    migrateLegacySharedSpaces(asUser(uid), { uid, email: "" }),
    migrateLegacySharedSpaces(asUser(uid), { uid, email: "" }),
  ]);
  assert.equal("userId" in (await read("sharedSpaces", shareId)), false);
  assert.equal((await read("sharedSpaceOwners", shareId)).userId, uid);
});

test("legacy shares stay manageable, including from a cached old client", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const refreshed = await seedLegacy(uid);
  await updateDoc(doc(db, "sharedSpaces", refreshed.shareId), { title: "Old client" });
  await refreshSharedSpace(db, { uid, email: "", shareId: refreshed.shareId, snapshot: snapshotOf() });
  assert.equal("userId" in (await read("sharedSpaces", refreshed.shareId)), false);
  // Old client on a migrated share
  await updateDoc(doc(db, "sharedSpaces", refreshed.shareId), { title: "Old client" });
  await deleteDoc(doc(db, "sharedSpaces", refreshed.shareId));

  const revoked = await seedLegacy(uid);
  await revokeSharedSpace(db, revoked);
  assert.equal(await read("sharedSpaces", revoked.shareId), undefined);
});

test("account deletion removes 30+ current and legacy shares and owner records", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const bystanderUid = await agreedUid("bystander");
  const bystander = await publish(asUser(bystanderUid), bystanderUid);
  const shares = [];
  for (let i = 0; i < 32; i += 1) shares.push(await publish(db, uid));
  for (let i = 0; i < 32; i += 1) shares.push(await seedLegacy(uid));
  // Orphan owner record left by an old client's revoke
  await deleteDoc(doc(db, "sharedSpaces", shares[0].shareId));
  await setDoc(doc(admin, "scraps", `scrap-${uid}`), { userId: uid, url: "https://example.com" });

  await deleteOwnedDocuments(db, uid);

  for (const name of ["scraps", "spaces", "sharedSpaces", "sharedSpaceOwners"]) {
    const left = await getDocs(query(collection(admin, name), where("userId", "==", uid)));
    assert.equal(left.size, 0, name);
  }
  for (const { shareId } of shares) {
    assert.equal(await read("sharedSpaces", shareId), undefined);
  }
  assert.ok(await read("sharedSpaces", bystander.shareId));
  await deleteOwnedDocuments(db, uid);
});

test("a reused shareId grants nothing over the previous owner's data", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const nextUid = await agreedUid("next");
  const next = asUser(nextUid);
  await setDoc(doc(next, "spaces", `space-${nextUid}`), spaceDoc(nextUid));
  const reuse = (shareId) =>
    publishSharedSpace(next, {
      uid: nextUid,
      spaceId: `space-${nextUid}`,
      shareId,
      snapshot: snapshotOf("Next"),
    });

  // An owner record left behind by an old client's revoke still blocks others.
  const orphaned = await publish(db, uid);
  await deleteDoc(doc(db, "sharedSpaces", orphaned.shareId));
  await denied(reuse(orphaned.shareId));

  // Fully revoked: the id is free again, but both sides only control their own documents.
  const revoked = await publish(db, uid);
  await revokeSharedSpace(db, revoked);
  await reuse(revoked.shareId);
  await denied(getDoc(doc(next, "spaces", revoked.spaceId)));
  await denied(updateDoc(doc(db, "sharedSpaces", revoked.shareId), { title: "Back" }));
  await denied(deleteDoc(doc(db, "sharedSpaces", revoked.shareId)));
  await deleteOwnedDocuments(db, uid);
  assert.equal((await read("sharedSpaces", revoked.shareId)).curatorName, "Next");
});

test("account deletion resumes when only one of the two share documents is left", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const ownerOnly = await publish(db, uid);
  await deleteDoc(doc(admin, "sharedSpaces", ownerOnly.shareId));
  const publicOnly = await seedLegacy(uid);
  await deleteOwnedDocuments(db, uid);
  assert.equal(await read("sharedSpaceOwners", ownerOnly.shareId), undefined);
  assert.equal(await read("sharedSpaces", publicOnly.shareId), undefined);
});

test("a single oversized batch exceeds the rules access limit", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  const batch = writeBatch(db);
  for (let i = 0; i < 30; i += 1) {
    const { shareId } = await publish(db, uid);
    batch.delete(doc(db, "sharedSpaces", shareId));
    batch.delete(doc(db, "sharedSpaceOwners", shareId));
  }
  await denied(batch.commit());
});

test("account deletion stops while offline instead of trusting an empty cache", async () => {
  const uid = await agreedUid("owner");
  const db = asUser(uid);
  await publish(db, uid);
  await disableNetwork(db);
  await assert.rejects(deleteOwnedDocuments(db, uid), (error) => error.code === "unavailable");
  const left = await getDocs(query(collection(admin, "spaces"), where("userId", "==", uid)));
  assert.equal(left.size, 1);
});

test("consent is stored only as a complete record with the server time", async () => {
  const consent = { termsVersion: TERMS_VERSION, ageConfirmed: true, termsAgreedAt: serverTimestamp() };
  const uid = newUid("consent");
  const ref = doc(asUser(uid), "users", uid);

  await denied(setDoc(ref, { language: "ko", useAi: false }));
  await denied(setDoc(ref, { termsVersion: TERMS_VERSION }));
  await denied(setDoc(ref, { ...consent, ageConfirmed: false }));
  await denied(setDoc(ref, { ...consent, termsVersion: "latest" }));
  await denied(setDoc(ref, { ...consent, termsVersion: "2026-01-01" }));
  await denied(setDoc(ref, { ...consent, termsAgreedAt: new Date(0) }));
  await setDoc(ref, { language: "ko", ...consent }, { merge: true });

  await updateDoc(ref, { useAi: true });
  await denied(updateDoc(ref, { ageConfirmed: false }));
  await denied(updateDoc(ref, { termsVersion: deleteField() }));
});

test("agreeing keeps an existing user's settings", async () => {
  const uid = newUid("existing");
  await setDoc(doc(admin, "users", uid), { language: "ko", useAi: true, displayName: "Kim" });
  const ref = doc(asUser(uid), "users", uid);
  await denied(updateDoc(ref, { useAi: false }));
  await setDoc(
    ref,
    { termsVersion: TERMS_VERSION, ageConfirmed: true, termsAgreedAt: serverTimestamp() },
    { merge: true }
  );
  const saved = await read("users", uid);
  assert.deepEqual([saved.useAi, saved.displayName], [true, "Kim"]);
});

test("without consent nothing can be created or edited, but everything can be read and deleted", async () => {
  const uid = newUid("declined");
  const db = asUser(uid);
  const scrap = { userId: uid, url: "https://example.com/a", title: "A" };
  const artifact = { userId: uid, spaceId: "s1", presetType: "custom_prompt", title: "T", content: "C" };
  for (const version of [null, "2026-01-01"]) {
    if (version) await setDoc(doc(admin, "users", uid), { termsVersion: version });
    await denied(setDoc(doc(db, "scraps", `${uid}-new`), scrap));
    await denied(setDoc(doc(db, "spaces", `${uid}-new`), spaceDoc(uid)));
    await denied(setDoc(doc(db, "spaceArtifacts", `${uid}-new`), artifact));
    await denied(
      publishSharedSpace(db, { uid, spaceId: "s1", shareId: generateShareId(), snapshot: snapshotOf() })
    );
  }

  // 약관이 바뀌기 전에 만든 데이터
  await setDoc(doc(admin, "scraps", `${uid}-old`), scrap);
  await setDoc(doc(admin, "spaceArtifacts", `${uid}-old`), artifact);
  const { shareId } = await seedLegacy(uid);
  await denied(updateDoc(doc(db, "scraps", `${uid}-old`), { title: "B" }));
  assert.equal((await getDoc(doc(db, "scraps", `${uid}-old`))).data().title, "A");
  await deleteOwnedDocuments(db, uid);
  for (const [name, id] of [["scraps", `${uid}-old`], ["spaceArtifacts", `${uid}-old`], ["sharedSpaces", shareId]]) {
    assert.equal(await read(name, id), undefined, name);
  }
});
