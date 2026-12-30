import {Chess} from 'chess.js';
import {err, makeAppError, ok, type Result} from '../../contracts/src/index.ts';
import {INITIAL_FEN} from './chessGame.ts';
import {
  GLYPH_TO_NAG,
  MAX_MOVE_TREE_NODES,
  addMoveToTree,
  createMoveTree,
  setNodeComment,
  setNodeEval,
  setNodeShapes,
  toggleNodeNag,
  type AnnotationColorCode,
  type MoveNode,
  type MoveTree,
  type NagCode,
  type TreeArrow,
  type TreeHighlight,
} from './moveTree.ts';

export const MAX_ANNOTATED_PGN_BYTES = 262_144;
export const MAX_VARIATION_DEPTH = 16;

export interface ParsedAnnotatedPgn {
  readonly headers: Readonly<Record<string, string>>;
  readonly tree: MoveTree;
  readonly result: string;
}

const VALID_COLOR_CODES = new Set<AnnotationColorCode>(['G', 'R', 'Y', 'B']);
const SQUARE_RE = /^[a-h][1-8]$/;

function parseCommentDirectives(rawComment: string): {
  readonly text: string;
  readonly evalCp: number | null;
  readonly mate: number | null;
  readonly arrows: readonly TreeArrow[];
  readonly highlights: readonly TreeHighlight[];
} {
  let evalCp: number | null = null;
  let mate: number | null = null;
  const arrows: TreeArrow[] = [];
  const highlights: TreeHighlight[] = [];

  const stripped = rawComment.replace(/\[%(eval|cal|csl)\s+([^\]]+)\]/gi, (_m, key: string, val: string) => {
    const k = key.toLowerCase();
    const v = val.trim();
    if (k === 'eval') {
      if (v.startsWith('#')) {
        const m = Number.parseInt(v.slice(1), 10);
        if (Number.isFinite(m) && Math.abs(m) <= 200) {
          mate = m;
          evalCp = m >= 0 ? 90_000 - Math.min(99, Math.abs(m)) : -90_000 + Math.min(99, Math.abs(m));
        }
      } else {
        const pawns = Number.parseFloat(v);
        if (Number.isFinite(pawns) && Math.abs(pawns) <= 500) {
          evalCp = Math.round(pawns * 100);
          mate = null;
        }
      }
    } else if (k === 'cal') {
      for (const entry of v.split(',')) {
        const e = entry.trim();
        if (e.length !== 5) continue;
        const c = e[0].toUpperCase() as AnnotationColorCode;
        const from = e.slice(1, 3).toLowerCase();
        const to = e.slice(3, 5).toLowerCase();
        if (VALID_COLOR_CODES.has(c) && SQUARE_RE.test(from) && SQUARE_RE.test(to)) {
          arrows.push({color: c, from, to});
        }
      }
    } else if (k === 'csl') {
      for (const entry of v.split(',')) {
        const e = entry.trim();
        if (e.length !== 3) continue;
        const c = e[0].toUpperCase() as AnnotationColorCode;
        const sq = e.slice(1, 3).toLowerCase();
        if (VALID_COLOR_CODES.has(c) && SQUARE_RE.test(sq)) {
          highlights.push({color: c, square: sq});
        }
      }
    }
    return '';
  });

  return {
    text: stripped.replace(/\s+/g, ' ').trim(),
    evalCp,
    mate,
    arrows: arrows.slice(0, 16),
    highlights: highlights.slice(0, 16),
  };
}

function formatCommentWithDirectives(node: MoveNode): string {
  const parts: string[] = [];
  if (node.comment && node.comment.trim().length > 0) {
    parts.push(node.comment.replace(/[{}]/g, '').trim());
  }
  if (node.mate !== undefined && node.mate !== null) {
    parts.push(`[%eval #${node.mate}]`);
  } else if (node.evalCp !== undefined && node.evalCp !== null && Number.isFinite(node.evalCp)) {
    const pawns = (node.evalCp / 100).toFixed(2);
    parts.push(`[%eval ${node.evalCp > 0 ? '+' : ''}${pawns}]`);
  }
  if (node.arrows && node.arrows.length > 0) {
    const cal = node.arrows.map((a) => `${a.color}${a.from}${a.to}`).join(',');
    parts.push(`[%cal ${cal}]`);
  }
  if (node.highlights && node.highlights.length > 0) {
    const csl = node.highlights.map((h) => `${h.color}${h.square}`).join(',');
    parts.push(`[%csl ${csl}]`);
  }
  return parts.join(' ').trim();
}

type PgnToken =
  | {readonly kind: 'open'}
  | {readonly kind: 'close'}
  | {readonly kind: 'comment'; readonly text: string}
  | {readonly kind: 'nag'; readonly code: NagCode}
  | {readonly kind: 'result'; readonly value: string}
  | {readonly kind: 'move'; readonly text: string};

const RESULT_TOKENS = new Set(['1-0', '0-1', '1/2-1/2', '*']);

