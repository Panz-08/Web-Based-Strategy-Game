import test from 'node:test';
import assert from 'node:assert/strict';
import { CFG, Sim } from '../src/core/sim.ts';
import { TECHS, TPS } from '../src/core/types.ts';

function mkSetup(seed, n = 2) {
  return {
    seed,
    width: 80,
    height: 52,
    style: 'open',
    players: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'P' + (i + 1), kind: 'human', difficulty: 'normal' })),
  };
}

function stepN(sim, ticks, cmds = []) {
  for (let i = 0; i < ticks; i++) sim.step(cmds);
}

test('riset memotong emas, menambah tech, dan mengirim event', () => {
  const sim = new Sim(mkSetup(51));
  const p = sim.players[1];
  p.gold = 1000;
  const before = p.gold;
  sim.drainEvents();

  sim.step([{ t: 'tech', p: 1, tech: 'farming' }]);

  assert.deepEqual(p.techs, ['farming']);
  assert.ok(Math.abs(before - p.gold - sim.researchCost('farming')) < 2, 'emas terpotong sesuai biaya');
  const ev = sim.drainEvents().filter((e) => e.k === 'tech');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].owner, 1);
  assert.equal(ev[0].tech, 'farming');
});

test('tidak bisa riset dua kali, emas kurang, atau tech tak dikenal', () => {
  const sim = new Sim(mkSetup(52));
  const p = sim.players[1];
  p.gold = 1000;
  sim.step([{ t: 'tech', p: 1, tech: 'farming' }]);

  assert.match(sim.researchError(p, 'farming'), /sudah diteliti/);
  sim.step([{ t: 'tech', p: 1, tech: 'farming' }]);
  assert.deepEqual(p.techs, ['farming'], 'tidak dobel');

  p.gold = 0;
  assert.match(sim.researchError(p, 'industry'), /Emas kurang/);
  sim.step([{ t: 'tech', p: 1, tech: 'industry' }]);
  assert.ok(!p.techs.includes('industry'), 'emas kurang tidak menambah tech');

  assert.match(sim.researchError(p, 'nuklir-imajiner'), /tidak dikenal/);
});

test('efek teknologi benar-benar diterapkan', () => {
  const sim = new Sim(mkSetup(53));
  const p = sim.players[1];
  p.gold = 5000;
  sim.step([]);
  const income0 = p.goldIncome;
  const cap0 = p.cap;
  const city0 = sim.buildCost(p, 'city');
  const nuke0 = sim.nukeCost(p);
  const cd0 = sim.nukeCd(p);

  sim.step([{ t: 'tech', p: 1, tech: 'farming' }]);
  assert.ok(p.goldIncome > income0 * 1.19, 'farming menaikkan pendapatan emas ~20%');

  sim.step([{ t: 'tech', p: 1, tech: 'conscription' }]);
  assert.ok(p.cap > cap0 * 1.11, 'conscription menaikkan batas pasukan ~12%');

  sim.step([{ t: 'tech', p: 1, tech: 'industry' }]);
  assert.ok(sim.buildCost(p, 'city') < city0, 'industry menurunkan biaya bangunan');
  assert.equal(sim.buildCost(p, 'city'), Math.floor(city0 * 0.88), 'potongan industri 12%');

  sim.step([{ t: 'tech', p: 1, tech: 'rocketry' }]);
  assert.equal(sim.nukeCost(p), Math.floor(CFG.nukeCost * 0.75), 'roketry memotong biaya nuklir 25%');
  assert.equal(sim.nukeCd(p), Math.floor(cd0 * 0.7), 'roketry memotong pendinginan 30%');
});

test('logistik mempercepat pemulihan moral', () => {
  const a = new Sim(mkSetup(54));
  const b = new Sim(mkSetup(54));
  for (const sim of [a, b]) {
    sim.players[1].gold = 1000;
    sim.players[1].morale = 0.5;
    sim.players[1].lossAt = -CFG.moraleCalm - 1;
  }
  b.step([{ t: 'tech', p: 1, tech: 'logistics' }]);
  b.players[1].morale = 0.5;
  b.players[1].lossAt = -CFG.moraleCalm - 1;
  stepN(a, TPS);
  stepN(b, TPS);
  assert.ok(b.players[1].morale > a.players[1].morale, 'logistik memulihkan moral lebih cepat');
});

test('save/restore mempertahankan tech dan save lama memakai fallback kosong', () => {
  const sim = new Sim(mkSetup(55));
  sim.players[1].gold = 1000;
  sim.step([{ t: 'tech', p: 1, tech: 'farming' }]);
  sim.step([{ t: 'tech', p: 1, tech: 'logistics' }]);

  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const b = new Sim(mkSetup(55));
  b.restore(snap);
  assert.deepEqual(b.players[1].techs, ['farming', 'logistics']);
  assert.equal(sim.checksum(), b.checksum(), 'checksum sama setelah restore');

  stepN(sim, TPS);
  stepN(b, TPS);
  assert.equal(sim.checksum(), b.checksum(), 'lanjutan tetap deterministik');

  const old = JSON.parse(JSON.stringify(snap));
  delete old.players[0].techs;
  const c = new Sim(mkSetup(55));
  c.restore(old);
  assert.deepEqual(c.players[1].techs, [], 'save lama tanpa techs tetap bisa dimuat');
  assert.ok(TECHS.length >= 5);
});
