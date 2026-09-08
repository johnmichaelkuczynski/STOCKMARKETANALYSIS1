import assert from "node:assert/strict";
import { test } from "node:test";
import { assessmentRequest, assessmentErrorMessage } from "./assessment-request";

test("returns successful data", async () => {
  assert.deepEqual(await assessmentRequest(async () => [1, 2], 100), [1, 2]);
});

test("bounds a stalled operation and aborts its request", async () => {
  let signal: AbortSignal | undefined;
  await assert.rejects(assessmentRequest((requestSignal) => {
    signal = requestSignal;
    return new Promise(() => {});
  }, 10), /took too long/);
  assert.equal(signal?.aborted, true);
});

test("preserves server errors for login and subscription handling", async () => {
  const failure = { status: 401 };
  await assert.rejects(assessmentRequest(async () => { throw failure; }, 100), (error) => error === failure);
  assert.match(assessmentErrorMessage(failure), /sign in/);
  assert.match(assessmentErrorMessage({ status: 402 }), /subscription/);
});

test("cancelling a query aborts the operation", async () => {
  const controller = new AbortController();
  const reason = new Error("Navigation cancelled request");
  const request = assessmentRequest(() => new Promise(() => {}), 100, controller.signal);
  controller.abort(reason);
  await assert.rejects(request, (error) => error === reason);
});

test("does not start a request if its parent was already cancelled", async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(assessmentRequest(async () => { called = true; }, 100, controller.signal));
  assert.equal(called, false);
});