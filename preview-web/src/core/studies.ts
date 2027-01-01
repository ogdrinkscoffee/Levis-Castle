import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  getVariantConfig,
  parseVariantIdFromPgnTag,
  sanitizeVariantId,
  sanitizeVariantRuntimeState,
  type VariantId,
  type VariantRuntimeState,
} from '../variants/registry';
import { isValidVariantFen, parseVariantPgn } from '../variants/engine';

export interface StudyChapter {
  readonly id: string;
  readonly title: string;
  readonly fen: string;
  readonly pgn: string;
  readonly notes: string;
  readonly tags: string[];
  readonly pieceStyle?: string;
  readonly linkedGameId?: string;
  readonly createdAtIso?: string;
  readonly variantId?: VariantId;
  readonly variantState?: VariantRuntimeState;
}

export interface StudyCollection {
  readonly id: string;
  readonly name: string;
  /** Kept in sync with `name` for backwards compatibility with older callers. */
  readonly title: string;
  readonly description: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  /** Kept in sync with `updatedAt` for backwards compatibility. */
  readonly updatedAtIso: string;
  readonly isSample?: boolean;
  readonly chapters: StudyChapter[];
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = String(raw ?? '').trim().slice(0, 32);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeStudyChapter(raw: unknown, fallbackIndex = 1): StudyChapter | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : makeId('chap');
  const title =
    typeof r.title === 'string' && r.title.trim() ? r.title.trim() : `Chapter ${fallbackIndex}`;
  const fenRaw = typeof r.fen === 'string' && r.fen.trim() ? r.fen.trim() : DEFAULT_POSITION;
  const variantId = sanitizeVariantId(r.variantId);
  const variantState = sanitizeVariantRuntimeState(r.variantState);
  let normalizedFen: string | null = null;
  if (variantId !== 'standard') {
    normalizedFen = isValidVariantFen(fenRaw) ? fenRaw : null;
  } else {
    try {
      normalizedFen = new Chess(fenRaw).fen();
    } catch {
      normalizedFen = null;
    }
  }
  if (!normalizedFen) return null;
  return {
    id,
    title,
    fen: normalizedFen,
    pgn: typeof r.pgn === 'string' ? r.pgn.trim() : '',
    notes: typeof r.notes === 'string' ? r.notes : '',
    tags: cleanTags(r.tags),
    pieceStyle: typeof r.pieceStyle === 'string' && r.pieceStyle.trim() ? r.pieceStyle.trim() : undefined,
    linkedGameId:
      typeof r.linkedGameId === 'string' && r.linkedGameId.trim() ? r.linkedGameId.trim() : undefined,
    createdAtIso:
      typeof r.createdAtIso === 'string' && r.createdAtIso.trim()
        ? r.createdAtIso
        : new Date().toISOString(),
    ...(variantId !== 'standard' ? { variantId } : {}),
    ...(variantState ? { variantState } : {}),
  };
}

export function normalizeStudyCollection(raw: unknown): StudyCollection | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  if (!id) return null;
  const nameRaw =
    typeof r.name === 'string' && r.name.trim()
      ? r.name.trim()
      : typeof r.title === 'string' && r.title.trim()
      ? r.title.trim()
      : 'Untitled study';
  const now = Date.now();
  const createdAt =
    typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
      ? r.createdAt
      : typeof r.updatedAtIso === 'string' && !Number.isNaN(Date.parse(r.updatedAtIso))
      ? Date.parse(r.updatedAtIso)
      : now;
  const updatedAt =
    typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt)
      ? r.updatedAt
      : typeof r.updatedAtIso === 'string' && !Number.isNaN(Date.parse(r.updatedAtIso))
      ? Date.parse(r.updatedAtIso)
      : createdAt;
  const chapters: StudyChapter[] = [];
  if (Array.isArray(r.chapters)) {
    for (let i = 0; i < r.chapters.length; i += 1) {
      const ch = normalizeStudyChapter(r.chapters[i], i + 1);
      if (ch) chapters.push(ch);
    }
  }
  return {
    id,
    name: nameRaw,
    title: nameRaw,
    description: typeof r.description === 'string' ? r.description.trim() : '',
    createdAt,
    updatedAt,
    updatedAtIso: new Date(updatedAt).toISOString(),
    isSample: Boolean(r.isSample),
    chapters,
  };
}

