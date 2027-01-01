#!/usr/bin/env node
/**
 * Build-time puzzle dataset converter for Levi's Castle.
 *
 * Converts either:
 *   1. Official Lichess CC0 CSV dump (`lichess_db_puzzle.csv` from
 *      https://database.lichess.org/lichess_db_puzzle.csv.zst), OR
 *   2. Pre-converted CC0 JSON pack (e.g. `statico/chess-puzzles` compact
 *      `{ i, f, m, r, t }` or standard `{ id, fen, moves, rating, themes }`)
 *
 * into normalized rating-band JSON shards plus `index.json` under
 * `preview-web/public/puzzles/`.
 *
 * Output puzzle schema:
 *   {
 *     id: string,
 *     fen: string,
 *     moves: string[],       // UCI moves (moves[0] is opponent setup move)
 *     rating: number,
 *     themes: string[],
 *     openingTags?: string[]
 *   }
 *
 * Examples:
 *   node scripts/build-puzzles.mjs --input lichess_db_puzzle.csv --limit 2000
 *   zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-puzzles.mjs --stdin --limit 5000
 *   node scripts/build-puzzles.mjs --json /tmp/statico_puzzles.json --limit 1000
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { Chess } from 'chess.js';

const BANDS = [
  { id: 'band-0400-1199', label: 'Under 1200', minRating: 400, maxRating: 1199 },
  { id: 'band-1200-1599', label: '1200–1599', minRating: 1200, maxRating: 1599 },
  { id: 'band-1600-1999', label: '1600–1999', minRating: 1600, maxRating: 1999 },
  { id: 'band-2000-2399', label: '2000–2399', minRating: 2000, maxRating: 2399 },
  { id: 'band-2400-plus', label: '2400+', minRating: 2400, maxRating: 3500 },
];

const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function parseArgs(argv) {
  const opts = {
    input: null,
    json: null,
    stdin: false,
    out: path.resolve('preview-web/public/puzzles'),
    limit: 1000,
    minPlays: 500,
    minPopularity: 80,
    minOpening: 100,
    urlPrefix: '/puzzles',
    source: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[i];
    };
    if (arg === '--input') opts.input = next();
    else if (arg === '--json') opts.json = next();
    else if (arg === '--stdin') opts.stdin = true;
    else if (arg === '--out') opts.out = path.resolve(next());
    else if (arg === '--limit') opts.limit = Number(next());
    else if (arg === '--min-plays') opts.minPlays = Number(next());
    else if (arg === '--min-popularity') opts.minPopularity = Number(next());
    else if (arg === '--min-opening') opts.minOpening = Number(next());
    else if (arg === '--url-prefix') opts.urlPrefix = next().replace(/\/+$/, '');
    else if (arg === '--source') opts.source = next();
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/build-puzzles.mjs (--input file.csv | --stdin | --json file.json) [--out dir] [--limit 1000] [--min-plays 500] [--min-popularity 80] [--min-opening 100]');
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  const modes = [opts.input, opts.json, opts.stdin].filter(Boolean).length;
  if (modes !== 1) {
    throw new Error('Specify exactly one of --input <csv>, --json <json>, or --stdin.');
  }
  if (!Number.isInteger(opts.limit) || opts.limit < 1 || opts.limit > 50000) {
    throw new Error(`Invalid --limit: ${opts.limit} (expected 1..50000)`);
  }
  return opts;
}

/** Deterministic FNV-1a hash so sampling is reproducible across runs. */
function stableHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Parse one CSV line honoring RFC-4180 double quotes. */
function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function validateAndNormalizePuzzle(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id ?? '').trim();
  const fenRaw = String(raw.fen ?? '').trim();
  if (!id || !fenRaw) return null;

  const movesRaw = Array.isArray(raw.moves)
    ? raw.moves.map((m) => String(m).trim().toLowerCase()).filter(Boolean)
    : typeof raw.moves === 'string'
    ? raw.moves.trim().toLowerCase().split(/\s+/).filter(Boolean)
    : [];
  if (movesRaw.length < 2) return null; // Require setup move + >= 1 reply move

  const rating = Math.round(Number(raw.rating));
  if (!Number.isFinite(rating) || rating < 400 || rating > 3500) return null;

  let chess;
  try {
    chess = new Chess(fenRaw);
  } catch {
    return null;
  }
  const canonicalFen = chess.fen();
  const validatedMoves = [];
  for (const uci of movesRaw) {
    if (!UCI_RE.test(uci)) return null;
    try {
      const mv = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      });
      if (!mv) return null;
      validatedMoves.push(`${mv.from}${mv.to}${mv.promotion ?? ''}`);
    } catch {
      return null;
    }
  }

  const themes = Array.isArray(raw.themes)
    ? Array.from(new Set(raw.themes.map((t) => String(t).trim()).filter(Boolean))).slice(0, 12)
    : typeof raw.themes === 'string'
    ? Array.from(new Set(raw.themes.trim().split(/\s+/).filter(Boolean))).slice(0, 12)
    : [];

  const openingTags = Array.isArray(raw.openingTags)
    ? Array.from(new Set(raw.openingTags.map((t) => String(t).trim()).filter(Boolean))).slice(0, 8)
    : typeof raw.openingTags === 'string'
    ? Array.from(new Set(raw.openingTags.trim().split(/\s+/).filter(Boolean))).slice(0, 8)
    : [];

  const normalized = {
    id,
    fen: canonicalFen,
    moves: validatedMoves,
    rating,
    themes,
  };
  if (openingTags.length > 0) {
    normalized.openingTags = openingTags;
  }
  return normalized;
}

