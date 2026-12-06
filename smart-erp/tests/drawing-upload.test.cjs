const test = require('node:test');
const assert = require('node:assert/strict');

const { detectDrawingMime } = require('../drawing-engine');
const { saveRecipe, generateSetupSheetHtml } = require('../setup-recipe-engine');
const { renderTravelerPrintHtml } = require('../traveler-engine');

test('detectDrawingMime accepts verified PDF, PNG, JPG, and WEBP magic bytes', () => {
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n', 'ascii');
  assert.deepEqual(detectDrawingMime(pdf, 'valve-body.pdf'), { mimeType: 'application/pdf', ext: '.pdf' });

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.deepEqual(detectDrawingMime(png, 'part-drg.PNG'), { mimeType: 'image/png', ext: '.png' });

  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  assert.deepEqual(detectDrawingMime(jpg, 'photo.jpeg'), { mimeType: 'image/jpeg', ext: '.jpg' });

  const webp = Buffer.from('RIFF\x24\x00\x00\x00WEBP', 'latin1');
  assert.deepEqual(detectDrawingMime(webp, 'cad.webp'), { mimeType: 'image/webp', ext: '.webp' });
});

test('detectDrawingMime rejects mismatched extensions, SVGs, and scripts', () => {
  const htmlFakePng = Buffer.from('<script>alert(1)</script>', 'utf8');
  assert.equal(detectDrawingMime(htmlFakePng, 'evil.png'), null);

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
  assert.equal(detectDrawingMime(svg, 'drawing.svg'), null);

  const pdfWithExe = Buffer.from('%PDF-1.7\n1 0 obj\n', 'ascii');
  assert.equal(detectDrawingMime(pdfWithExe, 'drawing.pdf.exe'), null);
  assert.equal(detectDrawingMime(pdfWithExe, 'drawing.html'), null);
});

test('saveRecipe keeps blank optional fields empty instead of injecting dummy defaults', async () => {
  const queries = [];
  const mockPool = {
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (sql.includes('INSERT INTO machine_setup_recipes')) {
        return { rowCount: 1, rows: [{ recipe_id: 99 }] };
      }
      if (sql.includes('FROM machine_setup_recipes r')) {
        return {
          rowCount: 1,
          rows: [{
            recipe_id: 99,
            recipe_code: 'RCP-15',
            item_code: '15',
            item_name: '15.00 R Rod',
            machine_category: 'CNC_TURNING',
            mach_name: 'CNC-01',
            collet_spec: 'Round 16mm',
            cycle_time_seconds: 12,
            tooling_layout: []
          }]
        };
      }
      return { rowCount: 0, rows: [] };
    }
  };

  const saved = await saveRecipe(mockPool, {
    factoryId: 1,
    yearLabel: '2026-27',
    recipeData: {
      recipe_code: 'RCP-15',
      item_code: '15',
      item_name: '15.00 R Rod',
      machine_category: 'CNC_TURNING',
      mach_name: 'CNC-01',
      collet_spec: 'Round 16mm',
      cycle_time_seconds: '12',
      cnc_program_no: '',
      bar_feeder_stop_mm: '',
      setup_time_mins: '',
      spindle_rpm: '',
      cutting_feed: '',
      parting_blade_width_mm: '',
      tooling_layout: [{ station: 'T01', operation: '', holder: '', insert_spec: '', grade: '', notes: '' }]
    }
  });

  assert.equal(saved.recipe_id, 99);
  const insertCall = queries.find((q) => q.sql.includes('INSERT INTO machine_setup_recipes'));
  assert.ok(insertCall, 'INSERT must run');
  // Optional bar_feeder_stop_mm, setup_time_mins, spindle_rpm, cutting_feed, parting_blade_width_mm must be null; cnc_program_no must be ''
  assert.equal(insertCall.params[10], null); // bar_feeder_stop_mm
  assert.equal(insertCall.params[14], '');   // cnc_program_no
  assert.equal(insertCall.params[16], null); // setup_time_mins
  assert.equal(insertCall.params[17], null); // spindle_rpm
  assert.equal(insertCall.params[18], null); // cutting_feed
  assert.equal(insertCall.params[20], null); // parting_blade_width_mm
  assert.equal(insertCall.params[23], '[]'); // empty station row filtered out
});

test('Setup Sheet & Route Card print templates handle blank fields and embedded image drawings', async () => {
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const setupHtml = await generateSetupSheetHtml(
    {
      recipe_code: 'RCP-MIN',
      item_code: 'PART-1',
      item_name: 'Minimal Part',
      machine_category: 'CNC_TURNING',
      mach_name: 'CNC-02',
      collet_spec: 'Collet 173E',
      cycle_time_seconds: 10,
      tooling_layout: [],
      drawing_file_name: 'part-1.png',
      drawing_mime_type: 'image/png'
    },
    { comp_name: 'TEST CO' },
    { file_name: 'part-1.png', mime_type: 'image/png', file_data: pngBytes }
  );
  assert.ok(setupHtml.includes('Engineering Drawing Reference (part-1.png)'));
  assert.ok(setupHtml.includes('data:image/png;base64,'));

  const travelerHtml = await renderTravelerPrintHtml({
    traveler: {
      traveler_no: 'TRV-2627-0001',
      part_code: 'PART-1',
      part_name: 'Minimal Part',
      planned_qty: 100,
      drawing_source: 'RECIPE',
      drawing_recipe_code: 'RCP-MIN',
      drawing_file_name: 'part-1.png',
      stages: []
    },
    companyInfo: { print_head: 'TEST CO' },
    origin: 'https://sandbox.tambahq.in',
    drawing: { file_name: 'part-1.png', mime_type: 'image/png', file_data: pngBytes }
  });
  assert.ok(travelerHtml.includes('Linked from Recipe RCP-MIN'));
  assert.ok(travelerHtml.includes('data:image/png;base64,'));
});
