/* Tamba Smart-ERP — Phase 2 Inter-Department Task Assignment, Handoffs & Proof Verification Hub
 * Renders inside every role's Cockpit (#dash-tasks-slot) and connects to the Smart Context Inspector
 * so Owners, Plant Managers, and departments can assign/hand off tasks and verify attached photo/PDF proof. */
(function () {
  const ROLE_LABELS = {
    OWNER: "Owner",
    PLANT_MANAGER: "Plant Manager",
    ACCOUNTS_BILLING: "Accounts",
    STORE_KEEPER: "Store",
    PRODUCTION_SUPERVISOR: "Production",
    QA_INSPECTOR: "Quality (QA)",
    HR_PAYROLL: "HR & Payroll"
  };

  const state = {
    mountEl: null,
    scope: "mine",
    tasks: [],
    counts: { mine: 0, verify: 0, assigned: 0, all: 0 },
    isManager: false,
    currentUser: "",
    assignees: { users: [], roles: [] }
  };

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
  }

  async function api(path, opts) {
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || "Request failed.");
    return data;
  }

  async function loadAssignees() {
    if (state.assignees.roles.length) return state.assignees;
    try {
      const data = await api("/api/tasks/assignees");
      state.assignees = { users: data.users || [], roles: data.roles || [] };
    } catch (_) {}
    return state.assignees;
  }

  async function refresh() {
    if (!state.mountEl) return;
    try {
      const data = await api(`/api/tasks?scope=${encodeURIComponent(state.scope)}`);
      state.tasks = data.tasks || [];
      state.counts = data.counts || { mine: 0, verify: 0, assigned: 0, all: 0 };
      state.isManager = Boolean(data.isManager);
      state.currentUser = data.currentUser || "";
      renderPanel();
    } catch (err) {
      if (state.mountEl) {
        state.mountEl.innerHTML = `<section class="erp-tasks-panel"><p class="erp-tasks-empty">${esc(err.message)}</p></section>`;
      }
    }
  }

  function renderPanel() {
    if (!state.mountEl) return;
    const tabs = [
      { key: "mine", label: "Assigned to Me", count: state.counts.mine },
      { key: "verify", label: "Awaiting Verification", count: state.counts.verify },
      { key: "assigned", label: "Assigned by Me", count: state.counts.assigned }
    ];
    if (state.isManager) {
      tabs.push({ key: "all", label: "All Company", count: state.counts.all });
    }

    const rowsHtml = state.tasks.length ? state.tasks.map((t) => {
      const target = [t.assignedToUser, t.assignedToRole ? (ROLE_LABELS[t.assignedToRole] || t.assignedToRole) : ""].filter(Boolean).join(" / ");
      const stCls = t.status === "VERIFIED" ? "is-verified" : t.status === "SUBMITTED" ? "is-submitted" : "is-open";
      const stLabel = t.status === "VERIFIED" ? "Verified" : t.status === "SUBMITTED" ? "Awaiting Proof Check" : "Open";
      const prCls = t.priority === "URGENT" || t.priority === "HIGH" ? "is-high" : "";
      const canVerify = t.status === "SUBMITTED" && (state.isManager || t.assignedBy.toLowerCase() === state.currentUser.toLowerCase());
      return `
        <div class="erp-task-row" data-task-id="${t.id}">
          <div class="erp-task-main">
            <div class="erp-task-top">
              <span class="erp-task-priority ${prCls}">${esc(t.priority)}</span>
              <strong class="erp-task-title">${esc(t.title)}</strong>
              <span class="erp-task-status ${stCls}">${esc(stLabel)}</span>
            </div>
            ${t.description ? `<p class="erp-task-desc">${esc(t.description)}</p>` : ""}
            <div class="erp-task-meta">
              <span>From: <b>${esc(t.assignedBy)}</b></span>
              <span>To: <b>${esc(target || "-")}</b></span>
              ${t.dueDate ? `<span>Due: <b>${esc(t.dueDate)}</b></span>` : ""}
              ${t.attachments.length ? `<span>Proof files: <b>${t.attachments.length}</b></span>` : ""}
              ${t.verifyNote ? `<span class="erp-task-note-chip">Review note: ${esc(t.verifyNote)}</span>` : ""}
            </div>
          </div>
          <div class="erp-task-actions">
            ${t.docType && t.docRef ? `<button type="button" class="pc-btn-secondary" data-open-doc="${t.id}">Open ${esc(t.docRef)}</button>` : ""}
            ${t.status === "OPEN" ? `<button type="button" class="pc-btn-accent" data-complete-task="${t.id}">Complete &amp; Attach Proof</button>` : ""}
            ${canVerify ? `<button type="button" class="pc-btn-primary" data-verify-task="${t.id}">Verify Proof</button>` : ""}
            ${t.status === "VERIFIED" && t.attachments.length ? `<button type="button" class="pc-btn-secondary" data-view-proof="${t.id}">View Proof</button>` : ""}
          </div>
        </div>`;
    }).join("") : `<p class="erp-tasks-empty">No tasks in this queue.</p>`;

    state.mountEl.innerHTML = `
      <section class="erp-tasks-panel" aria-label="Tasks and Department Handoffs">
        <div class="erp-tasks-head">
          <div>
            <h3 class="erp-tasks-title">Tasks &amp; Department Handoffs</h3>
            <p class="erp-tasks-sub">Assign work across teams, attach completion photos/PDFs, and verify handoffs.</p>
          </div>
          <button type="button" class="pc-btn-primary" id="erp-tasks-new-btn">+ Assign Task</button>
        </div>
        <div class="erp-tasks-tabs" role="tablist">
          ${tabs.map((tb) => `
            <button type="button" role="tab" class="erp-tasks-tab${state.scope === tb.key ? " is-active" : ""}" data-scope="${tb.key}" aria-selected="${state.scope === tb.key}">
              <span>${esc(tb.label)}</span>
              ${tb.count ? `<span class="erp-tasks-badge">${tb.count}</span>` : ""}
            </button>`).join("")}
        </div>
        <div class="erp-tasks-list">${rowsHtml}</div>
      </section>`;

    state.mountEl.querySelector("#erp-tasks-new-btn").addEventListener("click", () => openAssignModal());
    state.mountEl.querySelectorAll(".erp-tasks-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.scope = btn.dataset.scope;
        refresh();
      });
    });

    state.mountEl.querySelectorAll("[data-open-doc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = state.tasks.find((x) => x.id === Number(btn.dataset.openDoc));
        if (t && t.docType && window.erpModernShell) {
          if (window.toggleDashboard) window.toggleDashboard(false);
          window.erpModernShell.openModuleRecord(t.docType, t.docLookup || t.docRef);
        }
      });
    });
    state.mountEl.querySelectorAll("[data-complete-task]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const t = state.tasks.find((x) => x.id === Number(btn.dataset.completeTask));
        if (t) openCompleteModal(t);
      });
    });
    state.mountEl.querySelectorAll("[data-verify-task], [data-view-proof]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.verifyTask || btn.dataset.viewProof);
        const t = state.tasks.find((x) => x.id === id);
        if (t) openVerifyModal(t, Boolean(btn.dataset.verifyTask));
      });
    });
  }

  function ensureModalRoot() {
    let root = document.getElementById("erp-task-modal-backdrop");
    if (root) return root;
    root = document.createElement("div");
    root.id = "erp-task-modal-backdrop";
    root.className = "erp-task-modal-backdrop";
    root.hidden = true;
    root.addEventListener("click", (e) => { if (e.target === root) closeModal(); });
    document.body.appendChild(root);
    return root;
  }

  function closeModal() {
    const root = document.getElementById("erp-task-modal-backdrop");
    if (root) { root.hidden = true; root.innerHTML = ""; }
  }

  async function openAssignModal(docCtx) {
    const { users, roles } = await loadAssignees();
    const root = ensureModalRoot();
    const ctx = docCtx || {};
    root.innerHTML = `
      <div class="erp-task-modal" role="dialog" aria-modal="true" aria-label="Assign Task">
        <div class="erp-task-modal-head">
          <h3>${ctx.docRef ? `Hand Off / Assign Task — ${esc(ctx.docRef)}` : "Assign New Task"}</h3>
          <button type="button" class="pc-btn-secondary" id="erp-tm-close">Close</button>
        </div>
        <form id="erp-task-assign-form" class="erp-task-form">
          <label><span>Task Title *</span><input name="title" type="text" maxlength="160" required placeholder="e.g., Inspect incoming brass rod batch & confirm weight" value="${esc(ctx.defaultTitle || "")}"></label>
          <label><span>Instructions / Handoff Details</span><textarea name="description" rows="3" placeholder="What needs to be checked or done next?"></textarea></label>
          <div class="erp-task-grid-2">
            <label><span>Assign to User</span>
              <select name="assignedToUser">
                <option value="">-- Any user in department --</option>
                ${users.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join("")}
              </select>
            </label>
            <label><span>Department / Role</span>
              <select name="assignedToRole">
                <option value="">-- Optional department --</option>
                ${roles.map((r) => `<option value="${esc(r.key)}">${esc(r.label)}</option>`).join("")}
              </select>
            </label>
          </div>
          <div class="erp-task-grid-2">
            <label><span>Priority</span>
              <select name="priority">
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
                <option value="LOW">Low</option>
              </select>
            </label>
            <label><span>Due Date</span><input name="dueDate" type="date"></label>
          </div>
          ${ctx.docRef ? `<p class="erp-task-linked-note">Linked Document: <strong>${esc(ctx.docRef)}</strong> (${esc(ctx.docType || "")})</p>` : ""}
          <p class="erp-task-err" id="erp-tm-err" hidden></p>
          <div class="erp-task-modal-foot">
            <button type="button" class="pc-btn-secondary" id="erp-tm-cancel">Cancel</button>
            <button type="submit" class="pc-btn-primary">Assign Task</button>
          </div>
        </form>
      </div>`;
    root.hidden = false;
    root.querySelector("#erp-tm-close").addEventListener("click", closeModal);
    root.querySelector("#erp-tm-cancel").addEventListener("click", closeModal);
    root.querySelector("#erp-task-assign-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const errEl = root.querySelector("#erp-tm-err");
      errEl.hidden = true;
      try {
        await api("/api/tasks/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: fd.get("title"),
            description: fd.get("description"),
            assignedToUser: fd.get("assignedToUser"),
            assignedToRole: fd.get("assignedToRole"),
            priority: fd.get("priority"),
            dueDate: fd.get("dueDate"),
            docType: ctx.docType || "",
            docRef: ctx.docRef || "",
            docLookup: ctx.docLookup || ""
          })
        });
        closeModal();
        refresh();
        if (ctx.onSaved) ctx.onSaved();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });
  }

  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result || "");
        const idx = raw.indexOf(",");
        resolve({ name: file.name, data: idx >= 0 ? raw.slice(idx + 1) : raw });
      };
      reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
      reader.readAsDataURL(file);
    });
  }

  function openCompleteModal(task) {
    const root = ensureModalRoot();
    root.innerHTML = `
      <div class="erp-task-modal" role="dialog" aria-modal="true" aria-label="Complete Task">
        <div class="erp-task-modal-head">
          <h3>Complete Task &amp; Attach Proof</h3>
          <button type="button" class="pc-btn-secondary" id="erp-tm-close">Close</button>
        </div>
        <form id="erp-task-complete-form" class="erp-task-form">
          <p class="erp-task-linked-note"><strong>${esc(task.title)}</strong></p>
          <label><span>Completion Note</span><textarea name="completionNote" rows="3" placeholder="Summarize work completed, batch weight, or test result..."></textarea></label>
          <label><span>Attach Photos or Documents (PNG, JPG, WEBP, PDF — up to 5 files)</span>
            <input type="file" id="erp-task-files" multiple accept="image/png,image/jpeg,image/webp,.pdf,.xlsx,.docx,.csv">
          </label>
          <div id="erp-task-file-list" class="erp-task-file-list"></div>
          <p class="erp-task-err" id="erp-tm-err" hidden></p>
          <div class="erp-task-modal-foot">
            <button type="button" class="pc-btn-secondary" id="erp-tm-cancel">Cancel</button>
            <button type="submit" class="pc-btn-primary">Submit for Verification</button>
          </div>
        </form>
      </div>`;
    root.hidden = false;
    root.querySelector("#erp-tm-close").addEventListener("click", closeModal);
    root.querySelector("#erp-tm-cancel").addEventListener("click", closeModal);
    const fileInput = root.querySelector("#erp-task-files");
    const fileList = root.querySelector("#erp-task-file-list");
    fileInput.addEventListener("change", () => {
      const files = Array.from(fileInput.files || []).slice(0, 5);
      fileList.innerHTML = files.map((f) => `<span class="erp-task-file-chip">${esc(f.name)} (${Math.max(1, Math.round(f.size / 1024))} KB)</span>`).join("");
    });
    root.querySelector("#erp-task-complete-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = root.querySelector("#erp-tm-err");
      errEl.hidden = true;
      try {
        const files = Array.from(fileInput.files || []).slice(0, 5);
        const attachments = await Promise.all(files.map(readFileBase64));
        const fd = new FormData(e.target);
        await api("/api/tasks/complete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: task.id,
            completionNote: fd.get("completionNote"),
            attachments
          })
        });
        closeModal();
        refresh();
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });
  }

  function openVerifyModal(task, allowActions) {
    const root = ensureModalRoot();
    const attHtml = task.attachments.length ? task.attachments.map((a) => {
      const isImg = /^image\//i.test(a.mimeType || "");
      return isImg
        ? `<a href="${esc(a.url)}" target="_blank" rel="noopener" class="erp-proof-thumb"><img src="${esc(a.url)}" alt="${esc(a.fileName)}"><span>${esc(a.fileName)}</span></a>`
        : `<a href="${esc(a.url)}" target="_blank" rel="noopener" class="erp-proof-doc">${esc(a.fileName)} (Open)</a>`;
    }).join("") : '<p class="erp-tasks-empty">No proof files were attached.</p>';

    root.innerHTML = `
      <div class="erp-task-modal" role="dialog" aria-modal="true" aria-label="Verify Task Proof">
        <div class="erp-task-modal-head">
          <h3>${allowActions ? "Verify Completed Task" : "Task Proof & History"}</h3>
          <button type="button" class="pc-btn-secondary" id="erp-tm-close">Close</button>
        </div>
        <div class="erp-task-form">
          <p class="erp-task-linked-note"><strong>${esc(task.title)}</strong></p>
          <p class="erp-task-desc">Completed by <b>${esc(task.completedBy || "-")}</b>: ${esc(task.completionNote || "No note provided.")}</p>
          <div class="erp-proof-grid">${attHtml}</div>
          ${allowActions ? `
            <label><span>Verification / Reopen Note (Optional)</span><input type="text" id="erp-verify-note" maxlength="500" placeholder="e.g., Weight slip verified, approved for store entry"></label>
            <p class="erp-task-err" id="erp-tm-err" hidden></p>
            <div class="erp-task-modal-foot">
              <button type="button" class="pc-btn-secondary" id="erp-tm-reopen">Reopen Task</button>
              <button type="button" class="pc-btn-primary" id="erp-tm-verify">Verify &amp; Close</button>
            </div>` : ""}
        </div>
      </div>`;
    root.hidden = false;
    root.querySelector("#erp-tm-close").addEventListener("click", closeModal);
    if (allowActions) {
      const submitVerify = async (action) => {
        const errEl = root.querySelector("#erp-tm-err");
        errEl.hidden = true;
        try {
          await api("/api/tasks/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: task.id,
              action,
              verifyNote: root.querySelector("#erp-verify-note").value
            })
          });
          closeModal();
          refresh();
        } catch (err) {
          errEl.textContent = err.message;
          errEl.hidden = false;
        }
      };
      root.querySelector("#erp-tm-verify").addEventListener("click", () => submitVerify("verify"));
      root.querySelector("#erp-tm-reopen").addEventListener("click", () => submitVerify("reopen"));
    }
  }

  window.erpTasks = {
    mount(el) {
      state.mountEl = el;
      refresh();
    },
    refresh,
    openAssignModal,
    async fetchForDoc(docType, docRef) {
      try {
        const data = await api(`/api/tasks?docType=${encodeURIComponent(docType)}&docRef=${encodeURIComponent(docRef)}`);
        return data.tasks || [];
      } catch (_) {
        return [];
      }
    }
  };
})();
