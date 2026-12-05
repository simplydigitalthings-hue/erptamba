/**
 * SMART ERP - Engineering Drawing Storage & Validation Engine
 * Persists CAD drawings (PDF, PNG, JPG, WEBP) in PostgreSQL with magic-byte verification.
 */

const BLOCKED_EXTENSIONS = [
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.vbs', '.msi', '.jar',
  '.html', '.htm', '.xhtml', '.shtml', '.php', '.phtml', '.svg',
  '.js', '.mjs', '.cgi', '.pl', '.py', '.rb', '.asp', '.aspx'
];

/**
 * Validate buffer magic bytes and extension against permitted drawing formats.
 * Returns { mimeType, ext } or null if unsupported/unsafe.
 */
function detectDrawingMime(buffer, filename) {
  if (!buffer || buffer.length < 12) return null;
  const cleanName = String(filename || '').trim();
  const lower = cleanName.toLowerCase();

  if (BLOCKED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return null;

  // PDF: %PDF-
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    if (!lower.endsWith('.pdf')) return null;
    return { mimeType: 'application/pdf', ext: '.pdf' };
  }
  // PNG: \x89PNG\r\n\x1a\n
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    if (!lower.endsWith('.png')) return null;
    return { mimeType: 'image/png', ext: '.png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    if (!lower.endsWith('.jpg') && !lower.endsWith('.jpeg')) return null;
    return { mimeType: 'image/jpeg', ext: '.jpg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    if (!lower.endsWith('.webp')) return null;
    return { mimeType: 'image/webp', ext: '.webp' };
  }

  return null;
}

/**
 * Store a verified engineering drawing in PostgreSQL.
 */
async function saveDrawing(pool, { factoryId, yearLabel, fileName, buffer, uploadedBy }) {
  const detected = detectDrawingMime(buffer, fileName);
  if (!detected) {
    throw new Error('Unsupported or invalid drawing file. Only PDF, PNG, JPG, and WEBP drawings are allowed.');
  }

  const safeName = String(fileName || `drawing${detected.ext}`)
    .replace(/["\\\r\n]/g, '')
    .slice(0, 180) || `drawing${detected.ext}`;

  const res = await pool.query(
    `INSERT INTO engineering_drawings (
       factory_id, year_label, file_name, mime_type, file_size, file_data, uploaded_by
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING drawing_id, file_name, mime_type, file_size, uploaded_by, created_at`,
    [
      Number(factoryId) || 1,
      String(yearLabel || '2026-27'),
      safeName,
      detected.mimeType,
      buffer.length,
      buffer,
      String(uploadedBy || '')
    ]
  );
  return res.rows[0];
}

/**
 * Fetch drawing record (including binary file_data) scoped to factoryId.
 */
async function getDrawingById(pool, { factoryId, drawingId }) {
  const did = Number(drawingId) || 0;
  if (!did) return null;
  const res = await pool.query(
    `SELECT drawing_id, factory_id, file_name, mime_type, file_size, file_data, uploaded_by, created_at
     FROM engineering_drawings
     WHERE factory_id = $1 AND drawing_id = $2
     LIMIT 1`,
    [Number(factoryId) || 1, did]
  );
  return res.rowCount ? res.rows[0] : null;
}

/**
 * Remove an engineering_drawings row only if no recipe or traveler still references it.
 */
async function deleteDrawingIfUnreferenced(pool, { factoryId, drawingId }) {
  const fid = Number(factoryId) || 1;
  const did = Number(drawingId) || 0;
  if (!did) return;

  await pool.query(
    `DELETE FROM engineering_drawings d
     WHERE d.factory_id = $1 AND d.drawing_id = $2
       AND NOT EXISTS (
         SELECT 1 FROM machine_setup_recipes r WHERE r.factory_id = $1 AND r.drawing_file_id = $2
       )
       AND NOT EXISTS (
         SELECT 1 FROM prodn_traveler t WHERE t.factory_id = $1 AND t.drawing_file_id = $2
       )
       AND NOT EXISTS (
         SELECT 1 FROM item_attachments ia WHERE ia.factory_id = $1 AND ia.drawing_file_id = $2
       )`,
    [fid, did]
  );
}

module.exports = {
  detectDrawingMime,
  saveDrawing,
  getDrawingById,
  deleteDrawingIfUnreferenced
};
