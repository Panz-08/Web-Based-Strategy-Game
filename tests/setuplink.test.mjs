import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSetupParams, parseSetupParams, setupQuery } from '../src/ui/setuplink.ts';

const defaults = {
  bots: 7,
  difficulty: 'normal',
  size: 'medium',
  style: 'continent',
  seed: '',
  map: 'world',
  nation: -1,
  doctrine: 'balanced',
};

test('parseSetupParams membaca tautan pengaturan lengkap', () => {
  const params = new URLSearchParams(
    'bots=11&difficulty=hard&size=large&style=highland&seed=123456&map=random&nation=4&doctrine=naval',
  );
  assert.deepEqual(parseSetupParams(params, defaults), {
    bots: 11,
    difficulty: 'hard',
    size: 'large',
    style: 'highland',
    seed: '123456',
    map: 'random',
    nation: 4,
    doctrine: 'naval',
  });
});

test('parseSetupParams mengabaikan nilai rusak dan membatasi bot', () => {
  const params = new URLSearchParams('bots=999&difficulty=mustahil&size=raksasa&style=x&map=bulan&nation=99&doctrine=entah');
  const out = parseSetupParams(params, defaults);
  assert.equal(out.bots, 15);
  assert.equal(out.difficulty, 'normal');
  assert.equal(out.size, 'medium');
  assert.equal(out.style, 'continent');
  assert.equal(out.map, 'world');
  assert.equal(out.nation, -1);
  assert.equal(out.doctrine, 'balanced');

  assert.equal(parseSetupParams(new URLSearchParams('bots=0'), defaults).bots, 1);
  assert.equal(parseSetupParams(new URLSearchParams('bots=abc'), defaults).bots, 7);
});

test('seed hanya berisi angka dan maksimal 9 digit', () => {
  const out = parseSetupParams(new URLSearchParams('seed=ab12cd3456789'), defaults);
  assert.equal(out.seed, '123456789');
});

test('setupQuery bisa dibaca kembali oleh parseSetupParams', () => {
  const setup = {
    bots: 9,
    difficulty: 'easy',
    size: 'small',
    style: 'open',
    seed: '424242',
    map: 'random',
    nation: 2,
    doctrine: 'industrialist',
  };
  const roundTrip = parseSetupParams(new URLSearchParams(setupQuery(setup)), defaults);
  assert.deepEqual(roundTrip, setup);
});

test('peta bawaan tidak menulis ukuran, gaya, dan seed', () => {
  const q = new URLSearchParams(
    setupQuery({ ...defaults, map: 'europe', size: 'large', style: 'open', seed: '777' }),
  );
  assert.equal(q.get('map'), 'europe');
  assert.equal(q.get('size'), null);
  assert.equal(q.get('style'), null);
  assert.equal(q.get('seed'), null);
  assert.equal(q.get('nation'), null);
});

test('hasSetupParams hanya benar bila ada kunci pengaturan', () => {
  assert.equal(hasSetupParams(new URLSearchParams('')), false);
  assert.equal(hasSetupParams(new URLSearchParams('join=ABCD')), false);
  assert.equal(hasSetupParams(new URLSearchParams('seed=5')), true);
  assert.equal(hasSetupParams(new URLSearchParams('doctrine=diplomat')), true);
});