function bandForRating(rating) {
  for (const b of BANDS) {
    if (rating >= b.minRating && rating <= b.maxRating) return b.id;
  }
  return rating < 1200 ? BANDS[0].id : BANDS[BANDS.length - 1].id;
}

async function readCsvStream(stream, opts) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let colMap = null;
  let scanned = 0;
  let filtered = 0;
  let invalid = 0;
  const seen = new Set();
  const candidates = new Map(BANDS.map((b) => [b.id, []]));
  const perBandCap = Math.max(400, Math.ceil((opts.limit / BANDS.length) * 6));

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cols = splitCsvLine(trimmed);
    if (!colMap) {
      const lower = cols.map((c) => c.trim().toLowerCase());
      if (lower.includes('puzzleid') && lower.includes('fen') && lower.includes('moves')) {
        colMap = {};
        lower.forEach((name, idx) => {
          colMap[name] = idx;
        });
        continue;
      }
      // Headerless standard Lichess column order
      colMap = {
        puzzleid: 0,
        fen: 1,
        moves: 2,
        rating: 3,
        ratingdeviation: 4,
        popularity: 5,
        nbplays: 6,
        themes: 7,
        gameurl: 8,
        openingtags: 9,
      };
    }

    scanned += 1;
    const nbPlaysIdx = colMap.nbplays;
    const popIdx = colMap.popularity;
    const nbPlays = nbPlaysIdx !== undefined ? Number(cols[nbPlaysIdx]) : opts.minPlays;
    const popularity = popIdx !== undefined ? Number(cols[popIdx]) : opts.minPopularity;
    if (
      (Number.isFinite(nbPlays) && nbPlays < opts.minPlays) ||
      (Number.isFinite(popularity) && popularity < opts.minPopularity)
    ) {
      filtered += 1;
      continue;
    }

    const id = cols[colMap.puzzleid]?.trim();
    if (!id || seen.has(id)) continue;

    const rating = Math.round(Number(cols[colMap.rating]));
    if (!Number.isFinite(rating) || rating < 400 || rating > 3500) {
      invalid += 1;
      continue;
    }

    const bandId = bandForRating(rating);
    const bucket = candidates.get(bandId);
    const score = (Number.isFinite(popularity) ? popularity * 1000 : 0) +
      Math.min(Number.isFinite(nbPlays) ? nbPlays : 0, 100000) / 100 -
      (stableHash(id) % 500);

    // Keep bucket bounded in memory for multi-million-row dumps
    if (bucket.length >= perBandCap && score <= bucket[bucket.length - 1]._score) {
      continue;
    }

    const raw = {
      id,
      fen: cols[colMap.fen],
      moves: cols[colMap.moves],
      rating,
      themes: colMap.themes !== undefined ? cols[colMap.themes] : '',
      openingTags: colMap.openingtags !== undefined ? cols[colMap.openingtags] : '',
    };
    const puz = validateAndNormalizePuzzle(raw);
    if (!puz) {
      invalid += 1;
      continue;
    }
    seen.add(id);
    puz._score = score;
    bucket.push(puz);
    if (bucket.length > perBandCap * 1.2) {
      bucket.sort((a, b) => b._score - a._score);
      bucket.length = perBandCap;
    }
  }

  return { candidates, scanned, filtered, invalid };
}

