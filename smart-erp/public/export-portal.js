(function () {
  "use strict";

  const state = {
    tab: "shipments",
    busy: false,
    reqSeq: 0,
    canDelete: false,
    statusMsg: "",
    statusType: "info",
    company: null,
    kpis: null,
    shipments: [],
    sources: { pos: [], invoices: [], packings: [], customers: [] },
    tokens: [],
    editingId: null,
    form: blankForm()
  };

  function localIsoToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function blankForm() {
    return {
      id: null,
      shipment_no: "",
      shipment_date: localIsoToday(),
      po_id: "",
      po_no: "",
      invoice_id: "",
      invoice_no: "",
      packing_id: "",
      packing_no: "",
      customer_id: "",
      customer_name: "",
      buyer_country: "",
      currency: "USD",
      incoterm: "FOB",
      port_of_loading: "",
      port_of_discharge: "",
      final_destination: "",
      vessel_flight: "",
      shipping_bill_no: "",
      shipping_bill_date: "",
      bl_awb_no: "",
      lut_no: "",
      hs_code_summary: "",
      fob_value_fx: "",
      freight_fx: "",
      insurance_fx: "",
      invoice_fx_rate: "",
      realized_fx_rate: "",
      realized_date: "",
      firc_no: "",
      rodtep_pct: "",
      drawback_pct: "",
      status: "DRAFT",
      remarks: ""
    };
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmt2(n) {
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
    const el = document.getElementById("ep-status-bar");
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.className = "ep-status" + (type === "err" ? " ep-status-err" : type === "ok" ? " ep-status-ok" : "");
    el.textContent = msg;
  }

  async function apiJson(url, opts) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      ...(opts || {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error || `Request failed (${res.status})`);
    return data;
  }

  async function loadOverview() {
    const seq = ++state.reqSeq;
    const data = await apiJson("/api/export/overview");
    if (seq !== state.reqSeq) return false;
    state.canDelete = Boolean(data.canDelete);
    state.company = data.company || null;
    state.kpis = data.kpis || null;
    state.shipments = Array.isArray(data.shipments) ? data.shipments : [];
    state.sources = data.sources || { pos: [], invoices: [], packings: [], customers: [] };
    state.tokens = Array.isArray(data.tokens) ? data.tokens : [];
    return true;
  }

  function previewCommercials(f) {
    const term = String(f.incoterm || "FOB").toUpperCase();
    const fob = Number(f.fob_value_fx) || 0;
    const freight = Number(f.freight_fx) || 0;
    const insurance = Number(f.insurance_fx) || 0;
    const invRate = Number(f.invoice_fx_rate) || 0;
    const realRate = Number(f.realized_fx_rate) || 0;
    const rodtep = Number(f.rodtep_pct) || 0;
    const drawback = Number(f.drawback_pct) || 0;

    let invFx = fob;
    if (term === "CFR") invFx = fob + freight;
    else if (term === "CIF" || term === "DAP" || term === "DDP") invFx = fob + freight + insurance;

    const fobInr = invRate > 0 ? fob * invRate : 0;
    const invInr = invRate > 0 ? invFx * invRate : 0;
    const realInr = realRate > 0 ? invFx * realRate : 0;
    const fxDiff = invRate > 0 && realRate > 0 ? realInr - invInr : 0;
    const incentive = fobInr > 0 ? (fobInr * (rodtep + drawback)) / 100 : 0;

    return { invFx, invInr, realInr, fxDiff, incentive };
  }

  function renderShipmentsTab() {
    const f = state.form;
    const c = previewCommercials(f);
    const k = state.kpis || { shipmentCount: 0, totalInrValue: 0, realizedInrValue: 0, netFxGainLossInr: 0, totalIncentivesInr: 0, activePortalLinks: 0 };

    return `
      <div class="ep-kpi-row">
        <div class="ep-kpi">
          <span class="ep-kpi-label">Export Shipments</span>
          <span class="ep-kpi-val">${k.shipmentCount}</span>
          <span class="ep-kpi-sub">Active FY shipments</span>
        </div>
        <div class="ep-kpi">
          <span class="ep-kpi-label">Total Export Value (INR)</span>
          <span class="ep-kpi-val">Rs. ${fmt2(k.totalInrValue)}</span>
          <span class="ep-kpi-sub">Realized: Rs. ${fmt2(k.realizedInrValue)}</span>
        </div>
        <div class="ep-kpi">
          <span class="ep-kpi-label">Net FX Gain / Loss</span>
          <span class="ep-kpi-val">${k.netFxGainLossInr >= 0 ? "+" : ""}Rs. ${fmt2(k.netFxGainLossInr)}</span>
          <span class="ep-kpi-sub">Invoice rate vs FIRC realized rate</span>
        </div>
        <div class="ep-kpi">
          <span class="ep-kpi-label">RoDTEP + Drawback</span>
          <span class="ep-kpi-val">Rs. ${fmt2(k.totalIncentivesInr)}</span>
          <span class="ep-kpi-sub">${k.activePortalLinks} active buyer tracking link(s)</span>
        </div>
      </div>

      <form id="ep-shipment-form" class="ep-card">
        <div class="ep-card-head">
          <div>
            <h3 class="ep-card-title">${f.id ? `Editing Export Shipment: ${esc(f.shipment_no)}` : "New Export Shipment & 1-Click Documentation Packet"}</h3>
            <div class="ep-sub">Link a Customer PO, Sales Invoice, or Packing Slip — or enter details directly to generate Commercial Invoice, Packing List, COO/LUT/RoHS, and 3.1 MTC.</div>
          </div>
          <div class="ep-actions">
            <button type="button" class="ep-btn" id="ep-btn-new">+ New Shipment</button>
            <button type="submit" class="ep-btn ep-btn-primary" id="ep-btn-save">${f.id ? "Update Shipment" : "Save Shipment"}</button>
          </div>
        </div>

        <div class="ep-grid">
          <div class="ep-field">
            <label for="ep-link-po">Link Customer PO (Optional)</label>
            <select id="ep-link-po" class="ep-select">
              <option value="">-- Select Customer PO --</option>
              ${(state.sources.pos || []).map((p) => `<option value="${p.id}" ${String(f.po_id) === String(p.id) ? "selected" : ""}>${esc(p.pono)} — ${esc(p.cust_name || "")}</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-link-inv">Link Sales Invoice (Optional)</label>
            <select id="ep-link-inv" class="ep-select">
              <option value="">-- Select Sales Invoice --</option>
              ${(state.sources.invoices || []).map((i) => `<option value="${i.id}" ${String(f.invoice_id) === String(i.id) ? "selected" : ""}>${esc(i.invno)} — ${esc(i.cust_name || "")}</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-link-pack">Link Packing Slip (Optional)</label>
            <select id="ep-link-pack" class="ep-select">
              <option value="">-- Select Packing Slip --</option>
              ${(state.sources.packings || []).map((pk) => `<option value="${pk.id}" ${String(f.packing_id) === String(pk.id) ? "selected" : ""}>${esc(pk.packing_no)} (${pk.total_crates || 0} crates)</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-shipment-no">Shipment / Export Ref No. *</label>
            <input id="ep-shipment-no" name="shipment_no" class="ep-input" value="${esc(f.shipment_no)}" placeholder="e.g. EXP-26-27-001" required />
          </div>
          <div class="ep-field">
            <label for="ep-shipment-date">Shipment Date *</label>
            <input id="ep-shipment-date" name="shipment_date" type="date" class="ep-input" value="${esc(f.shipment_date)}" required />
          </div>
          <div class="ep-field">
            <label for="ep-customer-name">Buyer / Consignee Name *</label>
            <input id="ep-customer-name" name="customer_name" class="ep-input" list="ep-customer-list" value="${esc(f.customer_name)}" placeholder="Select or type buyer name" required />
            <datalist id="ep-customer-list">
              ${(state.sources.customers || []).map((cu) => `<option value="${esc(cu.cust_name)}"></option>`).join("")}
            </datalist>
          </div>
          <div class="ep-field">
            <label for="ep-buyer-country">Destination Country</label>
            <input id="ep-buyer-country" name="buyer_country" class="ep-input" value="${esc(f.buyer_country)}" placeholder="e.g. Germany, USA, UK" />
          </div>
          <div class="ep-field">
            <label for="ep-currency">Currency</label>
            <select id="ep-currency" name="currency" class="ep-select">
              ${["USD", "EUR", "GBP", "AED", "INR"].map((cc) => `<option value="${cc}" ${f.currency === cc ? "selected" : ""}>${cc}</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-incoterm">Incoterm</label>
            <select id="ep-incoterm" name="incoterm" class="ep-select">
              ${["EXW", "FOB", "CFR", "CIF", "DAP", "DDP"].map((t) => `<option value="${t}" ${f.incoterm === t ? "selected" : ""}>${t}</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-pol">Port of Loading</label>
            <input id="ep-pol" name="port_of_loading" class="ep-input" value="${esc(f.port_of_loading)}" placeholder="e.g. Mundra (INMUN1)" />
          </div>
          <div class="ep-field">
            <label for="ep-pod">Port of Discharge</label>
            <input id="ep-pod" name="port_of_discharge" class="ep-input" value="${esc(f.port_of_discharge)}" placeholder="e.g. Hamburg / Rotterdam" />
          </div>
          <div class="ep-field">
            <label for="ep-sb-no">Shipping Bill No.</label>
            <input id="ep-sb-no" name="shipping_bill_no" class="ep-input" value="${esc(f.shipping_bill_no)}" placeholder="ICEGATE SB No." />
          </div>
          <div class="ep-field">
            <label for="ep-bl-no">BL / AWB No.</label>
            <input id="ep-bl-no" name="bl_awb_no" class="ep-input" value="${esc(f.bl_awb_no)}" placeholder="Bill of Lading / Airway Bill" />
          </div>
          <div class="ep-field">
            <label for="ep-lut-no">GST LUT No.</label>
            <input id="ep-lut-no" name="lut_no" class="ep-input" value="${esc(f.lut_no)}" placeholder="${esc((state.company && state.company.lutNo) || "ARN / LUT Reference")}" />
          </div>
          <div class="ep-field">
            <label for="ep-hs">HSN Summary</label>
            <input id="ep-hs" name="hs_code_summary" class="ep-input" value="${esc(f.hs_code_summary)}" placeholder="e.g. 74198090" />
          </div>
          <div class="ep-field">
            <label for="ep-fob">FOB Value (${esc(f.currency)})</label>
            <input id="ep-fob" name="fob_value_fx" type="number" step="0.01" min="0" class="ep-input" value="${esc(f.fob_value_fx)}" placeholder="0.00" />
          </div>
          <div class="ep-field">
            <label for="ep-freight">Freight (${esc(f.currency)})</label>
            <input id="ep-freight" name="freight_fx" type="number" step="0.01" min="0" class="ep-input" value="${esc(f.freight_fx)}" placeholder="0.00" />
          </div>
          <div class="ep-field">
            <label for="ep-ins">Insurance (${esc(f.currency)})</label>
            <input id="ep-ins" name="insurance_fx" type="number" step="0.01" min="0" class="ep-input" value="${esc(f.insurance_fx)}" placeholder="0.00" />
          </div>
          <div class="ep-field">
            <label for="ep-inv-fx">Invoice FX Rate (Rs./${esc(f.currency)})</label>
            <input id="ep-inv-fx" name="invoice_fx_rate" type="number" step="0.0001" min="0" class="ep-input" value="${esc(f.invoice_fx_rate)}" placeholder="e.g. 84.5000" />
          </div>
          <div class="ep-field">
            <label for="ep-real-fx">Realized FX Rate (FIRC)</label>
            <input id="ep-real-fx" name="realized_fx_rate" type="number" step="0.0001" min="0" class="ep-input" value="${esc(f.realized_fx_rate)}" placeholder="Leave blank until realized" />
          </div>
          <div class="ep-field">
            <label for="ep-firc">FIRC / e-BRC Ref No.</label>
            <input id="ep-firc" name="firc_no" class="ep-input" value="${esc(f.firc_no)}" placeholder="Bank FIRC / e-BRC" />
          </div>
          <div class="ep-field">
            <label for="ep-rodtep">RoDTEP % (Blank = 0%)</label>
            <input id="ep-rodtep" name="rodtep_pct" type="number" step="0.01" min="0" class="ep-input" value="${esc(f.rodtep_pct)}" placeholder="0.00" />
          </div>
          <div class="ep-field">
            <label for="ep-drawback">Duty Drawback % (Blank = 0%)</label>
            <input id="ep-drawback" name="drawback_pct" type="number" step="0.01" min="0" class="ep-input" value="${esc(f.drawback_pct)}" placeholder="0.00" />
          </div>
          <div class="ep-field">
            <label for="ep-status">Shipment Status</label>
            <select id="ep-status" name="status" class="ep-select">
              ${["DRAFT", "READY_TO_SHIP", "SHIPPED", "REALIZED"].map((st) => `<option value="${st}" ${f.status === st ? "selected" : ""}>${st.replace(/_/g, " ")}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="ep-kpi-row" id="ep-live-calc-strip">
          <div class="ep-kpi">
            <span class="ep-kpi-label">${esc(f.incoterm)} Invoice Total</span>
            <span class="ep-kpi-val">${esc(f.currency)} ${fmt2(c.invFx)}</span>
            <span class="ep-kpi-sub">INR: Rs. ${fmt2(c.invInr)}</span>
          </div>
          <div class="ep-kpi">
            <span class="ep-kpi-label">FX Realization Gain / Loss</span>
            <span class="ep-kpi-val">${c.fxDiff >= 0 ? "+" : ""}Rs. ${fmt2(c.fxDiff)}</span>
            <span class="ep-kpi-sub">Realized INR: Rs. ${fmt2(c.realInr)}</span>
          </div>
          <div class="ep-kpi">
            <span class="ep-kpi-label">Export Incentives (FOB INR)</span>
            <span class="ep-kpi-val">Rs. ${fmt2(c.incentive)}</span>
            <span class="ep-kpi-sub">RoDTEP + Duty Drawback</span>
          </div>
        </div>

        ${f.id ? `
          <div class="ep-actions" style="border-top:1px solid var(--pc-border,#30363d);padding-top:10px;">
            <span class="ep-sub" style="font-weight:700;">1-Click Printable Export Packet:</span>
            <a class="ep-btn ep-btn-primary" target="_blank" rel="noopener" href="/api/export/packet?id=${f.id}&kind=full_packet">Full Export Packet (4 Docs)</a>
            <a class="ep-btn" target="_blank" rel="noopener" href="/api/export/packet?id=${f.id}&kind=commercial_invoice">Commercial Invoice</a>
            <a class="ep-btn" target="_blank" rel="noopener" href="/api/export/packet?id=${f.id}&kind=packing_list">Export Packing List</a>
            <a class="ep-btn" target="_blank" rel="noopener" href="/api/export/packet?id=${f.id}&kind=coo_lut_rohs">COO / LUT / RoHS</a>
            <a class="ep-btn" target="_blank" rel="noopener" href="/api/export/packet?id=${f.id}&kind=mtc_31">EN 10204 3.1 MTC</a>
          </div>
        ` : ""}
      </form>
    `;
  }

  function renderLedgerTab() {
    return `
      <div class="ep-card">
        <div class="ep-card-head">
          <div>
            <h3 class="ep-card-title">Export Shipments, FX Realization &amp; Incentives Register</h3>
            <div class="ep-sub">Track pending foreign currency realizations (FIRC/e-BRC), FX gain/loss, and RoDTEP/Drawback credits across all shipments.</div>
          </div>
          <button type="button" class="ep-btn" id="ep-btn-refresh">Refresh</button>
        </div>
        <div class="ep-table-wrap">
          <table class="ep-table">
            <thead>
              <tr>
                <th>Shipment No</th>
                <th>Date</th>
                <th>Buyer / Country</th>
                <th>Term / Port</th>
                <th class="ep-num">Invoice (FX)</th>
                <th class="ep-num">FX Gain/Loss (Rs.)</th>
                <th class="ep-num">Incentives (Rs.)</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.shipments.length ? state.shipments.map((s) => {
                const cm = s.commercials || {};
                const stCls = s.status === "REALIZED" ? "ep-pill ep-pill-ok" : (s.status === "SHIPPED" ? "ep-pill ep-pill-warn" : "ep-pill");
                return `
                  <tr>
                    <td><strong>${esc(s.shipment_no)}</strong></td>
                    <td>${esc(s.shipment_date || "-")}</td>
                    <td>${esc(s.customer_name)}${s.buyer_country ? `<div class="ep-sub">${esc(s.buyer_country)}</div>` : ""}</td>
                    <td>${esc(s.incoterm)} / ${esc(s.port_of_discharge || "-")}</td>
                    <td class="ep-num"><strong>${esc(s.currency)} ${fmt2(s.invoice_value_fx)}</strong></td>
                    <td class="ep-num">${cm.fxGainLossInr >= 0 ? "+" : ""}${fmt2(cm.fxGainLossInr)}</td>
                    <td class="ep-num">${fmt2(cm.totalIncentiveInr)}</td>
                    <td><span class="${stCls}">${esc(String(s.status || "").replace(/_/g, " "))}</span></td>
                    <td>
                      <div class="ep-actions">
                        <button type="button" class="ep-btn" data-ep-open="${s.id}">Open</button>
                        <a class="ep-btn" target="_blank" rel="noopener" href="/api/export/packet?id=${s.id}&kind=full_packet">Packet</a>
                        ${state.canDelete ? `<button type="button" class="ep-btn ep-btn-danger" data-ep-del="${s.id}">Del</button>` : ""}
                      </div>
                    </td>
                  </tr>
                `;
              }).join("") : `<tr><td colspan="9" class="ep-empty">No export shipments recorded yet. Create one in the Export Shipments tab.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderPortalTab() {
    const origin = window.location.origin;
    return `
      <form id="ep-token-form" class="ep-card">
        <div class="ep-card-head">
          <div>
            <h3 class="ep-card-title">Generate Zero-Login Customer Order-Tracking Link</h3>
            <div class="ep-sub">Share a secure read-only link with OEM or export buyers so they can view live order milestones and download approved export/QC documents.</div>
          </div>
          <button type="submit" class="ep-btn ep-btn-primary" id="ep-btn-create-token">Generate Tracking Link</button>
        </div>

        <div class="ep-grid">
          <div class="ep-field">
            <label for="ep-tok-shipment">Link Export Shipment (Optional)</label>
            <select id="ep-tok-shipment" name="shipment_id" class="ep-select">
              <option value="">-- Select Export Shipment --</option>
              ${state.shipments.map((s) => `<option value="${s.id}">${esc(s.shipment_no)} — ${esc(s.customer_name)}</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-tok-po">Link Customer PO (Optional)</label>
            <select id="ep-tok-po" name="po_id" class="ep-select">
              <option value="">-- Select Customer PO --</option>
              ${(state.sources.pos || []).map((p) => `<option value="${p.id}">${esc(p.pono)} — ${esc(p.cust_name || "")}</option>`).join("")}
            </select>
          </div>
          <div class="ep-field">
            <label for="ep-tok-customer">Buyer / Customer Name *</label>
            <input id="ep-tok-customer" name="customer_name" class="ep-input" list="ep-tok-cust-list" placeholder="Select or type buyer name" required />
            <datalist id="ep-tok-cust-list">
              ${(state.sources.customers || []).map((cu) => `<option value="${esc(cu.cust_name)}"></option>`).join("")}
            </datalist>
          </div>
          <div class="ep-field">
            <label for="ep-tok-pono">Buyer PO Reference</label>
            <input id="ep-tok-pono" name="po_no" class="ep-input" placeholder="e.g. PO-2026-884" />
          </div>
          <div class="ep-field">
            <label for="ep-tok-days">Auto-Expire After (Days, Optional)</label>
            <input id="ep-tok-days" name="expires_in_days" type="number" min="1" max="365" class="ep-input" placeholder="e.g. 60 (blank = no expiry)" />
          </div>
        </div>

        <div class="ep-checks">
          <label class="ep-check"><input type="checkbox" name="allow_invoice" checked /> <span>Allow Commercial Invoice</span></label>
          <label class="ep-check"><input type="checkbox" name="allow_packing" checked /> <span>Allow Export Packing List</span></label>
          <label class="ep-check"><input type="checkbox" name="allow_mtc" checked /> <span>Allow EN 10204 3.1 MTC</span></label>
          <label class="ep-check"><input type="checkbox" name="allow_coo" checked /> <span>Allow COO / LUT / RoHS Declaration</span></label>
        </div>
      </form>

      <div class="ep-card">
        <div class="ep-card-head">
          <h3 class="ep-card-title">Issued Buyer Tracking Links</h3>
        </div>
        <div class="ep-table-wrap">
          <table class="ep-table">
            <thead>
              <tr>
                <th>Buyer</th>
                <th>PO Ref</th>
                <th>Status</th>
                <th class="ep-num">Views</th>
                <th>Last Viewed</th>
                <th>Expires</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.tokens.length ? state.tokens.map((t) => {
                const expired = t.expires_at && new Date(t.expires_at) <= new Date();
                const isRevoked = Boolean(t.revoked_at);
                const statusLabel = isRevoked ? "REVOKED" : (expired ? "EXPIRED" : "ACTIVE");
                const statusCls = isRevoked || expired ? "ep-pill ep-pill-err" : "ep-pill ep-pill-ok";
                const linkUrl = `${origin}/track/${t.token}`;
                return `
                  <tr>
                    <td><strong>${esc(t.customer_name)}</strong></td>
                    <td>${esc(t.po_no || "-")}</td>
                    <td><span class="${statusCls}">${statusLabel}</span></td>
                    <td class="ep-num">${Number(t.view_count) || 0}</td>
                    <td>${esc(fmtDateTime(t.last_viewed_at))}</td>
                    <td>${t.expires_at ? esc(fmtDateTime(t.expires_at)) : "No expiry"}</td>
                    <td>
                      <div class="ep-actions">
                        ${!isRevoked && !expired ? `
                          <button type="button" class="ep-btn" data-ep-copy-url="${esc(linkUrl)}">Copy Link</button>
                          <a class="ep-btn" target="_blank" rel="noopener" href="${esc(linkUrl)}">Preview</a>
                          <button type="button" class="ep-btn ep-btn-danger" data-ep-revoke="${t.id}">Revoke</button>
                        ` : `<span class="ep-sub">Inactive</span>`}
                      </div>
                    </td>
                  </tr>
                `;
              }).join("") : `<tr><td colspan="7" class="ep-empty">No buyer tracking links created yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderBody() {
    const body = document.getElementById("export-portal-body");
    if (!body) return;

    document.querySelectorAll("#export-portal-hub .ep-tab").forEach((btn) => {
      const active = btn.getAttribute("data-tab") === state.tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    let html = `<div id="ep-status-bar" class="ep-status" hidden></div>`;
    if (state.tab === "shipments") html += renderShipmentsTab();
    else if (state.tab === "ledger") html += renderLedgerTab();
    else html += renderPortalTab();

    body.innerHTML = html;
    if (state.statusMsg) setStatus(state.statusMsg, state.statusType);
    bindBodyEvents();
  }

  function syncFormInputs(formEl) {
    const fd = new FormData(formEl);
    for (const [k, v] of fd.entries()) {
      state.form[k] = String(v);
    }
  }

  function bindBodyEvents() {
    const body = document.getElementById("export-portal-body");
    if (!body) return;

    const shipForm = body.querySelector("#ep-shipment-form");
    if (shipForm) {
      const linkPo = shipForm.querySelector("#ep-link-po");
      if (linkPo) {
        linkPo.addEventListener("change", () => {
          syncFormInputs(shipForm);
          const po = (state.sources.pos || []).find((p) => String(p.id) === String(linkPo.value));
          if (po) {
            state.form.po_id = po.id;
            state.form.po_no = po.pono || "";
            if (!state.form.customer_name && po.cust_name) {
              state.form.customer_id = po.custid || "";
              state.form.customer_name = po.cust_name;
            }
            if (!state.form.fob_value_fx && Number(po.purchval) > 0) state.form.fob_value_fx = String(po.purchval);
            if (!state.form.invoice_fx_rate && Number(po.todayval) > 0) state.form.invoice_fx_rate = String(po.todayval);
          } else {
            state.form.po_id = "";
            state.form.po_no = "";
          }
          renderBody();
        });
      }

      const linkInv = shipForm.querySelector("#ep-link-inv");
      if (linkInv) {
        linkInv.addEventListener("change", () => {
          syncFormInputs(shipForm);
          const inv = (state.sources.invoices || []).find((i) => String(i.id) === String(linkInv.value));
          if (inv) {
            state.form.invoice_id = inv.id;
            state.form.invoice_no = inv.invno || "";
            if (!state.form.po_no && inv.pono) state.form.po_no = inv.pono;
            if (!state.form.customer_name && inv.cust_name) {
              state.form.customer_id = inv.custid || "";
              state.form.customer_name = inv.cust_name;
            }
            if (!state.form.shipping_bill_no && inv.ship_bill_no) state.form.shipping_bill_no = inv.ship_bill_no;
            if (!state.form.port_of_loading && inv.port_code) state.form.port_of_loading = inv.port_code;
            if (!state.form.fob_value_fx && Number(inv.totval) > 0) state.form.fob_value_fx = String(inv.totval);
            if (!state.form.invoice_fx_rate && Number(inv.todayval) > 0) state.form.invoice_fx_rate = String(inv.todayval);
          } else {
            state.form.invoice_id = "";
            state.form.invoice_no = "";
          }
          renderBody();
        });
      }

      const linkPack = shipForm.querySelector("#ep-link-pack");
      if (linkPack) {
        linkPack.addEventListener("change", () => {
          syncFormInputs(shipForm);
          const pk = (state.sources.packings || []).find((p) => String(p.id) === String(linkPack.value));
          if (pk) {
            state.form.packing_id = pk.id;
            state.form.packing_no = pk.packing_no || "";
            if (!state.form.customer_name && pk.customer_name) {
              state.form.customer_id = pk.customer_id || "";
              state.form.customer_name = pk.customer_name;
            }
          } else {
            state.form.packing_id = "";
            state.form.packing_no = "";
          }
          renderBody();
        });
      }

      ["fob_value_fx", "freight_fx", "insurance_fx", "invoice_fx_rate", "realized_fx_rate", "rodtep_pct", "drawback_pct", "incoterm", "currency"].forEach((name) => {
        const el = shipForm.querySelector(`[name="${name}"]`);
        if (el) {
          el.addEventListener("input", () => {
            syncFormInputs(shipForm);
            const strip = body.querySelector("#ep-live-calc-strip");
            if (strip) {
              const c = previewCommercials(state.form);
              const vals = strip.querySelectorAll(".ep-kpi-val");
              const subs = strip.querySelectorAll(".ep-kpi-sub");
              if (vals[0]) vals[0].textContent = `${state.form.currency} ${fmt2(c.invFx)}`;
              if (subs[0]) subs[0].textContent = `INR: Rs. ${fmt2(c.invInr)}`;
              if (vals[1]) vals[1].textContent = `${c.fxDiff >= 0 ? "+" : ""}Rs. ${fmt2(c.fxDiff)}`;
              if (subs[1]) subs[1].textContent = `Realized INR: Rs. ${fmt2(c.realInr)}`;
              if (vals[2]) vals[2].textContent = `Rs. ${fmt2(c.incentive)}`;
            }
          });
        }
      });

      const custInput = shipForm.querySelector("#ep-customer-name");
      if (custInput) {
        custInput.addEventListener("input", () => {
          state.form.customer_name = custInput.value;
          state.form.customer_id = "";
        });
      }

      const btnNew = shipForm.querySelector("#ep-btn-new");
      if (btnNew) {
        btnNew.addEventListener("click", () => {
          state.form = blankForm();
          setStatus("Ready for a new export shipment.");
          renderBody();
        });
      }

      shipForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (state.busy) return;
        syncFormInputs(shipForm);
        state.busy = true;
        setStatus("Saving export shipment...");
        try {
          const data = await apiJson("/api/export/shipment/save", {
            method: "POST",
            body: JSON.stringify(state.form)
          });
          await loadOverview();
          const saved = state.shipments.find((s) => s.id === data.shipment.id) || data.shipment;
          state.form = { ...blankForm(), ...saved };
          renderBody();
          setStatus(`Saved Export Shipment ${saved.shipment_no}. Printable 1-Click Export Packet is ready below.`, "ok");
        } catch (err) {
          setStatus(err.message, "err");
        } finally {
          state.busy = false;
        }
      });
    }

    const btnRefresh = body.querySelector("#ep-btn-refresh");
    if (btnRefresh) {
      btnRefresh.addEventListener("click", async () => {
        try {
          await loadOverview();
          renderBody();
          setStatus("Export register refreshed.", "ok");
        } catch (err) {
          setStatus(err.message, "err");
        }
      });
    }

    body.querySelectorAll("button[data-ep-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.getAttribute("data-ep-open"));
        const match = state.shipments.find((s) => s.id === id);
        if (match) {
          state.form = { ...blankForm(), ...match };
          state.tab = "shipments";
          setStatus("");
          renderBody();
        }
      });
    });

    body.querySelectorAll("button[data-ep-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (state.busy) return;
        if (!window.confirm("Delete this export shipment and revoke any linked buyer tracking links?")) return;
        const id = Number(btn.getAttribute("data-ep-del"));
        state.busy = true;
        try {
          await apiJson("/api/export/shipment/delete", { method: "POST", body: JSON.stringify({ id }) });
          if (state.form.id === id) state.form = blankForm();
          if ((await loadOverview()) === false) return;
          renderBody();
          setStatus("Export shipment deleted.", "ok");
        } catch (err) {
          setStatus(err.message, "err");
        } finally {
          state.busy = false;
        }
      });
    });

    const tokForm = body.querySelector("#ep-token-form");
    if (tokForm) {
      const selShip = tokForm.querySelector("#ep-tok-shipment");
      const selPo = tokForm.querySelector("#ep-tok-po");
      const custInp = tokForm.querySelector("#ep-tok-customer");
      const poNoInp = tokForm.querySelector("#ep-tok-pono");
      if (selShip) {
        selShip.addEventListener("change", () => {
          const s = state.shipments.find((x) => String(x.id) === String(selShip.value));
          if (s) {
            if (custInp) custInp.value = s.customer_name || "";
            if (poNoInp && s.po_no) poNoInp.value = s.po_no;
          }
        });
      }
      if (selPo) {
        selPo.addEventListener("change", () => {
          const p = (state.sources.pos || []).find((x) => String(x.id) === String(selPo.value));
          if (p) {
            if (custInp && p.cust_name) custInp.value = p.cust_name;
            if (poNoInp) poNoInp.value = p.pono || "";
          }
        });
      }

      tokForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (state.busy) return;
        state.busy = true;
        setStatus("Generating secure buyer tracking link...");
        try {
          const fd = new FormData(tokForm);
          const payload = {
            shipment_id: fd.get("shipment_id") || null,
            po_id: fd.get("po_id") || null,
            customer_name: String(fd.get("customer_name") || "").trim(),
            po_no: String(fd.get("po_no") || "").trim(),
            expires_in_days: fd.get("expires_in_days") || "",
            allow_invoice: tokForm.querySelector('[name="allow_invoice"]').checked,
            allow_packing: tokForm.querySelector('[name="allow_packing"]').checked,
            allow_mtc: tokForm.querySelector('[name="allow_mtc"]').checked,
            allow_coo: tokForm.querySelector('[name="allow_coo"]').checked
          };
          const data = await apiJson("/api/portal/tokens/create", { method: "POST", body: JSON.stringify(payload) });
          if ((await loadOverview()) === false) return;
          renderBody();
          const url = `${window.location.origin}/track/${data.token.token}`;
          setStatus(`Tracking link created: ${url}`, "ok");
        } catch (err) {
          setStatus(err.message, "err");
        } finally {
          state.busy = false;
        }
      });
    }

    body.querySelectorAll("button[data-ep-copy-url]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const url = btn.getAttribute("data-ep-copy-url");
        try {
          await navigator.clipboard.writeText(url);
          setStatus("Buyer tracking link copied to clipboard.", "ok");
        } catch (_) {
          setStatus(`Copy link: ${url}`, "info");
        }
      });
    });

    body.querySelectorAll("button[data-ep-revoke]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (state.busy) return;
        if (!window.confirm("Revoke this buyer tracking link immediately? The buyer will no longer be able to access it.")) return;
        const id = Number(btn.getAttribute("data-ep-revoke"));
        state.busy = true;
        try {
          await apiJson("/api/portal/tokens/revoke", { method: "POST", body: JSON.stringify({ id }) });
          if ((await loadOverview()) === false) return;
          renderBody();
          setStatus("Tracking link revoked immediately.", "ok");
        } catch (err) {
          setStatus(err.message, "err");
        } finally {
          state.busy = false;
        }
      });
    });
  }

  async function switchTab(tabKey) {
    state.tab = tabKey;
    setStatus("");
    try {
      const ok = await loadOverview();
      if (ok === false) return;
      renderBody();
    } catch (err) {
      renderBody();
      setStatus(err.message, "err");
    }
  }

  async function openExportPortalHub(initialTab) {
    const panel = document.getElementById("export-portal-hub");
    if (!panel) return;
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    panel.hidden = false;
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(panel);
    await switchTab(initialTab || state.tab || "shipments");
  }

  function closeExportPortalHub() {
    const panel = document.getElementById("export-portal-hub");
    if (!panel) return;
    panel.hidden = true;
    if (typeof window.erpDeactivatePanel === "function") window.erpDeactivatePanel(panel);
  }

  function init() {
    const panel = document.getElementById("export-portal-hub");
    if (!panel) return;
    const closeBtn = document.getElementById("ep-btn-close");
    if (closeBtn) closeBtn.addEventListener("click", closeExportPortalHub);

    panel.querySelectorAll(".ep-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab")));
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !panel.hidden) closeExportPortalHub();
    });
  }

  window.openExportPortalHub = openExportPortalHub;
  window.closeExportPortalHub = closeExportPortalHub;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