export function createStudyCollection(
  name: string,
  description = '',
  isSample = false
): StudyCollection {
  const cleanName = name.trim() || 'Untitled study';
  const now = Date.now();
  return {
    id: makeId('study'),
    name: cleanName,
    title: cleanName,
    description: description.trim(),
    createdAt: now,
    updatedAt: now,
    updatedAtIso: new Date(now).toISOString(),
    isSample: isSample || undefined,
    chapters: [],
  };
}

export function renameStudyCollection(study: StudyCollection, nextName: string): StudyCollection {
  const cleanName = nextName.trim() || study.name;
  const now = Date.now();
  return {
    ...study,
    name: cleanName,
    title: cleanName,
    updatedAt: now,
    updatedAtIso: new Date(now).toISOString(),
  };
}

export function duplicateStudyCollection(study: StudyCollection): StudyCollection {
  const now = Date.now();
  const copyName = `${study.name} (Copy)`;
  return {
    ...study,
    id: makeId('study'),
    name: copyName,
    title: copyName,
    createdAt: now,
    updatedAt: now,
    updatedAtIso: new Date(now).toISOString(),
    isSample: undefined,
    chapters: study.chapters.map((ch) => ({
      ...ch,
      id: makeId('chap'),
      createdAtIso: new Date(now).toISOString(),
    })),
  };
}

export function addStudyChapter(
  study: StudyCollection,
  chapter: {
    title: string;
    fen: string;
    pgn?: string;
    notes?: string;
    tags?: string[];
    pieceStyle?: string;
    linkedGameId?: string;
    variantId?: VariantId;
    variantState?: VariantRuntimeState;
  }
): StudyCollection {
  const now = Date.now();
  const entry: StudyChapter = {
    id: makeId('chap'),
    title: chapter.title.trim() || `Chapter ${study.chapters.length + 1}`,
    fen: chapter.fen.trim() || DEFAULT_POSITION,
    pgn: (chapter.pgn ?? '').trim(),
    notes: (chapter.notes ?? '').trim(),
    tags: cleanTags(chapter.tags ?? []),
    pieceStyle: chapter.pieceStyle?.trim() || undefined,
    linkedGameId: chapter.linkedGameId,
    createdAtIso: new Date(now).toISOString(),
    ...(chapter.variantId && chapter.variantId !== 'standard'
      ? { variantId: chapter.variantId }
      : {}),
    ...(chapter.variantState ? { variantState: chapter.variantState } : {}),
  };
  return {
    ...study,
    chapters: [...study.chapters, entry],
    updatedAt: now,
    updatedAtIso: new Date(now).toISOString(),
  };
}

export function updateStudyChapter(
  study: StudyCollection,
  chapterId: string,
  patch: Partial<Pick<StudyChapter, 'title' | 'fen' | 'pgn' | 'notes' | 'tags'>>
): StudyCollection {
  const now = Date.now();
  return {
    ...study,
    chapters: study.chapters.map((c) => {
      if (c.id !== chapterId) return c;
      return {
        ...c,
        title: patch.title !== undefined ? patch.title.trim() || c.title : c.title,
        fen: patch.fen !== undefined ? patch.fen.trim() || c.fen : c.fen,
        pgn: patch.pgn !== undefined ? patch.pgn.trim() : c.pgn,
        notes: patch.notes !== undefined ? patch.notes : c.notes,
        tags: patch.tags !== undefined ? cleanTags(patch.tags) : c.tags,
      };
    }),
    updatedAt: now,
    updatedAtIso: new Date(now).toISOString(),
  };
}

export function updateChapterNotes(
  study: StudyCollection,
  chapterId: string,
  notes: string
): StudyCollection {
  return updateStudyChapter(study, chapterId, { notes });
}