function readJsonFile(jsonPath) {
  const raw = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray(raw.puzzles)
    ? raw.puzzles
    : null;
  if (!list) {
    throw new Error('JSON input must be an array or { "puzzles": [...] } object.');
  }

  let scanned = 0;
  let invalid = 0;
  const seen = new Set();
  const candidates = new Map(BANDS.map((b) => [b.id, []]));

  for (const entry of list) {
    scanned += 1;
    // Support both standard schema and compact statico/chess-puzzles schema { i, f, m, r, t }
    const normalizedInput = entry && typeof entry === 'object'
      ? {
          id: entry.id ?? entry.i,
          fen: entry.fen ?? entry.f,
          moves: entry.moves ?? entry.m,
          rating: entry.rating ?? entry.r,
          themes: entry.themes ?? entry.t,
          openingTags: entry.openingTags ?? entry.o,
        }
      : null;
    const puz = validateAndNormalizePuzzle(normalizedInput);
    if (!puz || seen.has(puz.id)) {
      invalid += 1;
      continue;
    }
    seen.add(puz.id);
    puz._score = stableHash(puz.id);
    candidates.get(bandForRating(puz.rating)).push(puz);
  }

  return { candidates, scanned, filtered: 0, invalid };
}

function isOpeningPuzzle(p) {
  return (
    (Array.isArray(p.themes) && p.themes.includes('opening')) ||
    (Array.isArray(p.openingTags) && p.openingTags.length > 0)
  );
}

