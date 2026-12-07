import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { server } from "../app.mjs";

let baseUrl;

before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function triage(text) {
  const response = await fetch(`${baseUrl}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return { status: response.status, body: await response.json() };
}

const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };

for (const label of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`${label} даёт manual_review`, async () => {
    const started = Date.now();
    const { status, body } = await triage(`Когда доставка? ${label}`);
    assert.equal(status, 200);
    assert.deepEqual(body, MANUAL_REVIEW);
    assert.ok(Date.now() - started < 1000, "не ждём модель дольше лимита");
  });
}

test("корректный ответ модели даёт ready", async () => {
  const { status, body } = await triage("Когда доставка?");
  assert.equal(status, 200);
  assert.equal(body.status, "ready");
  assert.equal(body.topic, "delivery");
  assert.ok(body.draft.trim() !== "");
});

test("пустой текст даёт 400 invalid_input", async () => {
  const { status, body } = await triage("   ");
  assert.equal(status, 400);
  assert.deepEqual(body, { status: "invalid_input" });
});
