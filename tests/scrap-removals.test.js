import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { deleteApp, initializeApp } from "firebase/app";
import {
  collection,
  deleteDoc,
  disableNetwork,
  doc,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  terminate,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

import { applyRemovedScraps } from "../src/services/scrapRemovals.js";

// 네트워크를 끈 실제 SDK로 "서버 확인 전" 상태를 재현합니다.
let app;
let db;
before(async () => {
  app = initializeApp({ projectId: "demo-scrap-removals", apiKey: "demo" }, "scrap-removals");
  db = getFirestore(app);
  await disableNetwork(db);
});
after(async () => {
  await terminate(db);
  await deleteApp(app);
});

// 오프라인 쓰기의 Promise는 끝나지 않으므로 기다리지 않고, 종료 시 거절만 무시합니다.
const write = (promise) => void promise.catch(() => {});

const removedAfter = async (id, change) => {
  const ref = doc(db, "scraps", id);
  write(setDoc(ref, { userId: id, title: "old", updatedAt: Timestamp.now() }));
  const deltaQuery = query(
    collection(db, "scraps"),
    where("userId", "==", id),
    where("updatedAt", ">=", Timestamp.fromMillis(Date.now() - 10_000)),
    orderBy("updatedAt", "desc")
  );
  let unsubscribe;
  const removedRef = await new Promise((resolve, reject) => {
    unsubscribe = onSnapshot(
      deltaQuery,
      (snapshot) => {
        for (const c of snapshot.docChanges()) {
          if (c.type === "added") write(change(ref));
          if (c.type === "removed") resolve(c.doc.ref);
        }
      },
      reject
    );
  });
  unsubscribe();
  return removedRef;
};

const edit = (ref) => updateDoc(ref, { title: "new", updatedAt: serverTimestamp() });

test("an edit awaiting the server stays in the list with its new content", { timeout: 5000 }, async () => {
  const ref = await removedAfter("edited", edit);
  const items = new Map([["edited", { id: "edited", title: "old" }]]);
  assert.equal(await applyRemovedScraps([ref], () => items), true);
  assert.equal(items.get("edited").title, "new");
  assert.ok(items.get("edited").updatedAt);
});

test("a deleted scrap is removed from the list", { timeout: 5000 }, async () => {
  const ref = await removedAfter("deleted", (r) => deleteDoc(r));
  const items = new Map([["deleted", { id: "deleted" }]]);
  assert.equal(await applyRemovedScraps([ref], () => items), true);
  assert.equal(items.has("deleted"), false);
});

test("a newer entry or a cancelled subscription is not overwritten", { timeout: 5000 }, async () => {
  const ref = await removedAfter("raced", edit);
  const items = new Map([["raced", { id: "raced", title: "old" }]]);
  const pending = applyRemovedScraps([ref], () => items);
  items.set("raced", { id: "raced", title: "newer" });
  assert.equal(await pending, false);
  assert.equal(items.get("raced").title, "newer");

  assert.equal(await applyRemovedScraps([ref], () => items, () => true), false);
  assert.equal(items.get("raced").title, "newer");
});
