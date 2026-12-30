import {Chess} from 'chess.js';
import {INITIAL_FEN} from './chessGame.ts';

/** Standard PGN NAG codes mapped to compact chess glyphs. */
export type NagCode = 1 | 2 | 3 | 4 | 5 | 6;

export const NAG_TO_GLYPH: Readonly<Record<NagCode, string>> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
};

export const GLYPH_TO_NAG: Readonly<Record<string, NagCode>> = {
  '!': 1,
  '?': 2,
  '!!': 3,
  '??': 4,
  '!?': 5,
  '?!': 6,
};

export type AnnotationColorCode = 'G' | 'R' | 'Y' | 'B';

export interface TreeArrow {
  readonly color: AnnotationColorCode;
  readonly from: string;
  readonly to: string;
}

export interface TreeHighlight {
  readonly color: AnnotationColorCode;
  readonly square: string;
}

export interface MoveNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly san: string | null;
  readonly uci: string | null;
  readonly fen: string;
  readonly ply: number;
  readonly children: readonly string[];
  readonly comment?: string;
  readonly nags?: readonly NagCode[];
  readonly evalCp?: number | null;
  readonly mate?: number | null;
  readonly arrows?: readonly TreeArrow[];
  readonly highlights?: readonly TreeHighlight[];
}

export interface MoveTree {
  readonly rootId: string;
  readonly initialFen: string;
  readonly nodes: Readonly<Record<string, MoveNode>>;
  readonly nextId: number;
}

export const MAX_MOVE_TREE_NODES = 4000;
export const MAX_MOVE_TREE_DEPTH = 400;

export function createMoveTree(initialFen: string = INITIAL_FEN): MoveTree {
  const chess = new Chess(initialFen);
  const rootId = 'n0';
  return {
    rootId,
    initialFen: chess.fen(),
    nextId: 1,
    nodes: {
      [rootId]: {
        id: rootId,
        parentId: null,
        san: null,
        uci: null,
        fen: chess.fen(),
        ply: 0,
        children: [],
      },
    },
  };
}

/**
 * Adds a legal SAN or UCI move under `parentId`. If an identical move already exists
 * as a child, returns that existing node without duplicating.
 */
export function addMoveToTree(
  tree: MoveTree,
  parentId: string,
  moveInput: string | {readonly from: string; readonly to: string; readonly promotion?: 'q' | 'r' | 'b' | 'n'},
): {readonly tree: MoveTree; readonly nodeId: string} | null {
  const parent = tree.nodes[parentId];
  if (!parent) {
    return null;
  }
  const chess = new Chess(parent.fen);
  let moved: ReturnType<Chess['move']> | null = null;
  try {
    moved = chess.move(moveInput);
  } catch {
    return null;
  }
  if (!moved) {
    return null;
  }

  const uci = `${moved.from}${moved.to}${moved.promotion ?? ''}`;
  for (const existingChildId of parent.children) {
    const child = tree.nodes[existingChildId];
    if (child && child.uci === uci) {
      return {tree, nodeId: existingChildId};
    }
  }

  if (Object.keys(tree.nodes).length >= MAX_MOVE_TREE_NODES || parent.ply >= MAX_MOVE_TREE_DEPTH) {
    return null;
  }

  const nodeId = `n${tree.nextId}`;
  const newNode: MoveNode = {
    id: nodeId,
    parentId,
    san: moved.san,
    uci,
    fen: chess.fen(),
    ply: parent.ply + 1,
    children: [],
  };

  return {
    nodeId,
    tree: {
      ...tree,
      nextId: tree.nextId + 1,
      nodes: {
        ...tree.nodes,
        [parentId]: {
          ...parent,
          children: [...parent.children, nodeId],
        },
        [nodeId]: newNode,
      },
    },
  };
}

/**
 * Promotes `nodeId` to become the first (mainline) child of its parent.
 */
export function promoteVariation(tree: MoveTree, nodeId: string): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node || !node.parentId) return tree;
  const parent = tree.nodes[node.parentId];
  if (!parent) return tree;
  const idx = parent.children.indexOf(nodeId);
  if (idx <= 0) return tree;

  const nextChildren = [nodeId, ...parent.children.slice(0, idx), ...parent.children.slice(idx + 1)];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [parent.id]: {
        ...parent,
        children: nextChildren,
      },
    },
  };
}

/**
 * Removes `nodeId` and all of its descendants safely (cycle-guarded).
 * Returns the parentId as the safe cursor fallback.
 */
