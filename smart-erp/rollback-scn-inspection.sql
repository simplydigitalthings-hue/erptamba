-- ============================================================================
-- TAMBA ERP - ROLLBACK SCRIPT FOR INCOMING INSPECTION ON MATERIAL INSPECTION & ACCEPTANCE (SCN)
-- ============================================================================
-- Removes the per-line inspection results saved with Purchase Store Credit Notes.
-- purchase / purchase_sub (accepted and rejected quantities) are untouched.
-- Also remove the CREATE TABLE scn_purch_insp block from db.js, or it is recreated on start.
-- ============================================================================

DROP TABLE IF EXISTS scn_purch_insp;
