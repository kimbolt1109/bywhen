import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../server.mjs";

async function withServer(fn) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("GET /api/health returns ok and says text is not stored", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.service, "bywhen-local-prototype");
    assert.equal(body.stores_bill_text, false);
  });
});

test("POST /api/parse parses a bill and rejects empty text", async () => {
  await withServer(async (base) => {
    const ok = await fetch(`${base}/api/parse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: "SAMPLE\n이번 달 납부금액 123,450원\n납부기한 12월 26일",
        today: "2026-12-18",
        lang: "en",
      }),
    });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.status, "ok");
    assert.equal(body.amount_krw, 123450);
    assert.equal(body.due_date, "2026-12-26");
    assert.equal(body.trusted, true);
    assert.equal(body.reminder_date, "2026-12-23");

    const bad = await fetch(`${base}/api/parse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "   " }),
    });
    assert.equal(bad.status, 400);

    const turns = await fetch(`${base}/api/turns`);
    const turnsBody = await turns.json();
    assert.equal(turnsBody.turns, 1);
    assert.equal(turnsBody.stores_bill_text, false);
  });
});

test("POST /api/parse returns a Vietnamese reply when lang=vi", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/parse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: "SAMPLE\n이번 달 납부금액 123,450원\n납부기한 12월 26일",
        today: "2026-12-18",
        lang: "vi",
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.match(body.reply, /Đây có vẻ là/);
    assert.match(body.reply, /123,450/);
    assert.match(body.reply, /8 ngày/);
  });
});

test("GET / serves the page and blocks path traversal", async () => {
  await withServer(async (base) => {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /ByWhen/);
    assert.equal(page.headers.get("x-content-type-options"), "nosniff");
    assert.equal(page.headers.get("referrer-policy"), "no-referrer");
    assert.equal(page.headers.get("x-frame-options"), "DENY");

    const engine = await fetch(`${base}/engine.js`);
    assert.equal(engine.status, 200);
    assert.match(await engine.text(), /ByWhenEngine/);

    const traversal = await fetch(`${base}/..%2Fserver.mjs`);
    assert.equal(traversal.status, 404);

    const missing = await fetch(`${base}/does-not-exist.txt`);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("x-content-type-options"), "nosniff");
  });
});

test("invalid JSON returns 400, oversized body returns 413, wrong method returns 405", async () => {
  await withServer(async (base) => {
    const invalid = await fetch(`${base}/api/parse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    assert.equal(invalid.status, 400);
    const invalidBody = await invalid.json();
    assert.match(invalidBody.error, /invalid JSON/);

    const big = "x".repeat(70 * 1024);
    const oversized = await fetch(`${base}/api/parse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: big }),
    });
    assert.equal(oversized.status, 413);
    const oversizedBody = await oversized.json();
    assert.match(oversizedBody.error, /body too large/);

    const wrongMethod = await fetch(`${base}/api/parse`, { method: "GET" });
    assert.equal(wrongMethod.status, 405);

    const postRoot = await fetch(`${base}/`, { method: "POST", body: "x" });
    assert.equal(postRoot.status, 405);
  });
});
