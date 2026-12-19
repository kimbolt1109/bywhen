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

test("on-time amount wins over the late amount, and the late fee is reported", () => {
  const text = [
    "SAMPLE 전기요금 고지서",
    "사용기간 2026.11.01~2026.11.30",
    "납기내 금액 48,520원 / 납기후 금액 49,970원",
    "납부기한 2026.12.24",
  ].join("\n");
  const r = engine.analyzeBill(text, { today: "2026-12-18", lang: "en" });
  assert.equal(r.status, "ok");
  assert.equal(r.bill_type, "electricity");
  assert.equal(r.amount_krw, 48520);
  assert.equal(r.due_date, "2026-12-24");
  assert.deepEqual([r.late.amount_krw, r.late.extra_krw], [49970, 1450]);
  assert.match(r.advice.late, /Pay by 2026-12-24/);
  assert.match(r.advice.late, /₩49,970/);
  assert.match(r.advice.late, /₩1,450 more/);
});

test("late amount on its own line does not win, usage period is not the due date", () => {
  const text = [
    "관리비 납부 안내",
    "사용기간 12월 1일 ~ 12월 31일",
    "납부할 금액 210,000원",
    "납기후 연체료 포함 214,200원",
    "납부기한 2027.01.25",
  ].join("\n");
  const r = engine.analyzeBill(text, { today: "2026-12-18", lang: "en" });
  assert.equal(r.amount_krw, 210000);
  assert.equal(r.due_date, "2027-01-25");
  assert.equal(r.late.amount_krw, 214200);
  assert.equal(r.late.extra_krw, 4200);
});

test("arrears included in a total still pick the total", () => {
  const r = engine.analyzeBill("당월 요금 50,000원\n총 청구금액 62,000원 (미납 12,000원 포함)\n납부기한 12월 28일", {
    today: "2026-12-18",
    lang: "en",
  });
  assert.equal(r.amount_krw, 62000);
  assert.equal(r.late, null);
});

test("payment method is detected with the right priority and an ad is ignored", () => {
  const today = "2026-12-18";
  const pay = (t) => engine.analyzeBill(t, { today, lang: "en" }).payment;
  assert.equal(pay("청구금액 56,700원\n납부마감일 2026.12.28\n자동이체 계좌 110-123-456789").method, "auto_debit");
  assert.equal(pay("합계 148,320원\n납부기한 2027년 1월 10일\n가상계좌 302-1234-5678-91").method, "virtual_account");
  assert.equal(pay("납부금액 123,450원\n납부기한 12월 26일\n납부계좌: 302-1234-5678-91").method, "bank_transfer");
  assert.equal(pay("지로 납부 33,000원 12월 30일까지").method, "giro");
  const ad = pay("납부금액 33,000원 12월 30일까지\n지금 자동이체 신청 시 1% 할인");
  assert.ok(ad === null || ad.method !== "auto_debit", JSON.stringify(ad));
  assert.equal(pay("이번 달 납부금액 123,450원 / 납부기한 12월 26일"), null);
});

test("payment hint and glossary exist in all three languages, account numbers stay masked", () => {
  const text = "건강보험료 고지서\n납기내 합계 148,320원\n납부기한 2027년 1월 10일\n가상계좌 302-1234-5678-91 (예금주: 국민건강보험공단)";
  for (const lang of ["en", "zh", "vi"]) {
    const r = engine.analyzeBill(text, { today: "2026-12-18", lang });
    assert.equal(r.payment.method, "virtual_account", lang);
    assert.ok(r.advice.pay.includes("가상계좌"), lang);
    assert.ok(!r.payment.line.includes("302-1234-5678-91"), lang);
    const kos = r.terms.map((t) => t.ko);
    for (const k of ["고지서", "납기내", "합계", "납부기한", "가상계좌", "예금주"]) assert.ok(kos.includes(k), `${lang} ${k}`);
    for (const t of r.terms) assert.ok(t[lang] && t[lang].length > 1, `${lang} ${t.ko}`);
  }
});

test("'late' inside an English word does not mark an amount as late", () => {
  const r = engine.analyzeBill("Calculated total KRW 20,000, due 2026-12-30", { today: "2026-12-18", lang: "en" });
  assert.equal(r.amount_krw, 20000);
  assert.equal(r.late, null);
});

test("addDays works across month and year boundaries", () => {
  assert.equal(engine.addDays("2026-12-28", 7), "2027-01-04");
  assert.equal(engine.addDays("2026-12-26", -3), "2026-12-23");
});

