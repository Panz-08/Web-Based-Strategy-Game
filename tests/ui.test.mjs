// Regresi UI: panel diplomasi harus selalu punya jalan keluar yang jelas di layar sentuh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('panel diplomasi punya scrim, gagang geser, dan tombol tutup besar', () => {
  assert.match(html, /id="diploScrim"/);
  assert.match(html, /id="diploClose"[^>]*aria-label="Tutup diplomasi"/);
  assert.match(html, /class="grab"/);
  assert.match(css, /#diplo header\s*\{[^}]*position:\s*sticky/s);
  assert.match(css, /#diplo header button\s*\{[^}]*min-width:\s*44px/s);
  assert.match(css, /\.scrim\s*\{[^}]*position:\s*fixed/s);
});

test('panel bangun & riset memakai header lengket dan tombol tutup sentuh', () => {
  assert.match(css, /#buildPanel header,[\s\S]*?#techPanel header\s*\{[^}]*position:\s*sticky/);
  assert.match(css, /#techPanel header \.ghost\s*\{[^}]*min-width:\s*44px/s);
});
