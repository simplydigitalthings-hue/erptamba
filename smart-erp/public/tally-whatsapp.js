(function () {
  "use strict";

  const state = {
    tab: "tally-sync",
    busy: false,
    reqSeq: 0,
    statusMsg: "",
    statusType: "info",
    // Tally Sync state
    tallyTypes: { sales: true, purchase: true, receipt: true, payment: true },
    dateFrom: "",
    dateTo: "",
    tallyConfig: null,
    tallySummary: null,
    tallyVouchers: [],
    tallyBatches: [],
    // WhatsApp Desk state
    waDocType: "invoice",
    waSearch: "",
    waDocs: [],
    waLogs: [],
    waSelectedDoc: null,
    waPhone: "",
    waNote: "",
    waMessage: "",
    waUrl: ""
  };

  const DOC_TYPES = [
    { key: "invoice", label: "Tax Invoice" },
    { key: "dc", label: "Delivery Challan" },
    { key: "quote", label: "Quotation" },
    { key: "po", label: "Purchase Order" },
    { key: "packing", label: "Packing List" },
    { key: "overdue_reminder", label: "Overdue Reminder" },
    { key: "owner_summary", label: "Owner Daily Summary" }
  ];

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtINR(n) {
    const v = Number(n) || 0;
    return v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtDateTime(val) {
    if (!val) return "-";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  }

  function setStatus(msg, type = "info") {
    state.statusMsg = msg;
    state.statusType = type;
    const el = document.getElementById("tw-status-bar");
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.className = "tw-status" + (type === "err" ? " tw-status-err" : type === "ok" ? " tw-status-ok" : "");
    el.textContent = msg;
  }

  async function apiJson(url, opts) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      ...(opts || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  async function loadTallyPreview() {
    const selectedTypes = Object.keys(state.tallyTypes).filter((k) => state.tallyTypes[k]);
    const params = new URLSearchParams();
    params.set("types", selectedTypes.length ? selectedTypes.join(",") : "sales,purchase,receipt,payment");
    if (state.dateFrom) params.set("dateFrom", state.dateFrom);
    if (state.dateTo) params.set("dateTo", state.dateTo);

    const data = await apiJson(`/api/tally/preview?${params.toString()}`);
    state.tallyConfig = data.config || null;
    state.tallySummary = data.summary || null;
    state.tallyVouchers = Array.isArray(data.vouchers) ? data.vouchers : [];
    state.tallyBatches = Array.isArray(data.batches) ? data.batches : [];
  }

  async function loadWhatsAppDocs() {
    const seq = ++state.reqSeq;
    const params = new URLSearchParams();
    params.set("docType", state.waDocType);
    if (state.waSearch) params.set("q", state.waSearch);

    const data = await apiJson(`/api/whatsapp/docs?${params.toString()}`);
    if (seq !== state.reqSeq) return false;
    state.waDocs = Array.isArray(data.docs) ? data.docs : [];
    state.waLogs = Array.isArray(data.logs) ? data.logs : [];

    if (state.waDocType === "owner_summary" && data.payload) {
      state.waSelectedDoc = data.summary || { docNo: "DAILY" };
      state.waMessage = data.payload.text || "";
      state.waUrl = data.payload.waUrl || "";
    } else if (state.waSelectedDoc) {
      const match = state.waDocs.find((d) => String(d.id) === String(state.waSelectedDoc.id) && d.docType === state.waDocType);
      if (!match) {
        state.waSelectedDoc = null;
        state.waMessage = "";
        state.waUrl = "";
      }
    }
    return true;
  }

  async function selectWhatsAppDoc(doc, opts) {
    const preservePhone = Boolean(opts && opts.preservePhone);
    const seq = ++state.reqSeq;
    state.waSelectedDoc = doc;
    if (!preservePhone) {
      state.waPhone = doc.phone || "";
    }
    try {
      const data = await apiJson("/api/whatsapp/prepare", {
        method: "POST",
        body: JSON.stringify({
          docType: state.waDocType,
          doc,
          phone: state.waPhone,
          customNote: state.waNote,
          logShare: false
        })
      });
      if (seq !== state.reqSeq) return; // Discard stale response
      state.waMessage = data.text || "";
      state.waUrl = data.waUrl || "";
      renderBody();
    } catch (err) {
      if (seq === state.reqSeq) setStatus(err.message, "err");
    }
  }

  async function downloadTallyXml(mode) {
    if (state.busy) return;
    state.busy = true;
    setStatus(mode === "masters" ? "Generating TallyPrime Masters XML..." : "Generating TallyPrime Vouchers XML...");
    try {
      const selectedTypes = Object.keys(state.tallyTypes).filter((k) => state.tallyTypes[k]);
      if (mode !== "masters" && !selectedTypes.length) {
        throw new Error("Select at least one voucher type to export.");
      }
      const res = await fetch("/api/tally/export", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          types: selectedTypes,
          dateFrom: state.dateFrom || "",
          dateTo: state.dateTo || ""
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || `Export failed (${res.status})`);
      }
      const xmlText = await res.text();
      const disp = res.headers.get("Content-Disposition") || "";
      const fnMatch = disp.match(/filename="([^"]+)"/i);
      const fileName = fnMatch ? fnMatch[1] : `Tamba_TallyPrime_${mode}.xml`;
      const count = res.headers.get("X-Tally-Voucher-Count") || "0";

      const blob = new Blob([xmlText], { type: "application/xml;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);

      await loadTallyPreview();
      renderBody();
      setStatus(`Downloaded ${fileName} (${count} records). Import in TallyPrime via Alt+O > Import > Vouchers/Masters.`, "ok");
    } catch (err) {
      setStatus(err.message, "err");
    } finally {
      state.busy = false;
    }
  }

  async function saveTallyConfig(formEl) {
    if (state.busy) return;
    state.busy = true;
    setStatus("Saving TallyPrime ledger mapping...");
    try {
      const fd = new FormData(formEl);
      const payload = {};
      for (const [k, v] of fd.entries()) payload[k] = String(v).trim();
      const data = await apiJson("/api/tally/config", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      state.tallyConfig = data.config;
      renderBody();
      setStatus("TallyPrime ledger mapping saved.", "ok");
    } catch (err) {
      setStatus(err.message, "err");
    } finally {
      state.busy = false;
    }
  }

  function buildClientWaUrl(phone, text) {
    const token = String(phone || "").split(/[/,;|]|\bext\.?\b/i)[0] || "";
    let d = token.replace(/\D/g, "");
    if (d.startsWith("00")) d = d.slice(2);
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length === 10) d = "91" + d;
    const validPhone = d.length >= 10 && d.length <= 15 ? d : "";
    const enc = encodeURIComponent(String(text || "").slice(0, 4000));
    return validPhone ? `https://wa.me/${validPhone}?text=${enc}` : `https://wa.me/?text=${enc}`;
  }

  async function launchWhatsAppShare() {
    if (state.busy) return;
    const msgEl = document.getElementById("tw-wa-msg");
    const phoneEl = document.getElementById("tw-wa-phone");
    const overrideText = msgEl ? msgEl.value.trim() : state.waMessage;
    const phone = phoneEl ? phoneEl.value.trim() : state.waPhone;
    if (!overrideText) {
      setStatus("Select a document or generate a message before opening WhatsApp.", "err");
      return;
    }
    // Open WhatsApp synchronously inside user gesture to avoid popup blockers
    const directUrl = buildClientWaUrl(phone, overrideText);
    if (directUrl.startsWith("https://wa.me/")) {
      window.open(directUrl, "_blank", "noopener,noreferrer");
    }

    state.busy = true;
    try {
      const data = await apiJson("/api/whatsapp/prepare", {
        method: "POST",
        body: JSON.stringify({
          docType: state.waDocType,
          doc: state.waSelectedDoc || {},
          phone,
          customNote: state.waNote,
          overrideText,
          logShare: true
        })
      });
      state.waPhone = data.phone || phone;
      state.waMessage = data.text || overrideText;
      state.waUrl = data.waUrl || directUrl;
      if (data.log) {
        state.waLogs = [data.log, ...state.waLogs].slice(0, 30);
      }
      renderBody();
      setStatus("WhatsApp dispatch logged.", "ok");
    } catch (err) {
      setStatus(err.message, "err");
    } finally {
      state.busy = false;
    }
  }

  function renderTallySyncTab() {
    const s = state.tallySummary || {
      totalVouchers: 0, salesCount: 0, purchaseCount: 0, receiptCount: 0, paymentCount: 0,
      totalAmount: 0, customerCount: 0, vendorCount: 0
    };
    return `
      <div class="tw-kpi-row">
        <div class="tw-kpi">
          <span class="tw-kpi-label">Ready Vouchers</span>
          <span class="tw-kpi-val">${s.totalVouchers}</span>
          <span class="tw-kpi-sub">Sales ${s.salesCount} | Purchase ${s.purchaseCount} | Rcpt/Pay ${s.receiptCount + s.paymentCount}</span>
        </div>
        <div class="tw-kpi">
          <span class="tw-kpi-label">Total Batch Value</span>
          <span class="tw-kpi-val">Rs. ${fmtINR(s.totalAmount)}</span>
          <span class="tw-kpi-sub">100% double-entry balanced XML</span>
        </div>
        <div class="tw-kpi">
          <span class="tw-kpi-label">Party Ledgers</span>
          <span class="tw-kpi-val">${s.customerCount + s.vendorCount}</span>
          <span class="tw-kpi-sub">${s.customerCount} Debtors | ${s.vendorCount} Creditors</span>
        </div>
        <div class="tw-kpi">
          <span class="tw-kpi-label">Tally Company</span>
          <span class="tw-kpi-val" style="font-size:15px;">${esc((state.tallyConfig && state.tallyConfig.company_name) || "Not Configured")}</span>
          <span class="tw-kpi-sub">Idempotent GUIDs prevent duplicates</span>
        </div>
      </div>

      <div class="tw-card">
        <div class="tw-card-head">
          <h3 class="tw-card-title">1-Click TallyPrime XML Export</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="tw-btn" id="tw-btn-refresh-tally">Refresh Preview</button>
            <button type="button" class="tw-btn" id="tw-btn-export-masters">Export Masters XML</button>
            <button type="button" class="tw-btn tw-btn-primary" id="tw-btn-export-vouchers">Download Vouchers XML</button>
          </div>
        </div>

        <div class="tw-toolbar">
          <div class="tw-field">
            <label for="tw-date-from">From Date (Optional)</label>
            <input type="date" id="tw-date-from" class="tw-input" value="${esc(state.dateFrom)}" />
          </div>
          <div class="tw-field">
            <label for="tw-date-to">To Date (Optional)</label>
            <input type="date" id="tw-date-to" class="tw-input" value="${esc(state.dateTo)}" />
          </div>
          <div class="tw-checks">
            ${["sales", "purchase", "receipt", "payment"].map((k) => `
              <label class="tw-check">
                <input type="checkbox" data-tally-type="${k}" ${state.tallyTypes[k] ? "checked" : ""} />
                <span>${k.charAt(0).toUpperCase() + k.slice(1)}</span>
              </label>
            `).join("")}
          </div>
        </div>

        <div class="tw-table-wrap">
          <table class="tw-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Voucher No</th>
                <th>Date</th>
                <th>Party Ledger</th>
                <th class="tw-num">Taxable (Rs.)</th>
                <th class="tw-num">GST (Rs.)</th>
                <th class="tw-num">Total (Rs.)</th>
              </tr>
            </thead>
            <tbody>
              ${state.tallyVouchers.length ? state.tallyVouchers.map((v) => {
                const gst = (Number(v.cgstAmount) || 0) + (Number(v.sgstAmount) || 0) + (Number(v.igstAmount) || 0);
                const pillCls = "tw-pill tw-pill-" + esc(String(v.voucherType || "").toLowerCase().replace(/[^a-z]/g, ""));
                const warnBadge = v.taxMismatch ? ` <span class="tw-pill tw-pill-purchase" title="Total differs from Taxable + GST by more than Rs. 1; XML balances via Sales/Purchase ledger">Check Tax</span>` : "";
                return `
                  <tr>
                    <td><span class="${pillCls}">${esc(v.voucherType)}</span>${warnBadge}</td>
                    <td><strong>${esc(v.voucherNo)}</strong></td>
                    <td>${esc(v.date)}</td>
                    <td>${esc(v.partyName)}</td>
                    <td class="tw-num">${fmtINR(v.taxableAmount)}</td>
                    <td class="tw-num">${fmtINR(gst)}</td>
                    <td class="tw-num"><strong>${fmtINR(v.totalAmount)}</strong></td>
                  </tr>
                `;
              }).join("") : `<tr><td colspan="7" class="tw-empty">No vouchers match the selected filters in this Financial Year.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="tw-card">
        <div class="tw-card-head">
          <h3 class="tw-card-title">Recent TallyPrime Export Batches</h3>
        </div>
        <div class="tw-table-wrap">
          <table class="tw-table">
            <thead>
              <tr>
                <th>Exported At</th>
                <th>File Name</th>
                <th>Scope</th>
                <th class="tw-num">Records</th>
                <th class="tw-num">Value (Rs.)</th>
                <th>Exported By</th>
              </tr>
            </thead>
            <tbody>
              ${state.tallyBatches.length ? state.tallyBatches.map((b) => `
                <tr>
                  <td>${esc(fmtDateTime(b.created_at))}</td>
                  <td><code>${esc(b.file_name)}</code></td>
                  <td><span class="tw-pill">${esc(b.export_type)}</span></td>
                  <td class="tw-num">${Number(b.voucher_count) || 0}</td>
                  <td class="tw-num">${fmtINR(b.total_amount)}</td>
                  <td>${esc(b.exported_by || "-")}</td>
                </tr>
              `).join("") : `<tr><td colspan="6" class="tw-empty">No XML export batches recorded yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderTallyConfigTab() {
    const c = state.tallyConfig || {};
    const fields = [
      ["company_name", "Tally Company Name (exact match in TallyPrime)", "e.g. Grey Industries"],
      ["sales_ledger", "Sales Account Ledger", "Sales - GST"],
      ["purchase_ledger", "Purchase Account Ledger", "Purchase - GST"],
      ["cgst_output_ledger", "Output CGST Ledger", "Output CGST"],
      ["sgst_output_ledger", "Output SGST Ledger", "Output SGST"],
      ["igst_output_ledger", "Output IGST Ledger", "Output IGST"],
      ["cgst_input_ledger", "Input CGST Ledger", "Input CGST"],
      ["sgst_input_ledger", "Input SGST Ledger", "Input SGST"],
      ["igst_input_ledger", "Input IGST Ledger", "Input IGST"],
      ["roundoff_ledger", "Round Off Ledger", "Round Off"],
      ["default_bank_ledger", "Default Bank Ledger", "Bank Account"],
      ["cash_ledger", "Cash Ledger", "Cash"]
    ];
    return `
      <form id="tw-config-form" class="tw-card">
        <div class="tw-card-head">
          <div>
            <h3 class="tw-card-title">TallyPrime Ledger Name Mapping</h3>
            <div class="tw-sub">Match these ledger names to your CA's TallyPrime chart of accounts for zero-error imports.</div>
          </div>
          <button type="submit" class="tw-btn tw-btn-primary">Save Ledger Mapping</button>
        </div>
        <div class="tw-grid-2">
          ${fields.map(([key, label, ph]) => `
            <div class="tw-field">
              <label for="tw-cfg-${key}">${esc(label)}</label>
              <input id="tw-cfg-${key}" name="${esc(key)}" class="tw-input" value="${esc(c[key] || "")}" placeholder="${esc(ph)}" />
            </div>
          `).join("")}
        </div>
      </form>
    `;
  }

  function renderWhatsAppTab() {
    const isOwnerSummary = state.waDocType === "owner_summary";
    return `
      <div class="tw-card">
        <div class="tw-card-head">
          <div>
            <h3 class="tw-card-title">WhatsApp Business Document Desk</h3>
            <div class="tw-sub">Pick any live ERP document, review or edit the message, and send in 1 click via WhatsApp Web / Desktop.</div>
          </div>
          <div class="tw-doc-pills">
            ${DOC_TYPES.map((t) => `
              <button type="button" class="tw-doc-pill ${state.waDocType === t.key ? "active" : ""}" data-wa-doctype="${t.key}">${esc(t.label)}</button>
            `).join("")}
          </div>
        </div>

        <div class="tw-split">
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${isOwnerSummary ? `
              <div class="tw-card" style="padding:12px;">
                <div class="tw-card-title" style="margin-bottom:6px;">Live Factory Daily Pulse</div>
                <div class="tw-sub">Pulled directly from today's Sales Invoices, Open Receivables, Pending Vendor Payables, Packing Consignments, and Brass Mandi Rate.</div>
                <div style="margin-top:10px;">
                  <button type="button" class="tw-btn tw-btn-primary" id="tw-btn-refresh-wa">Refresh Live Owner Summary</button>
                </div>
              </div>
            ` : `
              <div class="tw-toolbar">
                <div class="tw-field" style="flex:1;">
                  <label for="tw-wa-search">Search Document No. or Party Name</label>
                  <input id="tw-wa-search" class="tw-input" value="${esc(state.waSearch)}" placeholder="Type invoice, DC, quote, PO, or customer name..." />
                </div>
                <button type="button" class="tw-btn" id="tw-btn-refresh-wa">Search</button>
              </div>
              <div class="tw-table-wrap" style="max-height:360px;overflow-y:auto;">
                <table class="tw-table">
                  <thead>
                    <tr>
                      <th>Doc No</th>
                      <th>Date</th>
                      <th>Party</th>
                      <th class="tw-num">Amount / Qty</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${state.waDocs.length ? state.waDocs.map((d, idx) => {
                      const isSel = state.waSelectedDoc && String(state.waSelectedDoc.id) === String(d.id) && state.waSelectedDoc.docType === d.docType;
                      const metric = d.docType === "packing"
                        ? `${d.totalQty || 0} pcs`
                        : (d.docType === "overdue_reminder" ? `Due Rs. ${fmtINR(d.balanceAmount)} (${d.daysOverdue}d)` : (d.totalAmount ? `Rs. ${fmtINR(d.totalAmount)}` : (d.totalQty ? `${d.totalQty} pcs` : "-")));
                      return `
                        <tr class="${isSel ? "tw-row-selected" : ""}">
                          <td><strong>${esc(d.docNo)}</strong></td>
                          <td>${esc(d.docDate || "-")}</td>
                          <td>${esc(d.partyName || "-")}</td>
                          <td class="tw-num">${esc(metric)}</td>
                          <td><button type="button" class="tw-btn" data-wa-pick="${idx}">Select</button></td>
                        </tr>
                      `;
                    }).join("") : `<tr><td colspan="5" class="tw-empty">No records found for this document type.</td></tr>`}
                  </tbody>
                </table>
              </div>
            `}
          </div>

          <div class="tw-card" style="padding:14px;">
            <div class="tw-card-title">Compose &amp; Send via WhatsApp</div>
            <div class="tw-grid-2">
              <div class="tw-field">
                <label for="tw-wa-phone">Recipient WhatsApp Number</label>
                <input id="tw-wa-phone" class="tw-input" value="${esc(state.waPhone)}" placeholder="10-digit mobile (auto-adds +91)" />
              </div>
              <div class="tw-field">
                <label for="tw-wa-note">Optional Custom Note</label>
                <input id="tw-wa-note" class="tw-input" value="${esc(state.waNote)}" placeholder="e.g. LR attached / urgent dispatch" />
              </div>
            </div>
            <div class="tw-field">
              <label for="tw-wa-msg">Message Preview (Editable)</label>
              <textarea id="tw-wa-msg" class="tw-textarea" placeholder="Select a document on the left to generate a ready-to-send WhatsApp message...">${esc(state.waMessage)}</textarea>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
              <button type="button" class="tw-btn" id="tw-btn-copy-wa">Copy Message</button>
              <button type="button" class="tw-btn tw-btn-success" id="tw-btn-open-wa">Open in WhatsApp</button>
            </div>
          </div>
        </div>
      </div>

      <div class="tw-card">
        <div class="tw-card-head">
          <h3 class="tw-card-title">Recent WhatsApp Dispatches</h3>
        </div>
        <div class="tw-table-wrap">
          <table class="tw-table">
            <thead>
              <tr>
                <th>Sent At</th>
                <th>Type</th>
                <th>Doc No</th>
                <th>Party</th>
                <th>Phone</th>
                <th>Sent By</th>
              </tr>
            </thead>
            <tbody>
              ${state.waLogs.length ? state.waLogs.map((l) => `
                <tr>
                  <td>${esc(fmtDateTime(l.created_at))}</td>
                  <td><span class="tw-pill">${esc(l.doc_type)}</span></td>
                  <td><strong>${esc(l.doc_no || "-")}</strong></td>
                  <td>${esc(l.party_name || "-")}</td>
                  <td>${esc(l.phone || "-")}</td>
                  <td>${esc(l.shared_by || "-")}</td>
                </tr>
              `).join("") : `<tr><td colspan="6" class="tw-empty">No WhatsApp dispatches logged yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderBody() {
    const body = document.getElementById("tally-whatsapp-body");
    if (!body) return;

    document.querySelectorAll("#tally-whatsapp-hub .tw-tab").forEach((btn) => {
      const active = btn.getAttribute("data-tab") === state.tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    let html = `<div id="tw-status-bar" class="tw-status" hidden></div>`;
    if (state.tab === "tally-sync") html += renderTallySyncTab();
    else if (state.tab === "tally-config") html += renderTallyConfigTab();
    else html += renderWhatsAppTab();

    body.innerHTML = html;
    if (state.statusMsg) setStatus(state.statusMsg, state.statusType);
    bindBodyEvents();
  }

  function bindBodyEvents() {
    const body = document.getElementById("tally-whatsapp-body");
    if (!body) return;

    const dfInput = body.querySelector("#tw-date-from");
    if (dfInput) dfInput.addEventListener("change", () => { state.dateFrom = dfInput.value; });

    const dtInput = body.querySelector("#tw-date-to");
    if (dtInput) dtInput.addEventListener("change", () => { state.dateTo = dtInput.value; });

    const btnRefreshTally = body.querySelector("#tw-btn-refresh-tally");
    if (btnRefreshTally) {
      btnRefreshTally.addEventListener("click", async () => {
        const df = body.querySelector("#tw-date-from");
        const dt = body.querySelector("#tw-date-to");
        state.dateFrom = df ? df.value : "";
        state.dateTo = dt ? dt.value : "";
        setStatus("Refreshing TallyPrime preview...");
        try {
          await loadTallyPreview();
          renderBody();
          setStatus(`Loaded ${state.tallyVouchers.length} voucher(s) ready for TallyPrime XML.`, "ok");
        } catch (err) {
          setStatus(err.message, "err");
        }
      });
    }

    body.querySelectorAll("input[data-tally-type]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const key = cb.getAttribute("data-tally-type");
        state.tallyTypes[key] = cb.checked;
      });
    });

    const btnExportVouchers = body.querySelector("#tw-btn-export-vouchers");
    if (btnExportVouchers) btnExportVouchers.addEventListener("click", () => downloadTallyXml("vouchers"));

    const btnExportMasters = body.querySelector("#tw-btn-export-masters");
    if (btnExportMasters) btnExportMasters.addEventListener("click", () => downloadTallyXml("masters"));

    const cfgForm = body.querySelector("#tw-config-form");
    if (cfgForm) {
      cfgForm.addEventListener("submit", (e) => {
        e.preventDefault();
        saveTallyConfig(cfgForm);
      });
    }

    body.querySelectorAll("button[data-wa-doctype]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const prevType = state.waDocType;
        const nextType = btn.getAttribute("data-wa-doctype");
        state.waDocType = nextType;
        setStatus("");
        try {
          const ok = await loadWhatsAppDocs();
          if (ok === false) return;
          if (nextType !== "owner_summary") {
            state.waSelectedDoc = null;
            state.waMessage = "";
            state.waPhone = "";
          }
          renderBody();
        } catch (err) {
          state.waDocType = prevType;
          renderBody();
          setStatus(err.message, "err");
        }
      });
    });

    const btnRefreshWa = body.querySelector("#tw-btn-refresh-wa");
    if (btnRefreshWa) {
      btnRefreshWa.addEventListener("click", async () => {
        const searchEl = body.querySelector("#tw-wa-search");
        state.waSearch = searchEl ? searchEl.value.trim() : "";
        try {
          await loadWhatsAppDocs();
          renderBody();
        } catch (err) {
          setStatus(err.message, "err");
        }
      });
    }

    const searchInput = body.querySelector("#tw-wa-search");
    if (searchInput) {
      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const btn = body.querySelector("#tw-btn-refresh-wa");
          if (btn) btn.click();
        }
      });
    }

    body.querySelectorAll("button[data-wa-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-wa-pick"));
        const doc = state.waDocs[idx];
        if (doc) selectWhatsAppDoc(doc);
      });
    });

    const noteEl = body.querySelector("#tw-wa-note");
    if (noteEl) {
      noteEl.addEventListener("change", () => {
        state.waNote = noteEl.value.trim();
        if (state.waSelectedDoc) selectWhatsAppDoc(state.waSelectedDoc, { preservePhone: true });
      });
    }

    const phoneEl = body.querySelector("#tw-wa-phone");
    if (phoneEl) {
      phoneEl.addEventListener("input", () => {
        state.waPhone = phoneEl.value;
      });
    }

    const msgEl = body.querySelector("#tw-wa-msg");
    if (msgEl) {
      msgEl.addEventListener("input", () => {
        state.waMessage = msgEl.value;
      });
    }

    const btnCopyWa = body.querySelector("#tw-btn-copy-wa");
    if (btnCopyWa) {
      btnCopyWa.addEventListener("click", async () => {
        const text = (body.querySelector("#tw-wa-msg") || {}).value || state.waMessage;
        if (!text) {
          setStatus("Nothing to copy yet.", "err");
          return;
        }
        try {
          await navigator.clipboard.writeText(text);
          setStatus("WhatsApp message copied to clipboard.", "ok");
        } catch (_) {
          setStatus("Clipboard copy blocked by browser; please copy directly from the preview box.", "err");
        }
      });
    }

    const btnOpenWa = body.querySelector("#tw-btn-open-wa");
    if (btnOpenWa) btnOpenWa.addEventListener("click", launchWhatsAppShare);
  }

  async function switchTab(tabKey) {
    state.tab = tabKey;
    setStatus("");
    try {
      if (tabKey === "tally-sync" || tabKey === "tally-config") {
        await loadTallyPreview();
      } else {
        await loadWhatsAppDocs();
      }
      renderBody();
    } catch (err) {
      renderBody();
      setStatus(err.message, "err");
    }
  }

  async function openTallyWhatsAppHub(initialTab) {
    const panel = document.getElementById("tally-whatsapp-hub");
    if (!panel) return;
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    panel.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(panel);
    await switchTab(initialTab || state.tab || "tally-sync");
  }

  function closeTallyWhatsAppHub() {
    const panel = document.getElementById("tally-whatsapp-hub");
    if (!panel) return;
    panel.hidden = true;
    if (typeof window.erpDeactivatePanel === "function") window.erpDeactivatePanel(panel);
  }

  function init() {
    const panel = document.getElementById("tally-whatsapp-hub");
    if (!panel) return;
    const closeBtn = document.getElementById("tw-btn-close");
    if (closeBtn) closeBtn.addEventListener("click", closeTallyWhatsAppHub);

    panel.querySelectorAll(".tw-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !panel.hidden) {
        closeTallyWhatsAppHub();
      }
    });
  }

  window.openTallyWhatsAppHub = openTallyWhatsAppHub;
  window.closeTallyWhatsAppHub = closeTallyWhatsAppHub;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
