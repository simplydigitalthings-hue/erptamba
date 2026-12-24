/**
 * SMART ERP - Piece-Count Weighing Scale & Box Packing Slip Hub
 * Floor-level piece count calibration, carton tare deduction,
 * dynamic box builder, direct Web Serial scale connection,
 * and OEM thermal barcode label / A4 packing list generation.
 */

(function () {
  const modal = document.getElementById("packing-hub");
  const closeBtn = document.getElementById("packing-btn-close");
  const closeX = document.getElementById("packing-hub-close-x");
  const inputSearch = document.getElementById("packing-search-input");
  const btnSearch = document.getElementById("packing-btn-search");
  const listContainer = document.getElementById("packing-list-container");
  const detailContainer = document.getElementById("packing-detail-container");
  const countBadge = document.getElementById("packing-count-badge");
  const btnNewConsignment = document.getElementById("packing-btn-new");
  const btnSerial = document.getElementById("packing-btn-serial");
  const filterTabs = document.querySelectorAll(".packing-filter-tab");

  let currentStatus = "ALL";
  let activeConsignmentId = null;
  let consignmentCache = [];
  let containerTypesCache = [];
  let sourceDocsCache = [];
  let serialPort = null;
  let serialReader = null;
  let isReadingSerial = false;
  let packingTrapCleanup = null;

  const FALLBACK_CONTAINERS = [
    { id: 0, name: "3-Ply Small Carton", category: "BOX", tare_weight_kg: 0.25, length_cm: 25, width_cm: 20, height_cm: 15, default_boxes_per_crate: 12 },
    { id: 0, name: "5-Ply Master Carton", category: "BOX", tare_weight_kg: 0.55, length_cm: 35, width_cm: 25, height_cm: 20, default_boxes_per_crate: 8 },
    { id: 0, name: "7-Ply Export Heavy Carton", category: "BOX", tare_weight_kg: 0.90, length_cm: 40, width_cm: 30, height_cm: 25, default_boxes_per_crate: 6 },
    { id: 0, name: "HDPE Plastic Bin / Crate", category: "BOX", tare_weight_kg: 1.40, length_cm: 40, width_cm: 30, height_cm: 22, default_boxes_per_crate: 6 },
    { id: 0, name: "HDPE Polybag / Inner Pouch", category: "INNER", tare_weight_kg: 0.02, length_cm: 15, width_cm: 12, height_cm: 4, default_boxes_per_crate: 0 },
    { id: 0, name: "Wooden Export Crate (ISPM-15)", category: "CRATE", tare_weight_kg: 18.0, length_cm: 100, width_cm: 80, height_cm: 75, default_boxes_per_crate: 8 },
    { id: 0, name: "Euro Pallet (120x80 cm)", category: "CRATE", tare_weight_kg: 24.0, length_cm: 120, width_cm: 80, height_cm: 95, default_boxes_per_crate: 12 }
  ];

  async function loadContainerTypes() {
    try {
      const res = await fetch("/api/packing/containers");
      const json = await res.json();
      if (json.ok && Array.isArray(json.data) && json.data.length) {
        containerTypesCache = json.data;
        return containerTypesCache;
      }
    } catch {}
    if (!containerTypesCache.length) containerTypesCache = [...FALLBACK_CONTAINERS];
    return containerTypesCache;
  }

  function getBoxContainers() {
    const list = containerTypesCache.length ? containerTypesCache : FALLBACK_CONTAINERS;
    return list.filter((c) => c.category !== "CRATE");
  }

  function getCrateContainers() {
    const list = containerTypesCache.length ? containerTypesCache : FALLBACK_CONTAINERS;
    return list.filter((c) => c.category === "CRATE");
  }

  function findContainerByName(name) {
    const list = containerTypesCache.length ? containerTypesCache : FALLBACK_CONTAINERS;
    return list.find((c) => c.name === name) || null;
  }

  function calcCbm(l, w, h) {
    const L = Number(l) || 0, W = Number(w) || 0, H = Number(h) || 0;
    return L > 0 && W > 0 && H > 0 ? Number(((L * W * H) / 1000000).toFixed(4)) : 0;
  }

  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[m]);
  }

  function fmtDate(d) {
    if (!d) return "-";
    try {
      const dt = new Date(d);
      return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" });
    } catch {
      return String(d);
    }
  }

  window.openPackingHub = function (prefill = null) {
    if (modal) {
      const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      modal.hidden = false;
      modal.removeAttribute("hidden");
      const firstFocus = inputSearch || closeBtn || closeX;
      if (firstFocus && typeof firstFocus.focus === "function") {
        try { firstFocus.focus({ preventScroll: true }); } catch { firstFocus.focus(); }
      }
      if (typeof window.erpTrapFocus === "function") {
        if (typeof packingTrapCleanup === "function") packingTrapCleanup();
        packingTrapCleanup = window.erpTrapFocus(modal, triggerEl);
      }
      loadContainerTypes();
      loadConsignments();
      if (prefill) {
        initNewConsignment(prefill);
      }
    }
  };

  window.closePackingHub = function () {
    if (modal) {
      modal.hidden = true;
      modal.setAttribute("hidden", "true");
    }
    if (typeof packingTrapCleanup === "function") {
      const cleanup = packingTrapCleanup;
      packingTrapCleanup = null;
      cleanup();
    }
    stopSerialReader();
  };

  if (closeBtn) closeBtn.addEventListener("click", window.closePackingHub);
  if (closeX) closeX.addEventListener("click", window.closePackingHub);

  // Load Consignments List
  async function loadConsignments(query = "") {
    if (!listContainer) return;
    listContainer.innerHTML = '<div style="padding: 20px; text-align: center; color: #64748b;">Loading consignments...</div>';

    try {
      const res = await fetch(`/api/packing/list?q=${encodeURIComponent(query || "")}`);
      const json = await res.json();
      if (!json.ok) {
        listContainer.innerHTML = `<div style="padding: 16px; color: #b91c1c;">Error: ${esc(json.message)}</div>`;
        return;
      }

      consignmentCache = json.data || [];
      renderConsignmentList();
    } catch (err) {
      console.error("Load packing consignments error:", err);
      listContainer.innerHTML = `<div style="padding: 16px; color: #b91c1c;">Failed to load consignments.</div>`;
    }
  }

  function renderConsignmentList() {
    if (!listContainer) return;
    let list = consignmentCache;
    if (currentStatus !== "ALL") {
      list = list.filter((c) => c.status === currentStatus);
    }

    if (countBadge) {
      countBadge.textContent = `${list.length} consignment${list.length === 1 ? "" : "s"}`;
    }

    if (list.length === 0) {
      listContainer.innerHTML = `
        <div style="padding: 30px 16px; text-align: center; color: #94a3b8;">
          <span style="font-size: 32px; display: block; margin-bottom: 6px;"></span>
          <p style="font-weight: 600; font-size: 13px; color: #475569; margin: 0;">No consignments found</p>
          <p style="font-size: 11px; margin-top: 4px;">Click <b>+ New Consignment</b> to weigh and pack cartons.</p>
        </div>`;
      return;
    }

    listContainer.innerHTML = list.map((c) => {
      const isSelected = activeConsignmentId === c.packing_id;
      const isDispatched = c.status === "DISPATCHED";
      const statusBg = isDispatched ? "#e0e7ff" : "#dcfce7";
      const statusColor = isDispatched ? "#3730a3" : "#166534";

      return `
        <div class="packing-card" data-id="${c.packing_id}" style="
          padding: 10px 12px; margin-bottom: 8px; border-radius: 6px; cursor: pointer;
          border: 1.5px solid ${isSelected ? "#1c625a" : "#e2e8f0"};
          background: ${isSelected ? "#f0fdfa" : "#fff"};
          box-shadow: ${isSelected ? "0 2px 6px rgba(28,98,90,0.15)" : "0 1px 2px rgba(0,0,0,0.03)"};
          transition: all 0.15s ease;
        ">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
            <b style="font-size: 12px; font-family: monospace; color: #0f172a;">${esc(c.packing_no)}</b>
            <span style="background: ${statusBg}; color: ${statusColor}; font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 3px;">
              ${esc(c.status || "PACKED")}
            </span>
          </div>

          <div style="font-size: 11.5px; font-weight: 600; color: #1e293b; margin-bottom: 3px;">
            ${esc(c.part_code)} • <span style="font-weight: normal; color: #64748b;">${esc(c.part_name || "Brass Component")}</span>
          </div>

          <div style="display: flex; justify-content: space-between; font-size: 10.5px; color: #475569;">
            <span><b>${c.total_cartons}</b> Box${c.total_cartons === 1 ? "" : "es"} (${c.total_qty_pieces} pcs)</span>
            <span>Net: <b>${Number(c.total_net_weight_kg).toFixed(3)}</b> kg</span>
          </div>

          <div style="display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; margin-top: 4px; border-top: 1px dashed #f1f5f9; padding-top: 4px;">
            <span>${esc(c.customer_name || "OEM Client")}</span>
            <span>${fmtDate(c.packing_date)}</span>
          </div>
        </div>`;
    }).join("");

    listContainer.querySelectorAll(".packing-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.dataset.id;
        selectConsignment(id);
      });
    });
  }

  async function selectConsignment(id) {
    activeConsignmentId = Number(id);
    renderConsignmentList();

    if (!detailContainer) return;
    detailContainer.innerHTML = '<div style="padding: 40px; text-align: center; color: #64748b;">Loading consignment details...</div>';

    try {
      const res = await fetch(`/api/packing/get?id=${id}`);
      const json = await res.json();
      if (!json.ok || !json.data) {
        detailContainer.innerHTML = `<div style="padding: 20px; color: #b91c1c;">Failed to load consignment details.</div>`;
        return;
      }
      renderConsignmentDetail(json.data);
    } catch (err) {
      console.error("Select packing consignment error:", err);
      detailContainer.innerHTML = `<div style="padding: 20px; color: #b91c1c;">Error: ${esc(err.message)}</div>`;
    }
  }

  function initNewConsignment(prefill = {}) {
    activeConsignmentId = null;
    renderConsignmentList();

    const yr = "2026";
    const nextPkgNo = `PKG-${yr}-${String(consignmentCache.length + 1).padStart(4, "0")}`;
    // A new packing list starts empty: weights come from the scale, names from the order.
    const draft = {
      packing_id: 0,
      packing_no: nextPkgNo,
      packing_date: window.erpToday(),
      status: "PACKED",
      customer_name: prefill.customerName || "",
      ref_doc_type: prefill.refDocType || "DC",
      ref_doc_no: prefill.refDocNo || "",
      part_code: prefill.partCode || "",
      part_name: prefill.partName || "",
      heat_no: prefill.heatNo || "",
      batch_no: prefill.batchNo || "",
      sample_pieces: 20,
      sample_weight_grams: null,
      apw_grams: Number(prefill.apwGrams) || null,
      target_box_qty: Number(prefill.targetQty) || null,
      packer_name: "",
      remarks: "",
      shipping_marks: "",
      fumigation_cert: "",
      target_dispatch_qty: Number(prefill.targetDispatchQty) || null,
      crates: [],
      cartons: []
    };

    renderConsignmentDetail(draft);
  }

  function renderConsignmentDetail(consignment) {
    if (!detailContainer) return;
    const isSaved = Number(consignment.packing_id) > 0;
    const defaultBox = getBoxContainers().find((b) => /5-ply/i.test(b.name)) || getBoxContainers()[0] || {
      name: "5-Ply Master Carton",
      tare_weight_kg: 0.55,
      length_cm: 35,
      width_cm: 25,
      height_cm: 20
    };
    const defaultCrate = getCrateContainers()[0] || {
      name: "Wooden Export Crate (ISPM-15)",
      tare_weight_kg: 18.0,
      length_cm: 100,
      width_cm: 80,
      height_cm: 75,
      default_boxes_per_crate: 8
    };

    let crates = Array.isArray(consignment.crates) ? consignment.crates.map((cr) => ({ ...cr })) : [];
    let cartons = Array.isArray(consignment.cartons) ? consignment.cartons.map((c) => ({ ...c })) : [];
    if (cartons.length === 0) {
      cartons = [
        {
          carton_no: 1,
          crate_no: null,
          carton_barcode: `CTN-${consignment.packing_no}-B01`,
          box_type: defaultBox.name,
          tare_weight_kg: Number(defaultBox.tare_weight_kg) || 0,
          gross_weight_kg: 0,
          net_weight_kg: 0,
          calculated_qty: 0,
          verified_qty: 0,
          inner_pack_count: 0,
          pcs_per_inner_pack: 0,
          length_cm: Number(defaultBox.length_cm) || 0,
          width_cm: Number(defaultBox.width_cm) || 0,
          height_cm: Number(defaultBox.height_cm) || 0,
          cbm: calcCbm(defaultBox.length_cm, defaultBox.width_cm, defaultBox.height_cm),
          carton_status: "OK"
        }
      ];
    }

    let apw = Number(consignment.apw_grams) || 0;
    let samplePcs = Number(consignment.sample_pieces) || 20;
    let sampleWt = Number(consignment.sample_weight_grams) || "";
    let targetBoxQty = Number(consignment.target_box_qty) || 0;
    let targetDispatchQty = Number(consignment.target_dispatch_qty) || 0;

    function computeHierarchyTotals() {
      let totBoxTare = 0;
      let totBoxGross = 0;
      let totNet = 0;
      let totQty = 0;
      let looseGross = 0;
      let looseCbm = 0;

      const crateMap = new Map();
      crates.forEach((cr, i) => {
        const crNo = i + 1;
        cr.crate_no = crNo;
        cr.crate_barcode = cr.crate_barcode || `CRT-${consignment.packing_no}-C${String(crNo).padStart(2, "0")}`;
        cr.cbm = calcCbm(cr.length_cm, cr.width_cm, cr.height_cm);
        cr.total_boxes = 0;
        cr.net_weight_kg = 0;
        cr._boxes_gross = 0;
        crateMap.set(crNo, cr);
      });

      cartons.forEach((c, idx) => {
        const cNo = idx + 1;
        c.carton_no = cNo;
        const tare = Number(c.tare_weight_kg) || 0;
        const gross = Number(c.gross_weight_kg) || 0;
        const net = Math.max(0, Number((gross - tare).toFixed(3)));
        c.net_weight_kg = net;

        const netGrams = net * 1000;
        const calcPcs = apw > 0 ? Math.round(netGrams / apw) : 0;
        c.calculated_qty = calcPcs;
        if (!c.verified_qty || c.verified_qty === 0) c.verified_qty = calcPcs;

        c.carton_barcode = c.carton_barcode || `CTN-${consignment.packing_no}-B${String(cNo).padStart(2, "0")}`;
        c.cbm = calcCbm(c.length_cm, c.width_cm, c.height_cm);

        totBoxTare += tare;
        totBoxGross += gross;
        totNet += net;
        totQty += Number(c.verified_qty) || 0;

        const assignedCrate = c.crate_no ? crateMap.get(Number(c.crate_no)) : null;
        if (assignedCrate) {
          assignedCrate.total_boxes += 1;
          assignedCrate.net_weight_kg = Number((assignedCrate.net_weight_kg + net).toFixed(3));
          assignedCrate._boxes_gross = Number((assignedCrate._boxes_gross + gross).toFixed(3));
        } else {
          c.crate_no = null;
          looseGross += gross;
          looseCbm += c.cbm;
        }
      });

      let crateTareTotal = 0;
      let cratesGrossTotal = 0;
      let cratesCbmTotal = 0;

      crates.forEach((cr) => {
        const crTare = Number(cr.tare_weight_kg) || 0;
        cr.gross_weight_kg = Number((cr._boxes_gross + crTare).toFixed(3));
        crateTareTotal += crTare;
        cratesGrossTotal += cr.gross_weight_kg;
        cratesCbmTotal += cr.cbm;
      });

      const dispatchGross = Number((cratesGrossTotal + looseGross).toFixed(3));
      const totalCbm = Number((cratesCbmTotal + looseCbm).toFixed(4));

      return {
        cartons: cartons.length,
        crates: crates.length,
        tare: Number(totBoxTare.toFixed(3)),
        gross: Number(totBoxGross.toFixed(3)),
        net: Number(totNet.toFixed(3)),
        qty: totQty,
        crateTareTotal: Number(crateTareTotal.toFixed(3)),
        dispatchGross,
        totalCbm
      };
    }

    function renderCrateRows() {
      const crateTypes = getCrateContainers();
      if (crates.length === 0) {
        return `
          <tr>
            <td colspan="9" style="padding: 12px; text-align: center; color: var(--pc-muted, #8b949e); font-size: 11.5px;">
              No outer crates or pallets added (loose carton dispatch). Click <strong>+ Add Crate / Pallet</strong> or use <strong>Quick Bulk Builder</strong> above to pack boxes into wooden crates.
            </td>
          </tr>
        `;
      }
      return crates.map((cr, idx) => {
        const typeOpts = crateTypes.map((t) => `<option value="${esc(t.name)}" ${cr.crate_type === t.name ? "selected" : ""}>${esc(t.name)}</option>`).join("");
        const hasCurrent = crateTypes.some((t) => t.name === cr.crate_type);
        const extraOpt = !hasCurrent && cr.crate_type ? `<option value="${esc(cr.crate_type)}" selected>${esc(cr.crate_type)}</option>` : "";
        return `
          <tr data-crate-index="${idx}" style="border-bottom: 1px solid var(--pc-border, #30363d); background: var(--pc-surface, #161b22);">
            <td style="padding: 6px 8px; font-weight: 800; text-align: center; color: var(--pc-ink, #e6edf3);">C${cr.crate_no}</td>
            <td style="padding: 6px 8px;">
              <input type="text" class="crt-barcode" value="${esc(cr.crate_barcode || '')}" style="font-family: monospace; font-size: 11px; width: 135px; padding: 4px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px;">
              <select class="crt-type" style="font-size: 11px; padding: 4px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3); max-width: 175px;">
                ${typeOpts}${extraOpt}
              </select>
            </td>
            <td style="padding: 6px 8px; white-space: nowrap;">
              <input type="number" step="1" class="crt-l" value="${Number(cr.length_cm) || ''}" placeholder="L" style="width: 44px; padding: 3px; text-align: right; font-family: monospace; font-size: 11px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <span style="color: var(--pc-muted, #8b949e);">x</span>
              <input type="number" step="1" class="crt-w" value="${Number(cr.width_cm) || ''}" placeholder="W" style="width: 44px; padding: 3px; text-align: right; font-family: monospace; font-size: 11px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <span style="color: var(--pc-muted, #8b949e);">x</span>
              <input type="number" step="1" class="crt-h" value="${Number(cr.height_cm) || ''}" placeholder="H" style="width: 44px; padding: 3px; text-align: right; font-family: monospace; font-size: 11px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px; text-align: right;">
              <input type="number" step="0.1" class="crt-tare" value="${Number(cr.tare_weight_kg || 0).toFixed(2)}" style="width: 66px; padding: 4px; text-align: right; font-family: monospace; font-size: 11px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px; text-align: center; font-family: monospace; font-weight: 700; color: var(--pc-ink, #e6edf3);">${cr.total_boxes}</td>
            <td style="padding: 6px 8px; text-align: right; font-family: monospace; color: var(--pc-ink-2, #b1bac4);">${Number(cr.net_weight_kg || 0).toFixed(3)}</td>
            <td style="padding: 6px 8px; text-align: right; font-family: monospace; font-weight: 800; color: var(--pc-cobalt, #3b82f6);">${Number(cr.gross_weight_kg || 0).toFixed(3)}</td>
            <td style="padding: 6px 8px; text-align: center; white-space: nowrap;">
              <span style="font-family: monospace; font-size: 11px; color: var(--pc-muted, #8b949e); margin-right: 6px;">${Number(cr.cbm || 0).toFixed(3)}</span>
              <button type="button" class="btn-remove-crate" title="Remove crate (boxes become loose)" style="background: var(--pc-danger-tint, rgba(239,68,68,0.14)); color: var(--pc-danger, #f87171); border: 1px solid var(--pc-danger-border, rgba(239,68,68,0.38)); border-radius: 3px; padding: 2px 6px; font-size: 11px; cursor: pointer;">x</button>
            </td>
          </tr>
        `;
      }).join("");
    }

    function renderCartonRows() {
      const totals = computeHierarchyTotals();
      const boxTypes = getBoxContainers();

      const rowsHtml = cartons.map((c, idx) => {
        const cNo = c.carton_no;
        const tare = Number(c.tare_weight_kg) || 0;
        const gross = Number(c.gross_weight_kg) || 0;
        const net = Number(c.net_weight_kg) || 0;
        const calcPcs = Number(c.calculated_qty) || 0;

        const diff = Number(c.verified_qty) - targetBoxQty;
        const diffPct = targetBoxQty > 0 ? ((diff / targetBoxQty) * 100).toFixed(1) : 0;
        const tolOk = Math.abs(diffPct) <= 1.0;
        const tolBadge = !targetBoxQty
          ? `<span style="color: var(--pc-muted, #8b949e); font-size: 10px;">-</span>`
          : tolOk
          ? `<span style="background: var(--pc-emerald-tint, rgba(16,185,129,0.14)); color: var(--pc-emerald-ink, #34d399); font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 3px;">OK</span>`
          : `<span style="background: var(--pc-amber-tint, rgba(245,158,11,0.14)); color: var(--pc-amber-ink, #fbbf24); font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 3px;">${diff > 0 ? "+" : ""}${diffPct}%</span>`;

        const boxOpts = boxTypes.map((b) => `<option value="${esc(b.name)}" ${c.box_type === b.name ? "selected" : ""}>${esc(b.name)}</option>`).join("");
        const hasBox = boxTypes.some((b) => b.name === c.box_type);
        const extraBoxOpt = !hasBox && c.box_type ? `<option value="${esc(c.box_type)}" selected>${esc(c.box_type)}</option>` : "";

        const crateOpts = `<option value="">Loose</option>` + crates.map((cr) => `<option value="${cr.crate_no}" ${Number(c.crate_no) === cr.crate_no ? "selected" : ""}>Crate #${cr.crate_no}</option>`).join("");

        return `
          <tr data-index="${idx}" style="border-bottom: 1px solid var(--pc-border, #30363d); background: var(--pc-surface, #161b22);">
            <td style="padding: 6px 8px; font-weight: bold; text-align: center; color: var(--pc-ink, #e6edf3);">${cNo}</td>
            <td style="padding: 6px 8px;">
              <select class="ctn-crate" style="font-size: 11px; padding: 4px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3); width: 82px;">
                ${crateOpts}
              </select>
            </td>
            <td style="padding: 6px 8px;">
              <input type="text" class="ctn-barcode" value="${esc(c.carton_barcode)}" style="font-family: monospace; font-size: 11px; width: 128px; padding: 4px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px;">
              <select class="ctn-type" style="font-size: 11px; padding: 4px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3); max-width: 145px;">
                ${boxOpts}${extraBoxOpt}
              </select>
            </td>
            <td style="padding: 6px 8px; white-space: nowrap;">
              <input type="number" step="1" min="0" class="ctn-inner-bags" value="${Number(c.inner_pack_count) || ''}" placeholder="bags" title="Number of inner polybags/pouches" style="font-family: monospace; font-size: 11px; width: 42px; text-align: right; padding: 3px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <span style="color: var(--pc-muted, #8b949e); font-size: 10px;">x</span>
              <input type="number" step="1" min="0" class="ctn-inner-pcs" value="${Number(c.pcs_per_inner_pack) || ''}" placeholder="pcs" title="Pieces per inner polybag" style="font-family: monospace; font-size: 11px; width: 44px; text-align: right; padding: 3px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px;">
              <input type="number" step="0.001" class="ctn-tare" value="${Number(tare).toFixed(3)}" style="font-family: monospace; font-size: 11.5px; width: 68px; text-align: right; padding: 4px; border: 1px solid var(--pc-border, #30363d); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px;">
              <input type="number" step="0.001" class="ctn-gross" value="${gross > 0 ? Number(gross).toFixed(3) : ""}" placeholder="weigh" style="font-family: monospace; font-weight: bold; font-size: 12px; width: 78px; text-align: right; padding: 4px; border: 1.5px solid var(--pc-cobalt, #3b82f6); border-radius: 3px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </td>
            <td style="padding: 6px 8px; font-family: monospace; font-weight: bold; text-align: right; color: var(--pc-ink, #e6edf3); font-size: 12px;">
              ${Number(net).toFixed(3)}
            </td>
            <td style="padding: 6px 8px; font-family: monospace; text-align: right; color: var(--pc-muted, #8b949e); font-size: 11.5px;">
              ${calcPcs}
            </td>
            <td style="padding: 6px 8px; text-align: right;">
              <div style="display: flex; align-items: center; justify-content: flex-end; gap: 4px;">
                <input type="number" step="1" class="ctn-verified" value="${c.verified_qty}" style="font-family: monospace; font-weight: 800; font-size: 12px; color: var(--pc-emerald-ink, #34d399); width: 66px; text-align: right; padding: 4px; border: 1.5px solid var(--pc-emerald-border, rgba(16,185,129,0.45)); border-radius: 3px; background: var(--pc-field, #0d1117);">
                <button type="button" class="btn-sync-pcs" title="Sync with calculated pieces" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink-2, #b1bac4); border: 1px solid var(--pc-border, #30363d); border-radius: 3px; padding: 4px 6px; cursor: pointer; font-size: 10px; font-weight: 600;">Sync</button>
              </div>
            </td>
            <td style="padding: 6px 8px; text-align: center;">
              ${tolBadge}
            </td>
            <td style="padding: 6px 8px; text-align: center;">
              <div style="display: flex; gap: 4px; justify-content: center;">
                <button type="button" class="btn-print-carton-label" title="Print 4x6 Thermal Barcode Label" style="background: var(--pc-cobalt, #3b82f6); color: #fff; border: none; border-radius: 3px; padding: 4px 8px; font-size: 11px; cursor: pointer;">Label</button>
                ${cartons.length > 1 ? `<button type="button" class="btn-remove-carton" title="Remove box" style="background: var(--pc-danger-tint, rgba(239,68,68,0.14)); color: var(--pc-danger, #f87171); border: 1px solid var(--pc-danger-border, rgba(239,68,68,0.38)); border-radius: 3px; padding: 4px 6px; font-size: 11px; cursor: pointer;">x</button>` : ""}
              </div>
            </td>
          </tr>
        `;
      }).join("");

      return { html: rowsHtml, totals };
    }

    function renderTargetProgressHtml(totQty) {
      if (!targetDispatchQty || targetDispatchQty <= 0) {
        return `<span style="font-size: 11px; color: var(--pc-muted, #8b949e);">Packed: <strong>${totQty}</strong> pcs</span>`;
      }
      const rem = targetDispatchQty - totQty;
      if (rem === 0) {
        return `<span style="background: var(--pc-emerald-tint, rgba(16,185,129,0.14)); color: var(--pc-emerald-ink, #34d399); border: 1px solid var(--pc-emerald-border, rgba(16,185,129,0.38)); padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700;">Packed ${totQty} / ${targetDispatchQty} pcs (Complete)</span>`;
      }
      if (rem > 0) {
        return `<span style="background: var(--pc-amber-tint, rgba(245,158,11,0.14)); color: var(--pc-amber-ink, #fbbf24); border: 1px solid var(--pc-amber-border, rgba(245,158,11,0.38)); padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700;">Packed ${totQty} / ${targetDispatchQty} pcs (${rem} remaining)</span>`;
      }
      return `<span style="background: var(--pc-danger-tint, rgba(239,68,68,0.14)); color: var(--pc-danger, #f87171); border: 1px solid var(--pc-danger-border, rgba(239,68,68,0.38)); padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700;">Over-packed: ${totQty} / ${targetDispatchQty} pcs (+${Math.abs(rem)})</span>`;
    }

    function renderContainerMasterRows() {
      const list = containerTypesCache.length ? containerTypesCache : FALLBACK_CONTAINERS;
      return list.map((ct) => `
        <tr style="border-bottom: 1px solid var(--pc-border, #30363d);">
          <td style="padding: 5px 8px; font-weight: 600; color: var(--pc-ink, #e6edf3);">${esc(ct.name)}</td>
          <td style="padding: 5px 8px; font-size: 10.5px; color: var(--pc-muted, #8b949e);">${esc(ct.category)}</td>
          <td style="padding: 5px 8px; text-align: right; font-family: monospace; color: var(--pc-ink, #e6edf3);">${Number(ct.tare_weight_kg || 0).toFixed(3)} kg</td>
          <td style="padding: 5px 8px; text-align: right; font-family: monospace; color: var(--pc-ink-2, #b1bac4);">${Number(ct.length_cm || 0)}x${Number(ct.width_cm || 0)}x${Number(ct.height_cm || 0)} cm</td>
          <td style="padding: 5px 8px; text-align: center; font-family: monospace; color: var(--pc-ink-2, #b1bac4);">${ct.default_boxes_per_crate || '-'}</td>
          <td style="padding: 5px 8px; text-align: center;">
            ${ct.id > 0 ? `<button type="button" class="btn-del-container" data-id="${ct.id}" style="background: var(--pc-danger-tint, rgba(239,68,68,0.14)); color: var(--pc-danger, #f87171); border: 1px solid var(--pc-danger-border, rgba(239,68,68,0.38)); border-radius: 3px; padding: 2px 6px; font-size: 10px; cursor: pointer;">Delete</button>` : `<span style="font-size: 10px; color: var(--pc-muted, #8b949e);">Default</span>`}
          </td>
        </tr>
      `).join("");
    }

    const { html: tableRows, totals } = renderCartonRows();
    const crateRowsHtml = renderCrateRows();
    const crateTypeOptionsHtml = getCrateContainers().map((t) => `<option value="${esc(t.name)}">${esc(t.name)} (${Number(t.tare_weight_kg).toFixed(1)} kg)</option>`).join("");

    detailContainer.innerHTML = `
      <!-- Header Action Bar -->
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; background: var(--pc-surface, #161b22); padding: 12px 16px; border-radius: 8px; border: 1px solid var(--pc-border, #30363d); margin-bottom: 14px;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span style="font-size: 18px; font-weight: 800; font-family: monospace; color: var(--pc-ink, #e6edf3);">${esc(consignment.packing_no)}</span>
            <span style="background: ${consignment.status === 'DISPATCHED' ? 'var(--pc-cobalt-tint, rgba(59,130,246,0.14))' : 'var(--pc-emerald-tint, rgba(16,185,129,0.14))'}; color: ${consignment.status === 'DISPATCHED' ? 'var(--pc-cobalt, #3b82f6)' : 'var(--pc-emerald-ink, #34d399)'}; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: bold;">
              ${esc(consignment.status || 'PACKED')}
            </span>
            <span id="pkg-target-progress">${renderTargetProgressHtml(totals.qty)}</span>
          </div>
          <div style="font-size: 11.5px; color: var(--pc-muted, #8b949e); margin-top: 2px;">
            Inner Pack &rarr; Box / Carton &rarr; Outer Wooden Crate / Pallet &bull; Dispatch Weight &amp; CBM
          </div>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" id="btn-toggle-container-master" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink, #e6edf3); border: 1px solid var(--pc-border, #30363d); font-weight: 600; padding: 6px 12px; font-size: 11.5px; cursor: pointer; border-radius: 4px;">
            Box &amp; Crate Master
          </button>
          ${isSaved ? `
            <button type="button" id="btn-print-master-list" class="invmfg-btn" style="background: var(--pc-cobalt, #3b82f6); color: #fff; font-weight: bold; padding: 6px 14px; font-size: 11.5px; cursor: pointer; border-radius: 4px;">
              Master Packing List (A4)
            </button>
            <button type="button" id="btn-print-all-labels" class="invmfg-btn" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink, #e6edf3); border: 1px solid var(--pc-border, #30363d); font-weight: bold; padding: 6px 14px; font-size: 11.5px; cursor: pointer; border-radius: 4px;">
              All Carton Labels
            </button>
          ` : ""}
          <button type="button" id="btn-save-consignment" class="invmfg-btn" style="background: #059669; color: #fff; font-weight: bold; padding: 6px 16px; font-size: 12px; cursor: pointer; border-radius: 4px;">
            Save Consignment
          </button>
        </div>
      </div>

      <!-- Collapsible Box & Crate Master Drawer -->
      <div id="container-master-panel" style="display: none; background: var(--pc-inspector, #11161d); border: 1.5px solid var(--pc-cobalt-border, rgba(59,130,246,0.42)); border-radius: 8px; padding: 14px; margin-bottom: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <div style="font-weight: 800; font-size: 12.5px; color: var(--pc-ink, #e6edf3);">Factory Box, Polybag &amp; Crate Master (Auto-Fills Tare Weight &amp; Dimensions)</div>
          <button type="button" id="btn-close-container-master" style="background: transparent; color: var(--pc-muted, #8b949e); border: 1px solid var(--pc-border, #30363d); border-radius: 4px; padding: 2px 8px; font-size: 11px; cursor: pointer;">Close</button>
        </div>
        <div style="display: grid; grid-template-columns: 2fr 1fr 1fr 0.7fr 0.7fr 0.7fr 0.8fr auto; gap: 6px; align-items: end; margin-bottom: 10px; font-size: 11px;">
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">Container Name</label>
            <input type="text" id="cm-name" placeholder="e.g. 5-Ply Medium Box" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">Category</label>
            <select id="cm-cat" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <option value="BOX">BOX (Carton/Bin)</option>
              <option value="CRATE">CRATE (Wooden/Pallet)</option>
              <option value="INNER">INNER (Polybag)</option>
            </select>
          </div>
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">Tare (kg)</label>
            <input type="number" step="0.01" id="cm-tare" placeholder="0.55" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">L (cm)</label>
            <input type="number" step="1" id="cm-l" placeholder="35" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">W (cm)</label>
            <input type="number" step="1" id="cm-w" placeholder="25" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">H (cm)</label>
            <input type="number" step="1" id="cm-h" placeholder="20" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; color: var(--pc-ink-2, #b1bac4); margin-bottom: 2px;">Box/Crate</label>
            <input type="number" step="1" id="cm-bpc" placeholder="8" style="width: 100%; padding: 5px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <button type="button" id="btn-save-container-type" style="background: var(--pc-cobalt, #3b82f6); color: #fff; border: none; border-radius: 4px; padding: 6px 12px; font-weight: 700; cursor: pointer;">+ Add</button>
        </div>
        <div style="overflow-x: auto; max-height: 180px; overflow-y: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
            <thead>
              <tr style="background: var(--pc-surface, #161b22); color: var(--pc-muted, #8b949e); text-align: left; border-bottom: 1px solid var(--pc-border, #30363d);">
                <th style="padding: 5px 8px;">Name</th>
                <th style="padding: 5px 8px;">Category</th>
                <th style="padding: 5px 8px; text-align: right;">Empty Tare</th>
                <th style="padding: 5px 8px; text-align: right;">Dims (LxWxH)</th>
                <th style="padding: 5px 8px; text-align: center;">Boxes/Crate</th>
                <th style="padding: 5px 8px; text-align: center;">Action</th>
              </tr>
            </thead>
            <tbody id="container-master-tbody">${renderContainerMasterRows()}</tbody>
          </table>
        </div>
      </div>

      <!-- Consignment Metadata Form -->
      <div style="background: var(--pc-surface, #161b22); border: 1px solid var(--pc-border, #30363d); border-radius: 8px; padding: 16px; margin-bottom: 14px;">
        <div style="font-weight: 800; font-size: 13px; color: var(--pc-ink, #e6edf3); margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
          <span>Consignment &amp; Part Identification</span>
          <div style="display: flex; align-items: center; gap: 6px; font-weight: normal;">
            <select id="pkg-source-doc-select" style="padding: 4px 8px; font-size: 11px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3); max-width: 280px;">
              <option value="">-- Load from DC / Sales Invoice --</option>
            </select>
            <button type="button" id="btn-load-source-docs" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink, #e6edf3); border: 1px solid var(--pc-border, #30363d); border-radius: 4px; padding: 4px 10px; font-size: 11px; font-weight: 600; cursor: pointer;">Fetch DCs</button>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; font-size: 11.5px;">
          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Part Code *</label>
            <div style="display: flex; gap: 4px;">
              <input type="text" id="pkg-part-code" value="${esc(consignment.part_code || '')}" style="flex: 1; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-weight: bold; font-family: monospace; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <button type="button" id="btn-lookup-part-apw" title="Fetch APW from Master" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink, #e6edf3); border: 1px solid var(--pc-border, #30363d); border-radius: 4px; padding: 0 8px; font-size: 11px; cursor: pointer;">APW</button>
            </div>
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Part Description</label>
            <input type="text" id="pkg-part-name" value="${esc(consignment.part_name || '')}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Customer / Buyer Name *</label>
            <input type="text" id="pkg-customer-name" value="${esc(consignment.customer_name || '')}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Reference Doc Type &amp; No</label>
            <div style="display: flex; gap: 6px;">
              <select id="pkg-ref-doc-type" style="padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; width: 90px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
                <option value="DC" ${consignment.ref_doc_type === 'DC' ? 'selected' : ''}>DC</option>
                <option value="INVOICE" ${consignment.ref_doc_type === 'INVOICE' ? 'selected' : ''}>Tax Inv</option>
                <option value="WORK_ORDER" ${consignment.ref_doc_type === 'WORK_ORDER' ? 'selected' : ''}>WO</option>
              </select>
              <input type="text" id="pkg-ref-doc-no" value="${esc(consignment.ref_doc_no || '')}" style="flex: 1; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-family: monospace; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            </div>
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Raw Melt / Heat Number</label>
            <input type="text" id="pkg-heat-no" value="${esc(consignment.heat_no || '')}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-family: monospace; font-weight: bold; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Batch / Lot Number</label>
            <input type="text" id="pkg-batch-no" value="${esc(consignment.batch_no || '')}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-family: monospace; font-weight: bold; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Packing Date</label>
            <input type="date" id="pkg-date" value="${consignment.packing_date ? consignment.packing_date.slice(0, 10) : window.erpToday()}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Packer Name / Station</label>
            <input type="text" id="pkg-packer" value="${esc(consignment.packer_name || '')}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Consignment Status</label>
            <select id="pkg-status" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-weight: bold; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <option value="PACKED" ${consignment.status === 'PACKED' ? 'selected' : ''}>PACKED (Ready for Dispatch)</option>
              <option value="DISPATCHED" ${consignment.status === 'DISPATCHED' ? 'selected' : ''}>DISPATCHED</option>
              <option value="HOLD" ${consignment.status === 'HOLD' ? 'selected' : ''}>ON HOLD</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Piece-Count Weighing Scale Engine Card -->
      <div style="background: var(--pc-inspector, #11161d); border: 1.5px solid var(--pc-border, #30363d); border-radius: 8px; padding: 16px; margin-bottom: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-weight: 800; font-size: 13px; color: var(--pc-ink, #e6edf3);">Piece-Count Weighing Scale Calibration (APW)</span>
          </div>

          <div style="display: flex; align-items: center; gap: 8px;">
            <span id="serial-status-indicator" style="font-size: 11px; color: var(--pc-muted, #8b949e); display: flex; align-items: center; gap: 4px;">
              <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--pc-control, #48525e);"></span>
              <span>Scale Disconnected</span>
            </span>
            <button type="button" id="btn-scale-read" style="background: var(--pc-cobalt, #3b82f6); color: #ffffff; font-weight: 600; border: 1px solid var(--pc-cobalt, #3b82f6); padding: 5px 12px; border-radius: 5px; font-size: 11px; cursor: pointer;">
              Read Scale Platform
            </button>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; font-size: 11.5px; align-items: flex-end;">
          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Sample Count (Pieces)</label>
            <div style="display: flex; gap: 4px;">
              <input type="number" id="scale-sample-pcs" value="${samplePcs}" style="width: 70px; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-weight: bold; text-align: center; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
              <div style="display: flex; gap: 2px;">
                <button type="button" class="btn-sample-chip" data-pcs="10" style="padding: 4px 6px; font-size: 10px; border: 1px solid var(--pc-border, #30363d); background: var(--pc-surface, #161b22); color: var(--pc-ink, #e6edf3); border-radius: 3px; cursor: pointer;">10</button>
                <button type="button" class="btn-sample-chip" data-pcs="20" style="padding: 4px 6px; font-size: 10px; border: 1px solid var(--pc-border, #30363d); background: var(--pc-surface, #161b22); color: var(--pc-ink, #e6edf3); border-radius: 3px; cursor: pointer;">20</button>
                <button type="button" class="btn-sample-chip" data-pcs="50" style="padding: 4px 6px; font-size: 10px; border: 1px solid var(--pc-border, #30363d); background: var(--pc-surface, #161b22); color: var(--pc-ink, #e6edf3); border-radius: 3px; cursor: pointer;">50</button>
              </div>
            </div>
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Sample Weight (Grams)</label>
            <input type="number" step="0.001" id="scale-sample-wt" value="${sampleWt}" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-weight: bold; font-family: monospace; text-align: right; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Calibrated APW (g/pc)</label>
            <div id="badge-apw" style="background: var(--pc-emerald-tint, rgba(16,185,129,0.14)); border: 1px solid var(--pc-emerald-border, rgba(16,185,129,0.38)); color: var(--pc-emerald-ink, #34d399); font-family: monospace; font-size: 14px; font-weight: 800; padding: 6px 10px; border-radius: 4px; text-align: center;">
              ${apw > 0 ? Number(apw).toFixed(3) + " g" : "-"}
            </div>
          </div>

          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Standard Target Box Qty</label>
            <input type="number" step="1" id="scale-target-box-qty" value="${targetBoxQty || ""}" style="width: 100%; padding: 6px; border: 1.5px solid var(--pc-cobalt-border, rgba(59,130,246,0.42)); border-radius: 4px; font-weight: 800; font-size: 13px; text-align: center; color: var(--pc-ink, #e6edf3); background: var(--pc-field, #0d1117);">
          </div>
        </div>
      </div>

      <!-- Outer Crates / Wooden Crates / Pallets Card + Quick Bulk Builder -->
      <div style="background: var(--pc-surface, #161b22); border: 1px solid var(--pc-border, #30363d); border-radius: 8px; padding: 14px 16px; margin-bottom: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px;">
          <div style="font-weight: 800; font-size: 13px; color: var(--pc-ink, #e6edf3);">
            Outer Crates / Wooden Crates / Pallets
          </div>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px;">
            <span style="color: var(--pc-muted, #8b949e);">Quick Pack:</span>
            <input type="number" id="bulk-box-count" value="8" min="1" max="200" title="Total boxes to generate" style="width: 52px; padding: 4px; text-align: center; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            <span style="color: var(--pc-muted, #8b949e);">boxes,</span>
            <input type="number" id="bulk-boxes-per-crate" value="${defaultCrate.default_boxes_per_crate || 8}" min="1" max="100" title="Boxes per crate" style="width: 48px; padding: 4px; text-align: center; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
            <span style="color: var(--pc-muted, #8b949e);">/ crate</span>
            <select id="bulk-crate-type" style="padding: 4px; font-size: 11px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3); max-width: 185px;">
              ${crateTypeOptionsHtml}
            </select>
            <button type="button" id="btn-bulk-generate" style="background: var(--pc-cobalt, #3b82f6); color: #fff; font-weight: 700; border: none; padding: 5px 10px; font-size: 11px; cursor: pointer; border-radius: 4px;">
              + Generate &amp; Pack
            </button>
            <button type="button" id="btn-add-crate" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink, #e6edf3); border: 1px solid var(--pc-border, #30363d); font-weight: 700; padding: 5px 10px; font-size: 11px; cursor: pointer; border-radius: 4px;">
              + Add Crate / Pallet
            </button>
          </div>
        </div>

        <div style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 11.5px;">
            <thead>
              <tr style="background: var(--pc-inspector, #11161d); border-bottom: 1.5px solid var(--pc-border, #30363d); text-align: left; color: var(--pc-muted, #8b949e);">
                <th style="padding: 7px 8px; width: 42px; text-align: center;">Crate</th>
                <th style="padding: 7px 8px;">Crate Barcode</th>
                <th style="padding: 7px 8px;">Crate / Pallet Type</th>
                <th style="padding: 7px 8px;">Dims L x W x H (cm)</th>
                <th style="padding: 7px 8px; text-align: right;">Empty Tare (kg)</th>
                <th style="padding: 7px 8px; text-align: center;">Boxes</th>
                <th style="padding: 7px 8px; text-align: right;">Net (kg)</th>
                <th style="padding: 7px 8px; text-align: right;">Crate Gross (kg)</th>
                <th style="padding: 7px 8px; text-align: center;">CBM / Del</th>
              </tr>
            </thead>
            <tbody id="crate-table-body">
              ${crateRowsHtml}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Carton Breakdown Table -->
      <div style="background: var(--pc-surface, #161b22); border: 1px solid var(--pc-border, #30363d); border-radius: 8px; padding: 16px; margin-bottom: 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
          <div style="font-weight: 800; font-size: 13px; color: var(--pc-ink, #e6edf3);">
            Carton / Box Breakdown &amp; Weight Slip Grid
          </div>
          <button type="button" id="btn-add-carton" class="invmfg-btn" style="background: #059669; color: #fff; font-weight: bold; padding: 5px 12px; font-size: 11px; cursor: pointer; border-radius: 4px;">
            + Add Carton / Box
          </button>
        </div>

        <div style="overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 11.5px;">
            <thead>
              <tr style="background: var(--pc-inspector, #11161d); border-bottom: 1.5px solid var(--pc-border, #30363d); text-align: left; color: var(--pc-muted, #8b949e);">
                <th style="padding: 8px 8px; width: 34px; text-align: center;">#</th>
                <th style="padding: 8px 8px;">Crate</th>
                <th style="padding: 8px 8px;">Carton Barcode</th>
                <th style="padding: 8px 8px;">Box Type</th>
                <th style="padding: 8px 8px;">Inner Pack (bags x pcs)</th>
                <th style="padding: 8px 8px; text-align: right;">Tare (KG)</th>
                <th style="padding: 8px 8px; text-align: right;">Gross (KG) *</th>
                <th style="padding: 8px 8px; text-align: right;">Net (KG)</th>
                <th style="padding: 8px 8px; text-align: right;">Calc Pcs</th>
                <th style="padding: 8px 8px; text-align: right;">Verified Pcs</th>
                <th style="padding: 8px 8px; text-align: center;">Var</th>
                <th style="padding: 8px 8px; text-align: center; width: 105px;">Action</th>
              </tr>
            </thead>
            <tbody id="carton-table-body">
              ${tableRows}
            </tbody>
            <tfoot>
              <tr style="background: var(--pc-inspector, #11161d); font-weight: bold; border-top: 2px solid var(--pc-border, #30363d);">
                <td colspan="5" style="padding: 10px 8px; text-align: right; text-transform: uppercase; color: var(--pc-muted, #8b949e);">Boxes Total:</td>
                <td id="tot-tare-cell" style="padding: 10px 8px; text-align: right; font-family: monospace; color: var(--pc-ink, #e6edf3);">${totals.tare.toFixed(3)}</td>
                <td id="tot-gross-cell" style="padding: 10px 8px; text-align: right; font-family: monospace; color: var(--pc-cobalt, #3b82f6);">${totals.gross.toFixed(3)}</td>
                <td id="tot-net-cell" style="padding: 10px 8px; text-align: right; font-family: monospace; font-size: 12.5px; color: var(--pc-ink, #e6edf3);">${totals.net.toFixed(3)}</td>
                <td></td>
                <td id="tot-qty-cell" style="padding: 10px 8px; text-align: right; font-family: monospace; font-size: 14px; color: var(--pc-emerald-ink, #34d399); font-weight: 900;">${totals.qty}</td>
                <td id="tot-box-count-cell" colspan="2" style="padding: 10px 8px; text-align: center; color: var(--pc-emerald-ink, #34d399); font-size: 11px;">${totals.cartons} Box${totals.cartons === 1 ? '' : 'es'}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <!-- Dispatch Grand Totals Strip -->
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--pc-border, #30363d);">
          <div style="background: var(--pc-inspector, #11161d); border: 1px solid var(--pc-border, #30363d); border-radius: 6px; padding: 8px 12px;">
            <div style="font-size: 10px; color: var(--pc-muted, #8b949e); text-transform: uppercase;">Outer Crates / Pallets</div>
            <div id="tot-crates-kpi" style="font-size: 15px; font-weight: 800; font-family: monospace; color: var(--pc-ink, #e6edf3); margin-top: 2px;">${totals.crates} Crates (${totals.crateTareTotal.toFixed(2)} kg tare)</div>
          </div>
          <div style="background: var(--pc-inspector, #11161d); border: 1px solid var(--pc-border, #30363d); border-radius: 6px; padding: 8px 12px;">
            <div style="font-size: 10px; color: var(--pc-muted, #8b949e); text-transform: uppercase;">Total Net Product Wt</div>
            <div id="tot-net-kpi" style="font-size: 15px; font-weight: 800; font-family: monospace; color: var(--pc-ink, #e6edf3); margin-top: 2px;">${totals.net.toFixed(3)} kg</div>
          </div>
          <div style="background: var(--pc-cobalt-tint, rgba(59,130,246,0.12)); border: 1px solid var(--pc-cobalt-border, rgba(59,130,246,0.42)); border-radius: 6px; padding: 8px 12px;">
            <div style="font-size: 10px; color: var(--pc-cobalt, #3b82f6); text-transform: uppercase; font-weight: 700;">Final Dispatch Gross Wt</div>
            <div id="tot-dispatch-gross-kpi" style="font-size: 16px; font-weight: 900; font-family: monospace; color: var(--pc-ink, #e6edf3); margin-top: 2px;">${totals.dispatchGross.toFixed(3)} kg</div>
          </div>
          <div style="background: var(--pc-inspector, #11161d); border: 1px solid var(--pc-border, #30363d); border-radius: 6px; padding: 8px 12px;">
            <div style="font-size: 10px; color: var(--pc-muted, #8b949e); text-transform: uppercase;">Total Volume (CBM)</div>
            <div id="tot-cbm-kpi" style="font-size: 15px; font-weight: 800; font-family: monospace; color: var(--pc-ink, #e6edf3); margin-top: 2px;">${totals.totalCbm.toFixed(4)} m&sup3;</div>
          </div>
        </div>
      </div>

      <!-- Export, Shipping Marks & ISPM-15 (Collapsible Optional) -->
      <details style="background: var(--pc-surface, #161b22); border: 1px solid var(--pc-border, #30363d); border-radius: 8px; padding: 12px 16px; margin-bottom: 14px;" ${consignment.shipping_marks || consignment.fumigation_cert || targetDispatchQty ? "open" : ""}>
        <summary style="font-weight: 800; font-size: 12.5px; color: var(--pc-ink, #e6edf3); cursor: pointer;">
          Export, Shipping Marks, ISPM-15 &amp; Target Dispatch Qty (Optional)
        </summary>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 12px; font-size: 11.5px;">
          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Target Dispatch Qty (from DC / Order)</label>
            <input type="number" step="1" id="pkg-target-dispatch-qty" value="${targetDispatchQty || ''}" placeholder="e.g. 10000" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-family: monospace; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">ISPM-15 / Fumigation Certificate No.</label>
            <input type="text" id="pkg-fumigation-cert" value="${esc(consignment.fumigation_cert || '')}" placeholder="e.g. IN-HT-40291" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-family: monospace; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
          <div>
            <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px;">Shipping Marks / Consignee Stencil</label>
            <input type="text" id="pkg-shipping-marks" value="${esc(consignment.shipping_marks || '')}" placeholder="e.g. PORT ROTTERDAM / PO#441 / MADE IN INDIA" style="width: 100%; padding: 6px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">
          </div>
        </div>
      </details>

      <!-- Remarks & Notes -->
      <div style="background: var(--pc-surface, #161b22); border: 1px solid var(--pc-border, #30363d); border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
        <label style="display: block; font-weight: 700; color: var(--pc-ink-2, #b1bac4); margin-bottom: 4px; font-size: 11.5px;">Quality &amp; Packing Certification Notes</label>
        <textarea id="pkg-remarks" rows="2" style="width: 100%; padding: 8px; border: 1px solid var(--pc-border, #30363d); border-radius: 4px; font-size: 11.5px; font-family: inherit; background: var(--pc-field, #0d1117); color: var(--pc-ink, #e6edf3);">${esc(consignment.remarks || '')}</textarea>
      </div>

      <!-- Bottom Actions Bar -->
      <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--pc-border, #30363d); padding-top: 16px; margin-bottom: 24px;">
        <div>
          ${isSaved ? `
            <button type="button" id="btn-delete-consignment" style="background: var(--pc-danger-tint, rgba(239,68,68,0.14)); color: var(--pc-danger, #f87171); font-weight: bold; border: 1px solid var(--pc-danger-border, rgba(239,68,68,0.38)); padding: 6px 14px; border-radius: 4px; font-size: 11.5px; cursor: pointer;">
              Delete Consignment
            </button>
          ` : ""}
        </div>

        <div style="display: flex; gap: 8px;">
          ${isSaved ? `
            <button type="button" id="btn-print-master-list-bottom" class="invmfg-btn" style="background: var(--pc-cobalt, #3b82f6); color: #fff; font-weight: bold; padding: 6px 14px; font-size: 11.5px; cursor: pointer; border-radius: 4px;">
              Master Packing List (A4)
            </button>
            <button type="button" id="btn-print-all-labels-bottom" class="invmfg-btn" style="background: var(--pc-inspector, #11161d); color: var(--pc-ink, #e6edf3); border: 1px solid var(--pc-border, #30363d); font-weight: bold; padding: 6px 14px; font-size: 11.5px; cursor: pointer; border-radius: 4px;">
              All Carton Labels
            </button>
          ` : ""}
          <button type="button" id="btn-save-consignment-bottom" class="invmfg-btn" style="background: #059669; color: #fff; font-weight: bold; padding: 6px 18px; font-size: 12px; cursor: pointer; border-radius: 4px;">
            Save Consignment
          </button>
        </div>
      </div>
    `;

    // Re-wire dynamic crate & carton table events
    attachCrateTableEvents();
    attachCartonTableEvents();

    // Box & Crate Master Panel toggle + CRUD
    const cmPanel = document.getElementById("container-master-panel");
    const btnToggleCm = document.getElementById("btn-toggle-container-master");
    const btnCloseCm = document.getElementById("btn-close-container-master");
    if (btnToggleCm && cmPanel) {
      btnToggleCm.addEventListener("click", () => {
        cmPanel.style.display = cmPanel.style.display === "none" ? "block" : "none";
      });
    }
    if (btnCloseCm && cmPanel) {
      btnCloseCm.addEventListener("click", () => { cmPanel.style.display = "none"; });
    }

    function wireContainerMasterDeleteButtons() {
      const cmTbody = document.getElementById("container-master-tbody");
      if (!cmTbody) return;
      cmTbody.querySelectorAll(".btn-del-container").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = Number(btn.dataset.id);
          if (!id || !confirm("Remove this box/crate type from Master?")) return;
          try {
            const res = await fetch("/api/packing/containers/delete", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id })
            });
            const json = await res.json();
            if (json.ok) {
              await loadContainerTypes();
              cmTbody.innerHTML = renderContainerMasterRows();
              wireContainerMasterDeleteButtons();
              refreshAllTables();
            }
          } catch (err) {
            alert("Delete failed: " + err.message);
          }
        });
      });
    }
    wireContainerMasterDeleteButtons();

    const btnSaveCm = document.getElementById("btn-save-container-type");
    if (btnSaveCm) {
      btnSaveCm.addEventListener("click", async () => {
        const name = document.getElementById("cm-name")?.value.trim();
        if (!name) { alert("Enter a Box or Crate name."); return; }
        const payload = {
          name,
          category: document.getElementById("cm-cat")?.value || "BOX",
          tare_weight_kg: Number(document.getElementById("cm-tare")?.value) || 0,
          length_cm: Number(document.getElementById("cm-l")?.value) || 0,
          width_cm: Number(document.getElementById("cm-w")?.value) || 0,
          height_cm: Number(document.getElementById("cm-h")?.value) || 0,
          default_boxes_per_crate: Number(document.getElementById("cm-bpc")?.value) || 0
        };
        try {
          const res = await fetch("/api/packing/containers/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          const json = await res.json();
          if (json.ok) {
            await loadContainerTypes();
            const cmTbody = document.getElementById("container-master-tbody");
            if (cmTbody) {
              cmTbody.innerHTML = renderContainerMasterRows();
              wireContainerMasterDeleteButtons();
            }
            const bulkSel = document.getElementById("bulk-crate-type");
            if (bulkSel) {
              bulkSel.innerHTML = getCrateContainers().map((t) => `<option value="${esc(t.name)}">${esc(t.name)} (${Number(t.tare_weight_kg).toFixed(1)} kg)</option>`).join("");
            }
            document.getElementById("cm-name").value = "";
            refreshAllTables();
          } else {
            alert(json.message || "Could not save container type.");
          }
        } catch (err) {
          alert("Save error: " + err.message);
        }
      });
    }

    // Load from DC / Sales Invoice picker
    const btnFetchDocs = document.getElementById("btn-load-source-docs");
    const selSourceDoc = document.getElementById("pkg-source-doc-select");
    if (btnFetchDocs && selSourceDoc) {
      btnFetchDocs.addEventListener("click", async () => {
        btnFetchDocs.disabled = true;
        btnFetchDocs.textContent = "Loading...";
        try {
          const res = await fetch("/api/packing/source-docs?limit=30");
          const json = await res.json();
          if (json.ok && Array.isArray(json.data)) {
            sourceDocsCache = json.data;
            selSourceDoc.innerHTML = `<option value="">-- Select DC / Invoice (${json.data.length} found) --</option>` +
              json.data.map((d, i) => `<option value="${i}">${esc(d.doc_type)} ${esc(d.doc_no)} | ${esc(d.customer_name)} | ${esc(d.part_code)} (${d.qty} pcs)</option>`).join("");
          }
        } catch (err) {
          console.error("Source docs fetch failed:", err);
        } finally {
          btnFetchDocs.disabled = false;
          btnFetchDocs.textContent = "Fetch DCs";
        }
      });

      selSourceDoc.addEventListener("change", () => {
        const idx = selSourceDoc.value;
        if (idx === "" || !sourceDocsCache[Number(idx)]) return;
        const doc = sourceDocsCache[Number(idx)];
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v != null && v !== "") el.value = v; };
        setVal("pkg-ref-doc-type", doc.doc_type === "INVOICE" ? "INVOICE" : "DC");
        setVal("pkg-ref-doc-no", doc.doc_no);
        setVal("pkg-customer-name", doc.customer_name);
        setVal("pkg-part-code", doc.part_code);
        setVal("pkg-part-name", doc.part_name);
        if (Number(doc.qty) > 0) {
          targetDispatchQty = Number(doc.qty);
          setVal("pkg-target-dispatch-qty", targetDispatchQty);
        }
        if (Number(doc.apw_grams) > 0) {
          apw = Number(doc.apw_grams);
          const badge = document.getElementById("badge-apw");
          if (badge) badge.textContent = `${apw.toFixed(3)} g`;
        }
        refreshAllTables();
      });
    }

    const inpTargetDispatch = document.getElementById("pkg-target-dispatch-qty");
    if (inpTargetDispatch) {
      inpTargetDispatch.addEventListener("input", () => {
        targetDispatchQty = Number(inpTargetDispatch.value) || 0;
        refreshAllTables();
      });
    }

    // Add Crate Button
    const btnAddCrate = document.getElementById("btn-add-crate");
    if (btnAddCrate) {
      btnAddCrate.addEventListener("click", () => {
        const nextCrNo = crates.length + 1;
        const selType = document.getElementById("bulk-crate-type")?.value || defaultCrate.name;
        const meta = findContainerByName(selType) || defaultCrate;
        crates.push({
          crate_no: nextCrNo,
          crate_barcode: `CRT-${consignment.packing_no}-C${String(nextCrNo).padStart(2, "0")}`,
          crate_type: meta.name,
          tare_weight_kg: Number(meta.tare_weight_kg) || 18,
          length_cm: Number(meta.length_cm) || 100,
          width_cm: Number(meta.width_cm) || 80,
          height_cm: Number(meta.height_cm) || 75,
          cbm: calcCbm(meta.length_cm, meta.width_cm, meta.height_cm),
          total_boxes: 0,
          net_weight_kg: 0,
          gross_weight_kg: Number(meta.tare_weight_kg) || 18
        });
        refreshAllTables();
      });
    }

    // Quick Bulk Builder: Generate N boxes & auto-pack into Crates (M boxes/crate)
    const btnBulkGen = document.getElementById("btn-bulk-generate");
    if (btnBulkGen) {
      btnBulkGen.addEventListener("click", () => {
        const boxCount = Math.max(1, Math.min(200, Number(document.getElementById("bulk-box-count")?.value) || 8));
        const perCrate = Math.max(1, Math.min(100, Number(document.getElementById("bulk-boxes-per-crate")?.value) || 8));
        const crateTypeName = document.getElementById("bulk-crate-type")?.value || defaultCrate.name;
        const crateMeta = findContainerByName(crateTypeName) || defaultCrate;

        const templateBox = cartons[0] || {
          box_type: defaultBox.name,
          tare_weight_kg: Number(defaultBox.tare_weight_kg) || 0.55,
          gross_weight_kg: 0,
          inner_pack_count: 0,
          pcs_per_inner_pack: 0,
          length_cm: Number(defaultBox.length_cm) || 35,
          width_cm: Number(defaultBox.width_cm) || 25,
          height_cm: Number(defaultBox.height_cm) || 20
        };

        // If the only existing carton is an untouched empty starter row, replace it cleanly
        const replaceEmptyStarter = cartons.length === 1 && Number(cartons[0].gross_weight_kg || 0) === 0 && crates.length === 0;
        if (replaceEmptyStarter) {
          cartons = [];
        }

        const neededCrates = Math.ceil(boxCount / perCrate);
        const startCrateNo = crates.length + 1;
        for (let k = 0; k < neededCrates; k++) {
          const crNo = startCrateNo + k;
          crates.push({
            crate_no: crNo,
            crate_barcode: `CRT-${consignment.packing_no}-C${String(crNo).padStart(2, "0")}`,
            crate_type: crateMeta.name,
            tare_weight_kg: Number(crateMeta.tare_weight_kg) || 18,
            length_cm: Number(crateMeta.length_cm) || 100,
            width_cm: Number(crateMeta.width_cm) || 80,
            height_cm: Number(crateMeta.height_cm) || 75,
            cbm: calcCbm(crateMeta.length_cm, crateMeta.width_cm, crateMeta.height_cm),
            total_boxes: 0,
            net_weight_kg: 0,
            gross_weight_kg: Number(crateMeta.tare_weight_kg) || 18
          });
        }

        for (let i = 0; i < boxCount; i++) {
          const nextNo = cartons.length + 1;
          const assignedCrateNo = startCrateNo + Math.floor(i / perCrate);
          cartons.push({
            carton_no: nextNo,
            crate_no: assignedCrateNo,
            carton_barcode: `CTN-${consignment.packing_no}-B${String(nextNo).padStart(2, "0")}`,
            box_type: templateBox.box_type || defaultBox.name,
            tare_weight_kg: Number(templateBox.tare_weight_kg) || 0,
            gross_weight_kg: Number(templateBox.gross_weight_kg) || 0,
            net_weight_kg: 0,
            calculated_qty: 0,
            verified_qty: 0,
            inner_pack_count: Number(templateBox.inner_pack_count) || 0,
            pcs_per_inner_pack: Number(templateBox.pcs_per_inner_pack) || 0,
            length_cm: Number(templateBox.length_cm) || 0,
            width_cm: Number(templateBox.width_cm) || 0,
            height_cm: Number(templateBox.height_cm) || 0,
            carton_status: "OK",
            notes: ""
          });
        }
        refreshAllTables();
      });
    }

    // Scale calculation recalculator
    const samplePcsInput = document.getElementById("scale-sample-pcs");
    const sampleWtInput = document.getElementById("scale-sample-wt");
    const apwBadge = document.getElementById("badge-apw");
    const targetBoxQtyInput = document.getElementById("scale-target-box-qty");

    function updateAPW() {
      const pcs = Number(samplePcsInput?.value) || 0;
      const wt = Number(sampleWtInput?.value) || 0;
      if (pcs > 0 && wt > 0) {
        apw = Number((wt / pcs).toFixed(3));
        if (apwBadge) apwBadge.textContent = `${apw.toFixed(3)} g`;
        recalcAllCartons();
      }
    }

    if (samplePcsInput) samplePcsInput.addEventListener("input", updateAPW);
    if (sampleWtInput) sampleWtInput.addEventListener("input", updateAPW);
    if (targetBoxQtyInput) {
      targetBoxQtyInput.addEventListener("input", () => {
        targetBoxQty = Number(targetBoxQtyInput.value) || 0;
        recalcAllCartons();
      });
    }

    document.querySelectorAll(".btn-sample-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (samplePcsInput) {
          samplePcsInput.value = btn.dataset.pcs;
          updateAPW();
        }
      });
    });

    // Lookup APW from Item Master
    const btnLookupApw = document.getElementById("btn-lookup-part-apw");
    if (btnLookupApw) {
      btnLookupApw.addEventListener("click", async () => {
        const partCode = document.getElementById("pkg-part-code")?.value.trim();
        if (!partCode) {
          alert("Please enter a Part Code first.");
          return;
        }
        try {
          const res = await fetch(`/api/packing/item-apw?code=${encodeURIComponent(partCode)}`);
          const json = await res.json();
          if (json.ok && json.data) {
            const masterApw = Number(json.data.apwGrams);
            if (masterApw > 0) {
              apw = masterApw;
              if (samplePcsInput && sampleWtInput) {
                const pcs = Number(samplePcsInput.value) || 20;
                sampleWtInput.value = (masterApw * pcs).toFixed(3);
              }
              if (apwBadge) apwBadge.textContent = `${apw.toFixed(3)} g`;
              if (json.data.partName && document.getElementById("pkg-part-name")) {
                document.getElementById("pkg-part-name").value = json.data.partName;
              }
              recalcAllCartons();
            }
          }
        } catch (err) {
          console.error("Lookup APW failed:", err);
        }
      });
    }

    // Add Carton Button
    const btnAddCarton = document.getElementById("btn-add-carton");
    if (btnAddCarton) {
      btnAddCarton.addEventListener("click", () => {
        const nextNo = cartons.length + 1;
        const lastCrateNo = crates.length > 0 ? crates[crates.length - 1].crate_no : null;
        cartons.push({
          carton_no: nextNo,
          crate_no: lastCrateNo,
          carton_barcode: `CTN-${consignment.packing_no}-B${String(nextNo).padStart(2, "0")}`,
          box_type: defaultBox.name,
          tare_weight_kg: Number(defaultBox.tare_weight_kg) || 0,
          gross_weight_kg: 0,
          net_weight_kg: 0,
          calculated_qty: 0,
          verified_qty: 0,
          inner_pack_count: 0,
          pcs_per_inner_pack: 0,
          length_cm: Number(defaultBox.length_cm) || 0,
          width_cm: Number(defaultBox.width_cm) || 0,
          height_cm: Number(defaultBox.height_cm) || 0,
          cbm: calcCbm(defaultBox.length_cm, defaultBox.width_cm, defaultBox.height_cm),
          carton_status: "OK",
          notes: ""
        });
        refreshAllTables();
      });
    }

    function refreshAllTables() {
      const { html: cartonHtml, totals: newTotals } = renderCartonRows();
      const crateTbody = document.getElementById("crate-table-body");
      if (crateTbody) {
        crateTbody.innerHTML = renderCrateRows();
      }
      const tbody = document.getElementById("carton-table-body");
      if (tbody) {
        tbody.innerHTML = cartonHtml;
      }

      const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      setTxt("tot-tare-cell", newTotals.tare.toFixed(3));
      setTxt("tot-gross-cell", newTotals.gross.toFixed(3));
      setTxt("tot-net-cell", newTotals.net.toFixed(3));
      setTxt("tot-qty-cell", String(newTotals.qty));
      setTxt("tot-box-count-cell", `${newTotals.cartons} Box${newTotals.cartons === 1 ? "" : "es"}`);
      setTxt("tot-crates-kpi", `${newTotals.crates} Crate${newTotals.crates === 1 ? "" : "s"} (${newTotals.crateTareTotal.toFixed(2)} kg tare)`);
      setTxt("tot-net-kpi", `${newTotals.net.toFixed(3)} kg`);
      setTxt("tot-dispatch-gross-kpi", `${newTotals.dispatchGross.toFixed(3)} kg`);
      const cbmEl = document.getElementById("tot-cbm-kpi");
      if (cbmEl) cbmEl.innerHTML = `${newTotals.totalCbm.toFixed(4)} m&sup3;`;
      const progEl = document.getElementById("pkg-target-progress");
      if (progEl) progEl.innerHTML = renderTargetProgressHtml(newTotals.qty);

      attachCrateTableEvents();
      attachCartonTableEvents();
    }

    function refreshCartonTable() {
      refreshAllTables();
    }

    function recalcAllCartons() {
      refreshAllTables();
    }

    function attachCrateTableEvents() {
      const crateTbody = document.getElementById("crate-table-body");
      if (!crateTbody) return;
      crateTbody.querySelectorAll("tr[data-crate-index]").forEach((row) => {
        const idx = Number(row.dataset.crateIndex);
        const cr = crates[idx];
        if (!cr) return;

        const inpBc = row.querySelector(".crt-barcode");
        const selType = row.querySelector(".crt-type");
        const inpL = row.querySelector(".crt-l");
        const inpW = row.querySelector(".crt-w");
        const inpH = row.querySelector(".crt-h");
        const inpTare = row.querySelector(".crt-tare");
        const btnDel = row.querySelector(".btn-remove-crate");

        if (inpBc) inpBc.addEventListener("change", () => { cr.crate_barcode = inpBc.value.trim(); });
        if (selType) {
          selType.addEventListener("change", () => {
            cr.crate_type = selType.value;
            const meta = findContainerByName(selType.value);
            if (meta) {
              cr.tare_weight_kg = Number(meta.tare_weight_kg) || 0;
              cr.length_cm = Number(meta.length_cm) || 0;
              cr.width_cm = Number(meta.width_cm) || 0;
              cr.height_cm = Number(meta.height_cm) || 0;
            }
            refreshAllTables();
          });
        }
        if (inpL) inpL.addEventListener("change", () => { cr.length_cm = Number(inpL.value) || 0; refreshAllTables(); });
        if (inpW) inpW.addEventListener("change", () => { cr.width_cm = Number(inpW.value) || 0; refreshAllTables(); });
        if (inpH) inpH.addEventListener("change", () => { cr.height_cm = Number(inpH.value) || 0; refreshAllTables(); });
        if (inpTare) inpTare.addEventListener("change", () => { cr.tare_weight_kg = Number(inpTare.value) || 0; refreshAllTables(); });
        if (btnDel) {
          btnDel.addEventListener("click", () => {
            const removedNo = cr.crate_no;
            crates.splice(idx, 1);
            cartons.forEach((c) => {
              if (Number(c.crate_no) === removedNo) c.crate_no = null;
              else if (Number(c.crate_no) > removedNo) c.crate_no = Number(c.crate_no) - 1;
            });
            refreshAllTables();
          });
        }
      });
    }

    function attachCartonTableEvents() {
      const tbody = document.getElementById("carton-table-body");
      if (!tbody) return;

      tbody.querySelectorAll("tr").forEach((row) => {
        const idx = Number(row.dataset.index);
        const c = cartons[idx];
        if (!c) return;

        const selCrate = row.querySelector(".ctn-crate");
        const inpTare = row.querySelector(".ctn-tare");
        const inpGross = row.querySelector(".ctn-gross");
        const inpVerified = row.querySelector(".ctn-verified");
        const inpBarcode = row.querySelector(".ctn-barcode");
        const selType = row.querySelector(".ctn-type");
        const inpBags = row.querySelector(".ctn-inner-bags");
        const inpPcsPerBag = row.querySelector(".ctn-inner-pcs");
        const btnSync = row.querySelector(".btn-sync-pcs");
        const btnRemove = row.querySelector(".btn-remove-carton");
        const btnPrintLabel = row.querySelector(".btn-print-carton-label");

        if (selCrate) {
          selCrate.addEventListener("change", () => {
            c.crate_no = selCrate.value ? Number(selCrate.value) : null;
            refreshAllTables();
          });
        }
        if (inpTare) {
          inpTare.addEventListener("change", () => {
            c.tare_weight_kg = Number(inpTare.value) || 0;
            refreshAllTables();
          });
        }
        if (inpGross) {
          inpGross.addEventListener("change", () => {
            c.gross_weight_kg = Number(inpGross.value) || 0;
            refreshAllTables();
          });
        }
        if (inpVerified) {
          inpVerified.addEventListener("change", () => {
            c.verified_qty = Number(inpVerified.value) || 0;
            refreshAllTables();
          });
        }
        if (inpBarcode) {
          inpBarcode.addEventListener("change", () => {
            c.carton_barcode = inpBarcode.value.trim();
          });
        }
        if (selType) {
          selType.addEventListener("change", () => {
            c.box_type = selType.value;
            const meta = findContainerByName(selType.value);
            if (meta) {
              c.tare_weight_kg = Number(meta.tare_weight_kg) || 0;
              c.length_cm = Number(meta.length_cm) || 0;
              c.width_cm = Number(meta.width_cm) || 0;
              c.height_cm = Number(meta.height_cm) || 0;
            }
            refreshAllTables();
          });
        }
        if (inpBags) {
          inpBags.addEventListener("change", () => {
            c.inner_pack_count = Number(inpBags.value) || 0;
            if (c.inner_pack_count > 0 && Number(c.pcs_per_inner_pack) > 0 && (!c.verified_qty || c.verified_qty === 0)) {
              c.verified_qty = c.inner_pack_count * Number(c.pcs_per_inner_pack);
              refreshAllTables();
            }
          });
        }
        if (inpPcsPerBag) {
          inpPcsPerBag.addEventListener("change", () => {
            c.pcs_per_inner_pack = Number(inpPcsPerBag.value) || 0;
            if (Number(c.inner_pack_count) > 0 && c.pcs_per_inner_pack > 0 && (!c.verified_qty || c.verified_qty === 0)) {
              c.verified_qty = Number(c.inner_pack_count) * c.pcs_per_inner_pack;
              refreshAllTables();
            }
          });
        }
        if (btnSync) {
          btnSync.addEventListener("click", () => {
            c.verified_qty = c.calculated_qty;
            if (inpVerified) inpVerified.value = c.calculated_qty;
            refreshAllTables();
          });
        }
        if (btnRemove) {
          btnRemove.addEventListener("click", () => {
            if (cartons.length <= 1) {
              alert("A consignment must have at least one carton.");
              return;
            }
            cartons.splice(idx, 1);
            refreshAllTables();
          });
        }
        if (btnPrintLabel) {
          btnPrintLabel.addEventListener("click", () => {
            if (!isSaved) {
              alert("Please save the consignment first before printing individual labels.");
              return;
            }
            const url = `/api/print?type=carton_label&id=${consignment.packing_id}&box=${c.carton_no}`;
            if (typeof window.openServerPrintPreview === "function") {
              window.openServerPrintPreview(url, { title: `Carton Label #${c.carton_no}`, size: "thermal", orientation: "portrait" });
            } else {
              window.open(url, "_blank");
            }
          });
        }
      });
    }

    // Connect USB Scale Platform
    const btnScaleRead = document.getElementById("btn-scale-read");
    if (btnScaleRead) {
      btnScaleRead.addEventListener("click", async () => {
        if (!navigator.serial) {
          const manualWeight = prompt("Web Serial API is not supported in this browser or environment.\nEnter live weight in KG manually (e.g. 15.050):", "15.050");
          if (manualWeight && !isNaN(Number(manualWeight))) {
            const val = Number(manualWeight);
            if (cartons.length > 0) {
              cartons[cartons.length - 1].gross_weight_kg = val;
              refreshCartonTable();
            }
          }
          return;
        }

        try {
          if (!serialPort) {
            serialPort = await navigator.serial.requestPort();
            await serialPort.open({ baudRate: 9600 });
            const indicator = document.getElementById("serial-status-indicator");
            if (indicator) {
              indicator.innerHTML = '<span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #10b981;"></span><span style="color: #10b981; font-weight: bold;">Scale Connected (COM)</span>';
            }
          }
          readSerialScaleStream(cartons, refreshCartonTable);
        } catch (err) {
          console.error("Serial scale connect error:", err);
          alert("Scale Connection: " + err.message);
        }
      });
    }

    // Save Action Handler
    async function doSave() {
      const payload = {
        packing_id: consignment.packing_id || 0,
        packing_no: consignment.packing_no,
        packing_date: document.getElementById("pkg-date")?.value || window.erpToday(),
        status: document.getElementById("pkg-status")?.value || "PACKED",
        customer_name: document.getElementById("pkg-customer-name")?.value.trim() || "",
        ref_doc_type: document.getElementById("pkg-ref-doc-type")?.value || "DC",
        ref_doc_no: document.getElementById("pkg-ref-doc-no")?.value.trim() || "",
        part_code: document.getElementById("pkg-part-code")?.value.trim() || "",
        part_name: document.getElementById("pkg-part-name")?.value.trim() || "",
        heat_no: document.getElementById("pkg-heat-no")?.value.trim() || "",
        batch_no: document.getElementById("pkg-batch-no")?.value.trim() || "",
        apw_grams: apw || null,
        sample_pieces: Number(document.getElementById("scale-sample-pcs")?.value) || 20,
        sample_weight_grams: Number(document.getElementById("scale-sample-wt")?.value) || null,
        target_box_qty: targetBoxQty || null,
        packer_name: document.getElementById("pkg-packer")?.value.trim() || "",
        remarks: document.getElementById("pkg-remarks")?.value.trim() || "",
        shipping_marks: document.getElementById("pkg-shipping-marks")?.value.trim() || "",
        fumigation_cert: document.getElementById("pkg-fumigation-cert")?.value.trim() || "",
        target_dispatch_qty: Number(document.getElementById("pkg-target-dispatch-qty")?.value) || null,
        crates: crates,
        cartons: cartons
      };

      if (!payload.part_code) {
        alert("Part Code is required.");
        return;
      }
      if (!(payload.apw_grams > 0)) {
        alert("Enter the piece weight (APW): weigh a sample, or fetch it from the item master.");
        return;
      }
      if (!cartons.some((c) => Number(c.gross_weight_kg) > 0)) {
        alert("Weigh at least one carton: enter its gross weight.");
        return;
      }

      const saveBtns = [
        document.getElementById("btn-save-consignment"),
        document.getElementById("btn-save-consignment-bottom")
      ].filter(Boolean);

      saveBtns.forEach((b) => {
        b.disabled = true;
        b.textContent = "Saving...";
      });

      try {
        const res = await fetch("/api/packing/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (!json.ok) {
          alert("Failed to save: " + (json.message || "Unknown error"));
          return;
        }

        alert("Consignment saved successfully!");
        await loadConsignments();
        if (json.data && json.data.packing_id) {
          selectConsignment(json.data.packing_id);
        }
      } catch (err) {
        console.error("Save consignment error:", err);
        alert("Error saving consignment: " + err.message);
      } finally {
        saveBtns.forEach((b) => {
          b.disabled = false;
          b.textContent = "Save Consignment";
        });
      }
    }

    const btnSaveTop = document.getElementById("btn-save-consignment");
    const btnSaveBottom = document.getElementById("btn-save-consignment-bottom");
    if (btnSaveTop) btnSaveTop.addEventListener("click", doSave);
    if (btnSaveBottom) btnSaveBottom.addEventListener("click", doSave);

    // Delete Action Handler
    const btnDelete = document.getElementById("btn-delete-consignment");
    if (btnDelete) {
      btnDelete.addEventListener("click", async () => {
        if (!confirm(`Are you sure you want to delete consignment ${consignment.packing_no}? This will also remove its box records.`)) {
          return;
        }
        btnDelete.disabled = true;
        try {
          const res = await fetch("/api/packing/delete", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ packing_id: consignment.packing_id })
          });
          const json = await res.json();
          if (json.ok) {
            alert("Consignment deleted.");
            activeConsignmentId = null;
            await loadConsignments();
            renderEmptyDetail();
          } else {
            alert("Delete failed: " + (json.message || "Unknown error"));
          }
        } catch (err) {
          alert("Delete error: " + err.message);
        }
      });
    }

    // Print Handlers
    function printMasterList() {
      if (!isSaved) return;
      const url = `/api/print?type=packing_list&id=${consignment.packing_id}`;
      if (typeof window.openServerPrintPreview === "function") {
        window.openServerPrintPreview(url, { title: "Master Packing List", size: "a4", orientation: "portrait" });
      } else {
        window.open(url, "_blank");
      }
    }

    function printAllLabels() {
      if (!isSaved) return;
      if (cartons.length === 1 && typeof window.openServerPrintPreview === "function") {
        const url = `/api/print?type=carton_label&id=${consignment.packing_id}&box=${cartons[0].carton_no}`;
        window.openServerPrintPreview(url, { title: `Carton Label #${cartons[0].carton_no}`, size: "thermal", orientation: "portrait" });
        return;
      }
      cartons.forEach((c) => {
        window.open(`/api/print?type=carton_label&id=${consignment.packing_id}&box=${c.carton_no}`, "_blank");
      });
    }

    const btnPrintTop = document.getElementById("btn-print-master-list");
    const btnPrintBottom = document.getElementById("btn-print-master-list-bottom");
    if (btnPrintTop) btnPrintTop.addEventListener("click", printMasterList);
    if (btnPrintBottom) btnPrintBottom.addEventListener("click", printMasterList);

    const btnPrintAllTop = document.getElementById("btn-print-all-labels");
    const btnPrintAllBottom = document.getElementById("btn-print-all-labels-bottom");
    if (btnPrintAllTop) btnPrintAllTop.addEventListener("click", printAllLabels);
    if (btnPrintAllBottom) btnPrintAllBottom.addEventListener("click", printAllLabels);
  }

  function renderEmptyDetail() {
    if (!detailContainer) return;
    detailContainer.innerHTML = `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #64748b; text-align: center;">
        <span style="font-size: 36px; margin-bottom: 8px;"></span>
        <p style="font-size: 14px; font-weight: bold;">Select a Consignment or Weigh New Cartons</p>
        <p style="font-size: 12px; color: #94a3b8;">Calibrate Piece-Count Scales, tare cartons, and issue OEM Barcode Labels &amp; Master Packing Lists.</p>
      </div>`;
  }

  // Web Serial Scale Stream Reader
  async function readSerialScaleStream(cartons, refreshCb) {
    if (!serialPort || isReadingSerial) return;
    isReadingSerial = true;
    try {
      const textDecoder = new TextDecoderStream();
      const readableStreamClosed = serialPort.readable.pipeTo(textDecoder.writable);
      serialReader = textDecoder.readable.getReader();

      let lineBuffer = "";
      while (true) {
        const { value, done } = await serialReader.read();
        if (done) break;
        lineBuffer += value;
        const lines = lineBuffer.split(/[\r\n]+/);
        lineBuffer = lines.pop();

        for (const line of lines) {
          const match = line.match(/([0-9]+\.[0-9]+)/);
          if (match) {
            const wtKg = parseFloat(match[1]);
            if (!isNaN(wtKg) && wtKg > 0 && cartons.length > 0) {
              cartons[cartons.length - 1].gross_weight_kg = wtKg;
              refreshCb();
            }
          }
        }
      }
    } catch (err) {
      console.warn("Serial scale read loop ended:", err);
    } finally {
      isReadingSerial = false;
    }
  }

  function stopSerialReader() {
    try {
      if (serialReader) {
        serialReader.cancel();
        serialReader = null;
      }
      if (serialPort) {
        serialPort.close();
        serialPort = null;
      }
    } catch (e) {
      // Ignore cleanup error
    }
  }

  // Search input listeners
  if (inputSearch) {
    inputSearch.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        loadConsignments(inputSearch.value);
      }
    });
  }
  if (btnSearch) {
    btnSearch.addEventListener("click", () => {
      loadConsignments(inputSearch ? inputSearch.value : "");
    });
  }

  // Filter tabs
  filterTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      filterTabs.forEach((t) => {
        t.classList.remove("active");
        t.style.background = "#fff";
      });
      tab.classList.add("active");
      tab.style.background = "#e2e8f0";
      currentStatus = tab.dataset.status;
      renderConsignmentList();
    });
  });

  // + New Consignment button
  if (btnNewConsignment) {
    btnNewConsignment.addEventListener("click", () => {
      initNewConsignment();
    });
  }

  // Top Connect USB Scale button
  if (btnSerial) {
    btnSerial.addEventListener("click", () => {
      const readBtn = document.getElementById("btn-scale-read");
      if (readBtn) readBtn.click();
    });
  }
})();