function selectBalanced(candidates, limit, minOpening) {
  // Sort each band deterministically
  for (const list of candidates.values()) {
    list.sort((a, b) => b._score - a._score);
  }

  const baseTarget = Math.floor(limit / BANDS.length);
  const selected = new Map(BANDS.map((b) => [b.id, []]));
  const used = new Set();

  // Pass 1: reserve opening-tagged puzzles first so the Openings tab stays rich
  let openingPicked = 0;
  const openingTarget = Math.min(minOpening, Math.floor(limit * 0.25));
  for (const b of BANDS) {
    const cap = Math.max(1, Math.ceil(openingTarget / BANDS.length));
    let taken = 0;
    for (const p of candidates.get(b.id)) {
      if (openingPicked >= openingTarget || taken >= cap) break;
      if (!isOpeningPuzzle(p) || used.has(p.id)) continue;
      selected.get(b.id).push(p);
      used.add(p.id);
      taken += 1;
      openingPicked += 1;
    }
  }
  // If some bands had fewer opening puzzles, top up from remaining bands
  if (openingPicked < openingTarget) {
    for (const b of BANDS) {
      for (const p of candidates.get(b.id)) {
        if (openingPicked >= openingTarget) break;
        if (!isOpeningPuzzle(p) || used.has(p.id)) continue;
        if (selected.get(b.id).length >= baseTarget) continue;
        selected.get(b.id).push(p);
        used.add(p.id);
        openingPicked += 1;
      }
    }
  }

  // Pass 2: fill each band up to its balanced target
  let total = Array.from(selected.values()).reduce((sum, arr) => sum + arr.length, 0);
  for (const b of BANDS) {
    const target = selected.get(b.id);
    for (const p of candidates.get(b.id)) {
      if (target.length >= baseTarget || total >= limit) break;
      if (used.has(p.id)) continue;
      target.push(p);
      used.add(p.id);
      total += 1;
    }
  }

  // Pass 3: distribute any remainder round-robin across bands with leftovers
  let progress = true;
  while (total < limit && progress) {
    progress = false;
    for (const b of BANDS) {
      if (total >= limit) break;
      const target = selected.get(b.id);
      const next = candidates.get(b.id).find((p) => !used.has(p.id));
      if (next) {
        target.push(next);
        used.add(next.id);
        total += 1;
        progress = true;
      }
    }
  }

  // Strip internal _score and sort gently by rating inside each band
  for (const list of selected.values()) {
    list.sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id));
    for (const p of list) delete p._score;
  }

  return selected;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const result = opts.json
    ? readJsonFile(opts.json)
    : await readCsvStream(
        opts.stdin ? process.stdin : fs.createReadStream(opts.input, 'utf8'),
        opts
      );

  const selected = selectBalanced(result.candidates, opts.limit, opts.minOpening);

  fs.mkdirSync(opts.out, { recursive: true });
  // Remove stale band-*.json files so counts always match index.json
  for (const entry of fs.readdirSync(opts.out)) {
    if (/^band-.*\.json$/.test(entry)) {
      fs.unlinkSync(path.join(opts.out, entry));
    }
  }

  const themeCounts = new Map();
  let totalCount = 0;
  let openingCount = 0;
  let endgameCount = 0;
  const bandsMeta = [];

  for (const b of BANDS) {
    const items = selected.get(b.id) ?? [];
    if (items.length === 0) continue;
    const filename = `${b.id}.json`;
    const filePath = path.join(opts.out, filename);
    fs.writeFileSync(filePath, JSON.stringify(items) + '\n', 'utf8');

    for (const p of items) {
      totalCount += 1;
      if (isOpeningPuzzle(p)) openingCount += 1;
      if (p.themes.includes('endgame')) endgameCount += 1;
      for (const t of p.themes) {
        themeCounts.set(t, (themeCounts.get(t) ?? 0) + 1);
      }
    }

    bandsMeta.push({
      id: b.id,
      label: b.label,
      minRating: b.minRating,
      maxRating: b.maxRating,
      count: items.length,
      url: `${opts.urlPrefix}/${filename}`,
    });
  }

  const themes = Array.from(themeCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id, count]) => ({ id, count }));

  const sourceLabel =
    opts.source ??
    (opts.json
      ? 'Lichess Puzzle Database (CC0 1.0), pre-converted JSON via statico/chess-puzzles workflow'
      : 'Lichess Puzzle Database (CC0 1.0) https://database.lichess.org/#puzzles');

  const manifest = {
    version: 1,
    license: 'CC0-1.0',
    source: sourceLabel,
    generatedAt: new Date().toISOString(),
    totalCount,
    openingCount,
    endgameCount,
    themes,
    bands: bandsMeta,
  };

  fs.writeFileSync(path.join(opts.out, 'index.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(
    JSON.stringify(
      {
        out: opts.out,
        scanned: result.scanned,
        filtered: result.filtered,
        invalid: result.invalid,
        totalCount,
        openingCount,
        endgameCount,
        bands: bandsMeta.map((b) => ({ id: b.id, count: b.count })),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[build-puzzles] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
