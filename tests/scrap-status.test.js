import test from "node:test";
import assert from "node:assert/strict";

import { getScrapStatusFlags } from "../src/utils/scrapStatus.js";

test("legacy scrap without status defaults to ready and sets isReady", () => {
  const flags = getScrapStatusFlags({ id: "legacy-1", title: "Legacy Scrap" });
  assert.deepEqual(flags, {
    status: "ready",
    isReady: true,
    isPending: false,
    isProcessing: false,
    isFailed: false,
    isStalePending: false,
  });
});

test("explicit ready status sets isReady true", () => {
  const flags = getScrapStatusFlags({ id: "ready-1", status: "ready" });
  assert.equal(flags.status, "ready");
  assert.equal(flags.isReady, true);
  assert.equal(flags.isPending, false);
  assert.equal(flags.isProcessing, false);
  assert.equal(flags.isFailed, false);
  assert.equal(flags.isStalePending, false);
});

test("pending and processing statuses set isReady false and track stale threshold", () => {
  const baseMs = 1_700_000_000_000;
  const freshPending = getScrapStatusFlags(
    { status: "pending", createdAt: baseMs },
    baseMs + 60_000
  );
  assert.equal(freshPending.isReady, false);
  assert.equal(freshPending.isPending, true);
  assert.equal(freshPending.isProcessing, true);
  assert.equal(freshPending.isStalePending, false);

  const staleProcessing = getScrapStatusFlags(
    { status: "processing", updatedAt: baseMs },
    baseMs + 2 * 60 * 1000 + 1
  );
  assert.equal(staleProcessing.isReady, false);
  assert.equal(staleProcessing.isPending, false);
  assert.equal(staleProcessing.isProcessing, true);
  assert.equal(staleProcessing.isStalePending, true);
});

test("failed status sets isReady false and isFailed true", () => {
  const flags = getScrapStatusFlags({ id: "fail-1", status: "failed" });
  assert.equal(flags.status, "failed");
  assert.equal(flags.isReady, false);
  assert.equal(flags.isPending, false);
  assert.equal(flags.isProcessing, false);
  assert.equal(flags.isFailed, true);
  assert.equal(flags.isStalePending, false);
});

test("null or undefined scrap falls back safely to ready", () => {
  for (const input of [null, undefined]) {
    const flags = getScrapStatusFlags(input);
    assert.deepEqual(flags, {
      status: "ready",
      isReady: true,
      isPending: false,
      isProcessing: false,
      isFailed: false,
      isStalePending: false,
    });
  }
});
