// Cash Flow & Treasury Command Center (cashflow.js)
(function () {
  let state = {
    currentTab: "overview",
    overview: null,
    forecast: null,
    book: null,
    parties: [],
    banks: [],
    batchRows: [],
    activeDrawerRowIdx: -1,
    drawerBills: [],
    advAdjust: {
      loaded: false,
      partyName: "",
      partyType: "Customer",
      isExpense: false,
      type: "Sales",
      partyId: 0,
      totalAdvance: 0,
      advances: [],
      bills: []
    },
    searchDebounce: null
  };

  const PARTY_TYPES_BY_VOUCHER_TYPE = {
    Payment: ["Vendor", "Sub-Contractor", "Expense"],
    Receipt: ["Customer"]
  };

  function allowedPartyTypesFor(voucherType) {
    return PARTY_TYPES_BY_VOUCHER_TYPE[voucherType] || PARTY_TYPES_BY_VOUCHER_TYPE.Payment;
  }

  let isSingleVoucherSaving = false;
  let isBatchSaving = false;

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCurrency(val) {
    const num = Number(val || 0);
    return isNaN(num) ? "0.00" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function todayStr() {
    return window.erpToday();
  }

  function numToWords(n) {
    const num = Math.round(Number(n || 0));
    if (num <= 0) return "Rupees Zero Only";
    const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
    const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

    function inWords(val) {
      if (val < 20) return a[val];
      if (val < 100) return b[Math.floor(val / 10)] + (val % 10 !== 0 ? " " + a[val % 10] : "");
      if (val < 1000) return a[Math.floor(val / 100)] + " Hundred" + (val % 100 !== 0 ? " and " + inWords(val % 100) : "");
      if (val < 100000) return inWords(Math.floor(val / 1000)) + " Thousand" + (val % 1000 !== 0 ? " " + inWords(val % 1000) : "");
      if (val < 10000000) return inWords(Math.floor(val / 100000)) + " Lakh" + (val % 100000 !== 0 ? " " + inWords(val % 100000) : "");
      return inWords(Math.floor(val / 10000000)) + " Crore" + (val % 10000000 !== 0 ? " " + inWords(val % 10000000) : "");
    }

    return "Rupees " + inWords(num) + " Only";
  }

  /* --------------------------------------------------------------------------
     Navigation & Tab Switching
     -------------------------------------------------------------------------- */
  function switchTab(tabName) {
    state.currentTab = tabName;
    document.querySelectorAll(".cf-tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    document.querySelectorAll(".cf-tab-content").forEach(view => {
      view.hidden = (view.id !== `cf-view-${tabName}`);
    });

    if (tabName === "overview") loadOverview();
    else {
      if (state.parties.length === 0 && state.banks.length === 0) ensurePartiesLoaded();
      if (tabName === "book") loadBook();
      else if (tabName === "batch" && state.batchRows.length === 0) addBatchRow();
      else if (tabName === "voucher") syncSingleVoucherPreview();
    }
  }

  let partiesLoadPromise = null;
  async function ensurePartiesLoaded(force = false) {
    if (!force && (state.parties.length > 0 || state.banks.length > 0)) {
      populateDatalists();
      return;
    }
    if (partiesLoadPromise && !force) return partiesLoadPromise;
    partiesLoadPromise = (async () => {
      try {
        const ptRes = await fetch("/api/cashflow/parties");
        if (ptRes.ok) {
          const ptData = await ptRes.json();
          state.parties = ptData.parties || [];
          state.banks = ptData.banks || [];
          populateDatalists();
          syncSingleVoucherPreview();
        }
      } catch (err) {
        console.error("ensurePartiesLoaded error:", err);
      } finally {
        partiesLoadPromise = null;
      }
    })();
    return partiesLoadPromise;
  }

  /* --------------------------------------------------------------------------
     Tab 1: Overview & Cockpit
     -------------------------------------------------------------------------- */
  async function loadOverview() {
    try {
      const [ovRes, fcRes, ptRes] = await Promise.all([
        fetch("/api/cashflow/overview"),
        fetch("/api/cashflow/forecast"),
        fetch("/api/cashflow/parties")
      ]);

      if (ovRes.ok) state.overview = await ovRes.json();
      if (fcRes.ok) state.forecast = await fcRes.json();
      if (ptRes.ok) {
        const ptData = await ptRes.json();
        state.parties = ptData.parties || [];
        state.banks = ptData.banks || [];
        populateDatalists();
      }

      if (!ovRes.ok) throw new Error(`overview ${ovRes.status}`);
      renderOverview();
    } catch (err) {
      console.error("loadOverview error:", err);
      const bankGrid = el("cf-bank-cards-container");
      if (bankGrid) bankGrid.innerHTML = `<p class="cf-empty cf-empty-error">Could not load balances. Press Refresh to try again.</p>`;
    }
  }

  // Same curve as the Live Dashboard (dashboard.js smoothPath); floorY keeps the curve from dipping below zero
  function smoothPath(pts, floorY = Infinity) {
    const cy = (v) => Math.min(v, floorY).toFixed(1);
    let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${cy(p1[1] + (p2[1] - p0[1]) / 6)}` +
        ` ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${cy(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }

  function chartSvg(months) {
    const W = 600, H = 160, top = 8, bottom = 4, n = months.length;
    const max = Math.max(1, ...months.map((m) => Math.max(m.inflows, m.outflows)));
    const x = (i) => (i * W) / (n - 1);
    const y = (v) => H - bottom - (Math.max(v, 0) / max) * (H - top - bottom);
    const series = (key, cls) => {
      const line = smoothPath(months.map((m, i) => [x(i), y(m[key])]), y(0));
      return `<path d="${line} L${W},${H} L0,${H} Z" class="cf-area ${cls}" fill="url(#cf-grad-${cls})"/>
        <path d="${line}" class="cf-line cf-line-glow ${cls}"/>
        <path d="${line}" class="cf-line ${cls}"/>`;
    };
    const bands = months.map((m, i) => {
      const x0 = i === 0 ? 0 : (x(i - 1) + x(i)) / 2, x1 = i === n - 1 ? W : (x(i) + x(i + 1)) / 2;
      return `<rect x="${x0.toFixed(1)}" y="0" width="${(x1 - x0).toFixed(1)}" height="${H}" class="cf-chart-band"><title>${escapeHtml(m.key)}
Inflow: ₹${formatCurrency(m.inflows)}
Outflow: ₹${formatCurrency(m.outflows)}
Net: ₹${formatCurrency(m.inflows - m.outflows)}</title></rect>`;
    }).join("");
    const grad = (cls) => `<linearGradient id="cf-grad-${cls}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="cf-stop ${cls}" stop-opacity=".45"/><stop offset="1" class="cf-stop ${cls}" stop-opacity="0"/></linearGradient>`;
    return `<svg class="cf-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Collections and payouts, past 6 months">
      <defs>${grad("in")}${grad("out")}</defs>
      ${series("outflows", "out")}${series("inflows", "in")}${bands}
    </svg>`;
  }

  function renderOverview() {
    const ov = state.overview;
    const fc = state.forecast;
    if (!ov) return;

    // KPI Cards
    if (el("cf-kpi-liquid")) el("cf-kpi-liquid").textContent = `₹${formatCurrency(ov.totalLiquid)}`;
    if (el("cf-total-liquid-val")) el("cf-total-liquid-val").textContent = `₹${formatCurrency(ov.totalLiquid)}`;
    if (el("cf-kpi-mtd-in")) el("cf-kpi-mtd-in").textContent = `₹${formatCurrency(ov.mtd?.inflows)}`;
    if (el("cf-kpi-mtd-out")) el("cf-kpi-mtd-out").textContent = `₹${formatCurrency(ov.mtd?.outflows)}`;
    if (el("cf-kpi-forecast")) el("cf-kpi-forecast").textContent = `₹${formatCurrency(fc?.projectedNet ?? ov.totalLiquid)}`;

    // Bank Account Cards Grid
    const bankGrid = el("cf-bank-cards-container");
    if (bankGrid) {
      const neg = (v) => (Number(v) < 0 ? " cf-out" : "");
      let bHtml = `
        <div class="cf-bank-card cash-card">
          <div class="cf-bank-name">Cash in Hand / Petty Cash</div>
          <div class="cf-bank-meta">Factory petty cash drawer</div>
          <div class="cf-bank-bal${neg(ov.cashBalance)}">₹${formatCurrency(ov.cashBalance)}</div>
        </div>
      `;
      for (const b of (ov.banks || [])) {
        bHtml += `
          <div class="cf-bank-card">
            <div class="cf-bank-name">${escapeHtml(b.bankName)}</div>
            <div class="cf-bank-meta">Credit Limit: ₹${formatCurrency(b.creditLimit)}</div>
            <div class="cf-bank-bal${neg(b.balance)}">₹${formatCurrency(b.balance)}</div>
          </div>
        `;
      }
      if (!(ov.banks || []).length) bHtml += `<p class="cf-empty">No bank accounts yet. Add them in Master, Banks.</p>`;
      bankGrid.innerHTML = bHtml;
    }

    // Six-month chart: smooth area lines, drawn like the Live Dashboard sparklines
    const chartCont = el("cf-monthly-chart-container");
    const labelsCont = el("cf-monthly-chart-labels");
    if (chartCont && labelsCont && Array.isArray(ov.monthlyTrend)) {
      // Months with no entries are missing from the API; show them as 0 so the line runs through all six
      const byMonth = new Map(ov.monthlyTrend.map((m) => [String(m.month).trim(), m]));
      const now = new Date();
      const months = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.toLocaleString("en-US", { month: "short" })} ${d.getFullYear()}`;
        const m = byMonth.get(key) || {};
        months.push({ key, label: key.split(" ")[0], inflows: Number(m.inflows) || 0, outflows: Number(m.outflows) || 0 });
      }
      chartCont.innerHTML = chartSvg(months);
      labelsCont.innerHTML = months.map((m) => `<div>${escapeHtml(m.label)}</div>`).join("");
      if (!months.some((m) => m.inflows || m.outflows)) {
        chartCont.insertAdjacentHTML("beforeend", `<p class="cf-empty cf-chart-empty">No receipts or payments in the past 6 months.</p>`);
      }
    }

    // 30-Day Liquidity Forecast Buckets
    const forecastCont = el("cf-forecast-buckets-container");
    if (forecastCont && fc?.buckets) {
      let fHtml = `<div class="cf-fc-row cf-fc-head"><span>Due</span><span>To collect</span><span>To pay</span><span>Net</span></div>`;
      for (const key of Object.keys(fc.buckets)) {
        const b = fc.buckets[key];
        const net = b.rec - b.pay;
        fHtml += `
          <div class="cf-fc-row">
            <span>${escapeHtml(b.label)}</span>
            <span class="cf-in">+₹${formatCurrency(b.rec)}</span>
            <span class="cf-out">-₹${formatCurrency(b.pay)}</span>
            <span class="cf-fc-net${net < 0 ? " cf-out" : ""}">₹${formatCurrency(net)}</span>
          </div>
        `;
      }
      forecastCont.innerHTML = fHtml;
    }
  }

  function populateDatalists() {
    const datalist = el("cf-parties-datalist");
    if (datalist) {
      datalist.innerHTML = "";
      for (const p of state.parties) {
        const opt = document.createElement("option");
        opt.value = p.name;
        opt.label = `${p.type} (#${p.id})`;
        datalist.appendChild(opt);
      }
    }

    // Populate Account select in Daily Book
    const bookAcc = el("cf-book-account");
    if (bookAcc) {
      const cur = bookAcc.value;
      bookAcc.innerHTML = `
        <option value="all">All Accounts (Consolidated)</option>
        <option value="cash">Cash in Hand / Petty Cash</option>
      `;
      for (const b of state.banks) {
        const opt = document.createElement("option");
        opt.value = String(b.id);
        opt.textContent = `Bank: ${b.name}`;
        bookAcc.appendChild(opt);
      }
      bookAcc.value = cur || "all";
    }

    // Populate Single Voucher Bank select
    const svBank = el("cf-sv-bank");
    if (svBank) {
      const curBank = svBank.value;
      svBank.innerHTML = `<option value="">-- Choose Bank --</option>`;
      for (const b of state.banks) {
        const opt = document.createElement("option");
        opt.value = String(b.id);
        opt.textContent = b.name;
        svBank.appendChild(opt);
      }
      if (curBank) svBank.value = curBank;
    }

    // Backfill batch row bankIds & empty bank selects once state.banks loads
    if (state.banks.length > 0) {
      const validBankIds = new Set(state.banks.map(b => Number(b.id)));
      const defaultBankId = Number(state.banks[0].id);
      state.batchRows.forEach((r) => {
        if (r.accountType === "Bank" && !validBankIds.has(Number(r.bankId))) {
          r.bankId = defaultBankId;
        }
      });
      const tbody = el("cf-batch-tbody");
      if (tbody) {
        tbody.querySelectorAll('tr[data-row-idx]').forEach((tr) => {
          const idx = Number(tr.dataset.rowIdx);
          const sel = tr.querySelector('select[data-col="bankId"]');
          const row = state.batchRows[idx];
          if (sel && row && sel.options.length === 0) {
            sel.innerHTML = state.banks.map(b =>
              `<option value="${b.id}" ${Number(row.bankId) === Number(b.id) ? "selected" : ""}>${escapeHtml(b.name)}</option>`
            ).join("");
            if (validBankIds.has(Number(row.bankId))) sel.value = String(row.bankId);
          }
        });
      }
    }
  }

  /* --------------------------------------------------------------------------
     Tab 2: Daily Cash & Bank Book
     -------------------------------------------------------------------------- */
  async function loadBook() {
    const from = el("cf-book-from")?.value || todayStr().slice(0, 7) + "-01";
    const to = el("cf-book-to")?.value || todayStr();
    const account = el("cf-book-account")?.value || "all";

    if (el("cf-book-from")) el("cf-book-from").value = from;
    if (el("cf-book-to")) el("cf-book-to").value = to;

    try {
      const res = await fetch(`/api/cashflow/book?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&account=${encodeURIComponent(account)}`);
      if (!res.ok) return;
      state.book = await res.json();
      renderBook();
    } catch (err) {
      console.error("loadBook error:", err);
    }
  }

  function renderBook() {
    const b = state.book;
    if (!b) return;

    if (el("cf-book-opening-bal")) el("cf-book-opening-bal").textContent = `₹${formatCurrency(b.openingBalance)}`;
    if (el("cf-book-total-in")) el("cf-book-total-in").textContent = `+₹${formatCurrency(b.totalInflow)}`;
    if (el("cf-book-total-out")) el("cf-book-total-out").textContent = `-₹${formatCurrency(b.totalOutflow)}`;
    if (el("cf-book-closing-bal")) el("cf-book-closing-bal").textContent = `₹${formatCurrency(b.closingBalance)}`;

    const tbody = el("cf-book-tbody");
    if (!tbody) return;

    const searchTerm = (el("cf-book-search")?.value || "").toLowerCase().trim();

    let rowsHtml = "";
    let matchCount = 0;

    for (const row of (b.entries || [])) {
      if (searchTerm) {
        const hay = `${row.party} ${row.voucherNo} ${row.refNo} ${row.narration} ${row.account}`.toLowerCase();
        if (!hay.includes(searchTerm)) continue;
      }
      matchCount++;

      const isReceipt = row.inflow > 0;
      rowsHtml += `
        <tr>
          <td>${escapeHtml(row.date)}</td>
          <td><b>#${escapeHtml(row.voucherNo)}</b></td>
          <td>${isReceipt ? '<span class="cf-badge-inflow">Receipt</span>' : '<span class="cf-badge-outflow">Payment</span>'}</td>
          <td>${escapeHtml(row.account)}</td>
          <td><b>${escapeHtml(row.party)}</b> <span style="font-size: 10px; color: var(--text-muted);">(${escapeHtml(row.code || "")})</span></td>
          <td>${escapeHtml(row.refNo || "-")}</td>
          <td class="num" style="color: var(--success);">${row.inflow > 0 ? '₹' + formatCurrency(row.inflow) : '-'}</td>
          <td class="num" style="color: var(--danger);">${row.outflow > 0 ? '₹' + formatCurrency(row.outflow) : '-'}</td>
          <td class="num" style="font-weight: 700; color: ${row.runningBalance >= 0 ? 'var(--text-main)' : 'var(--danger)'};">₹${formatCurrency(row.runningBalance)}</td>
          <td style="color: var(--text-muted); font-size: 11px;">${escapeHtml(row.narration || "-")}</td>
        </tr>
      `;
    }

    if (matchCount === 0) {
      rowsHtml = `<tr><td colspan="10" style="text-align: center; color: var(--text-muted); padding: 24px;">No transactions found for the selected period.</td></tr>`;
    }

    tbody.innerHTML = rowsHtml;
  }

  function exportBookExcel() {
    const b = state.book;
    if (!b || !b.entries) {
      alert("Please load the passbook first before exporting.");
      return;
    }

    let csv = "Date,Voucher No,Type,Account,Party,Ref / UTR,Inflow (Receipt),Outflow (Payment),Running Balance,Narration\n";
    csv += `Opening Balance,,,,,,,₹${b.openingBalance.toFixed(2)},\n`;

    for (const r of b.entries) {
      const cleanNarration = (r.narration || "").replace(/"/g, '""');
      const cleanParty = (r.party || "").replace(/"/g, '""');
      csv += `${r.date},"${r.voucherNo}","${r.type}","${r.account}","${cleanParty}","${r.refNo || ''}",${r.inflow.toFixed(2)},${r.outflow.toFixed(2)},${r.runningBalance.toFixed(2)},"${cleanNarration}"\n`;
    }
    csv += `Closing Balance,,,,,,,₹${b.closingBalance.toFixed(2)},\n`;

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Cash_Bank_Book_${b.from}_to_${b.to}.csv`;
    link.click();
  }

  async function printBook() {
    const b = state.book;
    if (!b || !b.entries) {
      alert("Please load the Cash & Bank Book first before printing.");
      return;
    }
    const PK = window.PrintKit;
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);

    const rowsHtml = (b.entries || []).map((r) => `
      <tr>
        <td>${PK.esc(PK.fmtDate(r.date))}</td>
        <td><strong>#${PK.esc(r.voucherNo)}</strong></td>
        <td><span class="doc-pill ${r.inflow > 0 ? "doc-pill--pass" : "doc-pill--warn"}">${r.inflow > 0 ? "Receipt" : "Payment"}</span></td>
        <td>${PK.esc(r.account)}</td>
        <td><strong>${PK.esc(r.party)}</strong></td>
        <td>${PK.esc(r.refNo || "-")}</td>
        <td class="doc-num">${r.inflow > 0 ? PK.fmtNum(r.inflow, 2) : "-"}</td>
        <td class="doc-num">${r.outflow > 0 ? PK.fmtNum(r.outflow, 2) : "-"}</td>
        <td class="doc-num"><strong>${PK.fmtNum(r.runningBalance, 2)}</strong></td>
        <td>${PK.esc(r.narration || "-")}</td>
      </tr>
    `).join("");

    const docHtml = `
      <div class="doc-sheet doc-sheet--compact">
        ${PK.masthead(comp, { kicker: "Treasury Ledger", title: "CASH & BANK BOOK", subtitle: `${PK.fmtDate(b.from)} to ${PK.fmtDate(b.to)}` })}
        <div class="doc-card doc-card--tinted" style="margin-bottom:8px;">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center;">
            <div><div style="font-size:7.5pt;color:#64748b;font-weight:700;text-transform:uppercase;">Opening Balance</div><div style="font-size:10.5pt;font-weight:800;">${PK.fmtRs(b.openingBalance)}</div></div>
            <div><div style="font-size:7.5pt;color:#166534;font-weight:700;text-transform:uppercase;">Total Inflow</div><div style="font-size:10.5pt;font-weight:800;color:#166534;">+${PK.fmtRs(b.totalInflow)}</div></div>
            <div><div style="font-size:7.5pt;color:#991b1b;font-weight:700;text-transform:uppercase;">Total Outflow</div><div style="font-size:10.5pt;font-weight:800;color:#991b1b;">-${PK.fmtRs(b.totalOutflow)}</div></div>
            <div><div style="font-size:7.5pt;color:#0f4f42;font-weight:700;text-transform:uppercase;">Closing Balance</div><div style="font-size:10.5pt;font-weight:800;color:#0f4f42;">${PK.fmtRs(b.closingBalance)}</div></div>
          </div>
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th style="width:68px;">Date</th>
              <th style="width:62px;">Voucher</th>
              <th style="width:62px;">Type</th>
              <th style="width:92px;">Account</th>
              <th>Party</th>
              <th style="width:78px;">Ref / UTR</th>
              <th class="doc-num" style="width:74px;">Inflow</th>
              <th class="doc-num" style="width:74px;">Outflow</th>
              <th class="doc-num" style="width:80px;">Balance</th>
              <th>Narration</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="10" class="doc-center">No entries for selected period</td></tr>`}
          </tbody>
        </table>
        ${PK.signatures(comp, { leftLabel: "Prepared By (Accounts)", rightLabel: "Authorised Signatory" })}
      </div>
    `;

    window.openPrintPreview({
      title: `Cash & Bank Book (${b.from} to ${b.to})`,
      html: docHtml,
      size: "a4",
      orientation: "landscape"
    });
  }

  async function printSingleVoucher(savedNo) {
    const PK = window.PrintKit;
    let compRaw = { head: "Tamba ERP" };
    try {
      const resp = await fetch("/api/print-head");
      if (resp.ok) {
        const d = await resp.json();
        if (d && d.head) compRaw = d;
      }
    } catch (e) {}
    const comp = PK.companyContext(compRaw);
    const type = el("cf-sv-type")?.value || "Payment";
    const date = el("cf-sv-date")?.value || todayStr();
    const accType = el("cf-sv-account-type")?.value || "Cash";
    const bankName = el("cf-sv-bank")?.selectedOptions[0]?.text || "Bank";
    const party = el("cf-sv-party-name")?.value || "Party";
    const mode = el("cf-sv-mode")?.value || "NEFT / RTGS";
    const refNo = el("cf-sv-refno")?.value || "-";
    const amt = parseFloat(el("cf-sv-amount")?.value || 0) || 0;
    const narration = el("cf-sv-narration")?.value || "-";
    const vNo = savedNo || (el("cf-pv-no")?.textContent || "").replace("#", "") || "DRAFT";

    const docHtml = `
      <div class="doc-sheet">
        ${PK.masthead(comp, { kicker: "Treasury Voucher", title: `${type.toUpperCase()} VOUCHER`, subtitle: `#${vNo}` })}
        <div class="doc-meta-grid">
          ${PK.partyCard(type === "Receipt" ? "Received From" : "Paid To", { name: party })}
          ${PK.metaCard("Voucher Metadata", [
            ["Voucher No.", `#${vNo}`, true],
            ["Voucher Date", PK.fmtDate(date)],
            ["Account", accType === "Bank" ? bankName : "Cash in Hand"],
            ["Payment Mode", mode],
            ["Ref / UTR / Chq", refNo]
          ])}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <div class="doc-card" style="flex:1;margin-right:10px;">
            <div class="doc-card-label">Narration / Particulars</div>
            <div class="doc-terms-list">${PK.esc(narration)}</div>
          </div>
          <div class="doc-voucher-amount-badge">${PK.fmtRs(amt)}</div>
        </div>
        <div class="doc-words-bar">
          <strong>Amount in Words</strong>
          ${PK.esc(PK.wordsINR(amt))}
        </div>
        ${PK.signatures(comp, { leftLabel: "Prepared By", middleLabel: "Receiver's Signature", rightLabel: "Passed / Authorised By" })}
      </div>
    `;
    window.openPrintPreview({
      title: `${type} Voucher - #${vNo}`,
      html: docHtml,
      size: "a5",
      orientation: "landscape"
    });
  }

  /* --------------------------------------------------------------------------
     Tab 3: Batch Spreadsheet Entry (Fast Grid)
     -------------------------------------------------------------------------- */
  function addBatchRow(data = null) {
    const row = data || {
      date: todayStr(),
      type: "Payment",
      accountType: "Bank",
      bankId: state.banks[0]?.id || 1,
      partyType: "Vendor",
      partyId: 0,
      partyName: "",
      method: "NEFT/RTGS",
      refNo: "",
      amount: "",
      narration: "",
      autoAllocate: true,
      allocations: []
    };
    state.batchRows.push(row);
    renderBatchGrid();
  }

  function deleteBatchRow(idx) {
    state.batchRows.splice(idx, 1);
    if (state.batchRows.length === 0) addBatchRow();
    renderBatchGrid();
  }

  function renderBatchGrid() {
    const tbody = el("cf-batch-tbody");
    if (!tbody) return;

    let html = "";
    let totalAmt = 0;

    state.batchRows.forEach((r, idx) => {
      r.type = (r.type === "Receipt") ? "Receipt" : "Payment";
      const allowedPts = allowedPartyTypesFor(r.type);
      if (!allowedPts.includes(r.partyType)) {
        r.partyType = allowedPts[0];
        r.partyId = 0;
      }
      const amtNum = parseFloat(r.amount) || 0;
      totalAmt += amtNum;

      const bankOptions = state.banks.map(b => `<option value="${b.id}" ${Number(r.bankId) === Number(b.id) ? "selected" : ""}>${escapeHtml(b.name)}</option>`).join("");
      const partyTypeOptions = allowedPts.map(pt => `<option value="${escapeHtml(pt)}" ${r.partyType === pt ? "selected" : ""}>${escapeHtml(pt)}</option>`).join("");

      html += `
        <tr data-row-idx="${idx}">
          <td style="text-align: center; font-weight: bold; font-family: var(--font-mono); color: var(--text-muted);">${idx + 1}</td>
          <td><input type="date" class="cf-grid-input" data-col="date" value="${escapeHtml(r.date)}"></td>
          <td>
            <select class="cf-grid-input" data-col="type">
              <option value="Payment" ${r.type === "Payment" ? "selected" : ""}>Payment (Out)</option>
              <option value="Receipt" ${r.type === "Receipt" ? "selected" : ""}>Receipt (In)</option>
            </select>
          </td>
          <td>
            <select class="cf-grid-input" data-col="accountType">
              <option value="Bank" ${r.accountType === "Bank" ? "selected" : ""}>Bank Account</option>
              <option value="Cash" ${r.accountType === "Cash" ? "selected" : ""}>Cash / Petty</option>
            </select>
          </td>
          <td>
            <select class="cf-grid-input" data-col="bankId" ${r.accountType === "Cash" ? "disabled style='opacity:0.5;'" : ""}>
              ${bankOptions}
            </select>
          </td>
          <td>
            <select class="cf-grid-input" data-col="partyType">
              ${partyTypeOptions}
            </select>
          </td>
          <td>
            <input type="text" class="cf-grid-input party-autocomplete" data-col="partyName" value="${escapeHtml(r.partyName)}" list="cf-parties-datalist" placeholder="Search party...">
          </td>
          <td>
            <select class="cf-grid-input" data-col="method">
              <option value="NEFT/RTGS" ${r.method === "NEFT/RTGS" ? "selected" : ""}>NEFT / RTGS</option>
              <option value="UPI" ${r.method === "UPI" ? "selected" : ""}>UPI / QR</option>
              <option value="Cheque" ${r.method === "Cheque" ? "selected" : ""}>Cheque / DD</option>
              <option value="Cash" ${r.method === "Cash" ? "selected" : ""}>Cash</option>
            </select>
          </td>
          <td><input type="text" class="cf-grid-input" data-col="refNo" value="${escapeHtml(r.refNo)}" placeholder="UTR / Cheque #"></td>
          <td><input type="number" step="0.01" class="cf-grid-input num" data-col="amount" value="${r.amount}" placeholder="0.00"></td>
          <td style="text-align: center;">
            <button type="button" class="cf-btn btn-match-bills" data-row-idx="${idx}" style="padding: 2px 6px; font-size: 10.5px;">
              ${r.allocations && r.allocations.length ? `Matched (${r.allocations.length})` : 'Auto FIFO'}
            </button>
          </td>
          <td><input type="text" class="cf-grid-input" data-col="narration" value="${escapeHtml(r.narration)}" placeholder="Remarks"></td>
          <td style="text-align: center;">
            <button type="button" class="cf-btn btn-del-row" data-row-idx="${idx}" style="padding: 2px 6px; color: var(--danger); border: none; background: transparent; font-weight: bold;" title="Remove row">×</button>
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = html;
    if (el("cf-batch-total-val")) el("cf-batch-total-val").textContent = `₹${formatCurrency(totalAmt)}`;

    attachBatchGridEvents();
  }

  function attachBatchGridEvents() {
    const tbody = el("cf-batch-tbody");
    if (!tbody) return;

    tbody.querySelectorAll(".cf-grid-input").forEach(input => {
      input.addEventListener("input", (e) => {
        const tr = e.target.closest("tr");
        const idx = Number(tr.dataset.rowIdx);
        const col = e.target.dataset.col;
        state.batchRows[idx][col] = e.target.value;

        if (col === "type") {
          const allowedPts = allowedPartyTypesFor(e.target.value);
          if (!allowedPts.includes(state.batchRows[idx].partyType)) {
            state.batchRows[idx].partyType = allowedPts[0];
            state.batchRows[idx].partyId = 0;
          }
          const ptSelect = tr.querySelector('[data-col="partyType"]');
          if (ptSelect) {
            ptSelect.innerHTML = allowedPts.map(pt =>
              `<option value="${escapeHtml(pt)}" ${state.batchRows[idx].partyType === pt ? "selected" : ""}>${escapeHtml(pt)}</option>`
            ).join("");
            ptSelect.value = state.batchRows[idx].partyType;
          }
          const trimmed = String(state.batchRows[idx].partyName || "").toLowerCase().trim();
          const matched = trimmed
            ? state.parties.find(p => p.name.toLowerCase() === trimmed && p.type === state.batchRows[idx].partyType && allowedPts.includes(p.type))
            : null;
          state.batchRows[idx].partyId = matched ? matched.id : 0;
          if (state.batchRows[idx].allocations && state.batchRows[idx].allocations.length > 0) {
            state.batchRows[idx].allocations = [];
            state.batchRows[idx].autoAllocate = true;
            const matchBtn = tr.querySelector(".btn-match-bills");
            if (matchBtn) matchBtn.textContent = "Auto FIFO";
          }
        } else if (col === "partyName") {
          // Auto-match party type and id from datalist (strictly within allowed party types for this voucher direction)
          const trimmed = e.target.value.toLowerCase().trim();
          const curType = state.batchRows[idx].partyType;
          const allowedPts = allowedPartyTypesFor(state.batchRows[idx].type);
          const matched = state.parties.find(p => p.name.toLowerCase() === trimmed && p.type === curType && allowedPts.includes(p.type))
            || state.parties.find(p => p.name.toLowerCase() === trimmed && allowedPts.includes(p.type));
          if (matched) {
            state.batchRows[idx].partyType = matched.type;
            state.batchRows[idx].partyId = matched.id;
            const ptSelect = tr.querySelector('[data-col="partyType"]');
            if (ptSelect) ptSelect.value = matched.type;
          } else {
            state.batchRows[idx].partyId = 0;
          }
          if (state.batchRows[idx].allocations && state.batchRows[idx].allocations.length > 0) {
            state.batchRows[idx].allocations = [];
            state.batchRows[idx].autoAllocate = true;
            const matchBtn = tr.querySelector(".btn-match-bills");
            if (matchBtn) matchBtn.textContent = "Auto FIFO";
          }
        } else if (col === "partyType") {
          const allowedPts = allowedPartyTypesFor(state.batchRows[idx].type);
          if (!allowedPts.includes(e.target.value)) {
            state.batchRows[idx].partyType = allowedPts[0];
            e.target.value = allowedPts[0];
          }
          const trimmed = String(state.batchRows[idx].partyName || "").toLowerCase().trim();
          const matched = trimmed
            ? state.parties.find(p => p.name.toLowerCase() === trimmed && p.type === state.batchRows[idx].partyType)
            : null;
          state.batchRows[idx].partyId = matched ? matched.id : 0;
          if (state.batchRows[idx].allocations && state.batchRows[idx].allocations.length > 0) {
            state.batchRows[idx].allocations = [];
            state.batchRows[idx].autoAllocate = true;
            const matchBtn = tr.querySelector(".btn-match-bills");
            if (matchBtn) matchBtn.textContent = "Auto FIFO";
          }
        } else if (col === "amount") {
          let totalAmt = 0;
          state.batchRows.forEach(r => { totalAmt += (parseFloat(r.amount) || 0); });
          if (el("cf-batch-total-val")) el("cf-batch-total-val").textContent = `₹${formatCurrency(totalAmt)}`;
        } else if (col === "accountType") {
          const bankSelect = tr.querySelector('[data-col="bankId"]');
          if (bankSelect) {
            const isCash = e.target.value === "Cash";
            bankSelect.disabled = isCash;
            bankSelect.style.opacity = isCash ? "0.5" : "1";
          }
        }
      });

      // Keyboard navigation: Enter on a field moves to next field or adds new row
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const tr = e.target.closest("tr");
          const inputs = [...tr.querySelectorAll(".cf-grid-input:not([disabled])")];
          const currIdx = inputs.indexOf(e.target);

          if (currIdx === inputs.length - 1) {
            // Last input in the row: add a new row and focus its first input
            addBatchRow();
            setTimeout(() => {
              const nextTr = tbody.querySelector(`tr[data-row-idx="${state.batchRows.length - 1}"]`);
              if (nextTr) {
                const first = nextTr.querySelector(".cf-grid-input");
                if (first) first.focus();
              }
            }, 50);
          } else if (currIdx >= 0) {
            inputs[currIdx + 1].focus();
          }
        } else if (e.key === "F4") {
          // F4 triggers bill matching drawer
          e.preventDefault();
          const tr = e.target.closest("tr");
          const idx = Number(tr.dataset.rowIdx);
          openBillMatcher(idx);
        }
      });
    });

    tbody.querySelectorAll(".btn-match-bills").forEach(btn => {
      btn.addEventListener("click", () => {
        openBillMatcher(Number(btn.dataset.rowIdx));
      });
    });

    tbody.querySelectorAll(".btn-del-row").forEach(btn => {
      btn.addEventListener("click", () => {
        deleteBatchRow(Number(btn.dataset.rowIdx));
      });
    });
  }

  async function saveBatch() {
    if (isBatchSaving) return;
    const saveBtn = el("cf-btn-save-batch");
    isBatchSaving = true;
    if (saveBtn) saveBtn.disabled = true;

    try {
      await ensurePartiesLoaded();
      const validRows = state.batchRows
        .filter(r => Number.isFinite(parseFloat(r.amount)) && parseFloat(r.amount) > 0 && r.partyName.trim())
        .map(r => {
          const allowedPts = allowedPartyTypesFor(r.type);
          if (!Number(r.partyId) && r.partyName) {
            const lower = r.partyName.trim().toLowerCase();
            const matched = state.parties.find(
              p => p.name.toLowerCase() === lower && p.type === r.partyType && allowedPts.includes(p.type)
            ) || state.parties.find(p => p.name.toLowerCase() === lower && allowedPts.includes(p.type));
            if (matched) r.partyId = Number(matched.id || 0);
          }
          return r;
        });
      if (validRows.length === 0) {
        alert("Please enter at least one voucher row with a party name and valid amount.");
        return;
      }

      for (let i = 0; i < validRows.length; i++) {
        const r = validRows[i];
        if (r.type !== "Payment" && r.type !== "Receipt") {
          alert(`Row ${i + 1}: Voucher type must be Payment or Receipt.`);
          return;
        }
        if (!allowedPartyTypesFor(r.type).includes(r.partyType)) {
          alert(`Row ${i + 1}: Party type "${r.partyType}" is not valid for ${r.type}.`);
          return;
        }
        if (r.accountType === "Bank" && (!Number.isInteger(Number(r.bankId)) || Number(r.bankId) <= 0)) {
          alert(`Row ${i + 1}: Please select a valid bank account.`);
          return;
        }
        const amtNum = parseFloat(r.amount);
        if (!Number.isFinite(amtNum) || amtNum < 0.01) {
          alert(`Row ${i + 1}: Amount must be at least 0.01.`);
          return;
        }
      }

      if (!confirm(`Are you sure you want to save ${validRows.length} voucher(s) in batch?`)) return;

      const res = await fetch("/api/cashflow/batch-save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: validRows })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || `Failed to save batch vouchers (HTTP ${res.status}).`);
        return;
      }

      alert(data.message || "Batch vouchers saved successfully!");
      state.batchRows = [];
      addBatchRow();
      loadOverview();
      loadBook();
    } catch (err) {
      console.error("saveBatch error:", err);
      alert("Network error saving batch.");
    } finally {
      isBatchSaving = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  /* --------------------------------------------------------------------------
     Bill Matcher Drawer Overlay
     -------------------------------------------------------------------------- */
  let drawerTrapCleanup = null;

  async function openBillMatcher(rowIdx) {
    state.activeDrawerRowIdx = rowIdx;
    const row = state.batchRows[rowIdx];
    if (!row) return;

    const overlay = el("cf-bill-matcher-drawer");
    if (!overlay) return;
    if (overlay.parentElement !== document.body) {
      document.body.appendChild(overlay);
    }

    const triggerEl = document.activeElement;
    if (el("cf-drawer-party-name")) el("cf-drawer-party-name").textContent = row.partyName || "(No Party)";
    const amt = parseFloat(row.amount) || 0;
    if (el("cf-drawer-trans-amt")) el("cf-drawer-trans-amt").textContent = `₹${formatCurrency(amt)}`;
    if (el("cf-drawer-alloc-amt")) el("cf-drawer-alloc-amt").textContent = `₹${formatCurrency(amt)}`;

    overlay.hidden = false;
    overlay.style.display = "flex";
    if (typeof window.erpTrapFocus === "function") {
      if (typeof drawerTrapCleanup === "function") drawerTrapCleanup();
      const drawerPanel = overlay.querySelector(".cf-drawer") || overlay;
      drawerTrapCleanup = window.erpTrapFocus(drawerPanel, triggerEl);
    }

    // Fetch open bills
    const tbody = el("cf-drawer-tbody");
    if (!tbody) return;
    const chkAll = el("cf-drawer-chk-all");
    if (chkAll) {
      chkAll.checked = false;
      chkAll.indeterminate = false;
      chkAll.disabled = true;
    }
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:15px;">Loading open bills...</td></tr>`;

    await ensurePartiesLoaded();
    const allowedPts = allowedPartyTypesFor(row.type);
    let partyId = Number(row.partyId || 0);
    if (!partyId && row.partyName) {
      const nameLower = row.partyName.trim().toLowerCase();
      const matched = state.parties.find(
        p => p.name.toLowerCase() === nameLower && p.type === row.partyType && allowedPts.includes(p.type)
      ) || state.parties.find(p => p.name.toLowerCase() === nameLower && allowedPts.includes(p.type));
      if (matched) {
        partyId = Number(matched.id || 0);
        row.partyId = partyId;
      }
    }

    const billMatchingEligible =
      (row.type === "Payment" && (row.partyType === "Vendor" || row.partyType === "Sub-Contractor")) ||
      (row.type === "Receipt" && row.partyType === "Customer");

    let billsUrl = "";
    if (partyId > 0 && billMatchingEligible) {
      if (row.partyType === "Vendor") {
        billsUrl = `/api/payments/bills?type=Purchase&payeeId=${encodeURIComponent(partyId)}`;
      } else if (row.partyType === "Sub-Contractor") {
        billsUrl = `/api/payments/bills?type=SubContract&payeeId=${encodeURIComponent(partyId)}`;
      } else if (row.partyType === "Customer") {
        billsUrl = `/api/receipts/bills?type=Sales&payerId=${encodeURIComponent(partyId)}`;
      }
    }

    try {
      let bills = [];
      if (!billMatchingEligible) {
        state.drawerBills = [];
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">Bill matching is only available for Vendor/Sub-Contractor Payments or Customer Receipts.</td></tr>`;
        updateDrawerAllocationSummary();
        return;
      }
      if (billsUrl) {
        const res = await fetch(billsUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        bills = data.bills || [];
      }
      state.drawerBills = bills;

      if (bills.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">No open invoices found for this party. Transaction will be recorded as an Advance.</td></tr>`;
        updateDrawerAllocationSummary();
        return;
      }

      let html = "";
      bills.forEach((b, bIdx) => {
        const pendingVal = Number(b.pendingBalance ?? b.pending ?? 0);
        html += `
          <tr>
            <td><input type="checkbox" class="cf-drawer-bill-chk" data-bidx="${bIdx}" checked></td>
            <td><b>${escapeHtml(b.billNo || b.invNo)}</b></td>
            <td>${escapeHtml(b.billDate || b.invDate)}</td>
            <td class="num">₹${formatCurrency(pendingVal)}</td>
            <td><input type="number" step="0.01" min="0" max="${pendingVal}" class="cf-grid-input num cf-drawer-bill-alloc" data-bidx="${bIdx}" value="${pendingVal}"></td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
      updateDrawerAllocationSummary();
    } catch (err) {
      console.error("openBillMatcher error:", err);
      state.drawerBills = [];
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--danger); padding:15px;">Failed to load open bills.</td></tr>`;
      updateDrawerAllocationSummary();
    }
  }

  function updateDrawerAllocationSummary() {
    const tbody = el("cf-drawer-tbody");
    const chkAll = el("cf-drawer-chk-all");
    const allocEl = el("cf-drawer-alloc-amt");
    if (!tbody) return;

    const chks = [...tbody.querySelectorAll(".cf-drawer-bill-chk")];
    let checkedCount = 0;
    let totalAlloc = 0;

    tbody.querySelectorAll("tr").forEach(tr => {
      const chk = tr.querySelector(".cf-drawer-bill-chk");
      const allocInput = tr.querySelector(".cf-drawer-bill-alloc");
      if (!chk) return;
      if (chk.checked) {
        checkedCount++;
        if (allocInput) {
          const val = parseFloat(allocInput.value) || 0;
          if (val > 0) totalAlloc += val;
        }
      }
    });

    if (allocEl) allocEl.textContent = `₹${formatCurrency(totalAlloc)}`;
    if (chkAll) {
      chkAll.disabled = chks.length === 0;
      chkAll.checked = chks.length > 0 && checkedCount === chks.length;
      chkAll.indeterminate = checkedCount > 0 && checkedCount < chks.length;
    }
  }

  function closeBillMatcher() {
    const overlay = el("cf-bill-matcher-drawer");
    if (overlay) {
      overlay.hidden = true;
      overlay.style.display = "none";
    }
    if (typeof drawerTrapCleanup === "function") {
      drawerTrapCleanup();
      drawerTrapCleanup = null;
    }
    state.activeDrawerRowIdx = -1;
  }

  function applyBillMatcher() {
    if (state.activeDrawerRowIdx < 0) return;
    const row = state.batchRows[state.activeDrawerRowIdx];
    const tbody = el("cf-drawer-tbody");
    if (!tbody || !row) return;

    const allocations = [];
    let totalAlloc = 0;

    for (const tr of tbody.querySelectorAll("tr")) {
      const chk = tr.querySelector(".cf-drawer-bill-chk");
      const allocInput = tr.querySelector(".cf-drawer-bill-alloc");
      if (chk && chk.checked && allocInput) {
        const rawVal = parseFloat(allocInput.value);
        if (!Number.isFinite(rawVal) || rawVal < 0) {
          alert("Please enter a valid non-negative allocation amount.");
          allocInput.focus();
          return;
        }
        const val = Math.round(rawVal * 100) / 100;
        if (val > 0) {
          const bIdx = Number(chk.dataset.bidx);
          const bill = state.drawerBills[bIdx];
          if (bill) {
            const pending = Number(bill.pendingBalance ?? bill.pending ?? 0);
            if (val > pending + 0.01) {
              alert(`Allocation (₹${formatCurrency(val)}) exceeds pending balance (₹${formatCurrency(pending)}) for ${bill.billNo || bill.invNo || "bill"}.`);
              allocInput.focus();
              return;
            }
            allocations.push({
              billId: Number(bill.billId || bill.invId || 0),
              billNo: bill.billNo || bill.invNo,
              billDate: bill.billDate || bill.invDate,
              amount: val
            });
            totalAlloc = Math.round((totalAlloc + val) * 100) / 100;
          }
        }
      }
    }

    row.allocations = allocations;
    if (allocations.length > 0) {
      row.amount = totalAlloc.toFixed(2);
      row.autoAllocate = false;
    } else {
      row.autoAllocate = true;
    }
    closeBillMatcher();
    renderBatchGrid();
  }

  /* --------------------------------------------------------------------------
     Tab 4: Single Voucher Studio & Live Preview
     -------------------------------------------------------------------------- */
  let previewHeadPromise = null;
  function fillPreviewHead() {
    if (!previewHeadPromise) {
      previewHeadPromise = fetch("/api/print-head")
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}));
    }
    return previewHeadPromise.then((d) => {
      if (el("cf-pv-company")) el("cf-pv-company").textContent = String(d?.head || "").split(/\r?\n/)[0].trim(); // print head holds name, then address lines
      if (el("cf-pv-tagline")) el("cf-pv-tagline").textContent = String(d?.shortAddr || "");
    });
  }

  function syncSingleVoucherPreview() {
    fillPreviewHead();
    const type = el("cf-sv-type")?.value || "Payment";
    const date = el("cf-sv-date")?.value || todayStr();
    const accType = el("cf-sv-account-type")?.value || "Cash";
    const bankName = el("cf-sv-bank")?.selectedOptions[0]?.text || "Bank";
    const party = el("cf-sv-party-name")?.value || "Party / Vendor";
    const mode = el("cf-sv-mode")?.value || "NEFT / RTGS";
    const refNo = el("cf-sv-refno")?.value || "-";
    const amt = parseFloat(el("cf-sv-amount")?.value || 0) || 0;
    const narration = el("cf-sv-narration")?.value || "-";

    if (el("cf-sv-date") && !el("cf-sv-date").value) el("cf-sv-date").value = date;

    if (el("cf-pv-title")) el("cf-pv-title").textContent = `${type.toUpperCase()} VOUCHER`;
    if (el("cf-pv-date")) el("cf-pv-date").textContent = date;
    if (el("cf-pv-account")) el("cf-pv-account").textContent = (accType === "Bank") ? bankName : "Cash in Hand";
    if (el("cf-pv-party")) el("cf-pv-party").textContent = party;
    if (el("cf-pv-amount")) el("cf-pv-amount").textContent = `₹${formatCurrency(amt)}`;
    if (el("cf-pv-words")) el("cf-pv-words").textContent = numToWords(amt);
    if (el("cf-sv-words")) el("cf-sv-words").textContent = numToWords(amt);
    if (el("cf-pv-mode")) el("cf-pv-mode").textContent = mode;
    if (el("cf-pv-refno")) el("cf-pv-refno").textContent = refNo;
    if (el("cf-pv-narration")) el("cf-pv-narration").textContent = narration;
  }

  function syncSingleVoucherPartyTypes({ clearIncompatibleParty = false } = {}) {
    const typeEl = el("cf-sv-type");
    const ptEl = el("cf-sv-party-type");
    if (!typeEl || !ptEl) return;
    const type = typeEl.value === "Receipt" ? "Receipt" : "Payment";
    const allowedPts = allowedPartyTypesFor(type);
    const prevPt = ptEl.value;
    ptEl.innerHTML = allowedPts.map(pt => `<option value="${escapeHtml(pt)}">${escapeHtml(pt)}</option>`).join("");
    if (allowedPts.includes(prevPt)) {
      ptEl.value = prevPt;
    } else {
      ptEl.value = allowedPts[0];
      if (clearIncompatibleParty && el("cf-sv-party-name")) {
        el("cf-sv-party-name").value = "";
      }
    }
  }

  async function saveSingleVoucher() {
    if (isSingleVoucherSaving) return;
    const saveBtn = el("cf-sv-btn-save");
    isSingleVoucherSaving = true;
    if (saveBtn) saveBtn.disabled = true;

    try {
      const type = el("cf-sv-type")?.value || "Payment";
      const date = el("cf-sv-date")?.value || todayStr();
      const accountType = el("cf-sv-account-type")?.value || "Cash";
      const bankId = (accountType === "Bank") ? Number(el("cf-sv-bank")?.value || 0) : null;
      const partyType = el("cf-sv-party-type")?.value || "Vendor";
      const partyName = el("cf-sv-party-name")?.value.trim() || "";
      const method = el("cf-sv-mode")?.value || "NEFT/RTGS";
      const refNo = el("cf-sv-refno")?.value.trim() || "";
      const amount = parseFloat(el("cf-sv-amount")?.value || 0) || 0;
      const narration = el("cf-sv-narration")?.value.trim() || "";

      if (!partyName) {
        alert("Please select or type a party name.");
        el("cf-sv-party-name")?.focus();
        return;
      }

      await ensurePartiesLoaded();

      if (!Number.isFinite(amount) || amount < 0.01) {
        alert("Please enter a valid amount of at least 0.01.");
        el("cf-sv-amount")?.focus();
        return;
      }

      if (type !== "Payment" && type !== "Receipt") {
        alert("Voucher type must be Payment or Receipt.");
        return;
      }
      const allowedPts = allowedPartyTypesFor(type);
      if (!allowedPts.includes(partyType)) {
        alert(`Party type "${partyType}" is not valid for ${type} vouchers.`);
        el("cf-sv-party-type")?.focus();
        return;
      }
      if (accountType === "Bank" && (!Number.isInteger(bankId) || bankId <= 0)) {
        alert("Please select a valid bank account.");
        el("cf-sv-bank")?.focus();
        return;
      }

      const matched = state.parties.find(p =>
        p.name.toLowerCase() === partyName.toLowerCase() &&
        p.type && p.type.toLowerCase() === partyType.toLowerCase() &&
        allowedPts.includes(p.type)
      ) || state.parties.find(p =>
        p.name.toLowerCase() === partyName.toLowerCase() &&
        allowedPts.includes(p.type)
      );
      const partyId = matched ? matched.id : 0;

      const payload = {
        entries: [{
          date,
          type,
          accountType,
          bankId,
          partyType,
          partyId,
          partyName,
          method,
          refNo,
          amount,
          description: narration,
          autoAllocate: true
        }]
      };

      const res = await fetch("/api/cashflow/batch-save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Failed to save voucher.");
        return;
      }

      const savedNo = data.saved?.[0]?.voucherNo || "NEW";
      if (el("cf-pv-no")) el("cf-pv-no").textContent = `#${savedNo}`;

      alert(`Voucher #${savedNo} saved successfully! Opening printable view.`);
      printSingleVoucher(savedNo);

      // Clear fields
      if (el("cf-sv-party-name")) el("cf-sv-party-name").value = "";
      if (el("cf-sv-amount")) el("cf-sv-amount").value = "";
      if (el("cf-sv-refno")) el("cf-sv-refno").value = "";
      if (el("cf-sv-narration")) el("cf-sv-narration").value = "";
      syncSingleVoucherPreview();
      loadOverview();
      loadBook();
    } catch (err) {
      console.error("saveSingleVoucher error:", err);
      alert("Network error saving voucher.");
    } finally {
      isSingleVoucherSaving = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  /* --------------------------------------------------------------------------
     Initialization & Event Binding
     -------------------------------------------------------------------------- */
  function initEvents() {
    // Tab switching
    document.querySelectorAll(".cf-tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Refresh button
    el("cf-btn-refresh")?.addEventListener("click", () => {
      loadOverview();
      if (state.currentTab === "book") loadBook();
    });

    // Close Hub
    el("cf-btn-close")?.addEventListener("click", closeCashflowHub);

    // Daily Book Filter Presets
    el("cf-book-preset-today")?.addEventListener("click", () => {
      if (el("cf-book-from")) el("cf-book-from").value = todayStr();
      if (el("cf-book-to")) el("cf-book-to").value = todayStr();
      loadBook();
    });

    el("cf-book-preset-week")?.addEventListener("click", () => {
      const now = new Date();
      const first = now.getDate() - now.getDay() + 1;
      const weekStart = window.erpToday(new Date(now.setDate(first)));
      if (el("cf-book-from")) el("cf-book-from").value = weekStart;
      if (el("cf-book-to")) el("cf-book-to").value = todayStr();
      loadBook();
    });

    el("cf-book-preset-month")?.addEventListener("click", () => {
      if (el("cf-book-from")) el("cf-book-from").value = todayStr().slice(0, 7) + "-01";
      if (el("cf-book-to")) el("cf-book-to").value = todayStr();
      loadBook();
    });

    el("cf-book-btn-filter")?.addEventListener("click", loadBook);
    el("cf-book-account")?.addEventListener("change", loadBook);
    el("cf-book-search")?.addEventListener("input", () => {
      clearTimeout(state.searchDebounce);
      state.searchDebounce = setTimeout(renderBook, 250);
    });

    el("cf-btn-export-excel")?.addEventListener("click", exportBookExcel);
    el("cf-btn-print-book")?.addEventListener("click", printBook);

    // Batch Grid Buttons
    el("cf-btn-add-batch-row")?.addEventListener("click", () => addBatchRow());
    el("cf-btn-clear-batch")?.addEventListener("click", () => {
      if (confirm("Clear all entered spreadsheet rows?")) {
        state.batchRows = [];
        addBatchRow();
      }
    });
    el("cf-btn-save-batch")?.addEventListener("click", saveBatch);

    // Bill Matcher Drawer Buttons
    el("cf-drawer-btn-close")?.addEventListener("click", closeBillMatcher);
    el("cf-drawer-btn-cancel")?.addEventListener("click", closeBillMatcher);
    el("cf-drawer-btn-apply")?.addEventListener("click", applyBillMatcher);
    el("cf-drawer-chk-all")?.addEventListener("change", (e) => {
      const checked = Boolean(e.target.checked);
      const tbody = el("cf-drawer-tbody");
      if (tbody) {
        tbody.querySelectorAll(".cf-drawer-bill-chk").forEach(chk => {
          chk.checked = checked;
        });
      }
      updateDrawerAllocationSummary();
    });
    el("cf-drawer-tbody")?.addEventListener("change", (e) => {
      if (e.target.classList.contains("cf-drawer-bill-chk") || e.target.classList.contains("cf-drawer-bill-alloc")) {
        updateDrawerAllocationSummary();
      }
    });
    el("cf-drawer-tbody")?.addEventListener("input", (e) => {
      if (e.target.classList.contains("cf-drawer-bill-alloc")) {
        updateDrawerAllocationSummary();
      }
    });
    el("cf-bill-matcher-drawer")?.addEventListener("click", (e) => {
      if (e.target === el("cf-bill-matcher-drawer")) closeBillMatcher();
    });

    // Single Voucher Studio
    syncSingleVoucherPartyTypes();
    el("cf-sv-type")?.addEventListener("change", () => {
      syncSingleVoucherPartyTypes({ clearIncompatibleParty: true });
      syncSingleVoucherPreview();
    });
    ["cf-sv-type", "cf-sv-date", "cf-sv-account-type", "cf-sv-bank", "cf-sv-party-type", "cf-sv-party-name", "cf-sv-mode", "cf-sv-refno", "cf-sv-amount", "cf-sv-narration"].forEach(id => {
      el(id)?.addEventListener("input", syncSingleVoucherPreview);
      el(id)?.addEventListener("change", syncSingleVoucherPreview);
    });

    el("cf-sv-account-type")?.addEventListener("change", (e) => {
      const isBank = e.target.value === "Bank";
      if (el("cf-sv-bank")) el("cf-sv-bank").disabled = !isBank;
    });

    el("cf-sv-btn-save")?.addEventListener("click", saveSingleVoucher);
    el("cf-sv-btn-preview")?.addEventListener("click", () => printSingleVoucher());

    // Advance Adjustment Tab
    function setAdvAdjustStatus(message = "", tone = "info") {
      const statusEl = el("cf-aa-status");
      if (!statusEl) return;
      if (!message) {
        statusEl.hidden = true;
        statusEl.textContent = "";
        statusEl.className = "cf-aa-status";
        return;
      }
      statusEl.hidden = false;
      statusEl.textContent = message;
      statusEl.className = `cf-aa-status cf-aa-status--${tone}`;
      statusEl.setAttribute("role", tone === "error" ? "alert" : "status");
    }

    function updateAdvAdjustTotals() {
      const availEl = el("cf-aa-avail-total");
      const allocEl = el("cf-aa-alloc-total");
      const billTbody = el("cf-aa-tbody-bills");
      let totalAlloc = 0;
      if (billTbody) {
        billTbody.querySelectorAll(".cf-aa-bill-alloc").forEach(inp => {
          const val = parseFloat(inp.value);
          if (!isNaN(val) && val > 0) totalAlloc += val;
        });
      }
      const avail = Number(state.advAdjust.totalAdvance || 0);
      if (availEl) availEl.textContent = `₹${formatCurrency(avail)}`;
      if (allocEl) {
        allocEl.textContent = `₹${formatCurrency(totalAlloc)}`;
        allocEl.style.color = totalAlloc > avail + 0.001 ? "var(--danger)" : "var(--text-main)";
      }
    }

    async function loadAdvAdjustBalances({ preserveStatus = false } = {}) {
      const party = el("cf-aa-party-search")?.value.trim() || "";
      const partyType = el("cf-aa-party-type")?.value || "Customer";
      const isExpense = partyType === "Vendor" || partyType === "Sub-Contractor";
      const type = partyType === "Vendor" ? "Purchase" : (partyType === "Sub-Contractor" ? "SubContract" : "Sales");
      const advTbody = el("cf-aa-tbody-advances");
      const billTbody = el("cf-aa-tbody-bills");
      const loadBtn = el("cf-aa-btn-load");

      if (!party) {
        setAdvAdjustStatus("Please enter a party name to load advance settlements.", "error");
        el("cf-aa-party-search")?.focus();
        return;
      }

      if (!preserveStatus) setAdvAdjustStatus("", "info");
      if (loadBtn) {
        loadBtn.disabled = true;
        loadBtn.textContent = "Loading...";
      }

      try {
        await ensurePartiesLoaded();
        const lowerParty = party.toLowerCase();
        const matched = state.parties.find(
          p => String(p.name || "").trim().toLowerCase() === lowerParty && p.type === partyType
        );
        const partyId = matched ? Number(matched.id || 0) : 0;

        const [advRes, billRes] = await Promise.all([
          fetch(`/api/adv-adjust/advances?isExpense=${isExpense}&type=${encodeURIComponent(type)}&partyName=${encodeURIComponent(party)}&expIncId=${partyId}`),
          fetch(`/api/adv-adjust/bills?isExpense=${isExpense}&type=${encodeURIComponent(type)}&partyId=${partyId}&partyName=${encodeURIComponent(party)}`)
        ]);
        const advData = await advRes.json().catch(() => ({}));
        const billData = await billRes.json().catch(() => ({}));

        const loadErrors = [];
        if (!advRes.ok) {
          const msg = advData.error || `Failed to load advances (HTTP ${advRes.status}).`;
          loadErrors.push(msg);
          if (advTbody) {
            advTbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--danger);">${escapeHtml(msg)}</td></tr>`;
          }
        }
        if (!billRes.ok) {
          const msg = billData.error || `Failed to load open invoices (HTTP ${billRes.status}).`;
          loadErrors.push(msg);
          if (billTbody) {
            billTbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--danger);">${escapeHtml(msg)}</td></tr>`;
          }
        }

        if (!advRes.ok || !billRes.ok) {
          state.advAdjust = {
            loaded: false,
            partyName: party,
            partyType,
            isExpense,
            type,
            partyId,
            totalAdvance: 0,
            advances: [],
            bills: []
          };
          updateAdvAdjustTotals();
          setAdvAdjustStatus(loadErrors.join(" "), "error");
          return;
        }

        const advances = Array.isArray(advData.advances) ? advData.advances : [];
        const bills = Array.isArray(billData.bills) ? billData.bills : [];
        const totalAdvance = Number(
          advData.totalAdvance ??
          advData.totalAdvanceAvailable ??
          advances.reduce((sum, a) => sum + Number(a.balance ?? a.advBalance ?? 0), 0)
        );

        state.advAdjust = {
          loaded: true,
          partyName: party,
          partyType,
          isExpense,
          type,
          partyId,
          totalAdvance,
          advances,
          bills
        };

        if (advTbody) {
          if (advances.length === 0) {
            advTbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--text-muted);">No unadjusted advances found for ${escapeHtml(party)}.</td></tr>`;
          } else {
            advTbody.innerHTML = advances.map(a => `
              <tr>
                <td><b>#${escapeHtml(a.transId || a.fundTransId || a.pra || "")}</b></td>
                <td>${escapeHtml(a.date || a.transDate || "")}</td>
                <td class="num">₹${formatCurrency(a.advAmount ?? a.amount ?? 0)}</td>
                <td class="num" style="color:var(--primary); font-weight:bold;">₹${formatCurrency(a.balance ?? a.advBalance ?? 0)}</td>
              </tr>
            `).join("");
          }
        }

        if (billTbody) {
          if (bills.length === 0) {
            billTbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:15px; color:var(--text-muted);">No open unpaid invoices found for ${escapeHtml(party)}.</td></tr>`;
          } else {
            let remainingAdv = Math.max(0, totalAdvance);
            billTbody.innerHTML = bills.map((b, idx) => {
              const pending = Math.max(0, Number(b.pendingBalance ?? 0));
              const suggested = remainingAdv > 0 ? Math.min(pending, remainingAdv) : 0;
              remainingAdv = Math.max(0, remainingAdv - suggested);
              return `
                <tr>
                  <td><b>${escapeHtml(b.billNo || "")}</b></td>
                  <td>${escapeHtml(b.billDate || "")}</td>
                  <td class="num">₹${formatCurrency(pending)}</td>
                  <td><input type="number" step="0.01" min="0" max="${pending}" class="cf-grid-input num cf-aa-bill-alloc" data-bill-idx="${idx}" data-bill-id="${escapeHtml(b.billId)}" data-bill-no="${escapeHtml(b.billNo || "")}" data-pending="${pending}" value="${suggested.toFixed(2)}" aria-label="Adjust amount for invoice ${escapeHtml(b.billNo || "")}"></td>
                </tr>
              `;
            }).join("");
          }
        }

        updateAdvAdjustTotals();
      } catch (err) {
        console.error("load advance adjustment error:", err);
        state.advAdjust.loaded = false;
        state.advAdjust.totalAdvance = 0;
        updateAdvAdjustTotals();
        setAdvAdjustStatus("Network error loading advance balances. Please try again.", "error");
      } finally {
        if (loadBtn) {
          loadBtn.disabled = false;
          loadBtn.textContent = "Load Open Balances";
        }
      }
    }

    async function commitAdvAdjustSettlement() {
      const partyInput = el("cf-aa-party-search")?.value.trim() || "";
      const partyTypeInput = el("cf-aa-party-type")?.value || "Customer";
      const billTbody = el("cf-aa-tbody-bills");
      const commitBtn = el("cf-aa-btn-commit");

      if (
        !state.advAdjust.loaded ||
        state.advAdjust.partyName.toLowerCase() !== partyInput.toLowerCase() ||
        state.advAdjust.partyType !== partyTypeInput
      ) {
        setAdvAdjustStatus("Please click 'Load Open Balances' for the selected party first.", "error");
        return;
      }

      if (state.advAdjust.totalAdvance <= 0) {
        setAdvAdjustStatus(`No unadjusted advance is available for ${state.advAdjust.partyName}.`, "error");
        return;
      }

      if (!state.advAdjust.bills.length || !billTbody) {
        setAdvAdjustStatus(`No open unpaid invoices available to settle for ${state.advAdjust.partyName}.`, "error");
        return;
      }

      const selectedBills = [];
      let totalAdjust = 0;
      const inputs = [...billTbody.querySelectorAll(".cf-aa-bill-alloc")];

      for (const inp of inputs) {
        const raw = String(inp.value || "").trim();
        const val = raw === "" ? 0 : Number(raw);
        const billId = Number(inp.dataset.billId || 0);
        const billNo = String(inp.dataset.billNo || "");
        const pending = Number(inp.dataset.pending || 0);

        if (isNaN(val) || val < 0) {
          setAdvAdjustStatus(`Enter a valid non-negative adjustment amount for invoice ${billNo}.`, "error");
          inp.focus();
          return;
        }
        if (val > pending + 0.001) {
          setAdvAdjustStatus(`Adjustment for ${billNo} (₹${formatCurrency(val)}) exceeds pending balance (₹${formatCurrency(pending)}).`, "error");
          inp.focus();
          return;
        }
        if (val > 0 && billId > 0) {
          const rounded = Number(val.toFixed(2));
          selectedBills.push({ billId, billNo, adjustAmount: rounded });
          totalAdjust += rounded;
        }
      }

      if (selectedBills.length === 0 || totalAdjust <= 0) {
        setAdvAdjustStatus("Enter an adjustment amount greater than zero on at least one open invoice.", "error");
        if (inputs[0]) inputs[0].focus();
        return;
      }

      if (totalAdjust > state.advAdjust.totalAdvance + 0.001) {
        setAdvAdjustStatus(`Total adjustment (₹${formatCurrency(totalAdjust)}) exceeds available advance (₹${formatCurrency(state.advAdjust.totalAdvance)}).`, "error");
        return;
      }

      if (commitBtn) {
        commitBtn.disabled = true;
        commitBtn.textContent = "Settling...";
      }

      try {
        const payload = {
          adjNo: 0,
          adjDate: todayStr(),
          isExpense: state.advAdjust.isExpense,
          type: state.advAdjust.type,
          partyName: state.advAdjust.partyName,
          expIncId: state.advAdjust.partyId,
          amount: Number(totalAdjust.toFixed(2)),
          method: "Manual Bill",
          description: `Advance adjustment for ${state.advAdjust.partyName}`,
          selectedBills
        };

        const res = await fetch("/api/adv-adjust/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok || data.error) {
          setAdvAdjustStatus(data.error || `Failed to settle advance adjustment (HTTP ${res.status}).`, "error");
          return;
        }

        const adjNo = data.record?.adjNo || "";
        const adjRef = adjNo ? ` (#${adjNo})` : "";
        setAdvAdjustStatus(
          `Settlement saved${adjRef}: ₹${formatCurrency(totalAdjust)} adjusted across ${selectedBills.length} invoice(s).`,
          "success"
        );
        await loadAdvAdjustBalances({ preserveStatus: true });
        loadOverview();
        loadBook();
      } catch (err) {
        console.error("commitAdvAdjustSettlement error:", err);
        setAdvAdjustStatus("Network error settling advance adjustment.", "error");
      } finally {
        if (commitBtn) {
          commitBtn.disabled = false;
          commitBtn.textContent = "Settle Selected Adjustments";
        }
      }
    }

    el("cf-aa-btn-load")?.addEventListener("click", () => loadAdvAdjustBalances());
    el("cf-aa-btn-commit")?.addEventListener("click", commitAdvAdjustSettlement);
    el("cf-aa-tbody-bills")?.addEventListener("input", (e) => {
      if (e.target.classList.contains("cf-aa-bill-alloc")) {
        updateAdvAdjustTotals();
      }
    });
    el("cf-aa-party-type")?.addEventListener("change", () => {
      state.advAdjust.loaded = false;
      state.advAdjust.totalAdvance = 0;
      state.advAdjust.advances = [];
      state.advAdjust.bills = [];
      if (el("cf-aa-tbody-advances")) {
        el("cf-aa-tbody-advances").innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">Select a party to load advances</td></tr>`;
      }
      if (el("cf-aa-tbody-bills")) {
        el("cf-aa-tbody-bills").innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-muted); padding: 20px;">Select a party to load invoices</td></tr>`;
      }
      updateAdvAdjustTotals();
      setAdvAdjustStatus("", "info");
    });
  }

  /* --------------------------------------------------------------------------
     Global Public API
     -------------------------------------------------------------------------- */
  window.openCashflowHub = function openCashflowHub(targetTab = "overview", voucherType = null, ctx = null) {
    const hub = el("cashflow-hub");
    if (!hub) return;

    previewHeadPromise = null; // company details may have changed since the last open
    hub.hidden = false;
    hub.classList.remove("erp-panel-parked");
    if (typeof window.erpActivatePanel === "function") {
      window.erpActivatePanel(hub);
    }
    hub.focus();

    if (voucherType && el("cf-sv-type")) {
      el("cf-sv-type").value = voucherType;
    }
    syncSingleVoucherPartyTypes();

    switchTab(targetTab);

    if (ctx && typeof ctx === "object") {
      const partyType = ctx.partyType || (ctx.custId || ctx.custName ? "Customer" : (ctx.vendorCode || ctx.vendorName ? "Vendor" : ""));
      const partyName = ctx.partyName || ctx.custName || ctx.vendorName || "";
      const rawAmount = ctx.amount != null ? ctx.amount : ctx.totVal;
      const refNo = ctx.refNo || ctx.invNo || "";
      const narration = ctx.narration || (ctx.invNo ? `Receipt against Sales Invoice ${ctx.invNo}${partyName ? ` (${partyName})` : ""}` : "");

      if (partyType && el("cf-sv-party-type")) {
        el("cf-sv-party-type").value = partyType;
        el("cf-sv-party-type").dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (partyName && el("cf-sv-party-name")) {
        el("cf-sv-party-name").value = partyName;
      }
      if (rawAmount != null && Number(rawAmount) > 0 && el("cf-sv-amount")) {
        el("cf-sv-amount").value = Number(rawAmount).toFixed(2);
      }
      if (refNo && el("cf-sv-refno")) {
        el("cf-sv-refno").value = String(refNo);
      }
      if (narration && el("cf-sv-narration")) {
        el("cf-sv-narration").value = String(narration);
      }
      syncSingleVoucherPreview();
    }

    return ensurePartiesLoaded();
  };

  window.closeCashflowHub = function closeCashflowHub() {
    closeBillMatcher();
    const hub = el("cashflow-hub");
    if (hub) hub.hidden = true;
  };

  document.addEventListener("DOMContentLoaded", () => {
    initEvents();
  });
})();