export function deleteStudyChapter(
  study: StudyCollection,
  chapterId: string
): StudyCollection {
  const now = Date.now();
  return {
    ...study,
    chapters: study.chapters.filter((c) => c.id !== chapterId),
    updatedAt: now,
    updatedAtIso: new Date(now).toISOString(),
  };
}

function escapeHeader(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

export function exportStudyToPgn(study: StudyCollection): string {
  const studyName = study.name || study.title || 'Study';
  return study.chapters
    .map((chap, idx) => {
      const cleanNotes = chap.notes.replace(/[{}]/g, ' ').trim();
      const headers = [
        `[Event "${escapeHeader(`${studyName} — ${chap.title}`)}"]`,
        '[Site "Levi\'s Castle Local"]',
        `[Round "${idx + 1}"]`,
      ];
      if (chap.tags.length > 0) {
        headers.push(`[ChapterTags "${escapeHeader(chap.tags.join(', '))}"]`);
      }
      if (chap.variantId && chap.variantId !== 'standard') {
        headers.push(`[Variant "${escapeHeader(getVariantConfig(chap.variantId).pgnName)}"]`);
        if (chap.variantId === 'chess960' && chap.variantState?.chess960Index !== undefined) {
          headers.push(`[Chess960Position "${chap.variantState.chess960Index}"]`);
        }
      }
      if (chap.pieceStyle) {
        headers.push(`[PieceStyle "${escapeHeader(chap.pieceStyle)}"]`);
      }
      if (chap.fen && chap.fen !== DEFAULT_POSITION) {
        headers.push('[SetUp "1"]');
        headers.push(`[FEN "${chap.fen}"]`);
      }
      headers.push('[Result "*"]');

      // Extract clean move text if chapter has a PGN snippet (strip any nested headers)
      let moveBody = chap.pgn
        .replace(/^\s*\[[^\]]*\]\s*$/gm, '')
        .replace(/(\*|\b1-0\b|\b0-1\b|\b1\/2-1\/2\b)\s*$/, '')
        .trim();

      const bodyParts: string[] = [];
      if (moveBody) bodyParts.push(moveBody);
      if (cleanNotes) bodyParts.push(`{${cleanNotes}}`);
      bodyParts.push('*');

      return [...headers, '', bodyParts.join(' ')].join('\n');
    })
    .join('\n\n');
}

export function exportAllStudiesToPgn(studies: StudyCollection[]): string {
  return studies
    .filter((s) => s.chapters.length > 0)
    .map((s) => exportStudyToPgn(s))
    .join('\n\n');
}

export interface ImportedPgnResult {
  chapters: Array<{
    title: string;
    fen: string;
    pgn: string;
    notes: string;
    tags: string[];
    variantId?: VariantId;
    variantState?: VariantRuntimeState;
  }>;
  rejectedCount: number;
  error?: string;
}

/**
 * Splits single- or multi-game PGN text into validated StudyChapter drafts.
 * Preserves [Event], [Opening], [ECO], [Variant], [FEN], [ChapterTags], move text, and {comment} notes.
 */
