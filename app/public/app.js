/* ByWhen local prototype browser logic. Uses window.ByWhenEngine; no network. */
(function () {
  "use strict";

  const SAMPLE_TODAY = "2026-12-18";
  const SAMPLES = {
    maintenance:
      "SAMPLE — 관리비 납부 안내\n이번 달 납부금액 123,450원\n납부기한 12월 26일\n납부계좌: 302-1234-5678-91 (예금주: 관리사무소)\n고객센터 02-1234-5678",
    phone:
      "SAMPLE — 휴대폰 요금 청구서\n청구금액: ₩56,700\n납부마감일 2026.12.28\n자동이체 계좌 110-123-456789\n문의 010-1234-5678",
    insurance:
      "SAMPLE — 건강보험료 납부 안내\n합계 148,320 원\n납부기한 2027년 1월 10일\n가상계좌 302-1234-5678-91",
    incomplete:
      "SAMPLE — 알 수 없는 안내문\n안녕하세요. 아래 내용을 확인해 주세요.\n자세한 사항은 고객센터로 문의 바랍니다.",
  };

  const $ = (id) => document.getElementById(id);
  const state = { result: null, lang: "en", sampleToday: null };

  function currentToday() {
    if (state.sampleToday) return state.sampleToday;
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function fmtWon(n) {
    return "₩" + Number(n).toLocaleString("en-US");
  }

  function escapeIcs(text) {
    return String(text).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  }

  function buildIcs(result, lang) {
    const engine = window.ByWhenEngine;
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
    const summary = summaryByLang[lang] || summaryByLang.en;
    const desc = descByLang[lang] || descByLang.en;
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//ByWhen local prototype//EN",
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
    if (!lines.length) lines.push("No matching lines found.");
    for (const line of lines) {
      const li = document.createElement("li");
      li.textContent = line;
      list.appendChild(li);
    }
    $("evidence-more").hidden = lines.length <= 1 && r.evidence.primary_line;

    $("reply-text").textContent = r.reply;

    const confirmRow = $("confirm-row");
    const reminderBox = $("reminder-box");
    $("confirm-check").checked = false;
    if (r.status === "ok") {
      confirmRow.hidden = false;
      reminderBox.hidden = true;
    } else {
      confirmRow.hidden = true;
      reminderBox.hidden = true;
    }
  }

  function analyze() {
    const text = $("bill-text").value;
    if (!text.trim()) {
      state.result = null;
      render();
      return;
    }
    const engine = window.ByWhenEngine;
    state.lang = $("lang").value;
    state.result = engine.analyzeBill(text, { today: currentToday(), lang: state.lang });
    render();
  }

  document.querySelectorAll(".sample-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-sample");
      $("bill-text").value = SAMPLES[key] || "";
      state.sampleToday = SAMPLE_TODAY;
      analyze();
    });
  });

  $("analyze-btn").addEventListener("click", () => {
    state.sampleToday = null; // typing/analysis uses the real local date
    analyze();
  });

  $("lang").addEventListener("change", () => {
    if (state.result) analyze();
  });

  $("clear-btn").addEventListener("click", () => {
    $("bill-text").value = "";
    state.result = null;
    state.sampleToday = null;
    render();
  });

  $("confirm-check").addEventListener("change", () => {
    const r = state.result;
    const checked = $("confirm-check").checked;
    const box = $("reminder-box");
    if (!r || r.status !== "ok") {
      box.hidden = true;
      return;
    }
    if (!checked) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const reminderDate = r.reminder_date;
    const texts = {
      en: `Reminder date: ${reminderDate} (3 days before the ${r.due_date} due date). Download the calendar reminder below; this prototype itself cannot send messages.`,
      zh: `提醒日期：${reminderDate}（到期日 ${r.due_date} 前 3 天）。请下载下面的日历提醒；本原型本身不会发送消息。`,
      vi: `Ngày nhắc: ${reminderDate} (3 ngày trước hạn ${r.due_date}). Hãy tải nhắc lịch bên dưới; bản mẫu này không tự gửi tin nhắn.`,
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

  fetch("./api/health")
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data && data.status === "ok" && data.service === "bywhen-local-prototype") {
        $("mode-badge").textContent = `Local server online · text only · nothing stored`;
      } else {
        $("mode-badge").textContent = "Static mode · text only · nothing leaves this page";
      }
    })
    .catch(() => {
      $("mode-badge").textContent = "Static mode · text only · nothing leaves this page";
    });

  render();
})();
