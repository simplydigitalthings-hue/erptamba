const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const indexHtml = fs.readFileSync(path.join(root, "public", "index.html"), "utf8");
const serverJs = fs.readFileSync(path.join(root, "server.js"), "utf8");
const poJs = fs.readFileSync(path.join(root, "public", "po.js"), "utf8");
const enqJs = fs.readFileSync(path.join(root, "public", "enq.js"), "utf8");

console.log("Running PO <- Enquiry linking tests...");

// 1. UI elements in index.html
assert(
  indexHtml.includes('id="po-enquiry"'),
  "Purchase Order - Outgoing (#po) must include #po-enquiry dropdown"
);
assert(
  indexHtml.includes('id="po-quote-no"') && indexHtml.includes('id="po-quote-date"'),
  "#po must retain #po-quote-no and #po-quote-date inputs"
);
assert(
  indexHtml.includes('id="enq-to-po"'),
  "Enquiry (#enq) must include #enq-to-po shortcut button"
);
assert(
  /<script src="\/enq\.js\?v=[^"]+"><\/script>/.test(indexHtml) &&
  /<script src="\/po\.js\?v=[^"]+"><\/script>/.test(indexHtml),
  "index.html must include cache-busters for /enq.js and /po.js"
);

// 2. Backend endpoints and queries in server.js
assert(
  serverJs.includes("async function poEnquiries(session, vendorCode)"),
  "server.js must define poEnquiries(session, vendorCode)"
);
assert(
  serverJs.includes("async function handlePoEnquiryDetails(req, res, url)"),
  "server.js must define handlePoEnquiryDetails(req, res, url)"
);
assert(
  serverJs.includes('url.pathname === "/api/po/enquiry"'),
  "server.js must route GET /api/po/enquiry"
);
assert(
  serverJs.includes("FROM enquiry e") && serverJs.includes("FROM enquiry_sub es"),
  "server.js must query enquiry and enquiry_sub tables for PO linking"
);
assert(
  serverJs.includes("AS has_po") && serverJs.includes("LOWER(TRIM(COALESCE(p.ref_quote_no, ''))) = LOWER(TRIM(COALESCE(e.enq_no, '')))"),
  "poEnquiries must flag enquiries that already have a linked PO via purch_po.ref_quote_no"
);
assert(
  /poEnquiries\(session,\s*enqVendorCode\)/.test(serverJs) &&
  /poEnquiries\(session,\s*vendorCode\)/.test(serverJs),
  "Both poBundle and handlePoVendorItems must load enquiries via poEnquiries"
);
assert(
  serverJs.includes("qty: Number(r.moq) || 0"),
  "handlePoEnquiryDetails must map enquiry_sub.moq to PO qty"
);

// 3. Frontend PO client logic (po.js)
assert(
  poJs.includes("function fillEnquiryList("),
  "po.js must define fillEnquiryList"
);
assert(
  poJs.includes("async function applyEnquiry(enqId)"),
  "po.js must define applyEnquiry(enqId)"
);
assert(
  poJs.includes("fetch(`/api/po/enquiry?id=${id}`)"),
  "po.js applyEnquiry must fetch GET /api/po/enquiry?id=..."
);
assert(
  poJs.includes("(PO Created)"),
  "po.js must label previously ordered enquiries with (PO Created)"
);
assert(
  poJs.includes('document.querySelector("#po-enquiry").addEventListener("change"'),
  "po.js must wire change event on #po-enquiry"
);
assert(
  poJs.includes("window.openPoFromEnquiry = async function openPoFromEnquiry(enqId)"),
  "po.js must expose window.openPoFromEnquiry(enqId)"
);

// 4. Frontend Enquiry shortcut (enq.js)
assert(
  enqJs.includes('document.querySelector("#enq-to-po").disabled = !saved;'),
  "enq.js must enable #enq-to-po only when viewing a saved enquiry"
);
assert(
  enqJs.includes("window.openPoFromEnquiry(enqId)"),
  "enq.js #enq-to-po click handler must invoke window.openPoFromEnquiry"
);

console.log("All PO <- Enquiry linking tests passed!");