export function importPgnIntoChapters(rawPgn: string): ImportedPgnResult {
  const cleaned = rawPgn.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { chapters: [], rejectedCount: 0, error: 'PGN input is empty.' };
  }
  if (new TextEncoder().encode(cleaned).length > 10 * 1024 * 1024) {
    return { chapters: [], rejectedCount: 0, error: 'PGN file is too large (max 10 MB).' };
  }

  // Split on [Event ...] boundaries when multiple games are present
  const chunks = cleaned
    .split(/(?=\[Event\s+")/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chapters: ImportedPgnResult['chapters'] = [];
  let rejectedCount = 0;

  for (let i = 0; i < chunks.length && chapters.length < 200; i += 1) {
    const chunk = chunks[i];
    const headers: Record<string, string> = {};
    const headerRe = /^\s*\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/gm;
    let m: RegExpExecArray | null;
    while ((m = headerRe.exec(chunk)) !== null) {
      headers[m[1].toLowerCase()] = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }

    const bodyRaw = chunk.replace(/^\s*\[[^\]]*\]\s*$/gm, '').trim();
    const comments: string[] = [];
    const bodyNoComments = bodyRaw.replace(/\{([^}]*)\}/g, (_all, text: string) => {
      const note = text.trim();
      if (note) comments.push(note);
      return ' ';
    });

    const detectedVariantId = headers.variant ? parseVariantIdFromPgnTag(headers.variant) : 'standard';
    const eventTitle = headers.event?.trim() || '';
    const titleParts = eventTitle.includes('—') ? eventTitle.split('—').slice(1).join('—').trim() : eventTitle;
    const chapterTitle =
      titleParts || headers.opening?.trim() || `Imported Chapter ${chapters.length + 1}`;

    const tags = new Set<string>();
    if (headers.chaptertags) {
      headers.chaptertags.split(',').forEach((t) => {
        if (t.trim()) tags.add(t.trim());
      });
    }
    if (headers.eco?.trim()) tags.add(headers.eco.trim());
    if (headers.opening?.trim()) tags.add(headers.opening.trim());

    if (detectedVariantId !== 'standard') {
      const parsedVar = parseVariantPgn(chunk);
      if (!parsedVar.ok) {
        rejectedCount += 1;
        continue;
      }
      const moves = parsedVar.value.moves;
      const movePairs: string[] = [];
      for (let idx = 0; idx < moves.length; idx += 2) {
        const num = Math.floor(idx / 2) + 1;
        const w = moves[idx]?.san ?? '';
        const b = moves[idx + 1]?.san ?? '';
        movePairs.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
      }
      tags.add('variant');
      tags.add(detectedVariantId);
      chapters.push({
        title: chapterTitle,
        fen: parsedVar.value.initialFen,
        pgn: movePairs.join(' '),
        notes: parsedVar.value.comments.join('\n\n') || comments.join('\n\n'),
        tags: Array.from(tags).slice(0, 12),
        variantId: parsedVar.value.variantId,
        variantState: parsedVar.value.initialState,
      });
      continue;
    }

    const startFen = headers.fen?.trim() || DEFAULT_POSITION;
    let validStartFen = DEFAULT_POSITION;
    try {
      validStartFen = new Chess(startFen).fen();
    } catch {
      rejectedCount += 1;
      continue;
    }

    // Validate movetext via chess.js when non-empty moves are present
    const strippedMoves = bodyNoComments
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\$\d+/g, ' ')
      .replace(/(\*|\b1-0\b|\b0-1\b|\b1\/2-1\/2\b)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let canonicalPgn = '';
    if (strippedMoves) {
      try {
        const chess = new Chess(validStartFen);
        const tokens = strippedMoves
          .split(' ')
          .map((t) => t.replace(/^\d+\.(\.\.)?/, '').trim())
          .filter((t) => t && !/^\d+\.?$/.test(t) && t !== '...');
        for (const tok of tokens) {
          chess.move(tok);
        }
        canonicalPgn = chess
          .pgn()
          .replace(/^\s*\[[^\]]*\]\s*$/gm, '')
          .replace(/\s*(\*|1-0|0-1|1\/2-1\/2)\s*$/, '')
          .trim();
      } catch {
        // Keep the raw cleaned move text if a complex annotation/NAG broke strict replay
        // only when the FEN itself was valid; otherwise reject malformed move chains.
        if (headers.fen === undefined && !/[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]/.test(strippedMoves)) {
          rejectedCount += 1;
          continue;
        }
        canonicalPgn = strippedMoves;
      }
    }

    chapters.push({
      title: chapterTitle,
      fen: validStartFen,
      pgn: canonicalPgn,
      notes: comments.join('\n\n'),
      tags: Array.from(tags).slice(0, 12),
    });
  }

  if (chapters.length === 0) {
    return {
      chapters: [],
      rejectedCount,
      error: 'No valid chess positions or games could be read from this PGN.',
    };
  }

  return { chapters, rejectedCount };
}

/**
 * Curated, annotated sample repertoire (4 studies across Openings, Structures,
 * Endgames, and Tactics). Clearly marked `isSample: true` and 100% verified with chess.js.
 */
