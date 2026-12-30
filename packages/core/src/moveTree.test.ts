import assert from 'node:assert/strict';
import test from 'node:test';
import {INITIAL_FEN} from './chessGame.ts';
import {
  addMoveToTree,
  buildMoveTreeFromMoves,
  countTreeNodes,
  createMoveTree,
  deleteFromNode,
  formatMovePrefix,
  getMainLineNodes,
  getNextNodeId,
  getPathToNode,
  getPrevNodeId,
  promoteVariation,
  setNodeComment,
  setNodeEval,
  setNodeShapes,
  toggleNodeNag,
} from './moveTree.ts';

test('createMoveTree and addMoveToTree branch variations without duplicating identical moves', () => {
  let tree = createMoveTree(INITIAL_FEN);
  assert.equal(countTreeNodes(tree), 1);

  const e4 = addMoveToTree(tree, tree.rootId, 'e4');
  assert.ok(e4);
  tree = e4.tree;

  const e4Dup = addMoveToTree(tree, tree.rootId, 'e4');
  assert.ok(e4Dup);
  assert.equal(e4Dup.nodeId, e4.nodeId);
  assert.equal(countTreeNodes(tree), 2);

  const d4 = addMoveToTree(tree, tree.rootId, 'd4');
  assert.ok(d4);
  tree = d4.tree;
  assert.notEqual(d4.nodeId, e4.nodeId);
  assert.equal(tree.nodes[tree.rootId].children.length, 2);
  assert.equal(tree.nodes[tree.rootId].children[0], e4.nodeId);
  assert.equal(tree.nodes[tree.rootId].children[1], d4.nodeId);

  const illegal = addMoveToTree(tree, tree.rootId, 'e5');
  assert.equal(illegal, null);
});

test('promoteVariation moves variation to mainline and deleteFromNode removes descendants cleanly', () => {
  let tree = buildMoveTreeFromMoves(INITIAL_FEN, ['e4', 'e5', 'Nf3']);
  const root = tree.nodes[tree.rootId];
  const e4Id = root.children[0];
  const d4 = addMoveToTree(tree, tree.rootId, 'd4');
  assert.ok(d4);
  tree = d4.tree;
  const d5 = addMoveToTree(tree, d4.nodeId, 'd5');
  assert.ok(d5);
  tree = d5.tree;

  tree = promoteVariation(tree, d4.nodeId);
  assert.equal(tree.nodes[tree.rootId].children[0], d4.nodeId);
  assert.deepEqual(
    getMainLineNodes(tree).map((n) => n.san),
    ['d4', 'd5'],
  );

  const path = getPathToNode(tree, d5.nodeId);
  assert.deepEqual(
    path.map((n) => n.san),
    [null, 'd4', 'd5'],
  );
  assert.equal(getPrevNodeId(tree, d5.nodeId), d4.nodeId);
  assert.equal(getNextNodeId(tree, d4.nodeId), d5.nodeId);

  const deleted = deleteFromNode(tree, d4.nodeId);
  assert.equal(deleted.fallbackNodeId, tree.rootId);
  assert.equal(deleted.tree.nodes[d4.nodeId], undefined);
  assert.equal(deleted.tree.nodes[d5.nodeId], undefined);
  assert.equal(deleted.tree.nodes[tree.rootId].children[0], e4Id);

  // Deleting root is a safe no-op
  const rootDelete = deleteFromNode(deleted.tree, deleted.tree.rootId);
  assert.equal(rootDelete.fallbackNodeId, deleted.tree.rootId);
});

test('comments, NAGs, evals, shapes, and formatMovePrefix update node metadata immutably', () => {
  let tree = createMoveTree(INITIAL_FEN);
  const e4 = addMoveToTree(tree, tree.rootId, 'e4');
  assert.ok(e4);
  tree = e4.tree;
  const e5 = addMoveToTree(tree, e4.nodeId, 'e5');
  assert.ok(e5);
  tree = e5.tree;

  tree = setNodeComment(tree, e4.nodeId, '  Classical center control.  ');
  tree = toggleNodeNag(tree, e4.nodeId, 1);
  tree = setNodeEval(tree, e4.nodeId, 35, null);
  tree = setNodeShapes(
    tree,
    e4.nodeId,
    [{color: 'G', from: 'e2', to: 'e4'}],
    [{color: 'Y', square: 'e4'}],
  );

  const node = tree.nodes[e4.nodeId];
  assert.equal(node.comment, 'Classical center control.');
  assert.deepEqual(node.nags, [1]);
  assert.equal(node.evalCp, 35);
  assert.equal(node.arrows?.length, 1);
  assert.equal(node.highlights?.length, 1);

  // Toggling same NAG removes it
  tree = toggleNodeNag(tree, e4.nodeId, 1);
  assert.equal(tree.nodes[e4.nodeId].nags, undefined);

  assert.equal(formatMovePrefix(node), '1.');
  assert.equal(formatMovePrefix(tree.nodes[e5.nodeId], false), '');
  assert.equal(formatMovePrefix(tree.nodes[e5.nodeId], true), '1...');
});
