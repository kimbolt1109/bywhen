import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../engine.js");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVAL_SET = JSON.parse(fs.readFileSync(path.join(HERE, "..", "..", "prep", "eval_set.json"), "utf-8"));
const TODAY = "2026-12-15";

test("engine matches every case in prep/eval_set.json", () => {
  let passed = 0;
  for (const c of EVAL_SET) {
    const r = engine.analyzeBill(c.source_line, { today: TODAY, lang: "en" });
    const label = `${c.id} (${c.source_line})`;
    assert.equal(r.amount_krw, c.expected_amount, `${label} amount`);
    assert.equal(r.due_date, c.expected_due, `${label} due`);
    assert.equal(r.window, c.expected_window, `${label} window`);
    assert.equal(r.trusted, c.expected_trusted, `${label} trusted`);
    passed += 1;
  }
  assert.equal(passed, 12);
});

test("amount parser handles 원, ₩ prefix and KRW prefix", () => {
  assert.equal(engine.parseAmount("이번 달 납부금액 123,450원"), 123450);
  assert.equal(engine.parseAmount("납부하실 금액 ₩98,000"), 98000);
  assert.equal(engine.parseAmount("Amount due KRW 7,800"), 7800);
  assert.equal(engine.parseAmount("₩ 1,234,560"), 1234560);
  assert.equal(engine.parseAmount("관리비 납부 안내"), null);
});

test("amountInSource rejects a misread amount", () => {
  assert.equal(engine.amountInSource(123450, "이번 달 납부금액 123,450원"), true);
  assert.equal(engine.amountInSource(124350, "이번 달 납부금액 123,450원"), false);
});

test("date parser ignores percentages and handles year rollover", () => {
  assert.equal(engine.parseDue("이자율 1.5% 적용", "2026-12-15"), null);
  assert.equal(engine.parseDue("12월 26일까지", "2026-12-15"), "2026-12-26");
  assert.equal(engine.parseDue("납부기한 12.26", "2026-12-15"), "2026-12-26");
  assert.equal(engine.parseDue("1월 10일까지 납부", "2026-12-15"), "2027-01-10");
  assert.equal(engine.parseDue("2월 30일까지", "2026-12-15"), null);
});

test("mask hides PII but preserves ISO dates and amounts", () => {
  const masked = engine.mask("납부기한 2026-12-28 연락처 010-1234-5678 계좌 302-1234-5678-91 금액 56,700원");
  assert.ok(masked.includes("2026-12-28"), masked);
  assert.ok(masked.includes("56,700원"), masked);
  assert.ok(!masked.includes("010-1234-5678"), masked);
  assert.ok(!masked.includes("302-1234-5678-91"), masked);
});

test("mask hides Korean service and landline numbers", () => {
  const masked = engine.mask("고객센터 1588-1234 대표전화 02-1234-5678 납부기한 2026-12-28 금액 56,700원");
  assert.ok(!masked.includes("1588-1234"), masked);
  assert.ok(!masked.includes("02-1234-5678"), masked);
  assert.ok(masked.includes("2026-12-28"), masked);
  assert.ok(masked.includes("56,700원"), masked);
});

test("maintenance sample returns trusted result, evidence line and reminder date", () => {
  const text = [
    "SAMPLE — 관리비 납부 안내",
    "이번 달 납부금액 123,450원",
    "납부기한 12월 26일",
    "납부계좌: 302-1234-5678-91",
  ].join("\n");
  const r = engine.analyzeBill(text, { today: "2026-12-18", lang: "en" });
  assert.equal(r.status, "ok");
  assert.equal(r.bill_type, "maintenance");
  assert.equal(r.amount_krw, 123450);
  assert.equal(r.due_date, "2026-12-26");
  assert.equal(r.days_left, 8);
  assert.equal(r.trusted, true);
  assert.equal(r.reminder_date, "2026-12-23");
  assert.match(r.evidence.primary_line, /12월 26일/);
  assert.ok(!r.evidence.amount_line.includes("302-1234-5678-91"));
  assert.match(r.reply, /₩123,450/);
  assert.match(r.reply, /2026-12-26/);
});

test("incomplete bill never guesses and names the missing fields", () => {
  const r = engine.analyzeBill("SAMPLE — 안내문\n고객센터로 문의하세요.", { today: "2026-12-18", lang: "en" });
  assert.equal(r.status, "incomplete");
  assert.equal(r.trusted, false);
  assert.deepEqual(r.missing, ["amount", "due"]);
  assert.equal(r.amount_krw, null);
  assert.equal(r.due_date, null);
  assert.match(r.reply, /will not guess/i);
});

test("date-only bill is incomplete, not trusted", () => {
  const r = engine.analyzeBill("납부기한 12월 26일", { today: "2026-12-15", lang: "en" });
  assert.equal(r.status, "incomplete");
  assert.equal(r.trusted, false);
  assert.deepEqual(r.missing, ["amount"]);
});

test("out-of-window bill is flagged and not trusted", () => {
  const r = engine.analyzeBill("미납금액 12,300원, 납부기한 2027-07-01", { today: "2026-12-18", lang: "en" });
  assert.equal(r.status, "out_of_window");
  assert.equal(r.trusted, false);
  assert.match(r.reply, /outside the normal bill window/i);
});

test("replies exist in English, Chinese and Vietnamese", () => {
  const text = "SAMPLE\n청구금액: ₩56,700\n납부마감일 2026.12.28";
  for (const lang of ["en", "zh", "vi"]) {
    const r = engine.analyzeBill(text, { today: "2026-12-18", lang });
    assert.equal(r.status, "ok", lang);
    assert.ok(r.reply.length > 20, lang);
    assert.match(r.reply, /56,700/, lang);
  }
  const zh = engine.analyzeBill(text, { today: "2026-12-18", lang: "zh" }).reply;
  const vi = engine.analyzeBill(text, { today: "2026-12-18", lang: "vi" }).reply;
  assert.match(zh, /请确认/);
  assert.match(vi, /vui lòng xác nhận/i);
});

test("addDays works across month and year boundaries", () => {
  assert.equal(engine.addDays("2026-12-28", 7), "2027-01-04");
  assert.equal(engine.addDays("2026-12-26", -3), "2026-12-23");
});
