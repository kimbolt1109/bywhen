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
    en: {
      late: "Pay on time", pay: "How to pay", terms: "Korean words on this bill", copy: "Copy summary", copied: "Copied",
      srcFrom: "from: ", srcAmount: "Amount: ", srcDue: "Due date: ", copyReply: "Copy reply",
      cAmount: "Amount", cDue: "Due date", cLeft: "Time left", cReceipt: "Trust receipt",
      cReceiptNote: "Exact lines I read (account/phone numbers masked):", cAllLines: "All evidence lines",
      cReply: "Suggested reply", cFromLine: "From the line:", cConfirm: "I checked these numbers against my bill.",
      cReminder: "Reminder", cIcs: "Download reminder (.ics)",
      lineAmount: "Amount line: ", lineDue: "Due line: ", lineLate: "Late amount line: ", lineNone: "(none)",
      noLines: "No matching lines found.",
      daysToday: "due today",
      daysLeft: (n) => `${n} day${n === 1 ? "" : "s"} left`,
      daysOver: (n) => `${n} day${n === 1 ? "" : "s"} overdue`,
      photoBtn: "Photo of a paper bill",
      photoHint: "Take or choose a photo. It is read on this device and is never uploaded. The first photo downloads a reading tool (about PHOTO_MB MB).",
      photoPrep: "Preparing your photo…",
      photoLoading: "Downloading the reading tool (first photo only)…",
      photoReading: "Reading your photo on this device…",
      photoNote: "Read from your photo — check each number against the paper bill.",
      photoFail: "Sorry, I could not read text from this photo here. The reading tool may be offline or blocked, or the photo may be too blurry. Your photo was not uploaded. Try your phone's own text copy instead: on iPhone open the photo and use Live Text to copy the text, on Android use Google Lens and choose Copy text. Then paste it into the box above.",
    },
    zh: {
      late: "按时付款", pay: "怎么付款", terms: "账单上的韩语词", copy: "复制摘要", copied: "已复制",
      srcFrom: "来源：", srcAmount: "金额：", srcDue: "到期日：", copyReply: "复制回复",
      cAmount: "金额", cDue: "到期日", cLeft: "剩余时间", cReceipt: "核对凭据",
      cReceiptNote: "我读到的原文行（账号和电话号码已隐藏）：", cAllLines: "全部原文行",
      cReply: "建议回复", cFromLine: "来源行：", cConfirm: "我已对照账单核对这些数字。",
      cReminder: "提醒", cIcs: "下载提醒 (.ics)",
      lineAmount: "金额行：", lineDue: "到期日行：", lineLate: "逾期金额行：", lineNone: "（无）",
      noLines: "没有找到匹配的行。",
      daysToday: "今天到期",
      daysLeft: (n) => `还剩 ${n} 天`,
      daysOver: (n) => `已逾期 ${n} 天`,
      photoBtn: "拍摄纸质账单",
      photoHint: "拍照或选择一张照片。照片只在本设备上识别，不会上传。第一次使用会下载识别工具（约 PHOTO_MB MB）。",
      photoPrep: "正在处理照片…",
      photoLoading: "正在下载识别工具（仅第一张照片需要）…",
      photoReading: "正在本设备上识别照片…",
      photoNote: "从照片中识别——请对照纸质账单核对每个数字。",
      photoFail: "抱歉，这里无法从这张照片中识别出文字。可能是识别工具离线或被拦截，也可能是照片不够清晰。照片没有被上传。请改用手机自带的文字复制：iPhone 打开照片后用“实况文本”复制文字，安卓用 Google Lens 并选择“复制文字”，然后粘贴到上面的文本框。",
    },
    vi: {
      late: "Trả đúng hạn", pay: "Cách thanh toán", terms: "Từ tiếng Hàn trên hóa đơn", copy: "Sao chép tóm tắt", copied: "Đã sao chép",
      srcFrom: "từ dòng: ", srcAmount: "Số tiền: ", srcDue: "Hạn: ", copyReply: "Sao chép",
      cAmount: "Số tiền", cDue: "Hạn thanh toán", cLeft: "Còn lại", cReceipt: "Bằng chứng đối chiếu",
      cReceiptNote: "Những dòng gốc tôi đã đọc (số tài khoản/số điện thoại đã được che):", cAllLines: "Tất cả các dòng gốc",
      cReply: "Câu trả lời gợi ý", cFromLine: "Từ dòng:", cConfirm: "Tôi đã đối chiếu các con số này với hóa đơn.",
      cReminder: "Nhắc hẹn", cIcs: "Tải nhắc hẹn (.ics)",
      lineAmount: "Dòng số tiền: ", lineDue: "Dòng hạn: ", lineLate: "Dòng số tiền trễ hạn: ", lineNone: "(không có)",
      noLines: "Không tìm thấy dòng phù hợp.",
      daysToday: "Đến hạn hôm nay",
      daysLeft: (n) => `Còn ${n} ngày`,
      daysOver: (n) => `Quá hạn ${n} ngày`,
      photoBtn: "Chụp ảnh hóa đơn giấy",
      photoHint: "Chụp hoặc chọn một ảnh. Ảnh chỉ được đọc ngay trên thiết bị này và không bao giờ được tải lên. Ảnh đầu tiên sẽ tải công cụ đọc ảnh (khoảng PHOTO_MB MB).",
      photoPrep: "Đang chuẩn bị ảnh…",
      photoLoading: "Đang tải công cụ đọc ảnh (chỉ ảnh đầu tiên)…",
      photoReading: "Đang đọc ảnh ngay trên thiết bị này…",
      photoNote: "Đọc từ ảnh của bạn — hãy đối chiếu từng con số với hóa đơn giấy.",
      photoFail: "Rất tiếc, tôi không đọc được chữ từ ảnh này ở đây. Công cụ đọc ảnh có thể đang offline hoặc bị chặn, hoặc ảnh chưa đủ rõ. Ảnh của bạn không bị tải lên. Hãy dùng tính năng sao chép chữ có sẵn trên điện thoại: iPhone mở ảnh rồi dùng Live Text (Văn bản trực tiếp) để sao chép chữ, Android dùng Google Lens rồi chọn Sao chép văn bản. Sau đó dán vào ô phía trên.",
    },
  };

  const state = { result: null, lang: "en", fromPhoto: false };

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
    $("late-title").textContent = (r.advice && r.advice.lateTitle) || L.late;
    $("pay-title").textContent = L.pay;
    $("terms-title").textContent = L.terms;
    $("copy-btn").textContent = L.copy;
    $("copy-reply-btn").textContent = L.copyReply;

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
    $("photo-note").hidden = !(r && state.fromPhoto);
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
    const SL = LABELS[state.lang] || LABELS.en;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const text = SL[el.getAttribute("data-i18n")];
      if (typeof text === "string") el.textContent = text;
    });
    $("fact-days").textContent =
      r.days_left === null
        ? "—"
        : r.days_left === 0
          ? SL.daysToday
          : r.days_left > 0
            ? SL.daysLeft(r.days_left)
            : SL.daysOver(-r.days_left);

    // Peer feedback (@john-2, v2): show where the amount came from next to the amount, not only the due line.
    const showSrc = function (id, line) {
      const el = $(id);
      el.textContent = line ? SL.srcFrom + line : "";
      el.hidden = !line;
    };
    showSrc("fact-amount-src", r.evidence.amount_line);
    showSrc("fact-due-src", r.evidence.due_line);
    const sameLine = r.evidence.amount_line && r.evidence.amount_line === r.evidence.due_line;
    const amountQuote = $("evidence-amount");
    amountQuote.textContent = r.evidence.amount_line && !sameLine ? SL.srcAmount + r.evidence.amount_line : "";
    amountQuote.hidden = !amountQuote.textContent;
    $("evidence-primary").textContent =
      r.evidence.due_line && !sameLine && r.evidence.amount_line
        ? SL.srcDue + r.evidence.due_line
        : r.evidence.primary_line || SL.lineNone;
    const list = $("evidence-list");
    list.textContent = "";
    const lines = [];
    if (r.evidence.amount_line) lines.push(SL.lineAmount + r.evidence.amount_line);
    if (r.evidence.due_line && r.evidence.due_line !== r.evidence.amount_line) {
      lines.push(SL.lineDue + r.evidence.due_line);
    }
    if (r.late) lines.push(SL.lineLate + r.late.line);
    if (!lines.length) lines.push(SL.noLines);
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
      state.fromPhoto = false;
      analyze();
    });
  });

  $("analyze-btn").addEventListener("click", analyze);

  $("lang").addEventListener("change", () => {
    applyPhotoLabels();
    if (state.result) analyze();
  });

  $("clear-btn").addEventListener("click", () => {
    $("bill-text").value = "";
    state.result = null;
    state.fromPhoto = false;
    hidePhotoStatus();
    render();
  });

  // Pasting new text replaces the photo text, so the "read from your photo" note no longer applies.
  $("bill-text").addEventListener("paste", () => {
    state.fromPhoto = false;
  });

  // ---- Photo of a paper bill: OCR on this device (Tesseract.js, loaded only when a photo is chosen) ----
  const TESSERACT_VERSION = "5.1.1";
  const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION + "/dist/tesseract.min.js";
  const TESSERACT_SRI = "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F";
  const OCR_WORKER_PATH = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION + "/dist/worker.min.js";
  const OCR_CORE_PATH = "https://cdn.jsdelivr.net/npm/tesseract.js-core@" + TESSERACT_VERSION;
  const OCR_LANGS = "kor+eng";
  const OCR_MAX_EDGE = 2000;
  const PHOTO_DOWNLOAD_MB = "7";
  const SCRIPT_TIMEOUT_MS = 25000;
  // Share of the overall progress bar for each Tesseract.js phase.
  const OCR_PHASES = [
    { match: /^loading tesseract core/, from: 5, to: 30, stage: "loading" },
    { match: /^initializing tesseract/, from: 30, to: 32, stage: "reading" },
    { match: /^loading language/, from: 32, to: 60, stage: "loading" },
    { match: /^initializing api/, from: 60, to: 62, stage: "reading" },
    { match: /^recognizing text/, from: 62, to: 100, stage: "reading" },
  ];

  let ocrBusy = false;
  let tesseractPromise = null;

  function photoLabels() {
    return LABELS[$("lang").value] || LABELS.en;
  }

  // What the status box currently shows, so it can be redrawn when the reply language changes.
  let photoView = null;

  function applyPhotoLabels() {
    const L = photoLabels();
    $("photo-btn").textContent = L.photoBtn;
    $("photo-hint").textContent = L.photoHint.replace("PHOTO_MB", PHOTO_DOWNLOAD_MB);
    $("photo-note").textContent = L.photoNote;
    if (photoView) drawPhotoStatus();
  }

  function drawPhotoStatus() {
    const L = photoLabels();
    const box = $("photo-status");
    const { kind, percent } = photoView;
    box.hidden = false;
    box.classList.toggle("error", kind === "fail");
    $("photo-progress").hidden = kind === "fail";
    if (kind === "fail") {
      $("photo-status-text").textContent = L.photoFail;
      return;
    }
    const label = kind === "prep" ? L.photoPrep : kind === "loading" ? L.photoLoading : L.photoReading;
    $("photo-status-text").textContent = label + (percent === null ? "" : " " + percent + "%");
    $("photo-progress").value = percent === null ? 0 : percent;
  }

  function hidePhotoStatus() {
    photoView = null;
    $("photo-status").hidden = true;
    $("photo-status").classList.remove("error");
    $("photo-status-text").textContent = "";
  }

  function showPhotoProgress(kind, percent) {
    photoView = { kind: kind, percent: percent };
    drawPhotoStatus();
  }

  function showPhotoFailure() {
    photoView = { kind: "fail", percent: null };
    drawPhotoStatus();
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractPromise) return tesseractPromise;
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error("reading tool did not load in time"));
      }, SCRIPT_TIMEOUT_MS);
      script.src = TESSERACT_URL;
      script.integrity = TESSERACT_SRI;
      script.crossOrigin = "anonymous";
      script.async = true;
      script.onload = () => {
        clearTimeout(timer);
        window.Tesseract ? resolve(window.Tesseract) : reject(new Error("reading tool missing after load"));
      };
      script.onerror = () => {
        clearTimeout(timer);
        reject(new Error("reading tool could not be loaded"));
      };
      document.head.appendChild(script);
    }).catch((err) => {
      tesseractPromise = null;
      throw err;
    });
    return tesseractPromise;
  }

  async function decodeImage(file) {
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch (err) {
        // fall through to the <img> decoder
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Grayscale, then stretch so the darkest 1% of pixels become black and the brightest 1% white.
  function grayscaleContrast(imageData) {
    const d = imageData.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) {
      const g = Math.round((d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000);
      d[i] = d[i + 1] = d[i + 2] = g;
      hist[g] += 1;
    }
    const cut = (d.length / 4) * 0.01;
    let lo = 0;
    let acc = 0;
    while (lo < 255 && (acc += hist[lo]) <= cut) lo += 1;
    let hi = 255;
    acc = 0;
    while (hi > 0 && (acc += hist[hi]) <= cut) hi -= 1;
    if (hi - lo < 40) return;
    const scale = 255 / (hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, Math.round((d[i] - lo) * scale)));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }

  async function prepareImage(file) {
    const src = await decodeImage(file);
    const sw = src.naturalWidth || src.width;
    const sh = src.naturalHeight || src.height;
    if (!sw || !sh) throw new Error("empty image");
    const scale = Math.min(1, OCR_MAX_EDGE / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src, 0, 0, w, h);
    if (typeof src.close === "function") src.close();
    const pixels = ctx.getImageData(0, 0, w, h);
    grayscaleContrast(pixels);
    ctx.putImageData(pixels, 0, 0);
    return canvas;
  }

  async function readPhoto(file) {
    if (ocrBusy || !file) return;
    ocrBusy = true;
    $("photo-btn").disabled = true;
    $("photo-btn").setAttribute("aria-busy", "true");
    let worker = null;
    try {
      showPhotoProgress("prep", null);
      const canvas = await prepareImage(file);
      let shown = 1;
      showPhotoProgress("loading", shown);
      const Tesseract = await loadTesseract();
      shown = 5;
      showPhotoProgress("loading", shown);
      worker = await Tesseract.createWorker(OCR_LANGS, 1, {
        workerPath: OCR_WORKER_PATH,
        corePath: OCR_CORE_PATH,
        logger: (m) => {
          const phase = OCR_PHASES.find((p) => p.match.test(m.status || ""));
          if (!phase) return;
          const pct = Math.max(shown, Math.min(99, Math.round(phase.from + (phase.to - phase.from) * (m.progress || 0))));
          shown = pct;
          showPhotoProgress(phase.stage, pct);
        },
      });
      // Tesseract.js defaults to "one block of text", which drops the cells of a bill table.
      // Mode 4 (one column, lines of any size) keeps each table row as one line.
      await worker.setParameters({ tessedit_pageseg_mode: "4" });
      const { data } = await worker.recognize(canvas);
      const text = engine.normalizeOcrText(data && data.text);
      if (!text) throw new Error("no text found in the photo");
      $("bill-text").value = text;
      state.fromPhoto = true;
      hidePhotoStatus();
      analyze();
      $("result-title").scrollIntoView({ block: "start" });
    } catch (err) {
      console.warn("ByWhen photo reading failed:", err && err.message ? err.message : err);
      showPhotoFailure();
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch (err) {
          // the page does not depend on the worker after a job
        }
      }
      ocrBusy = false;
      $("photo-btn").disabled = false;
      $("photo-btn").removeAttribute("aria-busy");
      $("photo-input").value = "";
    }
  }

  $("photo-btn").addEventListener("click", () => {
    if (!ocrBusy) $("photo-input").click();
  });

  $("photo-input").addEventListener("change", () => {
    const file = $("photo-input").files && $("photo-input").files[0];
    readPhoto(file);
  });

  applyPhotoLabels();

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

  // Peer feedback (@duc-34, v3): one tap to copy the reply, including the "I will not guess" next step.
  $("copy-reply-btn").addEventListener("click", () => {
    const r = state.result;
    if (!r || !r.reply) return;
    const L = LABELS[state.lang] || LABELS.en;
    const done = () => {
      $("copy-reply-btn").textContent = L.copied;
      setTimeout(() => ($("copy-reply-btn").textContent = L.copyReply), 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(r.reply).then(done, () => {});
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
