import test from "node:test";
import assert from "node:assert/strict";
import { createE2EEOperationQueue } from "../e2ee-operation-queue.mjs";

test("serializes operations in submission order", async () => {
  const queue = createE2EEOperationQueue();
  const events = [];
  let releaseFirst;
  const firstGate = new Promise((resolve) => { releaseFirst = resolve; });

  const first = queue.run(async () => {
    events.push("first:start");
    await firstGate;
    events.push("first:end");
    return "one";
  });
  const second = queue.run(() => {
    events.push("second");
    return "two";
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, ["first:start"]);
  releaseFirst();
  assert.deepEqual(await Promise.all([first, second]), ["one", "two"]);
  assert.deepEqual(events, ["first:start", "first:end", "second"]);
  assert.equal(queue.pending, 0);
});

test("continues processing after an operation rejects", async () => {
  const queue = createE2EEOperationQueue();
  const failure = new Error("expected failure");
  const rejected = queue.run(() => { throw failure; });
  await assert.rejects(rejected, (error) => error === failure);

  assert.equal(await queue.run(() => "recovered"), "recovered");
  assert.equal(queue.pending, 0);
});
