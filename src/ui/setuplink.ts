// Tautan pengaturan yang bisa dibagikan: seed, peta, bot, dan doktrin ikut
// terbawa lewat query string sehingga teman bisa membuka konfigurasi yang sama.
import { DOCTRINES, MAP_SIZES } from '../core/types.ts';
import type { Difficulty, Doctrine, MapId, MapStyle } from '../core/types.ts';

export interface SharedSetup {
  bots: number;
  difficulty: Difficulty;
  size: keyof typeof MAP_SIZES;
  style: MapStyle;
  seed: string;
  map: MapId;
  nation: number; // -1 = acak
  doctrine: Doctrine;
}

const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const STYLES: readonly MapStyle[] = ['continent', 'highland', 'open'];
const MAPS: readonly MapId[] = ['random', 'world', 'mideast', 'europe'];
const DOCTRINE_IDS = DOCTRINES.map((d) => d.id);
const SIZES = Object.keys(MAP_SIZES) as (keyof typeof MAP_SIZES)[];
const MAX_BOTS = 15;

/** Nilai valid dari `params`, atau `fallback` bila kosong/tidak dikenal. */
function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * Baca pengaturan dari query string. Nilai yang tidak valid diabaikan supaya
 * tautan rusak tetap membuka menu dengan aman.
 */
export function parseSetupParams(params: URLSearchParams, defaults: SharedSetup): SharedSetup {
  const out: SharedSetup = { ...defaults };

  const bots = Number(params.get('bots'));
  if (Number.isInteger(bots)) out.bots = Math.min(MAX_BOTS, Math.max(1, bots));

  out.difficulty = pick(params.get('difficulty'), DIFFICULTIES, defaults.difficulty);
  out.style = pick(params.get('style'), STYLES, defaults.style);
  out.map = pick(params.get('map'), MAPS, defaults.map);
  out.doctrine = pick(params.get('doctrine'), DOCTRINE_IDS, defaults.doctrine);

  const size = params.get('size');
  if (size && (SIZES as string[]).includes(size)) out.size = size as keyof typeof MAP_SIZES;

  const seed = (params.get('seed') ?? '').replace(/\D/g, '').slice(0, 9);
  if (seed) out.seed = seed;

  const nation = Number(params.get('nation'));
  if (Number.isInteger(nation) && nation >= -1 && nation <= MAX_BOTS) out.nation = nation;

  return out;
}

/** Apakah tautan membawa pengaturan yang bisa dipakai? */
export function hasSetupParams(params: URLSearchParams): boolean {
  return ['bots', 'difficulty', 'size', 'style', 'seed', 'map', 'nation', 'doctrine'].some((k) =>
    params.has(k),
  );
}

/** Query string pengaturan; seed kosong dan bangsa acak tidak ikut ditulis. */
export function setupQuery(o: SharedSetup): string {
  const q = new URLSearchParams();
  q.set('bots', String(o.bots));
  q.set('difficulty', o.difficulty);
  q.set('map', o.map);
  q.set('doctrine', o.doctrine);
  if (o.map === 'random') {
    q.set('size', o.size);
    q.set('style', o.style);
    if (o.seed) q.set('seed', o.seed);
  }
  if (o.nation >= 0) q.set('nation', String(o.nation));
  return q.toString();
}