export function deleteFromNode(
  tree: MoveTree,
  nodeId: string,
): {readonly tree: MoveTree; readonly fallbackNodeId: string} {
  if (nodeId === tree.rootId) {
    return {tree, fallbackNodeId: tree.rootId};
  }
  const target = tree.nodes[nodeId];
  if (!target || !target.parentId) {
    return {tree, fallbackNodeId: tree.rootId};
  }
  const parentId = target.parentId;
  const parent = tree.nodes[parentId];
  if (!parent) {
    return {tree, fallbackNodeId: tree.rootId};
  }

  const toDelete = new Set<string>();
  const stack: string[] = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (toDelete.has(id)) continue;
    toDelete.add(id);
    const n = tree.nodes[id];
    if (!n) continue;
    for (const childId of n.children) {
      if (!toDelete.has(childId)) stack.push(childId);
    }
  }

  const nextNodes: Record<string, MoveNode> = {};
  for (const [id, n] of Object.entries(tree.nodes)) {
    if (toDelete.has(id)) continue;
    if (id === parentId) {
      nextNodes[id] = {
        ...n,
        children: n.children.filter((cid) => cid !== nodeId),
      };
    } else {
      nextNodes[id] = n;
    }
  }

  return {
    fallbackNodeId: parentId,
    tree: {
      ...tree,
      nodes: nextNodes,
    },
  };
}

export function setNodeComment(tree: MoveTree, nodeId: string, comment: string): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  const cleaned = comment.trim().slice(0, 1200);
  const nextNode: MoveNode = cleaned
    ? {...node, comment: cleaned}
    : {...node, comment: undefined};
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: nextNode,
    },
  };
}

export function toggleNodeNag(tree: MoveTree, nodeId: string, nag: NagCode): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  const current = node.nags ?? [];
  const next = current.includes(nag) ? [] : [nag];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: {
        ...node,
        ...(next.length > 0 ? {nags: next} : {nags: undefined}),
      },
    },
  };
}

export function setNodeEval(
  tree: MoveTree,
  nodeId: string,
  evalCp: number | null,
  mate: number | null = null,
): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: {
        ...node,
        evalCp,
        mate,
      },
    },
  };
}

export function setNodeShapes(
  tree: MoveTree,
  nodeId: string,
  arrows: readonly TreeArrow[],
  highlights: readonly TreeHighlight[],
): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: {
        ...node,
        arrows: arrows.slice(0, 16),
        highlights: highlights.slice(0, 16),
      },
    },
  };
}

/**
 * Cycle-safe path from root to `nodeId` (inclusive).
 */
export function getPathToNode(tree: MoveTree, nodeId: string): readonly MoveNode[] {
  const path: MoveNode[] = [];
  const visited = new Set<string>();
  let cur: MoveNode | undefined = tree.nodes[nodeId];
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    path.push(cur);
    cur = cur.parentId ? tree.nodes[cur.parentId] : undefined;
  }
  path.reverse();
  return path;
}

/**
 * Cycle-safe mainline sequence starting at `tree.rootId` (excludes root).
 */
export function getMainLineNodes(tree: MoveTree): readonly MoveNode[] {
  const result: MoveNode[] = [];
  const visited = new Set<string>([tree.rootId]);
  let cur = tree.nodes[tree.rootId];
  while (cur && cur.children.length > 0 && result.length < MAX_MOVE_TREE_DEPTH) {
    const nextId = cur.children[0];
    if (visited.has(nextId)) break;
    visited.add(nextId);
    const nextNode = tree.nodes[nextId];
    if (!nextNode) break;
    result.push(nextNode);
    cur = nextNode;
  }
  return result;
}

export function getNextNodeId(tree: MoveTree, nodeId: string): string | null {
  const node = tree.nodes[nodeId];
  if (!node || node.children.length === 0) return null;
  return node.children[0] ?? null;
}

export function getPrevNodeId(tree: MoveTree, nodeId: string): string | null {
  const node = tree.nodes[nodeId];
  if (!node || !node.parentId) return null;
  return node.parentId;
}

export function buildMoveTreeFromMoves(
  initialFen: string,
  sans: readonly string[],
): MoveTree {
  let tree = createMoveTree(initialFen);
  let curId = tree.rootId;
  for (const san of sans) {
    const added = addMoveToTree(tree, curId, san);
    if (!added) break;
    tree = added.tree;
    curId = added.nodeId;
  }
  return tree;
}

/**
 * Validates and builds a compact plain-move label prefix (`1.` or `1...`) for a node.
 */
export function formatMovePrefix(node: MoveNode, forceEllipsis = false): string {
  if (node.ply <= 0) return '';
  const moveNum = Math.ceil(node.ply / 2);
  const isWhite = node.ply % 2 === 1;
  if (isWhite) return `${moveNum}.`;
  return forceEllipsis ? `${moveNum}...` : '';
}

export function countTreeNodes(tree: MoveTree): number {
  const visited = new Set<string>();
  const stack = [tree.rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    const node = tree.nodes[id];
    if (!node) continue;
    visited.add(id);
    for (const cid of node.children) {
      if (!visited.has(cid)) stack.push(cid);
    }
  }
  return visited.size;
}