test("OCR clean-up joins letter-spaced Hangul so the parser finds amount, due date and late amount", () => {
  const ocr = [
    "한 국 전 력 전 기 요 금 고 지 서",
    "납 기 내 금 액 48,520원",
    "납 기 후 금 액 49,970원",
    "납 부 기 한 2026.12.24",
  ].join("\n");
  const clean = engine.normalizeOcrText(ocr);
  assert.equal(clean, "한국전력전기요금고지서\n납기내금액 48,520원\n납기후금액 49,970원\n납부기한 2026.12.24");
  const r = engine.analyzeBill(clean, { today: "2026-12-18", lang: "en" });
  assert.equal(r.status, "ok");
  assert.equal(r.amount_krw, 48520);
  assert.equal(r.due_date, "2026-12-24");
  assert.equal(r.late.amount_krw, 49970);
  // Without the clean-up the parser would not find the keywords at all.
  assert.equal(engine.analyzeBill(ocr, { today: "2026-12-18", lang: "en" }).late, null);
});

test("OCR clean-up joins a split bill keyword and a split giro or virtual-account word", () => {
  assert.equal(engine.normalizeOcrText("납부 기 한 12월 26일"), "납부기한 12월 26일");
  assert.equal(engine.normalizeOcrText("합 계 148,320원"), "합계 148,320원");
  assert.equal(engine.normalizeOcrText("지 로 납부 가능"), "지로 납부 가능");
  const r = engine.analyzeBill(engine.normalizeOcrText("합 계 148,320원\n납부 기 한 2027년 1월 10일\n가 상 계 좌 302-1234-5678-91"), {
    today: "2026-12-18",
    lang: "en",
  });
  assert.equal(r.amount_krw, 148320);
  assert.equal(r.due_date, "2027-01-10");
  assert.equal(r.payment.method, "virtual_account");
});

test("OCR clean-up repairs look-alike digits and the thousands separator only next to 원, KRW or ₩", () => {
  assert.equal(engine.normalizeOcrText("청구금액 1O,5OO원"), "청구금액 10,500원");
  assert.equal(engine.normalizeOcrText("합계 48.520원"), "합계 48,520원");
  assert.equal(engine.normalizeOcrText("합계 1.234.567원"), "합계 1,234,567원");
  assert.equal(engine.normalizeOcrText("KRW 1l,500"), "KRW 11,500");
  assert.equal(engine.normalizeOcrText("납부금액 ₩4８,520"), "납부금액 ₩48,520");
  assert.equal(engine.normalizeOcrText("납부금액 １２３，４５０ 원"), "납부금액 123,450 원");
  const r = engine.analyzeBill("납부금액 3O,OOO원\n납부기한 2O26.l2.24", { today: "2026-12-18", lang: "en" });
  assert.equal(r.status, "incomplete");
  const fixed = engine.analyzeBill(engine.normalizeOcrText("납부금액 3O,OOO원\n납부기한 2O26.l2.24"), { today: "2026-12-18", lang: "en" });
  assert.equal(fixed.status, "ok");
  assert.equal(fixed.amount_krw, 30000);
  assert.equal(fixed.due_date, "2026-12-24");
});

test("OCR clean-up repairs look-alike digits inside dates and keeps a valid calendar date", () => {
  assert.equal(engine.normalizeOcrText("납부기한 12월 2l일"), "납부기한 12월 21일");
  assert.equal(engine.normalizeOcrText("납부기한 1O월 1O일"), "납부기한 10월 10일");
  assert.equal(engine.normalizeOcrText("납부기한 2O27/Ol/lO"), "납부기한 2027/01/10");
  // not a real calendar date after the swap: left as read
  assert.equal(engine.normalizeOcrText("납부기한 2O26.l3.24"), "납부기한 2O26.l3.24");
  assert.equal(engine.normalizeOcrText("납부기한 l3월 4O일"), "납부기한 l3월 4O일");
});

test("OCR clean-up leaves anything it cannot justify exactly as read", () => {
  const untouched = [
    "청구금액 4,8520원", // wrong digit grouping: no guessing which comma is wrong
    "합계 l48,520원", // a leading l may be a table border, not a 1
    "합계 |48,520원",
    "₩ l2,000",
    "O원 Il원", // letters only
    "이자율 1.500% 적용 / 고객센터 1588-1234 / 계좌 302-1234-5678-91",
    "문의 02-1234-5678 / 연체 시 가산금 1.500",
    "합 계산 방법 안내", // two words, not the word 합계
    "하지 로그인 필요", // not the word 지로
    "이번 달 납부금액 123,450원 / 납부기한 12월 26일", // clean text stays as it is
    "납부기한 l2월 26일",
  ];
  for (const t of untouched) assert.equal(engine.normalizeOcrText(t), t, t);
});

