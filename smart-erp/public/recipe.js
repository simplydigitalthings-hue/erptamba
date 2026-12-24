/**
 * SMART ERP - CNC & Traub Machine Setup & Tooling Recipe Card
 * Repeat Order Tooling & Machine Setup Master
 */

(function () {
  'use strict';

  let currentRecipes = [];
  let selectedRecipe = null;
  let recipePresets = [];
  let availableItems = [];
  let availableMachines = [];
  let availableStaff = [];
  let availableGauges = [];
  let recipeHistory = {};
  let activeFilterCategory = 'ALL';

  const STANDARD_CATALOG = {
    controllers: [
      'Fanuc 0i-TF', 'Fanuc 0i-TD', 'Siemens 828D', 'Mitsubishi M80',
      'Mechanical Cam (Traub)', 'PLC Control', 'Syntec'
    ],
    collets: [
      'Hex 19mm (Collet 173E)', 'Hex 22mm (Collet 173E)', 'Hex 24mm (Traub A-25)',
      'Round 12mm (Collet 173E)', 'Round 16mm (Collet 173E)', 'Round 20mm (Collet 185E)',
      '3-Jaw Hydraulic Chuck 6"', 'Split Gripper Jaw (Pneumatic)'
    ],
    barSizes: [
      '10mm Round', '12mm Hex', '14mm Hex', '16mm Round', '19mm Hex',
      '22mm Hex', '24mm Hex', '25mm Round', '32mm Round'
    ],
    stoppers: ['20.0', '25.0', '32.0', '38.5', '45.0', '50.0', '65.0'],
    cycleTimes: ['6.0', '9.5', '12.0', '14.5', '18.0', '24.0', '30.0'],
    setupTimes: ['15', '30', '45', '60', '90'],
    rpms: ['1200', '1800', '2400', '2800', '3200', '4000', '4500'],
    feeds: ['0.04', '0.06', '0.08', '0.10', '0.12', '0.15'],
    partingWidths: ['1.5', '1.8', '2.0', '2.5', '3.0'],
    cams: ['Turning Cam 38mm / 120°, Parting Cam 16mm / 90°', 'Turning Cam 30mm / 100°'],
    gears: ['Spindle 32T / Cycle 48T', 'Spindle 28T / Cycle 52T'],
    stations: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'Slide 1 (Front)', 'Slide 2 (Vertical)', 'Slide 3 (Rear)'],
    operations: [
      'Facing & OD Roughing', 'OD Profiling & 45° Chamfer', 'Center & Core Drilling',
      'ID Boring & Step Seat Finish', 'External Threading', 'Internal Threading',
      'Grooving / Undercut', 'Cut-off / Parting'
    ],
    holders: [
      'PCLNR 2020K12', 'SVJCR 2020K16', 'ER32-MT3 Collet Chuck', 'S16R-SCLCR09',
      'SER 2020K16', 'Q-Cut 2020 Blade', 'Dovetail Form Tool Holder', 'Diehead Chaser Head'
    ],
    inserts: [
      'CNMG 120404-SM', 'VCMT 160404-NN', 'DCMT 11T304-SM', 'CCMT 09T304-SM',
      '16ER 1.5 ISO', '16IR 1.5 ISO', 'Solid Carbide Drill', '2.0mm Neutral Parting Insert'
    ],
    grades: [
      'Uncoated Polished Carbide (Brass)', 'PCD Diamond / K10 Polished',
      'Polished Carbide K10', 'K20 Uncoated Carbide', 'TiAlN Coated Micrograin',
      'Micrograin Carbide', 'HSS-Co M42 Ground'
    ]
  };

  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  function mergeUnique(...lists) {
    const out = [];
    const seen = new Set();
    lists.forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((val) => {
        const s = String(val || '').trim();
        if (!s) return;
        const key = s.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(s);
        }
      });
    });
    return out;
  }

  function renderDatalist(id, values) {
    return `<datalist id="${id}">${values.map((v) => `<option value="${escapeHtml(v)}">`).join('')}</datalist>`;
  }

  async function fetchPresets() {
    if (recipePresets.length > 0) return recipePresets;
    try {
      const res = await fetch('/api/recipe/presets');
      const json = await res.json();
      if (json.ok && Array.isArray(json.presets)) {
        recipePresets = json.presets;
      }
    } catch (err) {
      console.error('Failed to load recipe presets:', err);
    }
    return recipePresets;
  }

  async function fetchItemsAndMachines(force = false) {
    if (!force && (availableItems.length > 0 || availableMachines.length > 0)) return;
    try {
      const res = await fetch('/api/recipe/items');
      const json = await res.json();
      if (json.ok) {
        availableItems = json.items || [];
        availableMachines = json.machines || [];
        availableStaff = json.staff || [];
        availableGauges = json.gauges || [];
        recipeHistory = json.history || {};
      }
    } catch (err) {
      console.error('Failed to load items/machines:', err);
    }
  }

  window.openRecipeHub = async function (recipeIdToSelect) {
    const hub = getEl('recipe-hub');
    if (!hub) return;
    hub.hidden = false;
    hub.style.display = 'flex';

    await fetchPresets();
    await fetchItemsAndMachines(true);
    await loadRecipeList(recipeIdToSelect);
  };

  window.closeRecipeHub = function () {
    const hub = getEl('recipe-hub');
    if (hub) {
      hub.hidden = true;
      hub.style.display = 'none';
    }
  };

  async function loadRecipeList(selectRecipeId) {
    const listContainer = getEl('recipe-list-container');
    const badge = getEl('recipe-count-badge');
    const q = (getEl('recipe-search-input') ? getEl('recipe-search-input').value : '').trim();

    if (listContainer) {
      listContainer.innerHTML = '<div style="padding: 20px; text-align: center; color: #64748b; font-size: 12px;">Loading recipes...</div>';
    }

    try {
      const url = `/api/recipe/list?q=${encodeURIComponent(q)}&category=${encodeURIComponent(activeFilterCategory)}`;
      const res = await fetch(url);
      const json = await res.json();

      if (!json.ok) {
        if (listContainer) listContainer.innerHTML = `<div style="padding: 16px; color: #dc2626; font-size: 12px;">Failed to load: ${escapeHtml(json.message)}</div>`;
        return;
      }

      currentRecipes = json.data || [];
      if (badge) badge.textContent = `${currentRecipes.length} recipes`;

      if (currentRecipes.length === 0) {
        if (listContainer) {
          listContainer.innerHTML = `
            <div style="padding: 30px 16px; text-align: center; color: #94a3b8; font-size: 12px;">
              No setup recipes found.<br>Click <strong>+ New Recipe</strong> above to create one.
            </div>
          `;
        }
        if (!selectRecipeId) createNewRecipe();
        return;
      }

      renderRecipeList(currentRecipes, selectRecipeId);

      const target = selectRecipeId
        ? currentRecipes.find(r => r.recipe_id === Number(selectRecipeId))
        : currentRecipes[0];

      if (target) {
        selectRecipe(target.recipe_id);
      }
    } catch (err) {
      console.error('Failed to load recipe list:', err);
      if (listContainer) {
        listContainer.innerHTML = `<div style="padding: 16px; color: #dc2626; font-size: 12px;">Network error: ${escapeHtml(err.message)}</div>`;
      }
    }
  }

  function renderRecipeList(recipes, selectedId) {
    const container = getEl('recipe-list-container');
    if (!container) return;

    container.innerHTML = recipes.map(r => {
      const isSelected = selectedId && r.recipe_id === Number(selectedId);
      const border = isSelected ? '1.5px solid #0f766e' : '1.5px solid #e2e8f0';
      const bg = isSelected ? '#f0fdfa' : '#ffffff';
      const cat = r.machine_category || 'CNC_TURNING';
      const catColor = cat === 'CNC_TURNING' ? '#0369a1' : (cat === 'TRAUB_AUTOMAT' ? '#b45309' : '#059669');
      const catBg = cat === 'CNC_TURNING' ? '#e0f2fe' : (cat === 'TRAUB_AUTOMAT' ? '#fef3c7' : '#dcfce7');

      return `
        <div class="recipe-card-item" data-id="${r.recipe_id}" style="
          padding: 10px 12px; margin-bottom: 6px; background: ${bg}; border: ${border};
          border-radius: 6px; cursor: pointer; transition: all 0.15s ease;
        ">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
            <div style="font-family: monospace; font-weight: 800; font-size: 13px; color: #0f172a;">${escapeHtml(r.recipe_code)}</div>
            <span style="font-size: 9.5px; font-weight: bold; padding: 1px 6px; border-radius: 3px; background: ${catBg}; color: ${catColor};">
              ${escapeHtml(cat.replace('_', ' '))}
            </span>
          </div>

          <div style="font-weight: bold; font-size: 12px; color: #334155; margin-bottom: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
            ${escapeHtml(r.item_name)}
          </div>

          <div style="display: flex; justify-content: space-between; font-size: 11px; color: #64748b; margin-top: 4px;">
            <span>Collet: <strong style="color: #0f172a;">${escapeHtml(r.collet_spec)}</strong></span>
            <span>Cycle: <strong style="color: #0f766e;">${r.cycle_time_seconds}s</strong></span>
          </div>

          <div style="display: flex; justify-content: space-between; font-size: 10.5px; color: #94a3b8; margin-top: 2px;">
            <span>Machine: ${escapeHtml(r.mach_name)}</span>
            <span>${r.drawing_file_id ? 'Drawing Attached' : (r.metrics ? `${r.metrics.shiftTarget} pcs/shift` : '')}</span>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.recipe-card-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = Number(el.getAttribute('data-id'));
        if (id) selectRecipe(id);
      });
    });
  }

  async function selectRecipe(recipeId) {
    const detailContainer = getEl('recipe-detail-container');
    if (!detailContainer) return;

    detailContainer.innerHTML = '<div style="padding: 30px; text-align: center; color: #64748b; font-size: 13px;">Loading recipe details...</div>';

    try {
      const res = await fetch(`/api/recipe/get?id=${recipeId}`);
      const json = await res.json();
      if (!json.ok || !json.data) {
        detailContainer.innerHTML = `<div style="padding: 20px; color: #dc2626;">Error: ${escapeHtml(json.message || 'Recipe not found')}</div>`;
        return;
      }

      selectedRecipe = json.data;
      renderRecipeDetail(selectedRecipe);

      const container = getEl('recipe-list-container');
      if (container) {
        container.querySelectorAll('.recipe-card-item').forEach(el => {
          const isSelected = Number(el.getAttribute('data-id')) === recipeId;
          el.style.border = isSelected ? '1.5px solid #0f766e' : '1.5px solid #e2e8f0';
          el.style.background = isSelected ? '#f0fdfa' : '#ffffff';
        });
      }
    } catch (err) {
      console.error('Failed to fetch recipe detail:', err);
      detailContainer.innerHTML = `<div style="padding: 20px; color: #dc2626;">Network error: ${escapeHtml(err.message)}</div>`;
    }
  }

  function buildStationRowHtml(st, idx) {
    return `
      <tr class="recipe-station-row" style="border-bottom: 1px solid #cbd5e1; font-size: 11px;">
        <td style="padding: 5px 6px;">
          <input type="text" list="dl-st-station" class="st-station" value="${escapeHtml(st.station || `T0${idx + 1}`)}" style="width: 100%; box-sizing: border-box; padding: 4px; border: 1px solid #cbd5e1; border-radius: 3px; font-family: monospace; font-weight: bold; text-align: center;">
        </td>
        <td style="padding: 5px 6px;">
          <input type="text" list="dl-st-op" class="st-op" value="${escapeHtml(st.operation || '')}" placeholder="Select or type operation..." style="width: 100%; box-sizing: border-box; padding: 4px; border: 1px solid #cbd5e1; border-radius: 3px;">
        </td>
        <td style="padding: 5px 6px;">
          <input type="text" list="dl-st-holder" class="st-holder" value="${escapeHtml(st.holder || '')}" placeholder="e.g. PCLNR 2020K12" style="width: 100%; box-sizing: border-box; padding: 4px; border: 1px solid #cbd5e1; border-radius: 3px; font-family: monospace;">
        </td>
        <td style="padding: 5px 6px;">
          <input type="text" list="dl-st-insert" class="st-insert" value="${escapeHtml(st.insert_spec || '')}" placeholder="e.g. CNMG 120404-SM" style="width: 100%; box-sizing: border-box; padding: 4px; border: 1px solid #cbd5e1; border-radius: 3px; font-family: monospace; font-weight: bold; color: #0369a1;">
        </td>
        <td style="padding: 5px 6px;">
          <input type="text" list="dl-st-grade" class="st-grade" value="${escapeHtml(st.grade || '')}" placeholder="Select carbide grade..." style="width: 100%; box-sizing: border-box; padding: 4px; border: 1px solid #cbd5e1; border-radius: 3px;">
        </td>
        <td style="padding: 5px 6px;">
          <input type="text" class="st-notes" value="${escapeHtml(st.notes || '')}" placeholder="e.g. DOC 1.2mm, CSS 240m/min" style="width: 100%; box-sizing: border-box; padding: 4px; border: 1px solid #cbd5e1; border-radius: 3px;">
        </td>
        <td style="padding: 5px 6px; text-align: center;">
          <button type="button" class="btn-del-station" style="background: transparent; border: none; color: #dc2626; font-size: 14px; cursor: pointer; padding: 2px 4px;" title="Delete Station">✕</button>
        </td>
      </tr>
    `;
  }

  function buildAllDatalistsHtml() {
    const machineOpts = mergeUnique(
      availableMachines.map((m) => (m.mach_model ? `${m.mach_name} (${m.mach_model})` : m.mach_name)),
      ['CNC-01', 'CNC-02', 'TRAUB-A25-01', 'FORGE-PRESS-01']
    );
    const setterOpts = mergeUnique(
      availableStaff.map((s) => (s.desig ? `${s.staff_name} (${s.desig})` : s.staff_name)),
      recipeHistory.setters || []
    );
    const gaugeOpts = mergeUnique(
      availableGauges.map((g) => `Verify ${g.thread_spec || ''} with ${g.gauge_type || 'Gauge'} ${g.gauge_code || ''}`.trim())
    );

    return [
      renderDatalist('dl-recipe-machines', machineOpts),
      renderDatalist('dl-recipe-controllers', mergeUnique(recipeHistory.controllers, STANDARD_CATALOG.controllers)),
      renderDatalist('dl-recipe-collets', mergeUnique(recipeHistory.collets, STANDARD_CATALOG.collets)),
      renderDatalist('dl-recipe-barsizes', mergeUnique(recipeHistory.barSizes, STANDARD_CATALOG.barSizes)),
      renderDatalist('dl-recipe-setters', setterOpts),
      renderDatalist('dl-recipe-gauges', gaugeOpts),
      renderDatalist('dl-recipe-cams', mergeUnique(recipeHistory.cams, STANDARD_CATALOG.cams)),
      renderDatalist('dl-recipe-gears', mergeUnique(recipeHistory.gears, STANDARD_CATALOG.gears)),
      renderDatalist('dl-recipe-stoppers', STANDARD_CATALOG.stoppers),
      renderDatalist('dl-recipe-cycletimes', STANDARD_CATALOG.cycleTimes),
      renderDatalist('dl-recipe-setuptimes', STANDARD_CATALOG.setupTimes),
      renderDatalist('dl-recipe-rpms', STANDARD_CATALOG.rpms),
      renderDatalist('dl-recipe-feeds', STANDARD_CATALOG.feeds),
      renderDatalist('dl-recipe-parting', STANDARD_CATALOG.partingWidths),
      renderDatalist('dl-st-station', STANDARD_CATALOG.stations),
      renderDatalist('dl-st-op', mergeUnique(recipeHistory.operations, STANDARD_CATALOG.operations)),
      renderDatalist('dl-st-holder', mergeUnique(recipeHistory.holders, STANDARD_CATALOG.holders)),
      renderDatalist('dl-st-insert', mergeUnique(recipeHistory.inserts, STANDARD_CATALOG.inserts)),
      renderDatalist('dl-st-grade', mergeUnique(recipeHistory.grades, STANDARD_CATALOG.grades))
    ].join('');
  }

  function renderRecipeDetail(recipe) {
    const container = getEl('recipe-detail-container');
    if (!container) return;

    const isNewDraft = !recipe.recipe_id;
    const ctNum = Number(recipe.cycle_time_seconds) || 0;
    const metrics = recipe.metrics || (ctNum > 0 ? {
      grossPerHour: Math.round(3600 / ctNum),
      shiftTarget: Math.floor((8 * 3600 / ctNum) * 0.90),
      dailyTarget: Math.floor((8 * 3600 / ctNum) * 0.90) * 3
    } : null);

    const stations = Array.isArray(recipe.tooling_layout)
      ? recipe.tooling_layout
      : (typeof recipe.tooling_layout === 'string' ? JSON.parse(recipe.tooling_layout || '[]') : []);

    const presetOptionsHtml = recipePresets.map(p => `
      <option value="${escapeHtml(p.presetId)}">${escapeHtml(p.name)}</option>
    `).join('');

    const itemOptionsHtml = availableItems.map(it => `
      <option value="${escapeHtml(it.item_code)}|${escapeHtml(it.item_name)}|${escapeHtml(it.drg_no || '')}|${it.cycle_time || ''}">
        ${escapeHtml(it.item_code)} - ${escapeHtml(it.item_name)}
      </option>
    `).join('');

    const stationRowsHtml = stations.map((st, idx) => buildStationRowHtml(st, idx)).join('');
    const cat = recipe.machine_category || 'CNC_TURNING';

    const drawingHtml = window.TambaDrawings
      ? window.TambaDrawings.renderDrawingWidgetHtml({
          prefix: 'recipe',
          drawingId: recipe.drawing_file_id,
          fileName: recipe.drawing_file_name,
          mimeType: recipe.drawing_mime_type,
          fileSize: recipe.drawing_file_size
        })
      : '';

    container.innerHTML = `
      ${buildAllDatalistsHtml()}

      <!-- Top Action Bar -->
      <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px 16px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-family: monospace; font-size: 18px; font-weight: 900; color: #0f172a;">${escapeHtml(recipe.recipe_code || 'NEW RECIPE')}</span>
            <span style="padding: 2px 8px; font-size: 11px; font-weight: bold; border-radius: 4px; background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc;">
              ${escapeHtml(cat.replace('_', ' '))}
            </span>
            ${isNewDraft ? '<span style="background: #fef08a; color: #854d0e; padding: 2px 6px; font-size: 10.5px; font-weight: bold; border-radius: 3px;">NEW DRAFT</span>' : ''}
          </div>
          <div style="font-size: 12px; color: #64748b; margin-top: 2px;">
            ${escapeHtml(recipe.item_name || 'Select Item from Master')} &bull; ${escapeHtml(recipe.item_code || '-')} ${recipe.drg_no ? `&bull; Drg: ${escapeHtml(recipe.drg_no)}` : ''}
          </div>
        </div>

        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          ${!isNewDraft ? `
            <button type="button" id="recipe-btn-print-sheet" class="invmfg-btn" style="background: #0f766e; color: #fff; font-weight: bold; padding: 6px 12px; font-size: 11px; cursor: pointer; border-radius: 4px;">Print Setup Sheet (A4)</button>
          ` : ''}
          <button type="button" id="recipe-btn-save-record" class="invmfg-btn" style="background: #059669; color: #fff; font-weight: bold; padding: 6px 14px; font-size: 11.5px; cursor: pointer; border-radius: 4px;">Save Recipe</button>
          ${!isNewDraft ? `
            <button type="button" id="recipe-btn-delete-record" class="invmfg-btn" style="background: #fee2e2; color: #dc2626; font-weight: bold; padding: 6px 10px; font-size: 11px; cursor: pointer; border-radius: 4px; border: 1px solid #fca5a5;">Delete</button>
          ` : ''}
        </div>
      </div>

      <!-- Live Capacity Benchmark Card -->
      <div style="background: var(--pc-emerald-tint, rgba(16,185,129,0.14)); border: 1.5px solid var(--pc-emerald-border, rgba(16,185,129,0.38)); border-radius: 8px; padding: 12px 16px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div>
          <div style="font-weight: 800; font-size: 13px; color: var(--pc-emerald-ink, #34d399);">PRODUCTION BENCHMARK &amp; SHIFT CAPACITY</div>
          <div style="font-size: 11px; color: var(--pc-ink-2, #b1bac4);">Calculated at 90% OEE &bull; Enter Cycle Time below to compute targets</div>
        </div>

        <div style="display: flex; gap: 16px; align-items: center; font-family: monospace;">
          <div style="text-align: center;">
            <div style="font-size: 10.5px; color: var(--pc-emerald-ink, #34d399); font-weight: bold;">CYCLE TIME</div>
            <div id="metric-cycle-time" style="font-size: 18px; font-weight: 900; color: var(--pc-ink, #e6edf3);">${ctNum > 0 ? `${ctNum}s` : '—'}</div>
          </div>
          <div style="text-align: center;">
            <div style="font-size: 10.5px; color: var(--pc-emerald-ink, #34d399); font-weight: bold;">GROSS / HR</div>
            <div id="metric-gross-hr" style="font-size: 18px; font-weight: 900; color: var(--pc-ink, #e6edf3);">${metrics ? `${metrics.grossPerHour} pcs` : '—'}</div>
          </div>
          <div style="text-align: center; background: var(--pc-surface, #161b22); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--pc-emerald-border, rgba(16,185,129,0.38));">
            <div style="font-size: 10.5px; color: var(--pc-emerald-ink, #34d399); font-weight: bold;">8-HR SHIFT TARGET</div>
            <div id="metric-shift-target" style="font-size: 20px; font-weight: 900; color: var(--pc-emerald-ink, #34d399);">${metrics ? `${metrics.shiftTarget.toLocaleString()} pcs` : '—'}</div>
          </div>
          <div style="text-align: center;">
            <div style="font-size: 10.5px; color: var(--pc-emerald-ink, #34d399); font-weight: bold;">24-HR CAPACITY</div>
            <div id="metric-daily-target" style="font-size: 18px; font-weight: 900; color: var(--pc-ink, #e6edf3);">${metrics ? `${metrics.dailyTarget.toLocaleString()} pcs` : '—'}</div>
          </div>
        </div>
      </div>

      <!-- Specifications & Settings Form -->
      <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 14px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; flex-wrap: wrap; gap: 8px;">
          <h4 style="margin: 0; font-size: 13px; font-weight: bold; color: #0f172a;">Machine Setup &amp; Holding Parameters</h4>

          <div style="display: flex; align-items: center; gap: 6px;">
            <label style="font-size: 11px; font-weight: bold; color: #475569;">Load Preset:</label>
            <select id="recipe-preset-selector" style="font-size: 11px; padding: 4px 8px; border: 1.5px solid #0f766e; border-radius: 4px; background: #f0fdfa; font-weight: bold; color: #0f766e;">
              <option value="">-- Choose Standard Tooling Preset --</option>
              ${presetOptionsHtml}
            </select>
          </div>
        </div>

        <form id="recipe-detail-form" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; font-size: 11.5px;">
          <input type="hidden" name="recipe_id" value="${recipe.recipe_id || ''}">
          <input type="hidden" name="drawing_file_id" id="f-drawing-file-id" value="${recipe.drawing_file_id || ''}">

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Recipe Code *</label>
            <input type="text" name="recipe_code" id="f-recipe-code" value="${escapeHtml(recipe.recipe_code || '')}" required placeholder="e.g. RCP-B1-VALVE-01" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace; font-weight: bold;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Quick Select Item Master</label>
            <select id="recipe-item-selector" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
              <option value="">-- Choose Item from Master --</option>
              ${itemOptionsHtml}
            </select>
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Item Code *</label>
            <input type="text" name="item_code" id="f-item-code" value="${escapeHtml(recipe.item_code || '')}" required placeholder="Select item or type code" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Component Name *</label>
            <input type="text" name="item_name" id="f-item-name" value="${escapeHtml(recipe.item_name || '')}" required placeholder="Component name" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Drawing Revision #</label>
            <input type="text" name="drg_no" id="f-drg-no" value="${escapeHtml(recipe.drg_no || '')}" placeholder="e.g. REV-01" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Machine Category *</label>
            <select name="machine_category" id="f-machine-category" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-weight: bold;">
              <option value="CNC_TURNING" ${cat === 'CNC_TURNING' ? 'selected' : ''}>CNC Turning Center</option>
              <option value="TRAUB_AUTOMAT" ${cat === 'TRAUB_AUTOMAT' ? 'selected' : ''}>Traub Automat (Cam-Driven)</option>
              <option value="CAPSTAN_LATHE" ${cat === 'CAPSTAN_LATHE' ? 'selected' : ''}>Capstan / Turret Lathe</option>
              <option value="FORGING_PRESS" ${cat === 'FORGING_PRESS' ? 'selected' : ''}>Hot Brass Forging Press</option>
            </select>
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Machine Name / ID *</label>
            <input type="text" list="dl-recipe-machines" name="mach_name" id="f-mach-name" value="${escapeHtml(recipe.mach_name || '')}" required placeholder="Choose from Machine Master..." style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Controller Type</label>
            <input type="text" list="dl-recipe-controllers" name="controller_type" id="f-controller-type" value="${escapeHtml(recipe.controller_type || '')}" placeholder="Select or type controller..." style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Collet / Holding Spec *</label>
            <input type="text" list="dl-recipe-collets" name="collet_spec" id="f-collet-spec" value="${escapeHtml(recipe.collet_spec || '')}" required placeholder="Select collet / chuck spec..." style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-weight: bold; color: #b45309;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Bar Feeder Stopper (mm)</label>
            <input type="number" step="0.1" list="dl-recipe-stoppers" name="bar_feeder_stop_mm" value="${recipe.bar_feeder_stop_mm != null && recipe.bar_feeder_stop_mm !== '' ? recipe.bar_feeder_stop_mm : ''}" placeholder="e.g. 38.5" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Raw Material Alloy Grade</label>
            <select name="raw_material_grade" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
              <option value="" ${!recipe.raw_material_grade ? 'selected' : ''}>-- Select Alloy Grade --</option>
              <option value="CW617N" ${recipe.raw_material_grade === 'CW617N' ? 'selected' : ''}>CW617N (CuZn40Pb2)</option>
              <option value="IS 319 Gr 1" ${recipe.raw_material_grade === 'IS 319 Gr 1' ? 'selected' : ''}>IS 319 Gr 1 (Free Cutting)</option>
              <option value="CW614N" ${recipe.raw_material_grade === 'CW614N' ? 'selected' : ''}>CW614N (CuZn39Pb3)</option>
              <option value="C36000" ${recipe.raw_material_grade === 'C36000' ? 'selected' : ''}>C36000 (CDA 360)</option>
              <option value="Lead-Free Brass" ${recipe.raw_material_grade === 'Lead-Free Brass' ? 'selected' : ''}>Lead-Free Brass (ECO Brass)</option>
            </select>
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Bar Shape &amp; Size</label>
            <div style="display: flex; gap: 6px;">
              <select name="raw_bar_shape" style="width: 45%; box-sizing: border-box; padding: 5px 6px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
                <option value="" ${!recipe.raw_bar_shape ? 'selected' : ''}>-- Shape --</option>
                <option value="HEX" ${recipe.raw_bar_shape === 'HEX' ? 'selected' : ''}>HEX</option>
                <option value="ROUND" ${recipe.raw_bar_shape === 'ROUND' ? 'selected' : ''}>ROUND</option>
                <option value="SQUARE" ${recipe.raw_bar_shape === 'SQUARE' ? 'selected' : ''}>SQUARE</option>
              </select>
              <input type="text" list="dl-recipe-barsizes" name="raw_bar_size" value="${escapeHtml(recipe.raw_bar_size || '')}" placeholder="Bar size..." style="width: 55%; box-sizing: border-box; padding: 5px 6px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
            </div>
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">CNC Program #</label>
            <input type="text" name="cnc_program_no" value="${escapeHtml(recipe.cnc_program_no || '')}" placeholder="e.g. O1042" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace; font-weight: bold; color: #6d28d9;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Cycle Time (Seconds) *</label>
            <input type="number" step="0.1" list="dl-recipe-cycletimes" name="cycle_time_seconds" id="f-cycle-time" value="${recipe.cycle_time_seconds != null && recipe.cycle_time_seconds !== '' ? recipe.cycle_time_seconds : ''}" required placeholder="e.g. 14.5" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #0f766e; border-radius: 4px; font-family: monospace; font-weight: bold; color: #0f766e; font-size: 13px;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Setup Time (Minutes)</label>
            <input type="number" step="5" list="dl-recipe-setuptimes" name="setup_time_mins" value="${recipe.setup_time_mins != null && recipe.setup_time_mins !== '' ? recipe.setup_time_mins : ''}" placeholder="e.g. 45" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Spindle Speed (RPM)</label>
            <input type="number" list="dl-recipe-rpms" name="spindle_rpm" value="${recipe.spindle_rpm != null && recipe.spindle_rpm !== '' ? recipe.spindle_rpm : ''}" placeholder="e.g. 3200" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Cutting Feed (mm/rev)</label>
            <input type="number" step="0.01" list="dl-recipe-feeds" name="cutting_feed" value="${recipe.cutting_feed != null && recipe.cutting_feed !== '' ? recipe.cutting_feed : ''}" placeholder="e.g. 0.08" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Coolant Type</label>
            <select name="coolant_type" id="f-coolant-type" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
              <option value="" ${!recipe.coolant_type ? 'selected' : ''}>-- Select Coolant --</option>
              <option value="SOLUBLE_OIL_5PCT" ${recipe.coolant_type === 'SOLUBLE_OIL_5PCT' ? 'selected' : ''}>Soluble Oil 5% Emulsion</option>
              <option value="NEAT_CUTTING_OIL" ${recipe.coolant_type === 'NEAT_CUTTING_OIL' ? 'selected' : ''}>Neat Cutting Oil (Chlorinated/Sulfurized)</option>
              <option value="AIR_BLAST" ${recipe.coolant_type === 'AIR_BLAST' ? 'selected' : ''}>Compressed Air Blast</option>
              <option value="DRY" ${recipe.coolant_type === 'DRY' ? 'selected' : ''}>Dry Machining</option>
            </select>
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Parting Blade Width (mm)</label>
            <input type="number" step="0.1" list="dl-recipe-parting" name="parting_blade_width_mm" id="f-parting-width" value="${recipe.parting_blade_width_mm != null && recipe.parting_blade_width_mm !== '' ? recipe.parting_blade_width_mm : ''}" placeholder="e.g. 2.0" style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px; font-family: monospace;">
          </div>

          <div>
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Approved Tool Setter</label>
            <input type="text" list="dl-recipe-setters" name="approved_by_setter" value="${escapeHtml(recipe.approved_by_setter || '')}" placeholder="Select staff or type name..." style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div style="grid-column: span 2;">
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Traub Cam Profile / Gear Ratio (if Automat)</label>
            <div style="display: flex; gap: 6px;">
              <input type="text" list="dl-recipe-cams" name="traub_cam_profile" id="f-traub-cam" value="${escapeHtml(recipe.traub_cam_profile || '')}" placeholder="e.g. Turning Cam 38mm / 120°" style="width: 60%; box-sizing: border-box; padding: 5px 6px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
              <input type="text" list="dl-recipe-gears" name="traub_gear_ratio" id="f-traub-gear" value="${escapeHtml(recipe.traub_gear_ratio || '')}" placeholder="e.g. 32T / 48T" style="width: 40%; box-sizing: border-box; padding: 5px 6px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
            </div>
          </div>

          <div style="grid-column: span 2;">
            <label style="display: block; font-weight: bold; margin-bottom: 3px; color: #334155;">Mandatory Quality Checks &amp; Thread Gauge Ref</label>
            <input type="text" list="dl-recipe-gauges" name="qc_critical_dimensions" value="${escapeHtml(recipe.qc_critical_dimensions || '')}" placeholder="Select gauge check or type critical dimensions..." style="width: 100%; box-sizing: border-box; padding: 5px 8px; border: 1.5px solid #cbd5e1; border-radius: 4px;">
          </div>

          <div id="recipe-drawing-slot" style="grid-column: span 4;">
            ${drawingHtml}
          </div>
        </form>
      </div>

      <!-- Tooling Stations Layout Table -->
      <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 14px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <div>
            <h4 style="margin: 0; font-size: 13px; font-weight: bold; color: #0f172a;">Tooling Station Layout &amp; Inserts</h4>
            <div style="font-size: 11px; color: #64748b;">Specify turret stations (T01-T08) or Traub cross slides with carbide grades and insert geometries.</div>
          </div>
          <button type="button" id="recipe-btn-add-station" style="background: #334155; color: #fff; font-size: 11px; font-weight: bold; padding: 5px 12px; border: none; border-radius: 4px; cursor: pointer;">+ Add Tool Station</button>
        </div>

        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="background: #f1f5f9; border-bottom: 2px solid #cbd5e1; font-size: 11px; color: #334155;">
              <th style="padding: 6px; width: 8%; text-align: center;">Station</th>
              <th style="padding: 6px; width: 22%;">Operation</th>
              <th style="padding: 6px; width: 18%;">Tool Holder / Bar</th>
              <th style="padding: 6px; width: 18%;">Insert / Tool Spec</th>
              <th style="padding: 6px; width: 16%;">Carbide Grade</th>
              <th style="padding: 6px; width: 15%;">Machining Notes</th>
              <th style="padding: 6px; width: 3%; text-align: center;"></th>
            </tr>
          </thead>
          <tbody id="recipe-stations-tbody">
            ${stationRowsHtml}
          </tbody>
        </table>
      </div>
    `;

    wireDetailEvents(recipe);
  }

  function wireRecipeDrawing(recipe) {
    if (!window.TambaDrawings) return;
    window.TambaDrawings.wireDrawingWidget({
      prefix: 'recipe',
      drawingId: recipe.drawing_file_id,
      fileName: recipe.drawing_file_name,
      mimeType: recipe.drawing_mime_type,
      recipeId: recipe.recipe_id || 0,
      onUploaded: (drawing) => {
        recipe.drawing_file_id = drawing.drawing_id;
        recipe.drawing_file_name = drawing.file_name;
        recipe.drawing_mime_type = drawing.mime_type;
        recipe.drawing_file_size = drawing.file_size;
        const hidden = getEl('f-drawing-file-id');
        if (hidden) hidden.value = drawing.drawing_id;
        const slot = getEl('recipe-drawing-slot');
        if (slot) {
          slot.innerHTML = window.TambaDrawings.renderDrawingWidgetHtml({
            prefix: 'recipe',
            drawingId: recipe.drawing_file_id,
            fileName: recipe.drawing_file_name,
            mimeType: recipe.drawing_mime_type,
            fileSize: recipe.drawing_file_size
          });
          wireRecipeDrawing(recipe);
        }
        if (recipe.recipe_id) loadRecipeList(recipe.recipe_id);
      },
      onRemoved: () => {
        recipe.drawing_file_id = null;
        recipe.drawing_file_name = null;
        recipe.drawing_mime_type = null;
        recipe.drawing_file_size = null;
        const hidden = getEl('f-drawing-file-id');
        if (hidden) hidden.value = '';
        const slot = getEl('recipe-drawing-slot');
        if (slot) {
          slot.innerHTML = window.TambaDrawings.renderDrawingWidgetHtml({
            prefix: 'recipe',
            drawingId: null
          });
          wireRecipeDrawing(recipe);
        }
        if (recipe.recipe_id) loadRecipeList(recipe.recipe_id);
      }
    });
  }

  function wireDetailEvents(recipe) {
    const btnSave = getEl('recipe-btn-save-record');
    if (btnSave) btnSave.addEventListener('click', saveRecipeFromForm);

    const btnDelete = getEl('recipe-btn-delete-record');
    if (btnDelete) btnDelete.addEventListener('click', () => deleteCurrentRecipe(recipe));

    const btnPrint = getEl('recipe-btn-print-sheet');
    if (btnPrint) {
      btnPrint.addEventListener('click', () => {
        const url = `/api/print?type=setup_sheet&id=${recipe.recipe_id}`;
        if (typeof window.openServerPrintPreview === 'function') {
          window.openServerPrintPreview(url, { title: 'Machine Setup & Parameter Sheet', size: 'a4', orientation: 'portrait' });
        } else {
          window.open(url, '_blank', 'width=1000,height=800');
        }
      });
    }

    wireRecipeDrawing(recipe);

    const ctInput = getEl('f-cycle-time');
    if (ctInput) {
      ctInput.addEventListener('input', () => {
        const ct = Number(ctInput.value);
        if (!ct || ct <= 0) {
          if (getEl('metric-cycle-time')) getEl('metric-cycle-time').textContent = '—';
          if (getEl('metric-gross-hr')) getEl('metric-gross-hr').textContent = '—';
          if (getEl('metric-shift-target')) getEl('metric-shift-target').textContent = '—';
          if (getEl('metric-daily-target')) getEl('metric-daily-target').textContent = '—';
          return;
        }
        const gross = Math.round(3600 / ct);
        const shift = Math.floor((8 * 3600 / ct) * 0.90);
        const daily = shift * 3;

        if (getEl('metric-cycle-time')) getEl('metric-cycle-time').textContent = `${ct}s`;
        if (getEl('metric-gross-hr')) getEl('metric-gross-hr').textContent = `${gross} pcs`;
        if (getEl('metric-shift-target')) getEl('metric-shift-target').textContent = `${shift.toLocaleString()} pcs`;
        if (getEl('metric-daily-target')) getEl('metric-daily-target').textContent = `${daily.toLocaleString()} pcs`;
      });
    }

    const itemSel = getEl('recipe-item-selector');
    if (itemSel) {
      itemSel.addEventListener('change', () => {
        if (!itemSel.value) return;
        const [code, name, drg, ct] = itemSel.value.split('|');
        if (getEl('f-item-code')) getEl('f-item-code').value = code || '';
        if (getEl('f-item-name')) getEl('f-item-name').value = name || '';
        if (getEl('f-drg-no') && drg) getEl('f-drg-no').value = drg;
        const rcpInput = getEl('f-recipe-code');
        if (rcpInput && !rcpInput.value.trim() && code) {
          rcpInput.value = `RCP-${code}`;
        }
        if (ct && Number(ct) > 0 && getEl('f-cycle-time')) {
          getEl('f-cycle-time').value = ct;
          ctInput.dispatchEvent(new Event('input'));
        }
      });
    }

    const presetSel = getEl('recipe-preset-selector');
    if (presetSel) {
      presetSel.addEventListener('change', () => {
        const pId = presetSel.value;
        const preset = recipePresets.find(p => p.presetId === pId);
        if (!preset) return;

        if (preset.machineCategory && getEl('f-machine-category')) getEl('f-machine-category').value = preset.machineCategory;
        if (preset.colletSpec && getEl('f-collet-spec')) getEl('f-collet-spec').value = preset.colletSpec;
        if (preset.controllerType && getEl('f-controller-type')) getEl('f-controller-type').value = preset.controllerType;
        if (preset.coolantType && getEl('f-coolant-type')) getEl('f-coolant-type').value = preset.coolantType;
        if (preset.partingBladeWidthMm !== undefined && getEl('f-parting-width')) getEl('f-parting-width').value = preset.partingBladeWidthMm;
        if (preset.cycleTimeSeconds && getEl('f-cycle-time')) {
          getEl('f-cycle-time').value = preset.cycleTimeSeconds;
          ctInput.dispatchEvent(new Event('input'));
        }
        if (preset.traubCamProfile && getEl('f-traub-cam')) getEl('f-traub-cam').value = preset.traubCamProfile;
        if (preset.traubGearRatio && getEl('f-traub-gear')) getEl('f-traub-gear').value = preset.traubGearRatio;

        const tbody = getEl('recipe-stations-tbody');
        if (tbody && Array.isArray(preset.stations)) {
          tbody.innerHTML = preset.stations.map((st, idx) => buildStationRowHtml(st, idx)).join('');
          wireStationDeleteButtons();
        }
      });
    }

    const btnAddStation = getEl('recipe-btn-add-station');
    if (btnAddStation) {
      btnAddStation.addEventListener('click', () => {
        const tbody = getEl('recipe-stations-tbody');
        if (!tbody) return;
        const currentCount = tbody.querySelectorAll('.recipe-station-row').length;
        const temp = document.createElement('tbody');
        temp.innerHTML = buildStationRowHtml({ station: `T0${currentCount + 1}` }, currentCount);
        tbody.appendChild(temp.firstElementChild);
        wireStationDeleteButtons();
      });
    }

    wireStationDeleteButtons();
  }

  function wireStationDeleteButtons() {
    document.querySelectorAll('.btn-del-station').forEach(btn => {
      btn.onclick = () => {
        const row = btn.closest('.recipe-station-row');
        if (row) row.remove();
      };
    });
  }

  function createNewRecipe() {
    selectedRecipe = {
      recipe_id: null,
      recipe_code: '',
      item_code: '',
      item_name: '',
      drg_no: '',
      machine_category: 'CNC_TURNING',
      mach_name: '',
      controller_type: '',
      collet_spec: '',
      bar_feeder_stop_mm: '',
      raw_material_grade: '',
      raw_bar_shape: '',
      raw_bar_size: '',
      cnc_program_no: '',
      cycle_time_seconds: '',
      setup_time_mins: '',
      spindle_rpm: '',
      cutting_feed: '',
      coolant_type: '',
      parting_blade_width_mm: '',
      traub_cam_profile: '',
      traub_gear_ratio: '',
      tooling_layout: [
        { station: 'T01', operation: '', holder: '', insert_spec: '', grade: '', notes: '' }
      ],
      qc_critical_dimensions: '',
      approved_by_setter: '',
      drawing_file_id: null,
      drawing_file_name: null,
      drawing_mime_type: null,
      drawing_file_size: null,
      metrics: null
    };
    renderRecipeDetail(selectedRecipe);
  }

  async function saveRecipeFromForm() {
    const form = getEl('recipe-detail-form');
    if (!form) return;

    const formData = new FormData(form);
    const payload = {};
    formData.forEach((val, key) => { payload[key] = val; });

    const stations = [];
    document.querySelectorAll('.recipe-station-row').forEach(row => {
      stations.push({
        station: row.querySelector('.st-station')?.value.trim() || '',
        operation: row.querySelector('.st-op')?.value.trim() || '',
        holder: row.querySelector('.st-holder')?.value.trim() || '',
        insert_spec: row.querySelector('.st-insert')?.value.trim() || '',
        grade: row.querySelector('.st-grade')?.value.trim() || '',
        notes: row.querySelector('.st-notes')?.value.trim() || ''
      });
    });
    payload.tooling_layout = stations;

    try {
      const res = await fetch('/api/recipe/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.ok) {
        alert('Recipe saved successfully!');
        selectedRecipe = json.data;
        await fetchItemsAndMachines(true);
        renderRecipeDetail(selectedRecipe);
        loadRecipeList(selectedRecipe.recipe_id);
      } else {
        alert('Failed to save recipe: ' + (json.message || ''));
      }
    } catch (err) {
      alert('Network error: ' + err.message);
    }
  }

  async function deleteCurrentRecipe(recipe) {
    if (!recipe || !recipe.recipe_id) return;
    if (!confirm(`Are you sure you want to delete Recipe ${recipe.recipe_code}?`)) return;

    try {
      const res = await fetch('/api/recipe/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: recipe.recipe_id })
      });
      const json = await res.json();
      if (json.ok) {
        alert('Recipe deleted');
        loadRecipeList();
      } else {
        alert('Failed to delete recipe: ' + (json.message || ''));
      }
    } catch (err) {
      alert('Network error: ' + err.message);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const closeX = getEl('recipe-hub-close-x');
    const btnClose = getEl('recipe-btn-close');
    if (closeX) closeX.addEventListener('click', window.closeRecipeHub);
    if (btnClose) btnClose.addEventListener('click', window.closeRecipeHub);

    const btnNew = getEl('recipe-btn-new');
    if (btnNew) btnNew.addEventListener('click', createNewRecipe);

    const btnSearch = getEl('recipe-btn-search');
    const searchInput = getEl('recipe-search-input');
    if (btnSearch) btnSearch.addEventListener('click', () => loadRecipeList());
    if (searchInput) {
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          loadRecipeList();
        }
      });
    }

    document.querySelectorAll('.recipe-filter-cat').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.recipe-filter-cat').forEach(t => {
          t.style.background = '#fff';
          t.style.color = '#334155';
        });
        tab.style.background = '#334155';
        tab.style.color = '#fff';
        activeFilterCategory = tab.getAttribute('data-cat');
        loadRecipeList();
      });
    });
  });
})();