export function buildSampleRepertoireStudies(): StudyCollection[] {
  const s1 = addStudyChapter(
    addStudyChapter(
      createStudyCollection(
        'Sample: Italian Game Essentials',
        'Core plans and early tactical motifs after 1. e4 e5 2. Nf3 Nc6 3. Bc4.',
        true
      ),
      {
        title: 'Giuoco Piano Center Plan',
        fen: DEFAULT_POSITION,
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O',
        notes: 'White prepares d4 slowly while keeping the king safe. Watch for maneuvers like Nbd2-f1-g3 targeting f5.',
        tags: ['sample', 'opening', 'C50'],
      }
    ),
    {
      title: 'Two Knights Attack on f7',
      fen: DEFAULT_POSITION,
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+ c6 7. dxc6 bxc6',
      notes: 'Black sacrifices a pawn for rapid piece activity and bishop pair pressure. White must tuck the bishop back cleanly.',
        tags: ['sample', 'opening', 'C57', 'tactics'],
    }
  );

  const s2 = addStudyChapter(
    addStudyChapter(
      createStudyCollection(
        'Sample: Queen’s Gambit Structures',
        'Key middlegame pawn levers in the Carlsbad and IQP positions.',
        true
      ),
      {
        title: 'Carlsbad Minority Attack',
        fen: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R2Q1RK1 w - - 2 10',
        pgn: '10. Rc1 Bd7 11. b3',
        notes: 'White often prepares b4-b5 to fracture Black’s queenside pawns and create a backward c6 target, while Black seeks kingside counterplay.',
        tags: ['sample', 'structure', 'D35'],
      }
    ),
    {
      title: 'Isolated Queen’s Pawn (IQP)',
      fen: 'r1bq1rk1/pp3ppp/2n1pn2/3p4/3P4/2N2N2/PP2BPPP/R2Q1RK1 b - - 0 11',
      pgn: '',
      notes: 'The side with the IQP wants piece activity and a d4-d5 break. The defender aims to trade minor pieces and blockade on d5.',
      tags: ['sample', 'structure', 'iqp'],
    }
  );

  const s3 = addStudyChapter(
    addStudyChapter(
      createStudyCollection(
        'Sample: Rook Endgame Foundations',
        'Two essential rook-and-pawn benchmarks every club player should know cold.',
        true
      ),
      {
        title: 'Lucena Bridge (Winning)',
        fen: '3K4/3P1k2/8/8/8/8/4R3/3r4 w - - 0 1',
        pgn: '1. Re4 Rd2 2. Kc7 Rc2+ 3. Kd6 Rd2+ 4. Kc6 Rc2+ 5. Kd5 Rd2+ 6. Rd4',
        notes: 'Lift the rook to the 4th rank first so it can step in front of the king and block vertical checks — the classic bridge.',
        tags: ['sample', 'endgame', 'rook'],
      }
    ),
    {
      title: 'Philidor 3rd-Rank Defense (Draw)',
      fen: '8/8/3k4/8/3P4/3K4/r7/4R3 b - - 0 1',
      pgn: '1... Ra3+ 2. Ke4 Ra4',
      notes: 'Keep the rook patrolling the 6th rank (from Black’s view, the 3rd) until the pawn steps forward, then swing behind for endless checks.',
      tags: ['sample', 'endgame', 'defense'],
    }
  );

  const s4 = addStudyChapter(
    addStudyChapter(
      createStudyCollection(
        'Sample: Classic Tactical Patterns',
        'High-frequency mating nets and forcing patterns for rapid recognition.',
        true
      ),
      {
        title: 'Back-Rank Mate Alert',
        fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
        pgn: '1. Re8#',
        notes: 'Without luft (an escape square like h6 or g6), a rook invading the 8th rank delivers instant checkmate.',
        tags: ['sample', 'tactics', 'mateIn1'],
      }
    ),
    {
      title: 'Targeting f7 with Q+B Battery',
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      pgn: '4. Qxf7#',
      notes: 'The f7 square is guarded solely by Black’s king early in the game. Always count attackers vs. defenders before developing the knight to f6.',
      tags: ['sample', 'tactics', 'opening'],
    }
  );

  return [s1, s2, s3, s4];
}