function tokenizePgnBody(body: string): Result<readonly PgnToken[]> {
  const tokens: PgnToken[] = [];
  let i = 0;
  let depth = 0;

  while (i < body.length) {
    const ch = body[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }
    if (ch === ';') {
      // Skip line comment
      while (i < body.length && body[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '{') {
      const end = body.indexOf('}', i + 1);
      if (end < 0) {
        return err(makeAppError('VALIDATION_ERROR', 'Unclosed comment brace in PGN.', false));
      }
      tokens.push({kind: 'comment', text: body.slice(i + 1, end)});
      i = end + 1;
      continue;
    }
    if (ch === '(') {
      depth += 1;
      if (depth > MAX_VARIATION_DEPTH) {
        return err(
          makeAppError(
            'VALIDATION_ERROR',
            `PGN variation nesting exceeds maximum depth (${MAX_VARIATION_DEPTH}).`,
            false,
          ),
        );
      }
      tokens.push({kind: 'open'});
      i += 1;
      continue;
    }
    if (ch === ')') {
      depth -= 1;
      if (depth < 0) {
        return err(makeAppError('VALIDATION_ERROR', 'Unmatched closing parenthesis in PGN.', false));
      }
      tokens.push({kind: 'close'});
      i += 1;
      continue;
    }
    if (ch === '$') {
      let j = i + 1;
      while (j < body.length && body[j] >= '0' && body[j] <= '9') j += 1;
      const num = Number.parseInt(body.slice(i + 1, j), 10);
      if (num >= 1 && num <= 6) {
        tokens.push({kind: 'nag', code: num as NagCode});
      }
      i = j;
      continue;
    }

    let j = i;
    while (j < body.length && !/[\s(){};]/.test(body[j])) {
      j += 1;
    }
    const raw = body.slice(i, j);
    i = j;

    if (RESULT_TOKENS.has(raw)) {
      tokens.push({kind: 'result', value: raw});
      continue;
    }
    // Skip move numbers like "1.", "1...", "12."
    if (/^\d+\.+$/.test(raw)) {
      continue;
    }
    // Strip leading move number glued to SAN e.g. "1.e4" or "1...e5"
    const cleaned = raw.replace(/^\d+\.+/, '');
    if (!cleaned) continue;

    // Extract trailing annotation glyph if glued to SAN (e.g. "Qh5??")
    const glyphMatch = /^(.*?)(!!|\?\?|!\?|\?!|!|\?)$/.exec(cleaned);
    if (glyphMatch && glyphMatch[1]) {
      tokens.push({kind: 'move', text: glyphMatch[1]});
      const code = GLYPH_TO_NAG[glyphMatch[2]];
      if (code) tokens.push({kind: 'nag', code});
    } else {
      tokens.push({kind: 'move', text: cleaned});
    }
  }

  if (depth !== 0) {
    return err(makeAppError('VALIDATION_ERROR', 'Unclosed variation parenthesis in PGN.', false));
  }
  return ok(tokens);
}

/**
 * Parses a single annotated PGN into headers + recursive MoveTree (RULE-07 bounded).
 */
export function parseAnnotatedPgn(pgn: string): Result<ParsedAnnotatedPgn> {
  const bytes = new TextEncoder().encode(pgn).byteLength;
  if (bytes > MAX_ANNOTATED_PGN_BYTES) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        `PGN exceeds ${Math.round(MAX_ANNOTATED_PGN_BYTES / 1024)} KB limit.`,
        false,
      ),
    );
  }

  const headers: Record<string, string> = {};
  const lines = pgn.replace(/\r\n/g, '\n').split('\n');
  let bodyStartIdx = 0;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const trimmed = lines[idx].trim();
    if (!trimmed) {
      bodyStartIdx = idx + 1;
      continue;
    }
    const headerMatch = /^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"])*)"\]$/.exec(trimmed);
    if (headerMatch) {
      headers[headerMatch[1]] = headerMatch[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      bodyStartIdx = idx + 1;
    } else {
      bodyStartIdx = idx;
      break;
    }
  }

  const initialFen = headers.FEN ? headers.FEN.trim() : INITIAL_FEN;
  try {
    new Chess(initialFen);
  } catch {
    return err(makeAppError('INVALID_FEN', 'PGN header FEN is invalid.', false));
  }

  const body = lines.slice(bodyStartIdx).join('\n');
  const tokenRes = tokenizePgnBody(body);
  if (!tokenRes.ok) return tokenRes;

  let tree = createMoveTree(initialFen);
  let curNodeId = tree.rootId;
  let lastParentId = tree.rootId;
  let result = headers.Result && RESULT_TOKENS.has(headers.Result) ? headers.Result : '*';

  const stack: Array<{readonly cur: string; readonly prevParent: string}> = [];
  let processedNodes = 0;

  for (const tok of tokenRes.value) {
    if (tok.kind === 'result') {
      if (stack.length === 0) result = tok.value;
      continue;
    }
    if (tok.kind === 'open') {
      stack.push({cur: curNodeId, prevParent: lastParentId});
      // Variations branch off the parent of the current move (standard PGN semantics)
      curNodeId = lastParentId;
      continue;
    }
    if (tok.kind === 'close') {
      const saved = stack.pop();
      if (!saved) {
        return err(makeAppError('VALIDATION_ERROR', 'Unexpected variation close in PGN.', false));
      }
      curNodeId = saved.cur;
      lastParentId = saved.prevParent;
      continue;
    }
    if (tok.kind === 'comment') {
      const parsed = parseCommentDirectives(tok.text);
      if (parsed.text) {
        tree = setNodeComment(tree, curNodeId, parsed.text);
      }
      if (parsed.evalCp !== null || parsed.mate !== null) {
        tree = setNodeEval(tree, curNodeId, parsed.evalCp, parsed.mate);
      }
      if (parsed.arrows.length > 0 || parsed.highlights.length > 0) {
        tree = setNodeShapes(tree, curNodeId, parsed.arrows, parsed.highlights);
      }
      continue;
    }
    if (tok.kind === 'nag') {
      tree = toggleNodeNag(tree, curNodeId, tok.code);
      continue;
    }
    if (tok.kind === 'move') {
      processedNodes += 1;
      if (processedNodes > MAX_MOVE_TREE_NODES) {
        return err(
          makeAppError(
            'VALIDATION_ERROR',
            `PGN move count exceeds maximum (${MAX_MOVE_TREE_NODES}).`,
            false,
          ),
        );
      }
      const added = addMoveToTree(tree, curNodeId, tok.text);
      if (!added) {
        return err(makeAppError('VALIDATION_ERROR', `Illegal move "${tok.text}" in PGN.`, false));
      }
      lastParentId = curNodeId;
      tree = added.tree;
      curNodeId = added.nodeId;
    }
  }

  return ok({headers, tree, result});
}

