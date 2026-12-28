'use strict';

// Quoridor Brilliant Move Classifier, Multi-Ply Ghost-Wall + Ghost-Pawn Preview,
// Tactical Tension Heuristic (for Sparring AI), Curated Brilliant Wall Traps, and Collection.
const QuoridorBrilliant = (() => {
  const COLLECTION_KEY = 'quoridor-brilliant.collection';
  const AI_STYLES = ['normal', 'magician', 'sparring'];
  const EVAL_MODES = ['off', 'prefer', 'active', 'romantic'];

  function validAiStyle(v) {
    return AI_STYLES.includes(v) ? v : 'normal';
  }

  function validEvalMode(v) {
    return EVAL_MODES.includes(v) ? v : 'prefer';
  }

  function analyzeQuoridorTactics(E, state, move) {
    const out = {
      isWall: false,
      oppDetour: 0,
      mePenalty: 0,
      netSwing: 0,
      flipsRace: false,
      isDetourTrap: false,
      isRemoteWall: false,
      isLastWallTurnaround: false,
      isDiagonalJump: false,
      isJumpBreakthrough: false
    };
    if (!state || !move || state.winner || !E.isLegalMove(state, move)) return out;

    const me = state.turn;
    const opp = E.opponent(me);
    const meIdx = E.sideIndex(me);
    const oppIdx = 1 - meIdx;
    const mePos = state.pos[meIdx];
    const oppPos = state.pos[oppIdx];

    const meDistBefore = E.shortestPathDist(state, me);
    const oppDistBefore = E.shortestPathDist(state, opp);

    const next = E.cloneState(state);
    E.makeMoveInPlace(next, move);
    const meDistAfter = E.shortestPathDist(next, me);
    const oppDistAfter = E.shortestPathDist(next, opp);

    out.isWall = move.type === 'w';
    out.oppDetour = oppDistAfter - oppDistBefore;
    out.mePenalty = meDistAfter - meDistBefore;
    out.netSwing = out.oppDetour - out.mePenalty;
    out.flipsRace = (meDistBefore >= oppDistBefore) && (meDistAfter < oppDistAfter);

    if (out.isWall) {
      const wallDistToOpp = Math.abs(move.wr - oppPos.r) + Math.abs(move.wc - oppPos.c);
      out.isDetourTrap = (out.oppDetour >= 3 && out.netSwing >= 2) || (out.oppDetour >= 2 && out.flipsRace);
      out.isRemoteWall = wallDistToOpp >= 3 && out.oppDetour >= 2 && out.netSwing >= 2;
      out.isLastWallTurnaround = state.wallsLeft[meIdx] === 1 && out.oppDetour >= 2 && out.netSwing >= 2;
    } else {
      const dr = Math.abs(move.r - mePos.r);
      const dc = Math.abs(move.c - mePos.c);
      out.isDiagonalJump = dr === 1 && dc === 1;
      out.isJumpBreakthrough = (dr + dc === 2) && (meDistAfter <= meDistBefore - 2 || out.isDiagonalJump);
    }
    return out;
  }

  // Build multi-ply ghost-wall & ghost-pawn preview sequence along PV [move1, move2, ...].
  function buildGhostPath(E, state, pvMoves, maxPlies = 4, brilliantPlyIdx = 0) {
    const cap = Math.max(0, Math.min(4, Number(maxPlies) || 0));
    if (cap === 0 || !Array.isArray(pvMoves) || pvMoves.length === 0) return [];
    const sim = E.cloneState(state);
    const steps = [];
    for (let i = 0; i < pvMoves.length && steps.length < cap; i++) {
      const m = pvMoves[i];
      if (!m || sim.winner || !E.isLegalMove(sim, m)) break;
      const side = sim.turn;
      const from = m.type === 'm' ? { ...sim.pos[E.sideIndex(side)] } : null;
      E.makeMoveInPlace(sim, m);
      steps.push({
        ply: steps.length + 1,
        move: m,
        str: E.moveToStr(m),
        side,
        from,
        isBrilliant: steps.length === brilliantPlyIdx
      });
    }
    return steps;
  }

  function classifyCandidate(E, state, cand, allCands, opts = {}) {
    const mode = validEvalMode(opts.mode || 'prefer');
    if (!cand || !cand.move) {
      return { isBrilliant: false, badge: '', tag: '', score: 0, ghostPath: [], tactics: null };
    }

    const best = allCands[0] || cand;
    const second = allCands.find(x => x.str !== cand.str) || null;
    const bestScore = Number.isFinite(best.score) ? best.score : 0;
    const candScore = Number.isFinite(cand.score) ? cand.score : 0;
    const scoreLoss = Math.max(0, bestScore - candScore);
    const scoreGap = second ? (candScore - (Number.isFinite(second.score) ? second.score : 0)) : 0;
    const tactics = cand.tactics || analyzeQuoridorTactics(E, state, cand.move);
    const pv = Array.isArray(cand.pv) && cand.pv.length > 0 ? cand.pv : [cand.move];
    const ghostPlies = opts.ghostPlies === undefined ? 4 : opts.ghostPlies;

    const isTop = (cand.str === best.str) || (scoreLoss <= 35);

    let tag = '';
    let badge = '';
    let isBrilliant = false;
    let score = 0;

    if (isTop) {
      if (tactics.isLastWallTurnaround) {
        tag = 'last_wall_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 99;
      } else if (tactics.isRemoteWall) {
        tag = 'remote_wall_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 97;
      } else if (tactics.isDetourTrap) {
        tag = 'detour_trap_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 96;
      } else if (tactics.isDiagonalJump) {
        tag = 'diagonal_jump_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 94;
      } else if (tactics.isJumpBreakthrough && scoreGap >= 80) {
        tag = 'tempo_jump_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 92;
      } else if (scoreGap >= 220) {
        tag = 'only_defense_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 90;
      }
    }

    // Active / Romantic setup modes (strict safety floor — never throw a forced win or step into forced loss)
    if (!isBrilliant && (mode === 'active' || mode === 'romantic')) {
      const maxLoss = mode === 'romantic' ? 180 : 80;
      const throwsWin = bestScore >= 9000 && candScore < 5000;
      const deadLoss = candScore <= -5000;
      const hasSpark = tactics.isWall && tactics.oppDetour >= 1 || tactics.isDiagonalJump || tactics.isJumpBreakthrough;

      if (!throwsWin && !deadLoss && scoreLoss <= maxLoss && hasSpark) {
        if (mode === 'romantic' && scoreLoss > 80) {
          tag = 'romantic_risk';
          badge = '⚠';
          score = 72;
        } else {
          tag = 'tactical_setup';
          badge = '◇';
          score = 80;
        }
      }
    }

    const showGhost = isBrilliant || badge === '◇' || badge === '⚠' || (cand.str === best.str && pv.length > 1);
    const ghostPath = showGhost ? buildGhostPath(E, state, pv, ghostPlies, 0) : [];

    return {
      isBrilliant,
      badge,
      tag,
      score: Math.round(score),
      ghostPath,
      tactics
    };
  }

  function rankCandidates(E, state, cands, opts = {}) {
    const mode = validEvalMode(opts.mode || 'prefer');
    if (!Array.isArray(cands) || cands.length === 0) return [];
    const bestStr = cands[0].str;

    const enriched = cands.map(c => {
      const brilliant = mode === 'off'
        ? {
            isBrilliant: false,
            badge: '',
            tag: '',
            score: 0,
            ghostPath: c.str === bestStr && Array.isArray(c.pv) && c.pv.length > 1
              ? buildGhostPath(E, state, c.pv, opts.ghostPlies === undefined ? 4 : opts.ghostPlies, -1)
              : [],
            tactics: null
          }
        : classifyCandidate(E, state, c, cands, opts);
      return { ...c, brilliant };
    });

    if (mode === 'off') {
      for (const c of enriched) c.isObjectiveBest = c.str === bestStr;
      return enriched;
    }

    const ordered = enriched.slice().sort((a, b) => {
      const aPri = a.brilliant.isBrilliant ? 3 : (a.brilliant.badge === '◇' ? 2 : (a.brilliant.badge === '⚠' ? 1 : 0));
      const bPri = b.brilliant.isBrilliant ? 3 : (b.brilliant.badge === '◇' ? 2 : (b.brilliant.badge === '⚠' ? 1 : 0));
      if (mode === 'prefer') {
        if ((aPri === 3) !== (bPri === 3)) return bPri - aPri;
      } else if (mode === 'active' || mode === 'romantic') {
        if (aPri !== bPri) return bPri - aPri;
      }
      return (b.score || 0) - (a.score || 0);
    });

    for (const c of ordered) c.isObjectiveBest = c.str === bestStr;
    return ordered;
  }

  function tacticalTension(E, state) {
    const wDist = E.shortestPathDist(state, E.W);
    const bDist = E.shortestPathDist(state, E.B);
    const walls = state.wallsLeft[0] + state.wallsLeft[1];
    return Math.max(0, 18 - Math.abs(wDist - bDist) * 3) + Math.min(12, walls);
  }

  // Curated Iconic Quoridor Brilliant Wall Traps & Jumps (inside Endgame Setup bar)
  const BRILLIANT_SETUPS = [
    {
      id: 'setup-last-wall-turnaround',
      qfen: 'e7 e2 1 0 h:b1,f1 v:c1 w',
      hintMove: 'd1h',
      title: {
        en: '!! Last-Wall Turnaround (d1h)',
        'zh-TW': '!! 最後一牆絕境逆轉（d1h）',
        'zh-CN': '!! 最后一墙绝境逆转（d1h）',
        ja: '!! 最後の1枚での逆転壁（d1h）'
      }
    },
    {
      id: 'setup-diagonal-jump',
      qfen: 'e6 e7 2 2 h:d7,f6 v:d6,f7 w',
      hintMove: 'f7',
      title: {
        en: '!! Diagonal Jump Breakthrough (f7)',
        'zh-TW': '!! 斜跳穿牆奪先手（f7）',
        'zh-CN': '!! 斜跳穿墙夺先手（f7）',
        ja: '!! 斜めジャンプ突破（f7）'
      }
    },
    {
      id: 'setup-corridor-seal',
      qfen: 'e5 g6 4 3 h:d6,f6 v:e5,g5 w',
      hintMove: 'h5h',
      title: {
        en: '!! Deep Corridor Seal (h5h)',
        'zh-TW': '!! 側翼迴廊深封鎖（h5h）',
        'zh-CN': '!! 侧翼回廊深封锁（h5h）',
        ja: '!! 側翼回廊の深封鎖（h5h）'
      }
    },
    {
      id: 'setup-remote-ghost-wall',
      qfen: 'e4 e6 5 5 h:c5,g5 v:d4 w',
      hintMove: 'e5h',
      title: {
        en: '!! Central Cutoff Wall (e5h)',
        'zh-TW': '!! 中路橫牆強迫繞行（e5h）',
        'zh-CN': '!! 中路横墙强迫绕行（e5h）',
        ja: '!! 中央カットオフ横壁（e5h）'
      }
    },
    {
      id: 'setup-back-rank-trap',
      qfen: 'd7 f2 2 1 h:c1,g1 v:d1 w',
      hintMove: 'e2h',
      title: {
        en: '!! Back-Rank Detour Trap (e2h)',
        'zh-TW': '!! 底線長途繞道陷阱（e2h）',
        'zh-CN': '!! 底线长途绕道陷阱（e2h）',
        ja: '!! バックランク迂回罠（e2h）'
      }
    },
    {
      id: 'setup-tempo-jump',
      qfen: 'e5 e6 0 0 h:c5,f5 v:- w',
      hintMove: 'e7',
      title: {
        en: '!! Zero-Wall Tempo Jump (e7)',
        'zh-TW': '!! 無牆賽跑直跳搶先（e7）',
        'zh-CN': '!! 无墙赛跑直跳抢先（e7）',
        ja: '!! 壁なし対面ジャンプ先手（e7）'
      }
    }
  ];

  function buildSetupState(E, setup) {
    return E.fromQFEN(setup.qfen);
  }

  // Persistence for user's brilliant-move collection (isolated cleanly for history archives)
  function loadCollection() {
    try {
      const raw = localStorage.getItem(COLLECTION_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCollectionEntry(entry) {
    try {
      const list = loadCollection();
      const key = `${entry.str || ''}|${entry.tag || ''}`;
      if (!list.some(x => `${x.str || ''}|${x.tag || ''}` === key)) {
        list.unshift({ ...entry, ts: Date.now() });
        if (list.length > 50) list.length = 50;
        localStorage.setItem(COLLECTION_KEY, JSON.stringify(list));
      }
      return list.length;
    } catch {
      return 0;
    }
  }

  return {
    AI_STYLES,
    EVAL_MODES,
    BRILLIANT_SETUPS,
    validAiStyle,
    validEvalMode,
    analyzeQuoridorTactics,
    buildGhostPath,
    classifyCandidate,
    rankCandidates,
    tacticalTension,
    buildSetupState,
    loadCollection,
    saveCollectionEntry
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = QuoridorBrilliant;
