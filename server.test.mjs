import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = 3456;
const BASE = `http://127.0.0.1:${PORT}`;
let child;

before(async () => {
  child = spawn(process.execPath, ["server.mjs"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });

  for (let i = 0; i < 50; i++) {
    try {
      await fetch(BASE);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error("server did not start");
});

after(() => {
  child?.kill();
});

async function post(body, raw = false) {
  const res = await fetch(`${BASE}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ? body : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

test("empty input -> 400 invalid_input", async () => {
  const r = await post({ text: "   " });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { status: "invalid_input" });
});

test("missing field -> 400 invalid_input", async () => {
  const r = await post({});
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { status: "invalid_input" });
});

test("non-string text -> 400 invalid_input", async () => {
  const r = await post({ text: 123 });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { status: "invalid_input" });
});

test("broken JSON -> 400 invalid_input", async () => {
  const r = await post("{not json", true);
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { status: "invalid_input" });
});

test("valid text -> 200 ready", async () => {
  const r = await post({ text: "Хочу узнать про доставку" });
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "ready");
  assert.equal(r.json.topic, "delivery");
  assert.ok(typeof r.json.draft === "string" && r.json.draft.trim().length > 0);
});

test("[timeout] -> 200 manual_review", async () => {
  const r = await post({ text: "срочно [timeout]" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: "manual_review", topic: null, draft: null });
});

test("[error] -> 200 manual_review", async () => {
  const r = await post({ text: "[error]" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: "manual_review", topic: null, draft: null });
});

test("[bad-json] -> 200 manual_review", async () => {
  const r = await post({ text: "[bad-json]" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: "manual_review", topic: null, draft: null });
});

test("[bad-topic] -> 200 manual_review", async () => {
  const r = await post({ text: "[bad-topic]" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: "manual_review", topic: null, draft: null });
});

test("[empty-draft] -> 200 manual_review", async () => {
  const r = await post({ text: "[empty-draft]" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { status: "manual_review", topic: null, draft: null });
});