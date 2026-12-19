/* ByWhen deterministic bill parser (local prototype, no network, no model).
 * Shared by the browser page and Node tests. UMD: module.exports in Node,
 * window.ByWhenEngine in the browser.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ByWhenEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const AMOUNT_SUFFIX_RE = /(?:₩\s*)?(\d{1,3}(?:,\d{3})+|\d+)\s*(?:원|KRW)/gi;
  const AMOUNT_PREFIX_RE = /(?:KRW|₩)\s*(\d{1,3}(?:,\d{3})+|\d+)/gi;
  const DATE_FULL_RE = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/;
  const DATE_MD_KO_RE = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/;
  const DATE_SLASH_RE = /(?<![\d.])(\d{1,2})\/(\d{1,2})(?!\d|\.|%)/;
  const DATE_DOT_RE = /(?<![\d.])(\d{1,2})\.(\d{1,2})(?!\d|\.|%)/;
  const DUE_KEYWORD_RE = /납부\s*기한|납기일|납부\s*마감|마감일|납부일|까지|amount\s*due|due\s*date|due\b/i;
  const RRN_RE = /\b\d{6}-?[1-8]\d{6}\b/g;
  const PHONE_RE = /\b01[016789]-?\d{3,4}-?\d{4}\b/g;
  const LANDLINE_RE = /\b0\d{1,2}-\d{3,4}-\d{4}\b/g;
  const SERVICE_PHONE_RE = /\b1[5-9]\d{2}-\d{4}\b/g;
  const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/g;
  const ACCOUNT_RE = /\b\d{2,6}(?:-\d{2,8}){2,4}\b/g;
  const ISO_DATE_RE = /^20\d{2}-\d{1,2}-\d{1,2}$/;

  // Words just before an amount that mark it as the amount to pay on time.
  const ON_TIME_RE = /납기\s*내|납부할\s*금액|납부\s*하실\s*금액|납부\s*금액|청구\s*금액|합\s*계|총\s*(?:청구|납부)?\s*금액|당월\s*(?:요금|청구|부과)|이번\s*달|결제\s*(?:할\s*)?금액|amount\s*due|total/i;
  // Amount after the due date (late amount) or a late fee.
  const LATE_RE = /납기\s*후|연체|가산금|after\s*due|\blate\b/i;
  // Amounts that are parts, history or discounts rather than the bill total.
  const AMOUNT_NOISE_RE = /전월|지난\s*달|미납|할인|사용량|부가세|공급가|기본료|단가|포인트|적립|-\s*$/;
  // Lines whose date is not the payment deadline.
  const NOT_DUE_RE = /사용\s*기간|이용\s*기간|청구\s*기간|검침|발행\s*일|작성\s*일|고지\s*일|~|∼|부터/;
  const ON_TIME_DUE_RE = /납기\s*내/;
  const LATE_DUE_RE = /납기\s*후|연체/;

  const PAY_METHODS = [
    { id: "auto_debit", re: /자동\s*(?:이체|납부)/, skip: /신청|할인|혜택|권유/ },
    { id: "virtual_account", re: /가상\s*계좌/ },
    { id: "bank_transfer", re: /납부\s*계좌|입금\s*계좌|계좌\s*이체/ },
    { id: "giro", re: /지로/ },
    { id: "card", re: /카드\s*(?:납부|결제)|신용\s*카드/ },
  ];

  const PAY_HINTS = {
    auto_debit: {
      en: "Paid automatically (자동이체): the money is taken from your linked bank account. Keep enough balance there before the due date.",
      zh: "自动扣款（자동이체）：费用会从绑定的银行账户自动扣除。请在到期日前确保账户余额充足。",
      vi: "Tự động trừ tiền (자동이체): tiền được trừ từ tài khoản ngân hàng đã liên kết. Hãy để đủ số dư trước ngày đến hạn.",
    },
    virtual_account: {
      en: "Pay by bank transfer to the virtual account (가상계좌) printed on the bill. It is an account made just for this bill.",
      zh: "请向账单上印的虚拟账户（가상계좌）转账。这是专为这张账单开设的账户。",
      vi: "Chuyển khoản vào tài khoản ảo (가상계좌) in trên hóa đơn. Đây là tài khoản dành riêng cho hóa đơn này.",
    },
    bank_transfer: {
      en: "Pay by bank transfer to the account printed on the bill. Check the account holder name (예금주) before you send.",
      zh: "请向账单上印的账户转账。汇款前请核对户名（예금주）。",
      vi: "Chuyển khoản vào tài khoản in trên hóa đơn. Kiểm tra tên chủ tài khoản (예금주) trước khi chuyển.",
    },
    giro: {
      en: "This is a giro bill (지로): pay it at a bank, at an ATM, or online with the giro number printed on the slip.",
      zh: "这是 Giro 缴费单（지로）：可在银行、ATM 或网上用单据上的 Giro 号码缴费。",
      vi: "Đây là hóa đơn giro (지로): thanh toán tại ngân hàng, ATM hoặc trực tuyến bằng mã giro in trên phiếu.",
    },
    card: {
      en: "The bill mentions card payment (카드).",
      zh: "账单上提到可以刷卡付款（카드）。",
      vi: "Hóa đơn có nhắc đến thanh toán bằng thẻ (카드).",
    },
  };

  const TERMS = [
    { ko: "납부기한", re: /납부\s*기한/, en: "payment deadline", zh: "缴费期限", vi: "hạn nộp tiền" },
    { ko: "납기내", re: /납기\s*내/, en: "amount if paid on time", zh: "按期缴纳的金额", vi: "số tiền nếu trả đúng hạn" },
    { ko: "납기후", re: /납기\s*후/, en: "amount if paid late (includes a late fee)", zh: "逾期缴纳的金额（含滞纳金）", vi: "số tiền nếu trả trễ (gồm phí trễ hạn)" },
    { ko: "청구금액", re: /청구\s*금액/, en: "amount billed", zh: "账单金额", vi: "số tiền được tính" },
    { ko: "납부금액", re: /납부\s*금액/, en: "amount to pay", zh: "应缴金额", vi: "số tiền cần nộp" },
    { ko: "합계", re: /합\s*계/, en: "total", zh: "合计", vi: "tổng cộng" },
    { ko: "자동이체", re: /자동\s*이체/, en: "automatic bank debit", zh: "自动扣款", vi: "tự động trừ tiền tài khoản" },
    { ko: "가상계좌", re: /가상\s*계좌/, en: "virtual account made just for this bill", zh: "此账单专用的虚拟账户", vi: "tài khoản ảo dành riêng cho hóa đơn này" },
    { ko: "예금주", re: /예금주/, en: "account holder name", zh: "账户户名", vi: "tên chủ tài khoản" },
    { ko: "연체료", re: /연체\s*료|가산금/, en: "late fee", zh: "滞纳金", vi: "phí trễ hạn" },
    { ko: "미납", re: /미납/, en: "unpaid amount from before", zh: "以前未缴的金额", vi: "số tiền chưa nộp từ trước" },
    { ko: "관리비", re: /관리비/, en: "apartment maintenance fee", zh: "物业管理费", vi: "phí quản lý chung cư" },
    { ko: "사용기간", re: /사용\s*기간/, en: "usage period (not the due date)", zh: "使用期间（不是缴费期限）", vi: "kỳ sử dụng (không phải hạn nộp)" },
    { ko: "지로", re: /지로/, en: "giro bill-payment slip", zh: "Giro 缴费单", vi: "phiếu thanh toán giro" },
    { ko: "고지서", re: /고지서/, en: "bill / payment notice", zh: "缴费通知单", vi: "giấy báo thanh toán" },
  ];

  const BILL_TYPES = [
    { id: "maintenance", re: /관리비|아파트|입주민|관리사무소/, en: "apartment maintenance bill", zh: "公寓管理费账单", vi: "hóa đơn phí quản lý chung cư" },
    { id: "electricity", re: /전기\s*요금|한국전력|전력량/, en: "electricity bill", zh: "电费账单", vi: "hóa đơn tiền điện" },
    { id: "water", re: /수도\s*요금|상수도|수도세/, en: "water bill", zh: "水费账单", vi: "hóa đơn tiền nước" },
    { id: "phone", re: /휴대폰|통신요금|이동통신|요금\s*청구서|핸드폰/, en: "phone bill", zh: "手机话费账单", vi: "hóa đơn điện thoại" },
    { id: "health_insurance", re: /건강보험|보험료|국민건강/, en: "health insurance bill", zh: "健康保险费账单", vi: "hóa đơn bảo hiểm y tế" },
    { id: "tax", re: /지방세|재산세|자동차세|세금\s*납부|국세/, en: "tax bill", zh: "税费账单", vi: "hóa đơn thuế" },
  ];

  const DAY_MS = 86400000;

  function isoToUtc(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return NaN;
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const d = new Date(t);
    if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) {
      return NaN;
    }
    return t;
  }

  function makeIso(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
    return d.toISOString().slice(0, 10);
  }

  function daysBetween(fromIso, toIso) {
    const a = isoToUtc(fromIso);
    const b = isoToUtc(toIso);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / DAY_MS);
  }

  function addDays(iso, days) {
    const t = isoToUtc(iso);
    if (!Number.isFinite(t)) return null;
    return new Date(t + days * DAY_MS).toISOString().slice(0, 10);
  }

  function todayIso(now) {
    const d = now ? new Date(now) : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function parseAmount(text) {
    if (typeof text !== "string") return null;
    let best = null;
    let m;
    AMOUNT_SUFFIX_RE.lastIndex = 0;
    while ((m = AMOUNT_SUFFIX_RE.exec(text)) !== null) {
      const v = parseInt(m[1].replace(/,/g, ""), 10);
      if (best === null || v > best) best = v;
    }
    AMOUNT_PREFIX_RE.lastIndex = 0;
    while ((m = AMOUNT_PREFIX_RE.exec(text)) !== null) {
      const v = parseInt(m[1].replace(/,/g, ""), 10);
      if (best === null || v > best) best = v;
    }
    return best;
  }

  function amountInSource(amount, sourceLine) {
    return Number.isInteger(amount) && parseAmount(sourceLine) === amount;
  }

  function parseDue(text, today) {
    if (typeof text !== "string") return null;
    const base = today || todayIso();
    const baseUtc = isoToUtc(base);
    if (!Number.isFinite(baseUtc)) return null;

    const full = DATE_FULL_RE.exec(text);
    if (full) return makeIso(Number(full[1]), Number(full[2]), Number(full[3]));

    const patterns = [DATE_MD_KO_RE, DATE_SLASH_RE, DATE_DOT_RE];
    for (const re of patterns) {
      const m = re.exec(text);
      if (!m) continue;
      const month = Number(m[1]);
      const day = Number(m[2]);
      let iso = makeIso(baseUtc ? new Date(baseUtc).getUTCFullYear() : 0, month, day);
      if (!iso) return null;
      const delta = daysBetween(base, iso);
      if (delta !== null && delta < -30) {
        iso = makeIso(new Date(baseUtc).getUTCFullYear() + 1, month, day);
      }
      return iso;
    }
    return null;
  }

  function dueInWindow(dueIso, today) {
    if (!dueIso) return false;
    const delta = daysBetween(today || todayIso(), dueIso);
    return delta !== null && delta >= -30 && delta <= 180;
  }

  function mask(text) {
    if (typeof text !== "string") return "";
    let out = text.replace(RRN_RE, "######-#######");
    out = out.replace(PHONE_RE, "010-****-****");
    out = out.replace(LANDLINE_RE, "***-****-****");
    out = out.replace(SERVICE_PHONE_RE, "****-****");
    out = out.replace(EMAIL_RE, "***@***");
    out = out.replace(ACCOUNT_RE, function (match) {
      if (ISO_DATE_RE.test(match)) return match;
      return "****-" + match.replace(/\D/g, "").slice(-4);
    });
    return out;
  }

  function detectBillType(text) {
    for (const t of BILL_TYPES) {
      if (t.re.test(text)) return t;
    }
    return { id: "bill", re: null, en: "bill", zh: "账单", vi: "hóa đơn" };
  }

  // Every amount in a line, with the text just before it (back to the previous amount).
  function amountCandidates(line) {
    const found = [];
    for (const re of [AMOUNT_SUFFIX_RE, AMOUNT_PREFIX_RE]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        found.push({ value: parseInt(m[1].replace(/,/g, ""), 10), start: m.index, end: m.index + m[0].length });
      }
    }
    found.sort(function (a, b) { return a.start - b.start || b.end - a.end; });
    const out = [];
    for (const c of found) {
      const prev = out[out.length - 1];
      if (prev && c.start < prev.end && c.value === prev.value) continue;
      out.push(c);
    }
    let prevEnd = 0;
    for (const c of out) {
      c.context = line.slice(Math.max(prevEnd, c.start - 24), c.start);
      prevEnd = Math.max(prevEnd, c.end);
    }
    return out;
  }

  function scoreAmount(c, line) {
    const late = LATE_RE.test(c.context);
    const onTime = ON_TIME_RE.test(c.context);
    let score = 0;
    if (late) score -= 6;
    if (onTime) score += 3;
    if (AMOUNT_NOISE_RE.test(c.context)) score -= 3;
    if (!late && !onTime && ON_TIME_RE.test(line) && !LATE_RE.test(line)) score += 1;
    return { score: score, late: late };
  }

  // The amount to pay on time; the largest late amount is kept separately.
  function pickAmount(lines) {
    let best = null;
    let late = null;
    for (const l of lines) {
      for (const c of amountCandidates(l)) {
        const s = scoreAmount(c, l);
        if (s.late && (late === null || c.value > late.value)) late = { value: c.value, line: l };
        const better =
          best === null || s.score > best.score || (s.score === best.score && c.value > best.value);
        if (better) best = { value: c.value, line: l, score: s.score, late: s.late };
      }
    }
    if (best === null) return null;
    return { value: best.value, line: best.line, late: late && !best.late && late.value > best.value ? late : null };
  }

  function pickDue(lines, today) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      const due = parseDue(l, today);
      if (!due) continue;
      let score = 0;
      if (DUE_KEYWORD_RE.test(l)) score += 2;
      if (dueInWindow(due, today)) score += 1;
      if (LATE_DUE_RE.test(l) && !ON_TIME_DUE_RE.test(l)) score -= 4;
      if (NOT_DUE_RE.test(l)) score -= 3;
      // deterministic tie-break: earlier line wins
      if (best === null || score > bestScore) {
        best = { value: due, line: l };
        bestScore = score;
      }
    }
    return best;
  }

  function detectPayment(lines) {
    for (const m of PAY_METHODS) {
      for (const l of lines) {
        if (m.re.test(l) && !(m.skip && m.skip.test(l))) return { method: m.id, line: escapeQuote(l) };
      }
    }
    return null;
  }

  function findTerms(text) {
    const hits = [];
    for (const t of TERMS) {
      const m = t.re.exec(text);
      if (m) hits.push({ at: m.index, term: { ko: t.ko, en: t.en, zh: t.zh, vi: t.vi } });
    }
    hits.sort(function (a, b) { return a.at - b.at; });
    return hits.slice(0, 8).map(function (h) { return h.term; });
  }

  // Short, actionable advice lines in the reply language: late-fee warning and how to pay.
  function buildAdvice(result, lang) {
    const L = lang === "zh" || lang === "vi" ? lang : "en";
    const advice = { late: "", pay: "" };
    if (result.late && result.due_date && result.payment && result.payment.method === "auto_debit") {
      // Peer feedback (@mukesh, v4): an auto-debited bill is not "paid by" the user; the money just has to be there.
      const amt = fmtWon(result.amount_krw);
      const late = fmtWon(result.late.amount_krw);
      const extra = fmtWon(result.late.extra_krw);
      const due = result.due_date;
      const bank = bankOf(result.payment.line);
      advice.lateTitle = { en: "Keep the money in your account", zh: "请确保账户余额充足", vi: "Giữ đủ tiền trong tài khoản" }[L];
      advice.late = {
        en: `Keep ${amt} in your ${bank ? bank + " " : "linked bank "}account by ${due}: this bill is paid by automatic debit. If the debit fails, after the deadline the bill becomes ${late} (${extra} more).`,
        zh: `请在 ${due} 前确保${bank ? bank + " " : "绑定的银行"}账户里至少有 ${amt}：这张账单会自动扣款。如果扣款失败，逾期后金额将变为 ${late}（多 ${extra}）。`,
        vi: `Hãy để ít nhất ${amt} trong tài khoản ${bank || "ngân hàng đã liên kết"} trước ${due}: hóa đơn này được tự động trừ tiền. Nếu trừ tiền không thành công, sau hạn hóa đơn sẽ thành ${late} (thêm ${extra}).`,
      }[L];
    } else if (result.late && result.due_date) {
      const late = fmtWon(result.late.amount_krw);
      const extra = fmtWon(result.late.extra_krw);
      const due = result.due_date;
      advice.late = {
        en: `Pay by ${due} to avoid the late amount: after the deadline the bill becomes ${late} (${extra} more).`,
        zh: `请在 ${due} 前付款：逾期后金额将变为 ${late}（多 ${extra}）。`,
        vi: `Hãy trả trước ${due}: sau hạn, hóa đơn sẽ thành ${late} (thêm ${extra}).`,
      }[L];
    }
    if (result.payment && PAY_HINTS[result.payment.method]) {
      advice.pay = PAY_HINTS[result.payment.method][L];
    }
    return advice;
  }

  function fmtWon(n) {
    return "₩" + Number(n).toLocaleString("en-US");
  }

  // Bank names as Korean bills print them, matched only on the auto-debit line (국민건강보험 is not a bank).
  const BANKS = [
    { name: "신한", re: /신한(?!\s*카드)/ },
    { name: "KB국민", re: /KB\s*국민|국민\s*은행/ },
    { name: "우리", re: /우리\s*은행/ },
    { name: "하나", re: /하나\s*은행/ },
    { name: "NH농협", re: /농협|NH\s*(?:농협|은행)/ },
    { name: "IBK기업", re: /기업\s*은행|IBK/ },
    { name: "카카오뱅크", re: /카카오\s*뱅크/ },
    { name: "토스뱅크", re: /토스\s*뱅크/ },
    { name: "케이뱅크", re: /케이\s*뱅크/ },
    { name: "우체국", re: /우체국/ },
    { name: "SC제일", re: /SC\s*제일|제일\s*은행/ },
    { name: "새마을금고", re: /새마을\s*금고/ },
    { name: "신협", re: /신협/ },
    { name: "수협", re: /수협/ },
  ];

  function bankOf(line) {
    for (const b of BANKS) if (b.re.test(String(line || ""))) return b.name;
    return null;
  }

  function escapeQuote(line) {
    return mask(line).replace(/\s+/g, " ").trim();
  }

  function enArticle(word) {
    return /^[aeiou]/i.test(String(word || "")) ? "an" : "a";
  }

  function daysPhrase(days, lang) {
    if (days === null) return "";
    if (lang === "zh") {
      if (days === 0) return "（今天到期）";
      if (days > 0) return `（还有 ${days} 天）`;
      return `（已逾期 ${-days} 天）`;
    }
    if (lang === "vi") {
      if (days === 0) return " (đến hạn hôm nay)";
      if (days > 0) return ` (còn ${days} ngày)`;
      return ` (quá hạn ${-days} ngày)`;
    }
    if (days === 0) return " (due today)";
    if (days > 0) return ` (${days} day${days === 1 ? "" : "s"} left)`;
    return ` (${-days} day${days === 1 ? "" : "s"} overdue)`;
  }

  function buildReply(result, lang) {
    const L = lang === "zh" || lang === "vi" ? lang : "en";
    const type = result.bill_label[L] || result.bill_label.en;
    if (result.status === "incomplete") {
      const missing = result.missing;
      const parts = [];
      if (missing.includes("amount")) parts.push({ en: "the amount", zh: "金额", vi: "số tiền" }[L]);
      if (missing.includes("due")) parts.push({ en: "the due date", zh: "到期日", vi: "ngày đến hạn" }[L]);
      const joined = parts.join(L === "en" ? " or " : L === "zh" ? "或" : " hoặc ");
      if (L === "zh") return `我在这段文字里找不到${joined}。我不会猜测——请粘贴更完整的账单内容或发送完整账单照片。`;
      if (L === "vi") return `Tôi không thấy ${joined} trong văn bản này. Tôi sẽ không đoán — hãy gửi phần đầy đủ hơn của hóa đơn hoặc ảnh chụp toàn bộ hóa đơn.`;
      return `I could not find ${joined} in this text. I will not guess — paste more of the bill or send a clear photo of the full bill.`;
    }

    const amt = fmtWon(result.amount_krw);
    const quote = result.evidence.primary_line || "";
    if (result.status === "out_of_window") {
      if (L === "zh") return `这看起来是${type}：金额 ${amt}，日期 ${result.due_date}。这个日期不在正常账单窗口内，请先核对账单再付款。我读到：“${quote}”`;
      if (L === "vi") return `Đây có vẻ là ${type}: số tiền ${amt}, ngày ${result.due_date}. Ngày này nằm ngoài cửa sổ hóa đơn thông thường — hãy kiểm tra lại hóa đơn trước khi thanh toán. Tôi đọc được: "${quote}"`;
      return `This looks like ${enArticle(type)} ${type}: amount ${amt}, date ${result.due_date}. That date is outside the normal bill window — check the bill before paying. I read: "${quote}"`;
    }

    const days = daysPhrase(result.days_left, L);
    if (L === "zh") return `这看起来是${type}。金额：${amt}。到期日：${result.due_date}${days}。我从账单中读到：“${quote}”——请确认无误后再付款。`;
    if (L === "vi") return `Đây có vẻ là ${type}. Số tiền: ${amt}. Hạn: ${result.due_date}${days}. Tôi đọc được: "${quote}" — vui lòng xác nhận trước khi thanh toán.`;
    return `This looks like ${enArticle(type)} ${type}. Amount: ${amt}. Due: ${result.due_date}${days}. I read: "${quote}" — please confirm before paying.`;
  }

  // ---- OCR clean-up -------------------------------------------------------
  // Tesseract reads Korean bills well but leaves two kinds of noise that stop the parser:
  // spaces between Hangul syllables and look-alike letters inside numbers. Every rule below
  // only fires on a shape it can justify; anything else is left exactly as read, because a
  // wrong number is worse than no number.

  // Bill words OCR likes to split ("납 부 기 한"). Joined only when this exact syllable
  // sequence appears with a gap and is not part of a longer Hangul word.
  const OCR_KEYWORDS = [
    "납기내", "납기후", "납기일", "납부기한", "납부마감", "마감일", "납부일", "납부금액", "청구금액",
    "합계", "가상계좌", "자동이체", "입금계좌", "납부계좌", "연체료", "가산금", "예금주", "사용기간",
    "관리비", "고지서", "지로",
  ];
  const OCR_KEYWORD_RES = OCR_KEYWORDS.map(function (word) {
    return new RegExp("(?<![가-힣])" + Array.from(word).join("[ \\t]?") + "(?![가-힣])", "g");
  });
  // Three or more single syllables in a row ("납 기 내") is letter-spaced text, not Korean words.
  const OCR_SPACED_RUN_RE = /(?<![가-힣])[가-힣](?:[ \t][가-힣]){2,}(?![가-힣])/g;
  // An amount (digit first, so a stray border mark before it is never turned into a 1) that sits
  // right next to 원, KRW or ₩.
  const OCR_AMOUNT_RE = /((?:₩|KRW)[ \t]*)?(?<![0-9A-Za-z.,])([0-9](?:[0-9OoIl,.]*[0-9OoIl])?)(?![0-9A-Za-z])([ \t]*(?:원|KRW))?/g;
  const OCR_DATE_NUM_RE = /(?<![0-9A-Za-z.])([0-9][0-9OoIl]{3})([.\-/])([0-9OoIl]{1,2})\2([0-9OoIl]{1,2})(?![0-9A-Za-z])/g;
  const OCR_DATE_KO_RE = /(?<![0-9A-Za-z])([0-9][0-9OoIl]?)([ \t]*월[ \t]*)([0-9OoIl]{1,2})([ \t]*일)/g;

  function ocrDigits(s) {
    return s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1");
  }

  function fixOcrAmount(match, prefix, token, suffix) {
    if (!prefix && !suffix) return match;
    let amount = ocrDigits(token);
    if (/^\d{1,3}(?:\.\d{3})+$/.test(amount)) amount = amount.replace(/\./g, ",");
    if (!/^(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*|0)$/.test(amount)) return match;
    return (prefix || "") + amount + (suffix || "");
  }

  function fixOcrDateNumeric(match, year, sep, month, day) {
    if (!/[OoIl]/.test(match)) return match;
    const y = ocrDigits(year);
    const m = ocrDigits(month);
    const d = ocrDigits(day);
    if (!/^20\d\d$/.test(y) || !makeIso(Number(y), Number(m), Number(d))) return match;
    return y + sep + m + sep + d;
  }

  function fixOcrDateKorean(match, month, mid, day, tail) {
    if (!/[OoIl]/.test(match)) return match;
    const m = ocrDigits(month);
    const d = ocrDigits(day);
    if (!makeIso(2000, Number(m), Number(d))) return match;
    return m + mid + d + tail;
  }

  function normalizeOcrText(text) {
    if (typeof text !== "string") return "";
    let out = text
      .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
      .replace(/\r\n?/g, "\n")
      .replace(/[\u00a0\u3000]/g, " ")
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); })
      .replace(/，/g, ",")
      .replace(/．/g, ".")
      .replace(/￦/g, "₩")
      .replace(/[ \t]+/g, " ")
      .replace(/ +\n/g, "\n");
    out = out.replace(OCR_SPACED_RUN_RE, function (run) { return run.replace(/[ \t]/g, ""); });
    for (const re of OCR_KEYWORD_RES) {
      out = out.replace(re, function (hit) { return hit.replace(/[ \t]/g, ""); });
    }
    out = out.replace(OCR_AMOUNT_RE, fixOcrAmount);
    out = out.replace(OCR_DATE_NUM_RE, fixOcrDateNumeric);
    out = out.replace(OCR_DATE_KO_RE, fixOcrDateKorean);
    return out.trim();
  }

  function analyzeBill(text, options) {
    const opts = options || {};
    const today = opts.today || todayIso();
    const lang = opts.lang || "en";
    const source = typeof text === "string" ? text : "";
    const lines = source
      .split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(Boolean);

    const amount = pickAmount(lines);
    const due = pickDue(lines, today);
    const type = detectBillType(source);
    const window = due ? dueInWindow(due.value, today) : false;
    const missing = [];
    if (!amount) missing.push("amount");
    if (!due) missing.push("due");

    let status = "ok";
    if (missing.length) status = "incomplete";
    else if (!window) status = "out_of_window";

    const daysLeft = due ? daysBetween(today, due.value) : null;
    const evidence = {
      primary_line: due ? escapeQuote(due.line) : amount ? escapeQuote(amount.line) : "",
      amount_line: amount ? escapeQuote(amount.line) : null,
      due_line: due ? escapeQuote(due.line) : null,
    };

    const result = {
      status: status,
      bill_type: type.id,
      bill_label: { en: type.en, zh: type.zh, vi: type.vi },
      amount_krw: amount ? amount.value : null,
      due_date: due ? due.value : null,
      window: window,
      trusted: status === "ok",
      missing: missing,
      days_left: daysLeft,
      today: today,
      evidence: evidence,
      reminder_date: due && status === "ok" ? addDays(due.value, -3) : null,
      late: amount && amount.late
        ? { amount_krw: amount.late.value, extra_krw: amount.late.value - amount.value, line: escapeQuote(amount.late.line) }
        : null,
      payment: detectPayment(lines),
      terms: findTerms(source),
      reply: "",
      advice: { late: "", pay: "" },
    };
    result.reply = buildReply(result, lang);
    result.advice = buildAdvice(result, lang);
    return result;
  }

  return {
    parseAmount: parseAmount,
    amountInSource: amountInSource,
    parseDue: parseDue,
    dueInWindow: dueInWindow,
    mask: mask,
    detectBillType: detectBillType,
    analyzeBill: analyzeBill,
    normalizeOcrText: normalizeOcrText,
    buildAdvice: buildAdvice,
    addDays: addDays,
    daysBetween: daysBetween,
    todayIso: todayIso,
    fmtWon: fmtWon,
  };
});
