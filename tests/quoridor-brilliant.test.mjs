import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const E = req('../engine.js');
const B = req('../brilliant.js');
const A = req('../ai.js');
const C = req('../classics.js');
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('Zero residual parent quoridor URL/slug across active runtime, config & tooling files', () => {
  const files = [
    'site.js', 'versions.js', 'sw.js', 'manifest.webmanifest', 'sitemap.xml',
    '.webapp-kit', 'index.html', 'app.js', 'ai.js', 'brilliant.js',
    'tools/history.mjs', 'tools/directory-names.mjs', 'tools/verify.mjs',
    'docs/RIGHTS.md', '.github/workflows/verify.yml'
  ];
  for (const f of files) {
    const txt = read(f);
    assert.doesNotMatch(txt, /peterkuo\.github\.io\/quoridor\/(?!brilliant)/i, `Parent URL found in ${f}`);
    assert.doesNotMatch(txt, /'\/quoridor\/'|t=quoridor&|archive:quoridor:|"name":\s*"quoridor"/i, `Parent slug found in ${f}`);
  }
  assert.match(read('versions.js'), /quoridor-brilliant-/);
  assert.match(read('site.js'), /\/quoridor-brilliant\//);
  assert.match(read('site.js'), /t=quoridor-brilliant/);
});

test('QuoridorBrilliant detects Last-Wall Turnaround and Diagonal Jump Breakthrough', () => {
  const sLast = B.BRILLIANT_SETUPS.find(s => s.id === 'setup-last-wall-turnaround');
  const st1 = B.buildSetupState(E, sLast);
  const mv1 = E.strToMove('d1h');
  assert.equal(E.isLegalMove(st1, mv1), true, 'd1h should be legal');
  const tac1 = B.analyzeQuoridorTactics(E, st1, mv1);
  assert.equal(tac1.isLastWallTurnaround, true, 'd1h should be detected as last-wall turnaround');
  assert.ok(tac1.oppDetour >= 2, 'd1h should force opponent detour >= 2');

  const cls1 = B.classifyCandidate(E, st1, {
    move: mv1, str: 'd1h', score: 650, pv: [mv1]
  }, [
    { move: mv1, str: 'd1h', score: 650 },
    { move: E.strToMove('e8'), str: 'e8', score: -200 }
  ], { mode: 'prefer', ghostPlies: 4 });
  assert.equal(cls1.isBrilliant, true);
  assert.equal(cls1.badge, '!!');
  assert.equal(cls1.tag, 'last_wall_brilliant');

  const sDiag = B.BRILLIANT_SETUPS.find(s => s.id === 'setup-diagonal-jump');
  const st2 = B.buildSetupState(E, sDiag);
  const mv2 = E.strToMove('f7');
  assert.equal(E.isLegalMove(st2, mv2), true, 'f7 should be legal diagonal jump');
  const tac2 = B.analyzeQuoridorTactics(E, st2, mv2);
  assert.equal(tac2.isDiagonalJump, true, 'f7 should be detected as diagonal jump');
});

test('QuoridorBrilliant curated setups are all valid playing states with legal hint moves', () => {
  assert.ok(B.BRILLIANT_SETUPS.length >= 6);
  for (const s of B.BRILLIANT_SETUPS) {
    const st = B.buildSetupState(E, s);
    assert.ok(st && !st.winner, `${s.id} should be playing state`);
    if (s.hintMove) {
      const mv = E.strToMove(s.hintMove);
      assert.ok(mv, `${s.id} invalid hintMove`);
      assert.equal(E.isLegalMove(st, mv), true, `${s.id} hintMove ${s.hintMove} illegal`);
    }
  }
});

test('QuoridorAI evaluatePosition returns annotated brilliant fields, ghostPath, and supports AI styles', () => {
  const sLast = B.BRILLIANT_SETUPS.find(s => s.id === 'setup-last-wall-turnaround');
  const st = B.buildSetupState(E, sLast);
  const res = A.evaluatePosition(st, { profile: 'fast', brilliantMode: 'prefer', ghostPlies: 4 });
  assert.ok(res && Array.isArray(res.topMoves) && res.topMoves.length > 0);
  const top = res.topMoves[0];
  assert.ok(top.brilliant && typeof top.brilliant.isBrilliant === 'boolean');
  assert.ok(Array.isArray(top.brilliant.ghostPath) && top.brilliant.ghostPath.length >= 2);

  const mvMag = A.chooseMove(E.cloneState(st), 3, { aiStyle: 'magician' });
  const mvSpar = A.chooseMove(E.cloneState(st), 3, { aiStyle: 'sparring' });
  assert.ok(mvMag && E.isLegalMove(st, mvMag));
  assert.ok(mvSpar && E.isLegalMove(st, mvSpar));
});

test('QuoridorClassics includes brilliant filter and tagged brilliantPlies in bounds', () => {
  const brilGames = C.list('en', 'brilliant', '');
  assert.ok(brilGames.length >= 5);
  for (const g of brilGames) {
    for (const p of g.brilliantPlies) {
      assert.ok(p >= 1 && p <= g.moves.length, `${g.id} brilliantPly ${p} out of bounds`);
    }
  }
});