function serializeBranch(
  tree: MoveTree,
  firstChildId: string,
  forceMoveNumber: boolean,
  visited: Set<string>,
  out: string[],
): void {
  let nodeId: string | undefined = firstChildId;
  let needNum = forceMoveNumber;

  while (nodeId && !visited.has(nodeId)) {
    visited.add(nodeId);
    const node: MoveNode | undefined = tree.nodes[nodeId];
    if (!node || !node.san) break;

    const moveNum = Math.ceil(node.ply / 2);
    const isWhite = node.ply % 2 === 1;
    if (isWhite) {
      out.push(`${moveNum}.`);
    } else if (needNum) {
      out.push(`${moveNum}...`);
    }
    out.push(node.san);

    if (node.nags && node.nags.length > 0) {
      for (const nag of node.nags) {
        out.push(`$${nag}`);
      }
    }

    const commentText = formatCommentWithDirectives(node);
    if (commentText) {
      out.push(`{${commentText}}`);
      needNum = !isWhite;
    } else {
      needNum = false;
    }

    // Emit sibling variations attached to the parent right after this move
    const parent = node.parentId ? tree.nodes[node.parentId] : undefined;
    if (parent && parent.children[0] === node.id && parent.children.length > 1) {
      for (let v = 1; v < parent.children.length; v += 1) {
        const varId = parent.children[v];
        const varParts: string[] = [];
        serializeBranch(tree, varId, true, visited, varParts);
        if (varParts.length > 0) {
          out.push(`(${varParts.join(' ')})`);
          needNum = !isWhite;
        }
      }
    }

    nodeId = node.children[0];
  }
}

/**
 * Exports a MoveTree to standard annotated PGN compatible with Lichess and Chessis.
 */
export function exportAnnotatedPgn(
  tree: MoveTree,
  headers: Readonly<Record<string, string>> = {},
): string {
  const headerLines: string[] = [];
  const merged: Record<string, string> = {
    Event: headers.Event ?? "Levi's Rook Study",
    Site: headers.Site ?? 'Local',
    Date: headers.Date ?? '????.??.??',
    White: headers.White ?? 'White',
    Black: headers.Black ?? 'Black',
    Result: headers.Result ?? '*',
    ...headers,
  };
  if (tree.initialFen !== INITIAL_FEN && !merged.FEN) {
    merged.SetUp = '1';
    merged.FEN = tree.initialFen;
  }

  for (const [k, v] of Object.entries(merged)) {
    const safeVal = String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    headerLines.push(`[${k} "${safeVal}"]`);
  }

  const bodyParts: string[] = [];
  const root = tree.nodes[tree.rootId];
  const rootComment = root ? formatCommentWithDirectives(root) : '';
  if (rootComment) {
    bodyParts.push(`{${rootComment}}`);
  }
  const visited = new Set<string>([tree.rootId]);
  if (root && root.children.length > 0) {
    serializeBranch(tree, root.children[0], true, visited, bodyParts);
  }
  bodyParts.push(merged.Result);

  return `${headerLines.join('\n')}\n\n${bodyParts.join(' ')}`;
}
