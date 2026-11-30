(() => {
  const info = document.querySelector("#info");
  const infoTitle = document.querySelector("#info-title");
  const infoText = document.querySelector("#info-text");
  const ask = document.querySelector("#ask");
  const askTitle = document.querySelector("#ask-title");
  const askText = document.querySelector("#ask-text");
  const missing = "You have to enter your Company Details First in order to take Print Outs!!!\r\n\r\n GoTo :  Master -->My Company Details ";

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function showInfo(message) {
    if (!info) {
      alert(message);
      return;
    }
    infoTitle.textContent = document.title || "Tamba ERP";
    infoText.textContent = message;
    info.hidden = false;
    const ok = document.querySelector("#info-ok");
    function done() {
      ok.removeEventListener("click", done);
      info.hidden = true;
    }
    if (ok) {
      ok.addEventListener("click", done);
      ok.focus();
    }
  }

  function askYes(message) {
    return new Promise((resolve) => {
      if (!ask) {
        resolve(confirm(message));
        return;
      }
      askTitle.textContent = document.title || "Tamba ERP";
      askText.textContent = message;
      ask.hidden = false;
      const yes = document.querySelector("#ask-yes");
      const no = document.querySelector("#ask-no");
      function finish(value) {
        yes.removeEventListener("click", onYes);
        no.removeEventListener("click", onNo);
        ask.hidden = true;
        resolve(value);
      }
      function onYes() { finish(true); }
      function onNo() { finish(false); }
      yes.addEventListener("click", onYes);
      no.addEventListener("click", onNo);
      yes.focus();
    });
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[ch]);
  }

  function fmtNum(val, decimals = 2) {
    const n = Number(val);
    if (!Number.isFinite(n)) return decimals > 0 ? (0).toFixed(decimals) : "0";
    return n.toLocaleString("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtRs(val, prefix = "Rs. ") {
    return prefix + fmtNum(val, 2);
  }

  function fmtDate(val) {
    if (!val) return "-";
    const str = String(val).trim();
    const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    if (/^\d{2}[\/\-]\d{2}[\/\-]\d{4}$/.test(str)) return str.replace(/-/g, "/");
    return str;
  }

  function twoDigits(n) {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  }

  function threeDigits(n) {
    let out = "";
    const h = Math.floor(n / 100);
    if (h > 0) out += ones[h] + " Hundred ";
    const rem = n % 100;
    if (rem > 0) out += twoDigits(rem);
    return out.trim();
  }

  function wordsINR(total, currencyName = "Rupees") {
    const num = Number(total) || 0;
    const whole = Math.floor(Math.abs(num));
    const paise = Math.round((Math.abs(num) - whole) * 100);
    if (whole === 0 && paise === 0) return `${currencyName} Zero Only`;

    const crore = Math.floor(whole / 10000000);
    let rem = whole % 10000000;
    const lakh = Math.floor(rem / 100000);
    rem = rem % 100000;
    const thousand = Math.floor(rem / 1000);
    const hundred = rem % 1000;

    const parts = [];
    if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
    if (lakh > 0) parts.push(`${threeDigits(lakh)} Lakh`);
    if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
    if (hundred > 0) parts.push(threeDigits(hundred));

    let res = parts.length ? `${currencyName} ${parts.join(" ")}` : "";
    if (paise > 0) {
      res += (res ? " and " : `${currencyName} Zero and `) + `${twoDigits(paise)} Paise`;
    }
    return `${res} Only`.replace(/\s+/g, " ").trim();
  }

  function parseHead(rawHead) {
    const lines = String(rawHead || "")
      .split(/\r\n|\n|\r/)
      .map((line) => line.replace(/^[\*\-\#]\s*/, "").trim())
      .filter(Boolean);
    return {
      name: lines[0] || "Tamba ERP Enterprise",
      addressLines: lines.slice(1)
    };
  }

  function splitMarked(value) {
    return parseHead(value).addressLines.length
      ? [parseHead(value).name, ...parseHead(value).addressLines]
      : [];
  }

  function initialsOf(name) {
    const words = String(name || "TE").trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return String(words[0] || "TE").slice(0, 2).toUpperCase();
  }

  function companyContext(raw) {
    const data = raw || {};
    const parsed = parseHead(data.head || "");
    const addrParsed = parseHead(data.shortAddr || "");
    const addressLines = parsed.addressLines.length ? parsed.addressLines : addrParsed.addressLines;
    return {
      name: parsed.name,
      addressLines,
      shortAddress: data.shortAddr || addressLines.join(", "),
      gstin: String(data.gstin || data.vat || "").trim(),
      pan: String(data.pan || data.myPan || "").trim(),
      stateName: String(data.stateName || "").trim(),
      stateCode: String(data.stateCode || "").trim(),
      phone: String(data.phone || "").trim(),
      email: String(data.email || "").trim(),
      authorisedSign: String(data.authorisedSign || "").trim(),
      logoData: String(data.logoData || "").trim(),
      bankName: String(data.bankName || "").trim(),
      bankAcNo: String(data.bankAcNo || "").trim(),
      bankIfsc: String(data.bankIfsc || "").trim(),
      bankBranch: String(data.bankBranch || "").trim(),
      yearLabel: String(data.yearLabel || "").trim()
    };
  }

  function kvRows(pairs) {
    return (pairs || [])
      .filter((p) => p && p[1] !== undefined && p[1] !== null && String(p[1]).trim() !== "")
      .map(([k, v, highlight]) => `
        <tr>
          <td class="doc-kv-key">${esc(k)}</td>
          <td class="doc-kv-val${highlight ? " doc-kv-val--highlight" : ""}">${esc(v)}</td>
        </tr>
      `).join("");
  }

  function masthead(rawComp, opts = {}) {
    const c = rawComp && rawComp.addressLines ? rawComp : companyContext(rawComp);
    const logoHtml = c.logoData
      ? `<div class="doc-logo-box"><img src="${esc(c.logoData)}" alt="Logo"></div>`
      : `<div class="doc-monogram">${esc(initialsOf(c.name))}</div>`;
    const taxItems = [];
    if (c.gstin) taxItems.push(`<span><strong>GSTIN:</strong> ${esc(c.gstin)}</span>`);
    if (c.pan) taxItems.push(`<span><strong>PAN:</strong> ${esc(c.pan)}</span>`);
    if (c.stateName || c.stateCode) {
      taxItems.push(`<span><strong>State:</strong> ${esc(c.stateName)}${c.stateCode ? ` (${esc(c.stateCode)})` : ""}</span>`);
    }
    if (c.phone) taxItems.push(`<span><strong>Ph:</strong> ${esc(c.phone)}</span>`);
    if (c.email) taxItems.push(`<span><strong>Email:</strong> ${esc(c.email)}</span>`);

    const copyText = opts.copyLabel || "";
    return `
      <header class="doc-header">
        <div class="doc-brand">
          ${logoHtml}
          <div>
            <h1 class="doc-company-name">${esc(c.name)}</h1>
            ${c.addressLines.length ? `<div class="doc-company-addr">${c.addressLines.map((l) => esc(l)).join(" · ")}</div>` : ""}
            ${taxItems.length ? `<div class="doc-company-tax">${taxItems.join("")}</div>` : ""}
          </div>
        </div>
        <div class="doc-title-block">
          ${opts.kicker ? `<div class="doc-type-kicker">${esc(opts.kicker)}</div>` : ""}
          <h2 class="doc-title">${esc(opts.title || "DOCUMENT")}</h2>
          ${opts.subtitle ? `<div class="doc-subtitle">${esc(opts.subtitle)}</div>` : ""}
          <div class="doc-copy-pill" data-doc-copy-badge ${copyText ? "" : "hidden"}>${esc(copyText)}</div>
        </div>
      </header>
    `;
  }

  function partyCard(label, party = {}) {
    const meta = [];
    if (party.gstin) meta.push(["GSTIN", party.gstin]);
    if (party.state) meta.push(["State", party.state]);
    if (party.code) meta.push(["Party Code", party.code]);
    if (party.attn) meta.push(["Kind Attn", party.attn]);
    if (party.phone) meta.push(["Phone", party.phone]);
    return `
      <div class="doc-card">
        <div class="doc-card-label">${esc(label)}</div>
        <div class="doc-party-name">${esc(party.name || "-")}</div>
        ${party.address ? `<div class="doc-party-addr">${esc(party.address)}</div>` : ""}
        ${meta.length ? `<table class="doc-kv-table" style="margin-top:4px;">${kvRows(meta)}</table>` : ""}
      </div>
    `;
  }

  function metaCard(label, pairs) {
    return `
      <div class="doc-card doc-card--tinted">
        <div class="doc-card-label">${esc(label)}</div>
        <table class="doc-kv-table">${kvRows(pairs)}</table>
      </div>
    `;
  }

  function bankBox(rawComp) {
    const c = rawComp && rawComp.addressLines ? rawComp : companyContext(rawComp);
    if (!c.bankName && !c.bankAcNo && !c.bankIfsc) return "";
    return `
      <div class="doc-card doc-card--tinted">
        <div class="doc-card-label">Company Bank Details</div>
        <table class="doc-kv-table">
          ${kvRows([
            ["Bank Name", c.bankName],
            ["Account No.", c.bankAcNo, true],
            ["IFSC Code", c.bankIfsc],
            ["Branch", c.bankBranch]
          ])}
        </table>
      </div>
    `;
  }

  function signatures(rawComp, opts = {}) {
    const c = rawComp && rawComp.addressLines ? rawComp : companyContext(rawComp);
    const leftLabel = opts.leftLabel || "Prepared By";
    const middleLabel = opts.middleLabel || "";
    const rightLabel = opts.rightLabel || "Authorised Signatory";
    const colsClass = middleLabel ? "doc-sign-row" : "doc-sign-row doc-sign-row--2";
    return `
      <footer class="doc-footer doc-avoid-break">
        <div class="${colsClass}">
          <div class="doc-sign-cell">
            <div class="doc-sign-line">${esc(leftLabel)}</div>
          </div>
          ${middleLabel ? `
            <div class="doc-sign-cell doc-sign-cell--center">
              <div class="doc-sign-line">${esc(middleLabel)}</div>
            </div>` : ""}
          <div class="doc-sign-cell doc-sign-cell--right">
            <div class="doc-sign-for">For ${esc(c.name)}</div>
            <div class="doc-sign-line">${esc(rightLabel)}${c.authorisedSign ? ` (${esc(c.authorisedSign)})` : ""}</div>
          </div>
        </div>
        <div class="doc-sys-foot">
          <span>${esc(opts.footerNote || "Computer Generated Document — Verified under Tamba ERP")}</span>
          <span>${esc(c.yearLabel ? `FY ${c.yearLabel}` : "")}</span>
        </div>
      </footer>
    `;
  }

  window.PrintKit = {
    esc,
    fmtNum,
    fmtRs,
    fmtDate,
    wordsINR,
    parseHead,
    companyContext,
    kvRows,
    masthead,
    partyCard,
    metaCard,
    bankBox,
    signatures
  };

  function copyValues(source, copy) {
    const from = source.querySelectorAll("input, select, textarea");
    const to = copy.querySelectorAll("input, select, textarea");
    from.forEach((el, index) => {
      const dest = to[index];
      if (!dest || !dest.parentNode) return;
      if (el.type === "checkbox" || el.type === "radio") {
        dest.replaceWith(document.createTextNode(el.checked ? "Yes" : "No"));
        return;
      }
      if (el.tagName === "SELECT") {
        const chosen = el.options[el.selectedIndex];
        dest.replaceWith(document.createTextNode(chosen ? chosen.textContent : ""));
        return;
      }
      dest.replaceWith(document.createTextNode(el.value || ""));
    });
  }

  function root() {
    let box = document.querySelector("#print-root");
    if (!box) {
      box = document.createElement("div");
      box.id = "print-root";
      document.body.appendChild(box);
    }
    return box;
  }

  function syncPageStyleRule(size, orientation) {
    let styleEl = document.getElementById("print-page-override");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "print-page-override";
      document.head.appendChild(styleEl);
    }
    if (size === "thermal") {
      styleEl.textContent = "@media print { @page { margin: 2mm; } }";
      return;
    }
    const pageSize = size === "a5" ? "A5" : "A4";
    const pageOrient = orientation === "landscape" ? "landscape" : "portrait";
    const margin = size === "a5" ? "8mm 9mm" : "10mm 11mm";
    styleEl.textContent = `@media print { @page { size: ${pageSize} ${pageOrient}; margin: ${margin}; } }`;
  }

  function syncCopyBadgeInContainer(container, copyText) {
    if (!container) return;
    container.querySelectorAll("[data-doc-copy-badge]").forEach((badge) => {
      badge.textContent = copyText;
      badge.hidden = !copyText;
    });
  }

  const ALL_3_COPIES = [
    "ORIGINAL FOR RECIPIENT",
    "DUPLICATE FOR TRANSPORTER",
    "TRIPLICATE FOR SUPPLIER"
  ];

  function buildCopyAwareHtml(baseHtml, copyMode) {
    if (copyMode !== "ALL_3") {
      const wrap = document.createElement("div");
      wrap.innerHTML = baseHtml;
      syncCopyBadgeInContainer(wrap, copyMode);
      return wrap.innerHTML;
    }
    return ALL_3_COPIES.map((label, idx) => {
      const wrap = document.createElement("div");
      wrap.innerHTML = baseHtml;
      syncCopyBadgeInContainer(wrap, label);
      const divider = idx < ALL_3_COPIES.length - 1
        ? `<div class="doc-copy-divider no-print"><span>Next Copy: ${esc(ALL_3_COPIES[idx + 1])}</span></div>`
        : "";
      return `<div class="doc-copy-page">${wrap.innerHTML}</div>${divider}`;
    }).join("");
  }

  let studioState = {
    title: "Print Preview",
    html: "",
    baseHtml: "",
    extraCss: "",
    sourceUrl: "",
    isMultiCopy: false,
    size: "a4",
    orientation: "portrait"
  };

  function applySheetTransform() {
    const sheet = document.getElementById("print-preview-sheet");
    const zoomSel = document.getElementById("print-preview-zoom");
    const stage = sheet ? sheet.closest(".print-studio-stage") : null;
    if (!sheet) return;
    const zoomVal = zoomSel ? zoomSel.value : "1";
    let scale = 1;
    if (zoomVal === "fit" && stage) {
      const avail = Math.max(320, stage.clientWidth - 48);
      const sheetW = sheet.offsetWidth || 794;
      scale = Math.min(1.15, Math.max(0.45, avail / sheetW));
    } else {
      scale = Number(zoomVal) || 1;
    }
    sheet.style.transform = scale === 1 ? "" : `scale(${scale})`;
    sheet.style.marginBottom = scale < 1 ? `${-(sheet.offsetHeight * (1 - scale)) + 20}px` : "";
  }

  async function downloadCurrentPdf() {
    const pdfBtn = document.getElementById("print-preview-btn-pdf");
    const sheet = document.getElementById("print-preview-sheet");
    const html = sheet ? sheet.innerHTML : studioState.html;
    if (!html.trim()) return;
    const origText = pdfBtn ? pdfBtn.textContent : "Download PDF";
    if (pdfBtn) {
      pdfBtn.disabled = true;
      pdfBtn.textContent = "Generating...";
    }
    try {
      const resp = await fetch("/api/export/pdf-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: studioState.title,
          html,
          size: studioState.size.toUpperCase(),
          orientation: studioState.orientation,
          extraCss: studioState.extraCss
        })
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        if (errData.fallback === "browser-print") {
          showInfo("Server PDF renderer is unavailable in this environment. Opening browser Save-as-PDF dialog instead.");
          window.print();
          return;
        }
        showInfo(errData.error || "Could not generate PDF.");
        return;
      }
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      const safeName = studioState.title.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "Tamba_Document";
      a.download = `${safeName}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      showInfo("PDF download failed (" + (err.message || "network error") + "). Falling back to browser Print dialog.");
      window.print();
    } finally {
      if (pdfBtn) {
        pdfBtn.disabled = false;
        pdfBtn.textContent = origText;
      }
    }
  }

  function openStandaloneTabFromStudio() {
    if (studioState.sourceUrl && !studioState.isMultiCopy) {
      window.open(studioState.sourceUrl, "_blank");
      return;
    }
    const sheet = document.getElementById("print-preview-sheet");
    const content = sheet ? sheet.innerHTML : studioState.html;
    const w = window.open("", "_blank");
    if (!w) {
      showInfo("Popup blocked. Allow popups or use the Print button directly.");
      return;
    }
    const size = studioState.size === "a5" ? "A5" : "A4";
    const orient = studioState.orientation === "landscape" ? "landscape" : "portrait";
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(studioState.title)}</title>
      <link rel="stylesheet" href="/print-theme.css?v=20261130_1">
      <style>@page{size:${size} ${orient};margin:10mm;}body{margin:0;background:#e2e8f0;font-family:'Segoe UI',Arial,sans-serif;}
      .tab-wrap{max-width:${orient === "landscape" ? "297mm" : size === "A5" ? "148mm" : "210mm"};margin:18px auto;background:#fff;padding:10mm;box-shadow:0 8px 30px rgba(0,0,0,.16);}
      @media print{body{background:#fff}.tab-wrap{margin:0;padding:0;box-shadow:none;max-width:none;}}</style>
      ${studioState.extraCss ? `<style>${studioState.extraCss}</style>` : ""}
      </head><body class="standalone-print-body">
      <div class="no-print" style="background:#0f172a;color:#fff;padding:8px 16px;display:flex;justify-content:space-between;align-items:center;">
        <strong>${esc(studioState.title)}</strong>
        <button type="button" onclick="window.print()" style="background:#0f4f42;color:#fff;border:1px solid #15803d;border-radius:6px;padding:5px 14px;font-weight:700;cursor:pointer;">Print / Save PDF</button>
      </div>
      <div class="tab-wrap">${content}</div></body></html>`;
    w.document.open();
    w.document.write(doc);
    w.document.close();
  }

  function openPrintPreview(titleOrOpts, maybeHtml) {
    const opts = (typeof titleOrOpts === "object" && titleOrOpts !== null)
      ? titleOrOpts
      : { title: titleOrOpts, html: maybeHtml };

    const modal = document.getElementById("print-preview-modal");
    const titleEl = document.getElementById("print-preview-title");
    const sheet = document.getElementById("print-preview-sheet");
    const paperSel = document.getElementById("print-preview-paper");
    const copyWrap = document.getElementById("print-preview-copy-wrap");
    const copySel = document.getElementById("print-preview-copy");
    const zoomSel = document.getElementById("print-preview-zoom");
    const btnPrint = document.getElementById("print-preview-btn-print");
    const btnPdf = document.getElementById("print-preview-btn-pdf");
    const btnTab = document.getElementById("print-preview-btn-tab");
    const btnClose = document.getElementById("print-preview-btn-close");
    const btnX = document.getElementById("print-preview-btn-x");

    const size = String(opts.size || "a4").toLowerCase();
    const orientation = String(opts.orientation || "portrait").toLowerCase();
    const title = opts.title || "Print Preview";
    const extraCss = String(opts.extraCss || "");
    const rawHtml = String(opts.html || "");

    studioState = {
      title,
      html: rawHtml,
      baseHtml: rawHtml,
      extraCss,
      sourceUrl: String(opts.sourceUrl || ""),
      isMultiCopy: false,
      size,
      orientation
    };

    const styleTag = extraCss ? `<style>${extraCss}</style>` : "";
    const combinedHtml = styleTag + rawHtml;

    const r = root();
    r.innerHTML = combinedHtml;

    if (modal && sheet) {
      if (titleEl) titleEl.textContent = title;
      sheet.innerHTML = combinedHtml;
      sheet.setAttribute("data-size", size);
      sheet.setAttribute("data-orientation", orientation);
      syncPageStyleRule(size, orientation);

      if (paperSel) {
        const thermalOpt = paperSel.querySelector('option[value="thermal-portrait"]');
        if (thermalOpt) thermalOpt.hidden = size !== "thermal";
        const val = `${size}-${orientation}`;
        if ([...paperSel.options].some((o) => o.value === val)) {
          paperSel.value = val;
        } else {
          paperSel.value = "a4-portrait";
        }
        paperSel.onchange = () => {
          const [s, o] = paperSel.value.split("-");
          studioState.size = s || "a4";
          studioState.orientation = o || "portrait";
          sheet.setAttribute("data-size", studioState.size);
          sheet.setAttribute("data-orientation", studioState.orientation);
          syncPageStyleRule(studioState.size, studioState.orientation);
          requestAnimationFrame(applySheetTransform);
        };
      }

      if (copyWrap && copySel) {
        const hasBadgeSlot = Boolean(sheet.querySelector("[data-doc-copy-badge]")) || Boolean(opts.supportsCopySelector);
        copyWrap.hidden = !hasBadgeSlot;
        copySel.querySelectorAll('option[data-custom-copy="true"]').forEach((opt) => opt.remove());
        if (hasBadgeSlot) {
          if (opts.defaultCopy !== undefined) {
            const targetVal = String(opts.defaultCopy);
            if (targetVal && ![...copySel.options].some((o) => o.value === targetVal)) {
              const customOpt = document.createElement("option");
              customOpt.value = targetVal;
              customOpt.textContent = targetVal;
              customOpt.setAttribute("data-custom-copy", "true");
              copySel.insertBefore(customOpt, copySel.firstChild);
            }
            copySel.value = targetVal;
          }
          const applyCopyMode = () => {
            const mode = copySel.value;
            studioState.isMultiCopy = mode === "ALL_3";
            const rendered = buildCopyAwareHtml(studioState.baseHtml, mode);
            studioState.html = rendered;
            sheet.innerHTML = styleTag + rendered;
            r.innerHTML = styleTag + rendered;
            requestAnimationFrame(applySheetTransform);
          };
          applyCopyMode();
          copySel.onchange = applyCopyMode;
        }
      }

      if (zoomSel) {
        zoomSel.onchange = applySheetTransform;
      }

      if (btnPrint) btnPrint.onclick = () => window.print();
      if (btnPdf) btnPdf.onclick = downloadCurrentPdf;
      if (btnTab) btnTab.onclick = openStandaloneTabFromStudio;

      const close = () => { modal.hidden = true; };
      if (btnClose) btnClose.onclick = close;
      if (btnX) btnX.onclick = close;

      modal.hidden = false;
      requestAnimationFrame(applySheetTransform);
    } else {
      syncPageStyleRule(size, orientation);
      window.print();
    }
  }
  window.openPrintPreview = openPrintPreview;

  window.openServerPrintPreview = async function openServerPrintPreview(url, opts = {}) {
    if (opts.directNewTab) {
      window.open(url, "_blank");
      return;
    }
    try {
      const resp = await fetch(url, { credentials: "same-origin" });
      if (!resp.ok) {
        const errText = await resp.text();
        const msg = errText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        showInfo(msg || `Could not load print document (HTTP ${resp.status}).`);
        return;
      }
      const htmlText = await resp.text();
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlText, "text/html");
      const docTitle = opts.title || (doc.title || "Print Preview").trim();
      const sizeAttr = (doc.body && doc.body.getAttribute("data-print-size")) || opts.size || "a4";
      const orientAttr = (doc.body && doc.body.getAttribute("data-print-orientation")) || opts.orientation || "portrait";

      const styles = [...doc.querySelectorAll("style")]
        .map((s) => s.textContent || "")
        .join("\n")
        .replace(/@page\s*\{[^}]*\}/gi, "")
        .replace(/body\.standalone-print-body[\s\S]*?\.standalone-sheet-wrap\s*\{[^}]*\}/gi, "");

      const wrap = doc.querySelector(".standalone-sheet-wrap") || doc.body;
      const clone = wrap.cloneNode(true);
      clone.querySelectorAll(".no-print").forEach((el) => el.remove());

      openPrintPreview({
        title: docTitle,
        html: clone.innerHTML,
        extraCss: styles,
        size: sizeAttr.toLowerCase(),
        orientation: orientAttr.toLowerCase(),
        supportsCopySelector: opts.supportsCopySelector,
        defaultCopy: opts.defaultCopy,
        sourceUrl: url
      });
    } catch (err) {
      window.open(url, "_blank");
    }
  };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const modal = document.getElementById("print-preview-modal");
      if (modal && !modal.hidden) modal.hidden = true;
    }
  });

  function enquiryLines() {
    return [...document.querySelectorAll("#enq-grid tbody tr")].map((row, index) => ({
      sl: index + 1,
      code: (row.querySelector("[data-code]") || {}).value || "",
      name: (row.querySelector("[data-name]") || {}).value || "",
      uom: (row.querySelector("[data-uom]") || {}).value || "",
      moq: (row.querySelector("[data-moq]") || {}).value || "",
      rate: (row.querySelector("[data-rate]") || {}).value || "",
      amount: (row.querySelector("[data-amt]") || {}).value || ""
    })).filter((line) => line.code.trim() || line.name.trim());
  }

  function enquiryDocument(company) {
    const comp = companyContext(company);
    const vendor = document.querySelector("#enq-vendor");
    const chosen = vendor ? vendor.options[vendor.selectedIndex] : null;
    const lines = enquiryLines();
    const total = Number(document.querySelector("#enq-total")?.value || 0);
    const addressLines = splitMarked(chosen ? chosen.dataset.addr || "" : "");
    const enqNo = `${document.querySelector("#enq-prefix")?.value || ""} ${document.querySelector("#enq-no")?.value || ""}`.trim();
    const enqDate = fmtDate(document.querySelector("#enq-date")?.value);
    const note = document.querySelector("#enq-cert")?.checked
      ? "Note: Enclose Test Certificate / Warranty Card along with Material Supply."
      : "";

    return `
      <div class="doc-sheet">
        ${masthead(comp, { kicker: "Request For Quotation", title: "ENQUIRY", subtitle: enqNo })}
        <div class="doc-meta-grid">
          ${partyCard("Vendor / Supplier", {
            name: chosen ? chosen.textContent.trim() : "-",
            address: addressLines.join("\n"),
            code: chosen ? (chosen.dataset.cust || "").trim() : "",
            attn: document.querySelector("#enq-attn")?.value.trim() || ""
          })}
          ${metaCard("Enquiry Reference", [
            ["Enquiry No.", enqNo, true],
            ["Enquiry Date", enqDate],
            ["Vendor Code", chosen ? (chosen.dataset.cust || "").trim() : ""],
            ["Currency", "INR (Rs.)"]
          ])}
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th class="doc-center" style="width:36px;">Sl</th>
              <th style="width:130px;">Item Code / Part No.</th>
              <th>Item / Component Description</th>
              <th class="doc-center" style="width:52px;">UOM</th>
              <th class="doc-num" style="width:72px;">MOQ</th>
              <th class="doc-num" style="width:78px;">Rate</th>
              <th class="doc-num" style="width:92px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${lines.map((l) => `
              <tr>
                <td class="doc-center">${l.sl}</td>
                <td class="doc-item-code">${esc(l.code)}</td>
                <td class="doc-item-desc">${esc(l.name)}</td>
                <td class="doc-center">${esc(l.uom)}</td>
                <td class="doc-num">${esc(l.moq)}</td>
                <td class="doc-num">${fmtNum(l.rate, 2)}</td>
                <td class="doc-num"><strong>${fmtNum(l.amount, 2)}</strong></td>
              </tr>
            `).join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="6" class="doc-num">Total Enquiry Value</td>
              <td class="doc-num">${fmtRs(total)}</td>
            </tr>
          </tfoot>
        </table>
        <div class="doc-words-bar">
          <strong>Amount in Words</strong>
          ${esc(wordsINR(total))}
        </div>
        ${note ? `<div class="doc-note-alert">${esc(note)}</div>` : ""}
        ${signatures(comp, { leftLabel: "Purchase Department", rightLabel: "Authorised Signatory" })}
      </div>
    `;
  }

  async function printEnquiry() {
    const save = document.querySelector("#enq-save");
    const modify = document.querySelector("#enq-modify");
    if (modify && modify.disabled) {
      if (await askYes("Do you want to save changes?")) {
        if (save) save.click();
        return;
      }
    }
    if (!enquiryLines().length) return showInfo("No data to Print...");
    const response = await fetch("/api/print-head");
    const company = await response.json();
    if (!response.ok || company.error) return showInfo(company.error || missing);
    openPrintPreview({
      title: "Enquiry",
      html: enquiryDocument(company),
      size: "a4",
      orientation: "portrait"
    });
  }

  window.smartPrint = async function smartPrint(section) {
    if (!section || section.hidden) return;
    if (section.id === "enq") return printEnquiry();
    let headData = { head: "Tamba ERP" };
    try {
      const response = await fetch("/api/print-head");
      if (response.ok) {
        const data = await response.json();
        if (data && data.head) headData = data;
      }
    } catch (e) {}

    const comp = companyContext(headData);
    const title = (section.querySelector("h1, h2, legend")?.textContent || "Document Print").replace(/✕/g, "").trim();

    const tables = [...section.querySelectorAll("table")];
    let bodyHtml = "";
    if (tables.length) {
      bodyHtml = tables.map((tbl) => {
        const clone = tbl.cloneNode(true);
        copyValues(tbl, clone);
        clone.classList.add("doc-table");
        clone.querySelectorAll("button, .item-menu").forEach((el) => el.remove());
        return clone.outerHTML;
      }).join("");
    } else {
      const pairs = [...section.querySelectorAll("label")].map((lbl) => {
        const inp = lbl.querySelector("input, select, textarea");
        const name = lbl.cloneNode(true);
        name.querySelectorAll("input, select, textarea").forEach((x) => x.remove());
        let val = "";
        if (inp) {
          if (inp.type === "checkbox" || inp.type === "radio") val = inp.checked ? "Yes" : "No";
          else if (inp.tagName === "SELECT") val = inp.options[inp.selectedIndex]?.textContent || "";
          else val = inp.value || "";
        }
        return [name.textContent.trim(), val.trim()];
      }).filter(([k, v]) => k && v);
      bodyHtml = `<div class="doc-card"><div class="doc-card-label">${esc(title)} Details</div><table class="doc-kv-table">${kvRows(pairs)}</table></div>`;
    }

    const docHtml = `
      <div class="doc-sheet">
        ${masthead(comp, { kicker: "ERP Record Printout", title })}
        ${bodyHtml}
        ${signatures(comp)}
      </div>
    `;
    openPrintPreview({ title, html: docHtml, size: "a4", orientation: "portrait" });
  };

  window.addEventListener("beforeprint", () => {
    let r = document.getElementById("print-root");
    if (!r || !r.innerHTML.trim()) {
      const visible = [...document.querySelectorAll("section:not([hidden]), .popup:not([hidden]), .modal:not([hidden])")].filter((el) => {
        const style = window.getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      });
      const topSection = visible[visible.length - 1];
      if (topSection) {
        r = root();
        const copy = topSection.cloneNode(true);
        copyValues(topSection, copy);
        copy.querySelectorAll("button, .actions, .corres, .item-menu, input[type='file']").forEach((el) => el.remove());
        r.innerHTML = `<div class="doc-sheet">${copy.innerHTML}</div>`;
      }
    }
  });
})();
