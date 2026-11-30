(() => {
  const REQUIRED_LABEL_FOR = new Set([
    "po-vendor", "po-no", "po-date",
    "grn-purch-id", "grn-vendor", "grn-dc-no", "grn-po-no", "grn-store",
    "enq-vendor", "enq-no", "enq-date",
    "quote-cust", "quote-no",
    "dc-cust", "dc-store", "dc-no",
    "invmfg-cust", "invmfg-dcs", "invmfg-no"
  ]);

  const REQUIRED_TEXT_EXACT = new Set([
    "From Vendor",
    "To Customer",
    "Purchase Order No.",
    "P.O. Date",
    "Purchase GRN No.",
    "DC NO.",
    "P.O NO",
    "Add to Store",
    "Enquiry No.",
    "Enquiry Dt.",
    "Quotation No.",
    "Issue From Store",
    "Our DC NO.",
    "Invoice No"
  ]);

  function normalizeLabel(label) {
    if (!label || label.dataset.labelClarified === "true") return;
    if (label.closest("#login-window, #license-modal")) return;

    // Locate the first meaningful text node without disturbing nested inputs/selects
    const textNodes = Array.from(label.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
    const firstText = textNodes.find((n) => n.nodeValue && n.nodeValue.trim().length > 0);
    if (!firstText) return;

    const raw = firstText.nodeValue;
    const trimmed = raw.trim();
    label.dataset.labelClarified = "true";

    // Case 1: Legacy "* Field" actually meant Optional in VB6 port
    if (/^\*\s+/.test(trimmed)) {
      const cleaned = trimmed.replace(/^\*\s+/, "");
      const wrap = document.createElement("span");
      wrap.className = "erp-lbl-wrap";
      wrap.textContent = cleaned + " ";
      const optBadge = document.createElement("span");
      optBadge.className = "opt-tag";
      optBadge.textContent = "(Optional)";
      wrap.appendChild(optBadge);
      label.insertBefore(wrap, firstText);
      firstText.remove();
      return;
    }

    // Case 2: Mandatory core fields get standard red asterisk
    const forAttr = label.getAttribute("for") || "";
    const innerControl = label.querySelector("input, select, textarea");
    const ctrlId = forAttr || (innerControl ? innerControl.id : "");
    if (REQUIRED_LABEL_FOR.has(ctrlId) || REQUIRED_TEXT_EXACT.has(trimmed)) {
      const wrap = document.createElement("span");
      wrap.className = "erp-lbl-wrap";
      wrap.textContent = trimmed + " ";
      const star = document.createElement("span");
      star.className = "req-star";
      star.setAttribute("aria-hidden", "true");
      star.textContent = "*";
      wrap.appendChild(star);
      label.insertBefore(wrap, firstText);
      firstText.remove();
    }
  }

  function normalizeLegends() {
    document
      .querySelectorAll(".po-optional, .enq-optional, .grn-opt-txt, .dc-hint-opt, .invmfg-opt-fields-hint, .quote-optional-legend")
      .forEach((el) => {
        if (el.textContent && el.textContent.includes("Optional Fields")) {
          el.innerHTML = `<span class="req-star" aria-hidden="true">*</span> Required field`;
        }
      });
  }

  function run() {
    document.querySelectorAll("label").forEach((label) => {
      if (label.closest("#login-window, #license-modal, #closed")) return;
      normalizeLabel(label);
    });
    normalizeLegends();
  }

  document.addEventListener("erp:panels-changed", run);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  } else {
    run();
  }
})();
