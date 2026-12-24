/* Tamba Smart-ERP — Pillar 1: Jamnagar Brass Metal & Scrap Economics Hub
 * 1. 30-Second Brass Costing Calculator (Round/Hex/Square/Hollow + Scrap Credit + Multi-Currency)
 * 2. Brass Scrap (Chhil) Reconciliation & Leakage Tracker
 * 3. Rod-Mill Barter / Conversion Ledger (Separate Metal KG vs Money Rs)
 * 4. Live Metal-Rate Margin Radar
 */
(function () {
  const panel = document.getElementById("brass-economics-hub");
  const body = document.getElementById("brass-economics-body");
  const rateChips = document.getElementById("brass-live-rate-chips");
  if (!panel || !body) return;

  const ALLOYS = {
    "IS-319": { label: "IS-319 Free Cutting Brass", density: 8.47 },
    "CW614N": { label: "CuZn39Pb3 / CW614N (EU)", density: 8.47 },
    "C36000": { label: "C36000 Free Cutting (US)", density: 8.50 },
    "CW511L": { label: "CW511L Lead-Free Brass", density: 8.41 },
    "NAVAL_BRASS": { label: "Naval Brass (C46400)", density: 8.41 },
    "COPPER": { label: "ETP Copper (Cu)", density: 8.96 }
  };

  const state = {
    tab: "costing",
    liveRates: { rodRatePerKg: 524, scrapRatePerKg: 446.5, usdInr: 84.32 },
    items: [],
    customers: [],
    activeSheetRef: "",
    costings: [],
    scrapRows: [],
    millRows: [],
    millSummary: { mills: [], totals: { millCount: 0, netMetalBalanceKg: 0, netMoneyPayableRs: 0 } },
    rateImpact: [],
    simRodRate: 554,
    simScrapRate: 460
  };

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const r2 = (v) => Math.round(num(v) * 100) / 100;
  const r3 = (v) => Math.round(num(v) * 1000) / 1000;
  const money = (v) => num(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const today = () => (typeof window.erpToday === "function" ? window.erpToday() : new Date().toISOString().slice(0, 10));

  function calcLocalCost(inp) {
    const shape = inp.shape || "round";
    const density = (ALLOYS[inp.alloy] && ALLOYS[inp.alloy].density) || 8.47;
    const dimA = Math.max(0, num(inp.dimA));
    const dimB = Math.max(0, num(inp.dimB));
    const totalLen = Math.max(0, num(inp.cutLengthMm)) + Math.max(0, num(inp.partingMm));
    let area = 0;
    if (shape === "hex") area = 0.8660254 * dimA * dimA;
    else if (shape === "square") area = dimA * (dimB > 0 ? dimB : dimA);
    else if (shape === "hollow") area = Math.PI * (Math.pow(dimA / 2, 2) - Math.pow(Math.min(dimA, dimB) / 2, 2));
    else area = Math.PI * Math.pow(dimA / 2, 2);

    const grossG = r3(((area * totalLen) / 1000) * density);
    const finG = num(inp.finishedWeightGrams) > 0 ? Math.min(grossG || num(inp.finishedWeightGrams), num(inp.finishedWeightGrams)) : grossG;
    const burnPct = Math.max(0, Math.min(25, num(inp.burningLossPct)));
    const rawScrapG = Math.max(0, grossG - finG);
    const recScrapG = r3(rawScrapG * (1 - burnPct / 100));
    const scrapPct = grossG > 0 ? r2((rawScrapG / grossG) * 100) : 0;

    const grossMetal = r2((grossG / 1000) * num(inp.rodRatePerKg));
    const scrapCredit = r2((recScrapG / 1000) * num(inp.scrapRatePerKg));
    const netMetal = r2(Math.max(0, grossMetal - scrapCredit));
    const mach = r2((num(inp.cycleTimeSec) / 3600) * num(inp.machineRatePerHr));
    const plating = r2((finG / 1000) * num(inp.platingRatePerKg));
    const subcon = r2(num(inp.subconPerPc));
    const packing = r2(num(inp.packingPerPc));
    const direct = netMetal + mach + plating + subcon + packing;
    const overhead = r2(direct * (num(inp.overheadPct) / 100));
    const totalCost = r2(direct + overhead);
    const profit = r2(totalCost * (num(inp.marginPct) / 100));
    const unitRs = r2(totalCost + profit);
    const per1000Rs = r2(unitRs * 1000);
    const cur = inp.currency || "INR";
    const fx = cur === "INR" ? 1 : (num(inp.fxRate) || 1);
    const unitFx = cur === "INR" ? unitRs : Number((unitRs / fx).toFixed(4));
    return { grossG, finG, recScrapG, scrapPct, grossMetal, scrapCredit, netMetal, mach, plating, subcon, packing, overhead, totalCost, profit, unitRs, per1000Rs, cur, unitFx };
  }

  async function loadOverview() {
    try {
      const res = await fetch("/api/brass/overview");
      const json = await res.json();
      if (json.ok && json.data) {
        state.liveRates = json.data.liveRates || state.liveRates;
        state.items = json.data.items || [];
        state.customers = json.data.customers || [];
        state.costings = json.data.costings || [];
        state.scrapRows = json.data.scrapRows || [];
        state.millRows = json.data.millRows || [];
        state.millSummary = json.data.millSummary || state.millSummary;
        state.rateImpact = json.data.rateImpact || [];
        state.simRodRate = r2(state.liveRates.rodRatePerKg + 30);
        state.simScrapRate = r2(state.liveRates.scrapRatePerKg + 20);
      }
    } catch (err) {
      console.error("Brass overview load failed:", err);
    }
    renderHeaderRates();
    renderActiveTab();
  }

  function renderHeaderRates() {
    if (!rateChips) return;
    rateChips.innerHTML = `
      <span class="be-rate-chip">Brass Rod: <strong>Rs. ${money(state.liveRates.rodRatePerKg)}/kg</strong></span>
      <span class="be-rate-chip">Chhil / Scrap: <strong>Rs. ${money(state.liveRates.scrapRatePerKg)}/kg</strong></span>
      <span class="be-rate-chip">USD/INR: <strong>Rs. ${Number(state.liveRates.usdInr || 84.32).toFixed(2)}</strong></span>`;
  }

  function renderActiveTab() {
    panel.querySelectorAll(".be-tab").forEach((b) => {
      b.setAttribute("aria-selected", b.dataset.tab === state.tab ? "true" : "false");
    });
    if (state.tab === "costing") renderCostingTab();
    else if (state.tab === "scrap") renderScrapTab();
    else if (state.tab === "mill") renderMillTab();
    else if (state.tab === "impact") renderImpactTab();
  }

  // ---- TAB 1: 30-Second Brass Costing Engine ----------------------------------------------------------
  function renderCostingTab(loadedSheet = null) {
    const alloyOpts = Object.entries(ALLOYS).map(([k, v]) => `<option value="${k}">${esc(v.label)} (${v.density})</option>`).join("");
    const itemOpts = `<option value="">-- Select from Item Master (or type new part below) --</option>` +
      state.items.map((it) => `<option value="${esc(it.item_code)}" data-name="${esc(it.item_name || "")}" data-wt="${num(it.finished_weight)}">${esc(it.item_code)} — ${esc(it.item_name || "")}</option>`).join("");
    const custListHtml = `<datalist id="bc-customer-list">${state.customers.map((c) => `<option value="${esc(c.custname)}">`).join("")}</datalist>`;

    const inp = loadedSheet
      ? (typeof loadedSheet.inputs_json === "string" ? JSON.parse(loadedSheet.inputs_json || "{}") : (loadedSheet.inputs_json || {}))
      : {};
    state.activeSheetRef = loadedSheet ? (loadedSheet.quote_ref || "") : "";
    const v = (val) => (val === undefined || val === null || val === "" ? "" : esc(val));

    body.innerHTML = `
      <div class="be-grid-2">
        <div class="be-card">
          <h3 class="be-card-title">
            <span>30-Second Drawing-to-Quote Brass Costing ${state.activeSheetRef ? `<span class="be-pill be-pill--ok" style="margin-left:6px;">${esc(state.activeSheetRef)}</span>` : ""}</span>
            <span style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn" id="bc-btn-live-rates" style="height:28px;font-size:11px;">Fill Live Mandi Rates</button>
              <button type="button" class="btn be-btn-primary" id="bc-btn-new" style="height:28px;font-size:11px;">+ New Sheet</button>
            </span>
          </h3>

          <label class="be-field">
            <span>Select Item from Item Master</span>
            <select id="bc-item-pick">${itemOpts}</select>
          </label>
          ${custListHtml}

          <div class="be-form-grid">
            <label class="be-field"><span>Part Code *</span><input type="text" id="bc-part-code" value="${v(loadedSheet && loadedSheet.part_code)}" placeholder="Select item above or type code"></label>
            <label class="be-field"><span>Part Name</span><input type="text" id="bc-part-name" value="${v(loadedSheet && loadedSheet.part_name)}" placeholder="Part description"></label>
            <label class="be-field"><span>Customer</span><input type="text" id="bc-customer" list="bc-customer-list" value="${v(loadedSheet && loadedSheet.customer_name)}" placeholder="Pick or type customer"></label>

            <label class="be-field"><span>Bar Shape</span>
              <select id="bc-shape">
                <option value="round" ${inp.shape === "round" ? "selected" : ""}>Round Rod (OD)</option>
                <option value="hex" ${inp.shape === "hex" ? "selected" : ""}>Hex Bar (AF)</option>
                <option value="square" ${inp.shape === "square" ? "selected" : ""}>Square / Flat Bar</option>
                <option value="hollow" ${inp.shape === "hollow" ? "selected" : ""}>Hollow Pipe (OD / ID)</option>
              </select>
            </label>
            <label class="be-field"><span>Brass Alloy Grade</span><select id="bc-alloy">${alloyOpts}</select></label>
            <label class="be-field"><span>OD / AF / Width (mm)</span><input type="number" step="0.1" id="bc-dima" value="${v(inp.dimA)}" placeholder="mm"></label>

            <label class="be-field"><span>ID / Thickness (mm, opt)</span><input type="number" step="0.1" id="bc-dimb" value="${v(inp.dimB)}" placeholder="0"></label>
            <label class="be-field"><span>Cut Length (mm)</span><input type="number" step="0.1" id="bc-cutlen" value="${v(inp.cutLengthMm)}" placeholder="mm"></label>
            <label class="be-field"><span>Parting / Face Allow (mm)</span><input type="number" step="0.1" id="bc-parting" value="${v(inp.partingMm)}" placeholder="e.g. 3"></label>

            <label class="be-field"><span>Finished Part Wt (grams)</span><input type="number" step="0.1" id="bc-finwt" value="${v(inp.finishedWeightGrams)}" placeholder="grams"></label>
            <label class="be-field"><span>Rod Rate (Rs./kg)</span><input type="number" step="0.5" id="bc-rodrate" value="${v(inp.rodRatePerKg)}" placeholder="Mandi: ${state.liveRates.rodRatePerKg}"></label>
            <label class="be-field"><span>Scrap / Chhil Rate (Rs./kg)</span><input type="number" step="0.5" id="bc-scraprate" value="${v(inp.scrapRatePerKg)}" placeholder="Mandi: ${state.liveRates.scrapRatePerKg}"></label>

            <label class="be-field"><span>Burning Loss (%)</span><input type="number" step="0.5" id="bc-burn" value="${v(inp.burningLossPct)}" placeholder="e.g. 2"></label>
            <label class="be-field"><span>Cycle Time (sec/pc)</span><input type="number" step="1" id="bc-cycle" value="${v(inp.cycleTimeSec)}" placeholder="sec"></label>
            <label class="be-field"><span>Machine Rate (Rs./hr)</span><input type="number" step="10" id="bc-mrate" value="${v(inp.machineRatePerHr)}" placeholder="Rs./hr"></label>

            <label class="be-field"><span>Plating Rate (Rs./kg)</span><input type="number" step="1" id="bc-plating" value="${v(inp.platingRatePerKg)}" placeholder="Rs./kg"></label>
            <label class="be-field"><span>Subcon / Extra (Rs./pc)</span><input type="number" step="0.05" id="bc-subcon" value="${v(inp.subconPerPc)}" placeholder="Rs./pc"></label>
            <label class="be-field"><span>Export Packing (Rs./pc)</span><input type="number" step="0.05" id="bc-pack" value="${v(inp.packingPerPc)}" placeholder="Rs./pc"></label>

            <label class="be-field"><span>Overhead (%)</span><input type="number" step="0.5" id="bc-over" value="${v(inp.overheadPct)}" placeholder="%"></label>
            <label class="be-field"><span>Profit Margin (%)</span><input type="number" step="0.5" id="bc-margin" value="${v(inp.marginPct)}" placeholder="%"></label>
            <label class="be-field"><span>Quote Currency</span>
              <select id="bc-currency">
                <option value="INR" ${!inp.currency || inp.currency === "INR" ? "selected" : ""}>INR (Rs.)</option>
                <option value="USD" ${inp.currency === "USD" ? "selected" : ""}>USD ($)</option>
                <option value="EUR" ${inp.currency === "EUR" ? "selected" : ""}>EUR</option>
                <option value="GBP" ${inp.currency === "GBP" ? "selected" : ""}>GBP</option>
              </select>
            </label>
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px;">
            <button type="button" class="btn be-btn-primary" id="bc-btn-save">Save Costing Sheet</button>
          </div>
        </div>

        <div class="be-card">
          <h3 class="be-card-title"><span>Live Cost &amp; Margin Breakdown</span><span id="bc-scrap-pct-pill" class="be-pill be-pill--warn">0% Chhil</span></h3>
          <div id="bc-live-breakdown" class="be-kv"></div>
        </div>
      </div>

      <div class="be-card">
        <h3 class="be-card-title"><span>Saved Brass Costing Sheets (${state.costings.length})</span></h3>
        <div class="be-table-wrap">
          <table class="be-table">
            <thead>
              <tr><th>Ref</th><th>Part Code</th><th>Customer</th><th>Alloy / Shape</th><th class="be-num">Rod Rate</th><th class="be-num">Unit Price (Rs.)</th><th class="be-num">FX Price</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${state.costings.length ? state.costings.map((c) => `
                <tr>
                  <td style="font-family: monospace; font-weight: 700;">${esc(c.quote_ref)}</td>
                  <td><strong>${esc(c.part_code)}</strong> ${esc(c.part_name || "")}</td>
                  <td>${esc(c.customer_name || "-")}</td>
                  <td>${esc(c.alloy_grade)} / ${esc(c.shape)}</td>
                  <td class="be-num">Rs. ${money(c.rod_rate_rs)}</td>
                  <td class="be-num" style="font-weight: 800;">Rs. ${money(c.unit_price_rs)}</td>
                  <td class="be-num">${c.currency !== "INR" ? `${esc(c.currency)} ${Number(c.unit_price_fx || 0).toFixed(4)}` : "-"}</td>
                  <td style="display:flex;gap:6px;">
                    <button type="button" class="btn bc-open-btn" data-id="${c.id}" style="padding:3px 8px;height:auto;font-size:11px;">Open</button>
                    <button type="button" class="btn be-btn-danger bc-del-btn" data-id="${c.id}">Delete</button>
                  </td>
                </tr>`).join("") : `<tr><td colspan="8" style="text-align: center; color: var(--pc-muted); padding: 18px;">No saved brass costing sheets yet. Select an item or enter dimensions above, then click Save Costing Sheet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    if (inp.alloy) {
      const aSel = document.getElementById("bc-alloy");
      if (aSel) aSel.value = inp.alloy;
    }

    const itemPick = document.getElementById("bc-item-pick");
    if (itemPick) {
      if (loadedSheet && loadedSheet.part_code) itemPick.value = loadedSheet.part_code;
      itemPick.addEventListener("change", () => {
        const opt = itemPick.options[itemPick.selectedIndex];
        if (!opt || !opt.value) return;
        document.getElementById("bc-part-code").value = opt.value;
        document.getElementById("bc-part-name").value = opt.dataset.name || "";
        const wt = num(opt.dataset.wt);
        if (wt > 0 && !document.getElementById("bc-finwt").value) {
          document.getElementById("bc-finwt").value = wt;
        }
        updateLive();
      });
    }

    document.getElementById("bc-btn-new").addEventListener("click", () => {
      renderCostingTab(null);
      const sel = document.getElementById("bc-item-pick");
      if (sel) sel.focus();
    });

    document.getElementById("bc-btn-live-rates").addEventListener("click", () => {
      document.getElementById("bc-rodrate").value = state.liveRates.rodRatePerKg;
      document.getElementById("bc-scraprate").value = state.liveRates.scrapRatePerKg;
      updateLive();
    });

    function readInputs() {
      const cur = document.getElementById("bc-currency").value;
      const fxMap = { INR: 1, USD: state.liveRates.usdInr || 84.32, EUR: 91.2, GBP: 106.5 };
      return {
        shape: document.getElementById("bc-shape").value,
        alloy: document.getElementById("bc-alloy").value,
        dimA: num(document.getElementById("bc-dima").value),
        dimB: num(document.getElementById("bc-dimb").value),
        cutLengthMm: num(document.getElementById("bc-cutlen").value),
        partingMm: num(document.getElementById("bc-parting").value),
        finishedWeightGrams: num(document.getElementById("bc-finwt").value),
        burningLossPct: num(document.getElementById("bc-burn").value),
        rodRatePerKg: num(document.getElementById("bc-rodrate").value),
        scrapRatePerKg: num(document.getElementById("bc-scraprate").value),
        cycleTimeSec: num(document.getElementById("bc-cycle").value),
        machineRatePerHr: num(document.getElementById("bc-mrate").value),
        platingRatePerKg: num(document.getElementById("bc-plating").value),
        subconPerPc: num(document.getElementById("bc-subcon").value),
        packingPerPc: num(document.getElementById("bc-pack").value),
        overheadPct: num(document.getElementById("bc-over").value),
        marginPct: num(document.getElementById("bc-margin").value),
        currency: cur,
        fxRate: fxMap[cur] || 1
      };
    }

    function updateLive() {
      const c = calcLocalCost(readInputs());
      const pill = document.getElementById("bc-scrap-pct-pill");
      if (pill) pill.textContent = `${c.scrapPct}% Scrap (Chhil)`;
      const box = document.getElementById("bc-live-breakdown");
      if (!box) return;
      box.innerHTML = `
        <div class="be-kv-row"><span>Gross Bar Weight</span><strong>${c.grossG.toFixed(2)} g</strong></div>
        <div class="be-kv-row"><span>Finished Part Weight</span><strong>${c.finG.toFixed(2)} g</strong></div>
        <div class="be-kv-row be-kv-row--credit"><span>Recoverable Chhil / Scrap</span><strong>${c.recScrapG.toFixed(2)} g</strong></div>
        <div class="be-kv-row"><span>Gross Brass Metal Cost</span><strong>Rs. ${money(c.grossMetal)}</strong></div>
        <div class="be-kv-row be-kv-row--credit"><span>Less: Scrap Recovery Credit</span><strong>- Rs. ${money(c.scrapCredit)}</strong></div>
        <div class="be-kv-row"><span>Net Brass Metal Cost</span><strong>Rs. ${money(c.netMetal)}</strong></div>
        <div class="be-kv-row"><span>Machining (Cycle Time)</span><strong>Rs. ${money(c.mach)}</strong></div>
        <div class="be-kv-row"><span>Plating + Subcon + Packing</span><strong>Rs. ${money(c.plating + c.subcon + c.packing)}</strong></div>
        <div class="be-kv-row"><span>Factory Overhead</span><strong>Rs. ${money(c.overhead)}</strong></div>
        <div class="be-kv-row"><span>Total Manufacturing Cost</span><strong>Rs. ${money(c.totalCost)}</strong></div>
        <div class="be-kv-row"><span>Profit Margin</span><strong>Rs. ${money(c.profit)}</strong></div>
        <div class="be-kv-row be-kv-row--total"><span>Recommended Unit Price</span><strong>Rs. ${money(c.unitRs)} / pc</strong></div>
        <div class="be-kv-row"><span>Price per 1,000 Pcs</span><strong>Rs. ${money(c.per1000Rs)}</strong></div>
        ${c.cur !== "INR" ? `<div class="be-kv-row be-kv-row--total"><span>Export Unit Price (${esc(c.cur)})</span><strong>${esc(c.cur)} ${c.unitFx.toFixed(4)} / pc</strong></div>` : ""}`;
    }

    body.querySelectorAll("input, select").forEach((el) => el.addEventListener("input", updateLive));
    body.querySelectorAll("select").forEach((el) => el.addEventListener("change", updateLive));
    updateLive();

    document.getElementById("bc-btn-save").addEventListener("click", async () => {
      const partCode = document.getElementById("bc-part-code").value.trim();
      if (!partCode) { alert("Please enter a Part Code first."); return; }
      const res = await fetch("/api/brass/costing/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          part_code: partCode,
          part_name: document.getElementById("bc-part-name").value.trim(),
          customer_name: document.getElementById("bc-customer").value.trim(),
          inputs: readInputs()
        })
      });
      const json = await res.json();
      if (!json.ok) { alert(json.message || "Save failed"); return; }
      await loadOverview();
    });

    body.querySelectorAll(".bc-open-btn").forEach((b) => b.addEventListener("click", () => {
      const sheet = state.costings.find((x) => Number(x.id) === Number(b.dataset.id));
      if (sheet) renderCostingTab(sheet);
    }));

    body.querySelectorAll(".bc-del-btn").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Delete this saved costing sheet?")) return;
      await fetch("/api/brass/costing/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(b.dataset.id) }) });
      await loadOverview();
    }));
  }

  // ---- TAB 2: Scrap (Chhil) Reconciliation Ledger -----------------------------------------------------
  function renderScrapTab() {
    const totRod = state.scrapRows.reduce((s, r) => s + num(r.rod_issued_kg), 0);
    const totChhil = state.scrapRows.reduce((s, r) => s + num(r.scrap_returned_kg), 0);
    const totLoss = state.scrapRows.reduce((s, r) => s + num(r.unaccounted_loss_kg), 0);
    const totLeakRs = state.scrapRows.reduce((s, r) => s + num(r.financial_leakage_rs), 0);
    const alerts = state.scrapRows.filter((r) => r.status === "LEAKAGE_ALERT").length;

    body.innerHTML = `
      <div class="be-kpis">
        <div class="be-kpi"><span class="be-kpi-label">Total Rod Issued</span><strong class="be-kpi-val">${r3(totRod).toFixed(2)} kg</strong></div>
        <div class="be-kpi be-kpi--good"><span class="be-kpi-label">Chhil / Scrap Recovered</span><strong class="be-kpi-val">${r3(totChhil).toFixed(2)} kg</strong></div>
        <div class="be-kpi"><span class="be-kpi-label">Unaccounted Process Loss</span><strong class="be-kpi-val">${r3(totLoss).toFixed(2)} kg</strong></div>
        <div class="be-kpi ${totLeakRs > 0 ? "be-kpi--bad" : "be-kpi--good"}"><span class="be-kpi-label">Excess Leakage Value</span><strong class="be-kpi-val">Rs. ${money(totLeakRs)}</strong><span class="be-kpi-sub">${alerts} job alert${alerts === 1 ? "" : "s"}</span></div>
      </div>

      <div class="be-card">
        <h3 class="be-card-title"><span>Log Shop-Floor Brass Job Reconciliation</span></h3>
        <div class="be-form-grid be-form-grid--4">
          <label class="be-field"><span>Date</span><input type="date" id="sc-date" value="${today()}"></label>
          <label class="be-field"><span>Job / Route Card #</span><input type="text" id="sc-job" placeholder="WO-2026-104"></label>
          <label class="be-field"><span>Part Code</span><input type="text" id="sc-part" list="sc-item-list" placeholder="Select or type item"></label>
          <datalist id="sc-item-list">${state.items.map((it) => `<option value="${esc(it.item_code)}">${esc(it.item_name || "")}</option>`).join("")}</datalist>
          <label class="be-field"><span>Machine / Operator</span><input type="text" id="sc-mach" placeholder="e.g. Traub-04 / Ramesh"></label>
          <label class="be-field"><span>Rod Issued (KG) *</span><input type="number" step="0.01" id="sc-rod" placeholder="kg"></label>
          <label class="be-field"><span>Finished Parts Wt (KG) *</span><input type="number" step="0.01" id="sc-fin" placeholder="kg"></label>
          <label class="be-field"><span>Chhil / Scrap Returned (KG) *</span><input type="number" step="0.01" id="sc-ret" placeholder="kg"></label>
          <label class="be-field"><span>Allowed Loss (%)</span><input type="number" step="0.1" id="sc-allow" placeholder="default 2.0"></label>
        </div>
        <div style="display: flex; justify-content: flex-end;">
          <button type="button" class="btn be-btn-primary" id="sc-btn-save">+ Log &amp; Reconcile Batch</button>
        </div>
      </div>

      <div class="be-card">
        <h3 class="be-card-title"><span>Brass Metal &amp; Chhil Reconciliation History</span></h3>
        <div class="be-table-wrap">
          <table class="be-table">
            <thead>
              <tr><th>Date</th><th>Job / Part</th><th>Machine</th><th class="be-num">Rod Issued</th><th class="be-num">Parts Wt</th><th class="be-num">Chhil Ret.</th><th class="be-num">Loss (KG / %)</th><th class="be-num">Leakage (Rs.)</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${state.scrapRows.length ? state.scrapRows.map((r) => {
                const pCls = r.status === "LEAKAGE_ALERT" ? "be-pill--bad" : r.status === "WATCH" ? "be-pill--warn" : "be-pill--ok";
                return `
                  <tr>
                    <td>${esc(String(r.entry_date || "").slice(0, 10))}</td>
                    <td><strong>${esc(r.job_ref || "-")}</strong><br><span style="font-size:11px;color:var(--pc-muted);">${esc(r.part_code)}</span></td>
                    <td>${esc(r.machine_name || "-")}</td>
                    <td class="be-num">${num(r.rod_issued_kg).toFixed(2)} kg</td>
                    <td class="be-num">${num(r.finished_wt_kg).toFixed(2)} kg</td>
                    <td class="be-num">${num(r.scrap_returned_kg).toFixed(2)} kg</td>
                    <td class="be-num">${num(r.unaccounted_loss_kg).toFixed(2)} kg (${num(r.loss_pct).toFixed(1)}%)</td>
                    <td class="be-num" style="font-weight:700;">Rs. ${money(r.financial_leakage_rs)}</td>
                    <td><span class="be-pill ${pCls}">${esc(r.status)}</span></td>
                    <td><button type="button" class="btn be-btn-danger sc-del-btn" data-id="${r.id}">Del</button></td>
                  </tr>`;
              }).join("") : `<tr><td colspan="10" style="text-align:center;color:var(--pc-muted);padding:18px;">No scrap reconciliation batches logged yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById("sc-btn-save").addEventListener("click", async () => {
      const rod = num(document.getElementById("sc-rod").value);
      if (rod <= 0) { alert("Enter Rod Issued (KG)."); return; }
      const res = await fetch("/api/brass/scrap/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_date: document.getElementById("sc-date").value,
          job_ref: document.getElementById("sc-job").value.trim(),
          part_code: document.getElementById("sc-part").value.trim(),
          machine_name: document.getElementById("sc-mach").value.trim(),
          rod_issued_kg: rod,
          finished_wt_kg: num(document.getElementById("sc-fin").value),
          scrap_returned_kg: num(document.getElementById("sc-ret").value),
          allowed_loss_pct: document.getElementById("sc-allow").value === "" ? 2.0 : num(document.getElementById("sc-allow").value),
          scrap_rate_per_kg: state.liveRates.scrapRatePerKg
        })
      });
      const json = await res.json();
      if (!json.ok) { alert(json.message || "Save failed"); return; }
      await loadOverview();
    });

    body.querySelectorAll(".sc-del-btn").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Delete this reconciliation entry?")) return;
      await fetch("/api/brass/scrap/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(b.dataset.id) }) });
      await loadOverview();
    }));
  }

  // ---- TAB 3: Rod-Mill Barter / Conversion Ledger -----------------------------------------------------
  function renderMillTab() {
    const ms = state.millSummary || { mills: [], totals: { millCount: 0, netMetalBalanceKg: 0, netMoneyPayableRs: 0 } };
    body.innerHTML = `
      <div class="be-kpis">
        <div class="be-kpi"><span class="be-kpi-label">Active Extrusion Mills</span><strong class="be-kpi-val">${ms.totals.millCount}</strong></div>
        <div class="be-kpi be-kpi--cobalt"><span class="be-kpi-label">Net Metal Balance (Mill Owes Us)</span><strong class="be-kpi-val">${num(ms.totals.netMetalBalanceKg).toFixed(2)} kg</strong><span class="be-kpi-sub">Positive = fresh rod receivable</span></div>
        <div class="be-kpi"><span class="be-kpi-label">Conversion Charges Payable</span><strong class="be-kpi-val">Rs. ${money(ms.totals.netMoneyPayableRs)}</strong><span class="be-kpi-sub">Tracked separately from metal KG</span></div>
      </div>

      ${ms.mills.length ? `
      <div class="be-card">
        <h3 class="be-card-title"><span>Extrusion Mill Metal vs Money Balances</span></h3>
        <div class="be-table-wrap">
          <table class="be-table">
            <thead>
              <tr><th>Extrusion Mill</th><th class="be-num">Scrap Sent (KG)</th><th class="be-num">Fresh Rod Recd (KG)</th><th class="be-num">Metal Balance (KG)</th><th class="be-num">Conv. Billed (Rs.)</th><th class="be-num">Conv. Paid (Rs.)</th><th class="be-num">Money Payable (Rs.)</th></tr>
            </thead>
            <tbody>
              ${ms.mills.map((m) => `
                <tr>
                  <td><strong>${esc(m.millName)}</strong></td>
                  <td class="be-num">${m.totalScrapSentKg.toFixed(2)}</td>
                  <td class="be-num">${m.totalRodReceivedKg.toFixed(2)}</td>
                  <td class="be-num"><span class="be-pill ${m.metalBalanceKg >= 0 ? "be-pill--ok" : "be-pill--warn"}">${m.metalBalanceKg >= 0 ? "+" : ""}${m.metalBalanceKg.toFixed(2)} kg</span></td>
                  <td class="be-num">Rs. ${money(m.conversionBilledRs)}</td>
                  <td class="be-num">Rs. ${money(m.conversionPaidRs)}</td>
                  <td class="be-num" style="font-weight:800;">Rs. ${money(m.moneyBalanceRs)}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>` : ""}

      <div class="be-card">
        <h3 class="be-card-title"><span>Record Mill Barter Transaction</span></h3>
        <div class="be-form-grid be-form-grid--4">
          <label class="be-field"><span>Date</span><input type="date" id="mb-date" value="${today()}"></label>
          <label class="be-field"><span>Extrusion Mill Name *</span><input type="text" id="mb-mill" placeholder="e.g. Shreeji Extrusion Jamnagar"></label>
          <label class="be-field"><span>Transaction Type</span>
            <select id="mb-type">
              <option value="SCRAP_SENT">Scrap / Chhil Sent to Mill</option>
              <option value="ROD_RECEIVED">Fresh Brass Rod Received</option>
              <option value="CONVERSION_PAID">Conversion Charge Paid (Rs.)</option>
              <option value="ALLOY_ADJUST">Alloy / Burning Adjustment</option>
            </select>
          </label>
          <label class="be-field"><span>Challan / Ref No.</span><input type="text" id="mb-ref" placeholder="DC / Slip #"></label>
          <label class="be-field"><span>Scrap Sent (KG)</span><input type="number" step="0.1" id="mb-scrap" placeholder="kg"></label>
          <label class="be-field"><span>Fresh Rod Recd (KG)</span><input type="number" step="0.1" id="mb-rod" placeholder="kg"></label>
          <label class="be-field"><span>Conversion Rate (Rs./kg)</span><input type="number" step="0.5" id="mb-rate" placeholder="Rs./kg"></label>
          <label class="be-field"><span>Amount Paid (Rs.)</span><input type="number" step="1" id="mb-paid" placeholder="Rs."></label>
        </div>
        <div style="display: flex; justify-content: flex-end;">
          <button type="button" class="btn be-btn-primary" id="mb-btn-save">+ Post Mill Entry</button>
        </div>
      </div>

      <div class="be-card">
        <h3 class="be-card-title"><span>Mill Barter Ledger Entries (${state.millRows.length})</span></h3>
        <div class="be-table-wrap">
          <table class="be-table">
            <thead>
              <tr><th>Date</th><th>Mill</th><th>Type</th><th>Ref</th><th class="be-num">Scrap (KG)</th><th class="be-num">Rod (KG)</th><th class="be-num">Conv. (Rs.)</th><th class="be-num">Paid (Rs.)</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${state.millRows.length ? state.millRows.map((tx) => `
                <tr>
                  <td>${esc(String(tx.entry_date || "").slice(0, 10))}</td>
                  <td><strong>${esc(tx.mill_name)}</strong></td>
                  <td><span class="be-pill ${tx.tx_type === "SCRAP_SENT" ? "be-pill--ok" : "be-pill--warn"}">${esc(tx.tx_type)}</span></td>
                  <td>${esc(tx.doc_ref || "-")}</td>
                  <td class="be-num">${num(tx.scrap_kg) ? num(tx.scrap_kg).toFixed(2) : "-"}</td>
                  <td class="be-num">${num(tx.rod_kg) ? num(tx.rod_kg).toFixed(2) : "-"}</td>
                  <td class="be-num">${num(tx.conversion_amount_rs) ? "Rs. " + money(tx.conversion_amount_rs) : "-"}</td>
                  <td class="be-num">${num(tx.amount_paid_rs) ? "Rs. " + money(tx.amount_paid_rs) : "-"}</td>
                  <td><button type="button" class="btn be-btn-danger mb-del-btn" data-id="${tx.id}">Del</button></td>
                </tr>`).join("") : `<tr><td colspan="9" style="text-align:center;color:var(--pc-muted);padding:18px;">No mill barter transactions recorded yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById("mb-btn-save").addEventListener("click", async () => {
      const mill = document.getElementById("mb-mill").value.trim();
      if (!mill) { alert("Enter Extrusion Mill Name."); return; }
      const res = await fetch("/api/brass/mill/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entry_date: document.getElementById("mb-date").value,
          mill_name: mill,
          tx_type: document.getElementById("mb-type").value,
          doc_ref: document.getElementById("mb-ref").value.trim(),
          scrap_kg: num(document.getElementById("mb-scrap").value),
          rod_kg: num(document.getElementById("mb-rod").value),
          conversion_rate_per_kg: num(document.getElementById("mb-rate").value),
          amount_paid_rs: num(document.getElementById("mb-paid").value)
        })
      });
      const json = await res.json();
      if (!json.ok) { alert(json.message || "Save failed"); return; }
      await loadOverview();
    });

    body.querySelectorAll(".mb-del-btn").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm("Delete this mill ledger transaction?")) return;
      await fetch("/api/brass/mill/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(b.dataset.id) }) });
      await loadOverview();
    }));
  }

  // ---- TAB 4: Live Brass Rate Margin Impact Radar -----------------------------------------------------
  function renderImpactTab() {
    body.innerHTML = `
      <div class="be-card">
        <h3 class="be-card-title"><span>Brass Rate Shock Simulator (Check Margin Risk on Saved Quotes)</span></h3>
        <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px;">
          <label class="be-field" style="min-width: 170px;"><span>Test Brass Rod Rate (Rs./kg)</span><input type="number" step="1" id="ri-rod" value="${state.simRodRate}"></label>
          <label class="be-field" style="min-width: 170px;"><span>Test Scrap / Chhil Rate (Rs./kg)</span><input type="number" step="1" id="ri-scrap" value="${state.simScrapRate}"></label>
          <button type="button" class="btn be-btn-primary" id="ri-btn-run">Run Margin Impact Check</button>
        </div>
      </div>

      <div class="be-card">
        <h3 class="be-card-title"><span>Margin Impact Across Saved Costings (${state.rateImpact.length})</span></h3>
        <div class="be-table-wrap">
          <table class="be-table">
            <thead>
              <tr><th>Quote Ref</th><th>Customer</th><th>Part</th><th class="be-num">Quoted Price</th><th class="be-num">New Cost</th><th class="be-num">New Margin %</th><th class="be-num">Suggested Re-Quote</th><th>Status</th></tr>
            </thead>
            <tbody id="ri-tbody">
              ${renderImpactRows(state.rateImpact)}
            </tbody>
          </table>
        </div>
      </div>`;

    document.getElementById("ri-btn-run").addEventListener("click", async () => {
      state.simRodRate = num(document.getElementById("ri-rod").value);
      state.simScrapRate = num(document.getElementById("ri-scrap").value);
      const res = await fetch(`/api/brass/rate-impact?rodRate=${encodeURIComponent(state.simRodRate)}&scrapRate=${encodeURIComponent(state.simScrapRate)}`);
      const json = await res.json();
      if (json.ok) {
        state.rateImpact = json.data || [];
        const tb = document.getElementById("ri-tbody");
        if (tb) tb.innerHTML = renderImpactRows(state.rateImpact);
      }
    });
  }

  function renderImpactRows(rows) {
    if (!rows.length) {
      return `<tr><td colspan="8" style="text-align:center;color:var(--pc-muted);padding:18px;">Save at least one Brass Costing Sheet in Tab 1 to run live rate impact checks.</td></tr>`;
    }
    return rows.map((r) => {
      const cls = r.alertStatus === "LOSS" ? "be-pill--bad" : r.alertStatus === "THIN_MARGIN" ? "be-pill--warn" : "be-pill--ok";
      return `
        <tr>
          <td style="font-family:monospace;font-weight:700;">${esc(r.quoteRef)}</td>
          <td>${esc(r.customerName)}</td>
          <td><strong>${esc(r.partCode)}</strong></td>
          <td class="be-num">Rs. ${money(r.quotedPriceRs)}</td>
          <td class="be-num">Rs. ${money(r.newCostRs)}</td>
          <td class="be-num" style="font-weight:800;">${num(r.newMarginPct).toFixed(1)}%</td>
          <td class="be-num" style="font-weight:800;color:var(--pc-cobalt);">Rs. ${money(r.suggestedNewPriceRs)}</td>
          <td><span class="be-pill ${cls}">${esc(r.alertStatus)}</span></td>
        </tr>`;
    }).join("");
  }

  panel.querySelectorAll(".be-tab").forEach((b) => {
    b.addEventListener("click", () => {
      state.tab = b.dataset.tab;
      renderActiveTab();
    });
  });

  window.openBrassEconomics = function (initialTab = "costing") {
    state.tab = initialTab || "costing";
    panel.hidden = false;
    panel.removeAttribute("hidden");
    panel.style.display = "flex";
    if (typeof window.toggleDashboard === "function") window.toggleDashboard(false);
    if (typeof window.erpActivatePanel === "function") window.erpActivatePanel(panel);
    loadOverview();
  };

  window.closeBrassEconomics = function () {
    panel.hidden = true;
    panel.setAttribute("hidden", "true");
    panel.style.display = "none";
  };

  const closeBtn = document.getElementById("brass-btn-x");
  if (closeBtn) closeBtn.addEventListener("click", window.closeBrassEconomics);
})();