test("OCR clean-up is idempotent, tolerates non-strings and keeps the 'will not guess' path", () => {
  const messy = "납 기 내 금 액 1O,5OO원\n납 부 기 한 2O26.l2.24";
  const once = engine.normalizeOcrText(messy);
  assert.equal(engine.normalizeOcrText(once), once);
  assert.equal(engine.normalizeOcrText(null), "");
  assert.equal(engine.normalizeOcrText(undefined), "");
  assert.equal(engine.normalizeOcrText(""), "");

  const noNumbers = engine.analyzeBill(engine.normalizeOcrText("납 기 내 금 액\n납 부 기 한"), { today: "2026-12-18", lang: "en" });
  assert.equal(noNumbers.status, "incomplete");
  assert.deepEqual(noNumbers.missing, ["amount", "due"]);
  assert.match(noNumbers.reply, /will not guess/i);

  const noDate = engine.analyzeBill(engine.normalizeOcrText("납 기 내 금 액 48,520원"), { today: "2026-12-18", lang: "en" });
  assert.equal(noDate.status, "incomplete");
  assert.deepEqual(noDate.missing, ["due"]);
});

test("English reply uses 'an' before a vowel sound and 'a' otherwise", () => {
  const today = "2026-12-18";
  const elec = engine.analyzeBill("한국전력 전기요금\n납기내 금액 48,520원\n납부기한 2026.12.24", { today, lang: "en" });
  assert.equal(elec.status, "ok");
  assert.match(elec.reply, /^This looks like an electricity bill\./);
  const phone = engine.analyzeBill("SKT 휴대폰 요금\n이번 달 납부금액 56,700원\n납부기한 2026-12-28", { today, lang: "en" });
  assert.equal(phone.status, "ok");
  assert.match(phone.reply, /^This looks like a /);
  assert.doesNotMatch(phone.reply, /^This looks like an /);
});

test("evidence keeps separate amount and due lines so the UI can show both sources", () => {
  const r = engine.analyzeBill("납기내 금액 48,520원\n납부기한 2026.12.24", { today: "2026-12-18", lang: "en" });
  assert.match(r.evidence.amount_line, /48,520원/);
  assert.match(r.evidence.due_line, /2026\.12\.24/);
  assert.notEqual(r.evidence.amount_line, r.evidence.due_line);
});

test("auto-debit bills say keep the money in the account, not pay by (peer feedback)", () => {
  const today = "2026-12-18";
  const bill = (payLine) =>
    ["SAMPLE 전기요금 고지서", "납기내 금액 48,320원 / 납기후 금액 49,770원", "납부기한 2026.12.26", payLine].join("\n");

  const en = engine.analyzeBill(bill("자동이체 신한은행 110-123-456789"), { today, lang: "en" });
  assert.equal(en.payment.method, "auto_debit");
  assert.equal(en.advice.lateTitle, "Keep the money in your account");
  assert.match(en.advice.late, /^Keep ₩48,320 in your 신한 account by 2026-12-26: this bill is paid by automatic debit\./);
  assert.match(en.advice.late, /₩49,770 \(₩1,450 more\)/);
  assert.doesNotMatch(en.advice.late, /Pay by/);
  assert.doesNotMatch(en.advice.late, /110-123-456789/);

  const zh = engine.analyzeBill(bill("자동이체 신한은행 110-123-456789"), { today, lang: "zh" });
  assert.match(zh.advice.late, /신한/);
  assert.match(zh.advice.late, /₩48,320/);
  const vi = engine.analyzeBill(bill("자동이체 신한은행 110-123-456789"), { today, lang: "vi" });
  assert.match(vi.advice.late, /tài khoản 신한/);

  const noBank = engine.analyzeBill(bill("자동이체 계좌 110-123-456789"), { today, lang: "en" });
  assert.match(noBank.advice.late, /^Keep ₩48,320 in your linked bank account by 2026-12-26/);
  const card = engine.analyzeBill(bill("자동이체 신한카드 1234-****"), { today, lang: "en" });
  assert.doesNotMatch(card.advice.late, /신한 account/);

  const giro = engine.analyzeBill(bill("지로 납부 가능"), { today, lang: "en" });
  assert.equal(giro.advice.lateTitle, undefined);
  assert.match(giro.advice.late, /^Pay by 2026-12-26/);
});
