/* ByWhen browser logic. Uses window.ByWhenEngine; the bill text never leaves this page. */
(function () {
  "use strict";

  const engine = window.ByWhenEngine;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const pinned = params.get("today");
  const PINNED_TODAY = /^\d{4}-\d{2}-\d{2}$/.test(pinned || "") ? pinned : null;

  function today() {
    return PINNED_TODAY || engine.todayIso();
  }

  function parts(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return { y, m, d };
  }
  const md = (iso) => `${parts(iso).m}월 ${parts(iso).d}일`;
  const dot = (iso) => iso.replace(/-/g, ".");
  const kor = (iso) => `${parts(iso).y}년 ${parts(iso).m}월 ${parts(iso).d}일`;

  // Synthetic bills dated relative to the visitor's today, so "days left" is always realistic.
  function samples(base) {
    const plus = (n) => engine.addDays(base, n);
    const p = parts(base);
    const firstOfMonth = `${p.y}-${String(p.m).padStart(2, "0")}-01`;
    const lastOfPrev = engine.addDays(firstOfMonth, -1);
    const firstOfPrev = `${lastOfPrev.slice(0, 7)}-01`;
    return {
      maintenance:
        "SAMPLE — 관리비 납부 안내\n이번 달 납부금액 123,450원\n납부기한 " +
        md(plus(8)) +
        "\n납부계좌: 302-1234-5678-91 (예금주: 관리사무소)\n고객센터 02-1234-5678",
      electricity:
        "SAMPLE — 한국전력 전기요금 고지서\n사용기간 " +
        dot(firstOfPrev) +
        "~" +
        dot(lastOfPrev) +
        "\n납기내 금액 48,520원 / 납기후 금액 49,970원\n납부기한 " +
        dot(plus(6)) +
        "\n지로 납부 가능 (SAMPLE)",
      phone:
        "SAMPLE — 휴대폰 요금 청구서\n청구금액: ₩56,700\n납부마감일 " +
        dot(plus(10)) +
        "\n자동이체 계좌 110-123-456789\n문의 010-1234-5678",
      insurance:
        "SAMPLE — 건강보험료 고지서\n합계 148,320 원\n납부기한 " + kor(plus(23)) + "\n가상계좌 302-1234-5678-91",
      incomplete: "SAMPLE — 알 수 없는 안내문\n안녕하세요. 아래 내용을 확인해 주세요.\n자세한 사항은 고객센터로 문의 바랍니다.",
    };
  }

  const LABELS = {
    en: { late: "Pay on time", pay: "How to pay", terms: "Korean words on this bill", copy: "Copy summary", copied: "Copied" },
    zh: { late: "按时付款", pay: "怎么付款", terms: "账单上的韩语词", copy: "复制摘要", copied: "已复制" },
    vi: { late: "Trả đúng hạn", pay: "Cách thanh toán", terms: "Từ tiếng Hàn trên hóa đơn", copy: "Sao chép tóm tắt", copied: "Đã sao chép" },
  };

  const state = { result: null, lang: "en" };

  function fmtWon(n) {
    return "₩" + Number(n).toLocaleString("en-US");
  }

  function escapeIcs(text) {
    return String(text).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  }

  function buildIcs(result, lang) {
    const dueDate = result.due_date;
    const nextDate = engine.addDays(dueDate, 1);
    const compact = (iso) => iso.replace(/-/g, "");
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const label = result.bill_label[lang] || result.bill_label.en;
    const summaryByLang = {
      en: `Pay ${label} ${fmtWon(result.amount_krw)} (due ${dueDate})`,
      zh: `支付${label} ${fmtWon(result.amount_krw)}（${dueDate} 到期）`,
      vi: `Thanh toán ${label} ${fmtWon(result.amount_krw)} (hạn ${dueDate})`,
    };
    const descByLang = {
      en: `ByWhen reminder. Confirm the amount and payee on the bill before paying. Source line: ${result.evidence.primary_line}`,
      zh: `ByWhen 提醒。付款前请在账单上核对金额和收款人。来源行：${result.evidence.primary_line}`,
      vi: `Nhắc hẹn ByWhen. Hãy xác nhận số tiền và người nhận trên hóa đơn trước khi thanh toán. Dòng gốc: ${result.evidence.primary_line}`,
    };
    const extra = [result.advice.late, result.advice.pay].filter(Boolean).join(" ");
    const summary = summaryByLang[lang] || summaryByLang.en;
    const desc = (descByLang[lang] || descByLang.en) + (extra ? " " + extra : "");
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//ByWhen//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      `UID:bywhen-${result.due_date}-${result.amount_krw}@local.prototype`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(dueDate)}`,
      `DTEND;VALUE=DATE:${compact(nextDate)}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(desc)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:-P3D",
      `DESCRIPTION:${escapeIcs(summary)}`,
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
  }

  function summaryText(r) {
    return [r.reply, r.advice.late, r.advice.pay].filter(Boolean).join("\n");
  }

  function renderAdvice(r) {
    const L = LABELS[state.lang] || LABELS.en;
    $("late-title").textContent = L.late;
    $("pay-title").textContent = L.pay;
    $("terms-title").textContent = L.terms;
    $("copy-btn").textContent = L.copy;

    const lateBox = $("late-box");
    lateBox.hidden = !(r.late && r.advice.late);
    $("late-text").textContent = r.advice.late || "";

    const payBox = $("pay-box");
    payBox.hidden = !(r.payment && r.advice.pay);
    $("pay-text").textContent = r.advice.pay || "";
    $("pay-line").textContent = r.payment ? r.payment.line : "";

    const terms = $("terms-list");
    terms.textContent = "";
    for (const t of r.terms || []) {
      const li = document.createElement("li");
      const ko = document.createElement("b");
      ko.lang = "ko";
      ko.textContent = t.ko;
      li.appendChild(ko);
      li.appendChild(document.createTextNode(" " + (t[state.lang] || t.en)));
      terms.appendChild(li);
    }
    $("terms-box").hidden = !(r.terms && r.terms.length);
  }

  function render() {
    const r = state.result;
    const empty = $("empty-state");
    const box = $("result");
    if (!r) {
      empty.hidden = false;
      box.hidden = true;
      return;
    }
    empty.hidden = true;
    box.hidden = false;

    const pill = $("status-pill");
    pill.className = "pill " + r.status;
    const statusLabels = {
      en: { ok: "OK", incomplete: "INCOMPLETE", out_of_window: "CHECK DATE" },
      zh: { ok: "OK", incomplete: "信息不完整", out_of_window: "请核对日期" },
      vi: { ok: "OK", incomplete: "THIẾU THÔNG TIN", out_of_window: "KIỂM TRA NGÀY" },
    };
    pill.textContent = (statusLabels[state.lang] || statusLabels.en)[r.status] || r.status;

    $("bill-type").textContent = r.bill_label[state.lang] || r.bill_label.en;
    $("fact-amount").textContent = r.amount_krw === null ? "—" : fmtWon(r.amount_krw);
    $("fact-due").textContent = r.due_date || "—";
    $("fact-days").textContent =
      r.days_left === null
        ? "—"
        : r.days_left === 0
          ? "due today"
          : r.days_left > 0
            ? `${r.days_left} day${r.days_left === 1 ? "" : "s"} left`
            : `${-r.days_left} day${r.days_left === -1 ? "" : "s"} overdue`;

    $("evidence-primary").textContent = r.evidence.primary_line || "(none)";
    const list = $("evidence-list");
    list.textContent = "";
    const lines = [];
    if (r.evidence.amount_line) lines.push("Amount line: " + r.evidence.amount_line);
    if (r.evidence.due_line && r.evidence.due_line !== r.evidence.amount_line) {
      lines.push("Due line: " + r.evidence.due_line);
    }
    if (r.late) lines.push("Late amount line: " + r.late.line);
    if (!lines.length) lines.push("No matching lines found.");
    for (const line of lines) {
      const li = document.createElement("li");
      li.textContent = line;
      list.appendChild(li);
    }
    $("evidence-more").hidden = lines.length <= 1 && r.evidence.primary_line;

    $("reply-text").textContent = r.reply;
    renderAdvice(r);

    const confirmRow = $("confirm-row");
    const reminderBox = $("reminder-box");
    $("confirm-check").checked = false;
    confirmRow.hidden = r.status !== "ok";
    reminderBox.hidden = true;
  }

  function analyze() {
    const text = $("bill-text").value;
    if (!text.trim()) {
      state.result = null;
      render();
      return;
    }
    state.lang = $("lang").value;
    state.result = engine.analyzeBill(text, { today: today(), lang: state.lang });
    render();
  }

  document.querySelectorAll(".sample-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-sample");
      $("bill-text").value = samples(today())[key] || "";
      analyze();
    });
  });

  $("analyze-btn").addEventListener("click", analyze);

  $("lang").addEventListener("change", () => {
    if (state.result) analyze();
  });

  $("clear-btn").addEventListener("click", () => {
    $("bill-text").value = "";
    state.result = null;
    render();
  });

  $("confirm-check").addEventListener("change", () => {
    const r = state.result;
    const box = $("reminder-box");
    if (!r || r.status !== "ok" || !$("confirm-check").checked) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const reminderDate = r.reminder_date;
    const texts = {
      en: `Reminder date: ${reminderDate} (3 days before the ${r.due_date} due date). Add it to your calendar below.`,
      zh: `提醒日期：${reminderDate}（到期日 ${r.due_date} 前 3 天）。请在下方加入日历。`,
      vi: `Ngày nhắc: ${reminderDate} (3 ngày trước hạn ${r.due_date}). Thêm vào lịch bên dưới.`,
    };
    $("reminder-text").textContent = texts[state.lang] || texts.en;
  });

  $("ics-btn").addEventListener("click", () => {
    const r = state.result;
    if (!r || r.status !== "ok") return;
    const ics = buildIcs(r, state.lang);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bywhen-reminder-${r.due_date}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  $("copy-btn").addEventListener("click", () => {
    const r = state.result;
    if (!r) return;
    const L = LABELS[state.lang] || LABELS.en;
    const done = () => {
      $("copy-btn").textContent = L.copied;
      setTimeout(() => ($("copy-btn").textContent = L.copy), 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summaryText(r)).then(done, () => {});
    }
  });

  fetch("./api/health")
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.status === "ok" && data.service === "bywhen-local-prototype") {
        $("mode-badge").textContent = "Local server online · nothing stored";
      } else {
        $("mode-badge").textContent = "Runs in your browser · nothing uploaded";
      }
    })
    .catch(() => {
      $("mode-badge").textContent = "Runs in your browser · nothing uploaded";
    });

  render();
})();
