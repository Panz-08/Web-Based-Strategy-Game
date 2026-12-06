// Regresi: ibu kota baru harus pindah ke komponen wilayah terbesar agar wilayah utama tidak
// mendadak dianggap terputus setelah ibu kota lama direbut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/core/sim.ts';
import { F_CAPITAL, T_WATER } from '../src/core/types.ts';

function mk(seed = 4, w = 20, h = 20) {
  return new Sim({
    seed,
    width: w,
    height: h,
    style: 'open',
    players: [
      { id: 1, name: 'P1', kind: 'human' },
      { id: 2, name: 'P2', kind: 'human' },
    ],
  });
}

test('ibu kota pindah ke komponen wilayah terbesar, bukan kantong kecil di tengah', () => {
  const sim = mk();
  const p = sim.players[1];

  // Peta buatan: semua daratan, tanpa pemilik.
  sim.terrain.fill(1);
  sim.owner.fill(0);
  sim.feat.fill(0);

  // Cincin besar 11x11 dengan lubang 5x5 (96 sel) + pulau kecil 3x3 di tengah lubang (9 sel).
  // Keduanya punya titik tengah yang sama, jadi cara lama (sel terdekat titik tengah)
  // akan memilih pulau kecil dan membuat 96 sel cincin terputus.
  const ring = [];
  const island = [];
  for (let y = 1; y <= 11; y++) {
    for (let x = 1; x <= 11; x++) {
      const inHole = x >= 4 && x <= 8 && y >= 4 && y <= 8;
      if (!inHole) ring.push(y * sim.w + x);
    }
  }
  for (let y = 5; y <= 7; y++) for (let x = 5; x <= 7; x++) island.push(y * sim.w + x);
  assert.equal(ring.length, 96);
  assert.equal(island.length, 9);

  for (const c of [...ring, ...island]) sim.owner[c] = 1;
  p.cells = ring.length + island.length;
  p.capital = -1; // ibu kota lama baru saja direbut

  // Pastikan pemain 2 tidak punya wilayah agar tidak mengganggu perhitungan.
  sim.players[2].cells = 0;

  sim.recompute();

  const cap = p.capital;
  assert.ok(cap >= 0, 'ibu kota baru harus ada');
  assert.ok(!island.includes(cap), 'ibu kota tidak boleh mendarat di pulau kecil');
  assert.equal(sim.feat[cap], F_CAPITAL);
  assert.equal(p.linkedCells, ring.length, 'seluruh cincin besar tetap terhubung');
  assert.ok(island.every((c) => sim.linked[c] === 0), 'pulau kecil yang terpisah memang terputus');
});

test('ibu kota baru tetap di komponen terbesar walau ada beberapa kantong', () => {
  const sim = mk(9);
  const p = sim.players[1];
  sim.terrain.fill(1);
  sim.owner.fill(0);
  sim.feat.fill(0);

  const comps = [
    { x: 1, y: 1, w: 6, h: 6 }, // 36 sel
    { x: 10, y: 1, w: 4, h: 4 }, // 16 sel
    { x: 10, y: 10, w: 2, h: 2 }, // 4 sel
  ];
  const cells = [];
  for (const b of comps) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        const c = y * sim.w + x;
        cells.push(c);
        sim.owner[c] = 1;
      }
    }
  }
  p.cells = cells.length;
  p.capital = -1;
  sim.players[2].cells = 0;
  sim.recompute();

  const large = comps[0];
  const inLarge = (c) => {
    const x = c % sim.w;
    const y = Math.floor(c / sim.w);
    return x >= large.x && x < large.x + large.w && y >= large.y && y < large.y + large.h;
  };
  assert.ok(inLarge(p.capital), 'ibu kota harus di komponen 36 sel');
  assert.equal(p.linkedCells, 36);
});

test('ibu kota baru menghitung pulau yang tersambung jalur pelayaran sebagai satu jaringan', () => {
  const sim = mk(17);
  const p = sim.players[1];
  sim.terrain.fill(T_WATER);
  sim.owner.fill(0);
  sim.feat.fill(0);

  // Tiga pulau: A 25 sel, B 16 sel, C 16 sel. B--C tersambung jalur pelayaran (32 sel),
  // jadi jaringan B+C lebih besar daripada A dan ibu kota harus pindah ke B atau C.
  const put = (x0, y0, w, h, out) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const c = y * sim.w + x;
        sim.terrain[c] = 1;
        sim.owner[c] = 1;
        out.push(c);
      }
    }
  };
  const a = [];
  const b = [];
  const c = [];
  put(1, 1, 5, 5, a);
  put(10, 1, 4, 4, b);
  put(10, 10, 4, 4, c);
  p.cells = a.length + b.length + c.length;
  p.capital = -1;
  sim.players[2].cells = 0;
  sim.seaLinks = [{ owner: 1, a: b[0], b: c[0] }];

  sim.recompute();

  assert.ok(b.includes(p.capital) || c.includes(p.capital), 'ibu kota di jaringan pulau terbesar');
  assert.ok(!a.includes(p.capital), 'bukan di pulau A yang lebih kecil');
  assert.equal(p.linkedCells, b.length + c.length);
  assert.ok(a.every((cell) => sim.linked[cell] === 0), 'pulau A tetap terputus');
});
