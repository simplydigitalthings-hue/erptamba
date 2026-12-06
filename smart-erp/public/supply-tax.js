/* GST split by supply type (see GLOSSARY.md): one rule for Sales Invoice, Labour Invoice and the server's save check.
 * N = Normal (CGST 9 + SGST 9 in own state, else IGST 18), LUT / SEZLUT = export / SEZ under LUT (0%),
 * IGST / SEZIGST = export / SEZ with IGST paid (always IGST 18). Old invoices have no type and count as N.
 */
(function (root) {
  const GST_RATE = 18;
  const SUPPLY_TYPES = {
    N: "Normal",
    LUT: "Export under LUT (0%)",
    IGST: "Export with IGST paid",
    SEZLUT: "SEZ under LUT (0%)",
    SEZIGST: "SEZ with IGST paid"
  };
  const OTHER_COUNTRIES = "96";
  const ZERO_TAX = new Set(["LUT", "SEZLUT"]);
  const IGST_PAID = new Set(["IGST", "SEZIGST"]);

  function typeOf(t) { return Object.prototype.hasOwnProperty.call(SUPPLY_TYPES, t) ? t : "N"; }
  function isExport(t) { return t === "LUT" || t === "IGST"; }
  function isSez(t) { return t === "SEZLUT" || t === "SEZIGST"; }
  function needsLut(t) { return ZERO_TAX.has(typeOf(t)); }

  function gstSplit(taxable, supplyType, posState, factoryState) {
    const t = Number(taxable) || 0;
    const type = typeOf(supplyType);
    const pct = (rate) => Math.round(t * rate) / 100; // same rounding as the old CGST/SGST/IGST code
    if (ZERO_TAX.has(type)) {
      return { type, intra: false, cgstRate: 0, sgstRate: 0, igstRate: 0, cgstAmt: 0, sgstAmt: 0, igstAmt: 0,
        label: `${SUPPLY_TYPES[type].replace(" (0%)", "")}: 0% (no GST)` };
    }
    const intra = type === "N" && String(posState) === String(factoryState);
    if (intra) {
      const half = GST_RATE / 2;
      return { type, intra, cgstRate: half, sgstRate: half, igstRate: 0, cgstAmt: pct(half), sgstAmt: pct(half), igstAmt: 0,
        label: `Intra-State Supply (State ${posState}: CGST ${half}% + SGST ${half}%)` };
    }
    return { type, intra, cgstRate: 0, sgstRate: 0, igstRate: GST_RATE, cgstAmt: 0, sgstAmt: 0, igstAmt: pct(GST_RATE),
      label: IGST_PAID.has(type) ? `${SUPPLY_TYPES[type]}: IGST ${GST_RATE}%` : `Inter-State Supply (State ${posState}: IGST ${GST_RATE}%)` };
  }

  function defaultSupplyType(customerState) {
    return String(customerState || "") === OTHER_COUNTRIES ? "LUT" : "N";
  }

  function declaration(supplyType, lutNo) {
    const type = typeOf(supplyType);
    const lut = `under LUT No. ${String(lutNo || "").trim()} without payment of IGST`;
    if (type === "LUT") return `Supply meant for export ${lut}`;
    if (type === "IGST") return "Supply meant for export on payment of IGST";
    if (type === "SEZLUT") return `Supply meant for SEZ unit / developer for authorised operations ${lut}`;
    if (type === "SEZIGST") return "Supply meant for SEZ unit / developer for authorised operations on payment of IGST";
    return "";
  }

  // Server-side check of the rates the browser sent.
  function ratesProblem(supplyType, r) {
    const type = typeOf(supplyType);
    const c = Number(r.cgstRate || 0), s = Number(r.sgstRate || 0), i = Number(r.igstRate || 0);
    if (ZERO_TAX.has(type) && (c || s || i)) return `${SUPPLY_TYPES[type].replace(" (0%)", "")} is charged 0% GST.`;
    if (IGST_PAID.has(type) && (c || s || i !== GST_RATE)) return `${SUPPLY_TYPES[type]} is charged IGST ${GST_RATE}% only.`;
    return "";
  }

  // An export goes to a buyer outside India; an SEZ unit is in India and always has a GSTIN.
  function partyProblem(supplyType, { posState, gstin }) {
    const type = typeOf(supplyType);
    if (isExport(type) && String(posState || "") !== OTHER_COUNTRIES) return "An export needs Place of Supply 96 - Other Countries; for a unit in India choose an SEZ type.";
    if (isSez(type) && !String(gstin || "").trim()) return "An SEZ unit must have a GSTIN: add it in the Customer master.";
    return "";
  }

  root.erpSupplyTax = { GST_RATE, SUPPLY_TYPES, typeOf, isExport, isSez, needsLut, gstSplit, defaultSupplyType, declaration, ratesProblem, partyProblem };
})(typeof module !== "undefined" ? module.exports : window);
