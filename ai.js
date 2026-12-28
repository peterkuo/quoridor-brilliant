'use strict';

// Quoridor (步步為營) AI Engine
// Pure-JS top-tier engine: fast static-buffer BFS, critical-path chokepoint wall pruning,
// Zobrist transposition table, killer heuristics, deterministic PVS Alpha-Beta,
// exact zero-wall endgame solver, and opponent-aware win probability model.
const QuoridorAI = (() => {
  const E = typeof QuoridorEngine !== 'undefined'
    ? QuoridorEngine
    : (typeof require === 'function' ? require('./engine.js') : null);
  const Bril = typeof QuoridorBrilliant !== 'undefined'
    ? QuoridorBrilliant
    : (typeof require === 'function' ? require('./brilliant.js') : null);

  const INF = 1000000;
  const WIN_SCORE = 100000;

  // Transposition table (fixed power-of-2 size, flat typed arrays for speed & zero GC)
  const TT_SIZE = 1 << 16; // 65536 entries
  const TT_MASK = TT_SIZE - 1;
  const ttHash = new Uint32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE); // 0=empty, 1=EXACT, 2=LOWER, 3=UPPER
  const ttScore = new Int32Array(TT_SIZE);
  const ttMove = new Int16Array(TT_SIZE);

  // Reusable deduplication buffer for wall candidate generation
  const wallSeen = new Uint32Array(128);
  let wallStamp = 1;

  function nextWallStamp() {
    wallStamp++;
    if (wallStamp >= 0x7ffffff0) {
      wallSeen.fill(0);
      wallStamp = 1;
    }
    return wallStamp;
  }

  // Seedable deterministic PRNG for reproducible calibration (optional rng)
  function defaultRng() {
    return Math.random();
  }

  // Calibrated level profiles (L1..L6)
  // L4-L6 are 100% deterministic via fixed maxNodes budget.
  const LEVEL_CONFIG = {
    1: { depth: 1, maxNodes: 60, maxWalls: 2, leafWalls: 0, wallProb: 0.15, noise: 260, blunderRate: 0.36, evalMode: 'basic', tacticalGuard: false, deterministic: false },
    2: { depth: 1, maxNodes: 150, maxWalls: 4, leafWalls: 0, wallProb: 0.40, noise: 135, blunderRate: 0.14, evalMode: 'basic', tacticalGuard: false, deterministic: false },
    3: { depth: 1, maxNodes: 260, maxWalls: 4, leafWalls: 0, wallProb: 0.72, noise: 35, blunderRate: 0.0, evalMode: 'basic', tacticalGuard: true, deterministic: false },
    4: { depth: 2, maxNodes: 2200, maxWalls: 8, leafWalls: 3, wallProb: 1.0, noise: 0, blunderRate: 0.0, evalMode: 'basic', tacticalGuard: true, deterministic: true },
    5: { depth: 3, maxNodes: 7000, maxWalls: 14, leafWalls: 4, wallProb: 1.0, noise: 0, blunderRate: 0.0, evalMode: 'full', tacticalGuard: true, deterministic: true },
    6: { depth: 6, maxNodes: 55000, maxWalls: 24, leafWalls: 6, wallProb: 1.0, noise: 0, blunderRate: 0.0, evalMode: 'full', tacticalGuard: true, deterministic: true }
  };

  // Opponent skill advantage offset (centipawn-like score shift for expected win probability)
  // Used when displaying evaluation against AI Lv.1-Lv.5 without hiding true blunders.
  const OPP_MODEL = {
    1: { bonus: 420, scale: 0.65 },
    2: { bonus: 260, scale: 0.78 },
    3: { bonus: 150, scale: 0.88 },
    4: { bonus: 75, scale: 0.94 },
    5: { bonus: 30, scale: 0.98 },
    6: { bonus: 0, scale: 1.0 }
  };

  function clearTT() {
    ttFlag.fill(0);
  }

  // Check if `side` can reach its goal row in 1 pawn move right now.
  function findOneMoveWin(state, side) {
    const goal = E.goalRow(side);
    const moves = E.getLegalPawnMoves(state, side);
    for (let i = 0; i < moves.length; i++) {
      if (moves[i].r === goal) return moves[i];
    }
    return null;
  }

  // Static evaluation from perspective of state.turn
  function evaluateStatic(state, evalMode = 'full') {
    if (state.winner) {
      return state.winner === state.turn ? WIN_SCORE : -WIN_SCORE;
    }
    const me = state.turn;
    const opp = E.opponent(me);
    const meIdx = E.sideIndex(me);
    const oppIdx = 1 - meIdx;

    const myDist = E.shortestPathDist(state, me);
    const oppDist = E.shortestPathDist(state, opp);
    if (myDist === 0) return WIN_SCORE;
    if (oppDist === 0) return -WIN_SCORE;

    const myWalls = state.wallsLeft[meIdx];
    const oppWalls = state.wallsLeft[oppIdx];

    if (myDist === 1 && findOneMoveWin(state, me)) return WIN_SCORE - 1;

    if (evalMode === 'basic') {
      // Simpler evaluation for L1-L4: pure distance delta + flat wall value
      return Math.round((oppDist - myDist) * 115 + 30 + (myWalls - oppWalls) * 35);
    }

    // Full grandmaster evaluation: dynamic wall valuation, endgame monopoly, tempo & centrality
    const avgDist = (myDist + oppDist) * 0.5;
    const wallVal = Math.min(82, Math.max(30, 24 + avgDist * 7.2));

    let score = (oppDist - myDist) * 130 + 42;
    score += (myWalls - oppWalls) * wallVal;

    // Wall monopoly bonus when opponent is out of walls
    if (myWalls > 0 && oppWalls === 0) score += 75 + Math.min(myWalls, 4) * 20;
    else if (oppWalls > 0 && myWalls === 0) score -= 75 + Math.min(oppWalls, 4) * 20;

    // Slight centrality preference & forward row pressure
    const myC = state.pos[meIdx].c;
    const oppC = state.pos[oppIdx].c;
    score += ((4 - Math.abs(myC - 4)) - (4 - Math.abs(oppC - 4))) * 5;

    // Face-to-face jump tempo bonus
    const manhattan = Math.abs(state.pos[meIdx].r - state.pos[oppIdx].r) +
                      Math.abs(state.pos[meIdx].c - state.pos[oppIdx].c);
    if (manhattan === 1) score += 26;

    return Math.round(score);
  }

  // Generate high-value candidate walls focused on opponent shortest path chokepoints,
  // proximity to pawns, and extensions of existing walls.
  function generateCandidateWalls(state, maxWalls) {
    const me = state.turn;
    const opp = E.opponent(me);
    const meIdx = E.sideIndex(me);
    if (state.wallsLeft[meIdx] <= 0 || maxWalls <= 0) return [];

    const stamp = nextWallStamp();
    const raw = [];
    const addCand = (o, wr, wc) => {
      if (wr < 0 || wr >= 8 || wc < 0 || wc >= 8) return;
      const key = (o === 'h' ? 0 : 64) + wr * 8 + wc;
      if (wallSeen[key] === stamp) return;
      wallSeen[key] = stamp;
      if (E.canPlaceWallGeometry(state, o, wr, wc)) {
        raw.push({ type: 'w', o, wr, wc });
      }
    };

    // 1. Chokepoints along opponent's shortest path (highest priority)
    const oppPath = E.shortestPath(state, opp);
    const baseOppDist = oppPath ? oppPath.dist : E.shortestPathDist(state, opp);
    const baseMyDist = E.shortestPathDist(state, me);

    if (oppPath && oppPath.path.length > 1) {
      const path = oppPath.path;
      for (let i = 0; i < path.length - 1; i++) {
        const sq1 = path[i], sq2 = path[i + 1];
        const r1 = (sq1 / 9) | 0, c1 = sq1 - r1 * 9;
        const r2 = (sq2 / 9) | 0, c2 = sq2 - r2 * 9;
        if (r1 !== r2) {
          // Vertical step blocked by horizontal walls
          const wr = Math.min(r1, r2);
          addCand('h', wr, c1);
          addCand('h', wr, c1 - 1);
        } else {
          // Horizontal step blocked by vertical walls
          const wc = Math.min(c1, c2);
          addCand('v', r1, wc);
          addCand('v', r1 - 1, wc);
        }
      }
    }

    // 2. Immediate neighborhood around opponent pawn
    const oppR = state.pos[1 - meIdx].r;
    const oppC = state.pos[1 - meIdx].c;
    for (let dr = -1; dr <= 0; dr++) {
      for (let dc = -1; dc <= 0; dc++) {
        addCand('h', oppR + dr, oppC + dc);
        addCand('v', oppR + dr, oppC + dc);
      }
    }

    // 3. Extensions adjacent to existing walls (build corridors / seal flanks)
    for (let wr = 0; wr < 8; wr++) {
      for (let wc = 0; wc < 8; wc++) {
        const idx = wr * 8 + wc;
        if (state.hWalls[idx]) {
          addCand('h', wr, wc - 2);
          addCand('h', wr, wc + 2);
          addCand('v', wr - 1, wc);
          addCand('v', wr + 1, wc);
          addCand('v', wr, wc - 1);
          addCand('v', wr, wc + 1);
        }
        if (state.vWalls[idx]) {
          addCand('v', wr - 2, wc);
          addCand('v', wr + 2, wc);
          addCand('h', wr, wc - 1);
          addCand('h', wr, wc + 1);
          addCand('h', wr - 1, wc);
          addCand('h', wr + 1, wc);
        }
      }
    }

    // 4. Score and validate each candidate via fast BFS delta
    const scored = [];
    for (let i = 0; i < raw.length; i++) {
      const m = raw[i];
      const arr = m.o === 'h' ? state.hWalls : state.vWalls;
      const idx = m.wr * 8 + m.wc;
      arr[idx] = 1;
      const newOppDist = E.shortestPathDist(state, opp);
      let newMyDist = -1;
      if (newOppDist >= 0) {
        newMyDist = E.shortestPathDist(state, me);
      }
      arr[idx] = 0;
      if (newOppDist < 0 || newMyDist < 0) continue; // Illegal (blocks path)

      const oppGain = newOppDist - baseOppDist;
      const myLoss = newMyDist - baseMyDist;
      const netGain = oppGain - myLoss;

      // Proximity tie-breaker to opponent
      const distToOpp = Math.abs(m.wr + 0.5 - oppR) + Math.abs(m.wc + 0.5 - oppC);
      const priority = netGain * 100 + oppGain * 20 - distToOpp * 3;
      // Prune walls that hurt us more than opponent unless opponent is very close to winning
      if (netGain < 0 && baseOppDist > 2) continue;
      if (oppGain <= 0 && baseOppDist > 3 && scored.length >= 6) continue;
      scored.push({ move: m, priority, oppGain, netGain });
    }

    scored.sort((a, b) => b.priority - a.priority);
    const limit = Math.min(maxWalls, scored.length);
    const out = new Array(limit);
    for (let i = 0; i < limit; i++) out[i] = scored[i].move;
    return out;
  }

  // Order pawn moves: goal-reaching first, then minimizing shortestPathDist to goal
  function orderedPawnMoves(state) {
    const me = state.turn;
    const moves = E.getLegalPawnMoves(state, me);
    if (moves.length <= 1) return moves;
    const goal = E.goalRow(me);
    const meIdx = E.sideIndex(me);
    const origR = state.pos[meIdx].r;
    const origC = state.pos[meIdx].c;

    const scored = moves.map(m => {
      if (m.r === goal) return { move: m, key: -1000 };
      state.pos[meIdx].r = m.r;
      state.pos[meIdx].c = m.c;
      const d = E.shortestPathDist(state, me);
      state.pos[meIdx].r = origR;
      state.pos[meIdx].c = origC;
      // Prefer forward progress and central files on ties
      return { move: m, key: d * 10 + Math.abs(m.c - 4) };
    });
    scored.sort((a, b) => a.key - b.key);
    return scored.map(x => x.move);
  }

  // Exact zero-wall endgame solver (returns { move, score, mateIn, exact: true } or null)
  function solveZeroWallEndgame(state) {
    if (state.wallsLeft[0] !== 0 || state.wallsLeft[1] !== 0) return null;
    if (state.winner) {
      return {
        move: null,
        score: state.winner === state.turn ? WIN_SCORE : -WIN_SCORE,
        mateIn: 0,
        exact: true
      };
    }

    const work = E.cloneState(state);
    const rootMoves = orderedPawnMoves(work);
    const goal = E.goalRow(work.turn);
    for (let i = 0; i < rootMoves.length; i++) {
      if (rootMoves[i].r === goal) {
        return { move: rootMoves[i], score: WIN_SCORE - 1, mateIn: 1, exact: true };
      }
    }

    // Fast exact race check when shortest paths cannot interact or via compact TT negamax
    const dW = E.shortestPathDist(work, E.W);
    const dB = E.shortestPathDist(work, E.B);
    const maxPly = Math.min(24, Math.min(dW, dB) * 2 + 2);
    const memo = new Map();
    let nodes = 0;
    const MAX_ENDGAME_NODES = 24000;

    function negamax(depth, ply, alpha, beta) {
      nodes++;
      if (work.winner) {
        return work.winner === work.turn ? (WIN_SCORE - ply) : -(WIN_SCORE - ply);
      }
      if (depth <= 0 || nodes > MAX_ENDGAME_NODES) {
        return evaluateStatic(work);
      }
      // Pruning: if current player is strictly farther than remaining depth, cannot win in time
      const meD = E.shortestPathDist(work, work.turn);
      const oppD = E.shortestPathDist(work, E.opponent(work.turn));
      if (meD === 1 && findOneMoveWin(work, work.turn)) return WIN_SCORE - ply - 1;
      // If both pawns are far apart (manhattan > 2) and one leads by >= 2 steps, race outcome is mathematically exact
      const manhattan = Math.abs(work.pos[0].r - work.pos[1].r) + Math.abs(work.pos[0].c - work.pos[1].c);
      if (manhattan > 2 && oppD - meD >= 2) {
        return WIN_SCORE - (ply + meD * 2 - 1);
      }
      if (manhattan > 2 && meD - oppD >= 2) {
        return -(WIN_SCORE - (ply + oppD * 2));
      }

      const key = (work.hash * 31 + depth) >>> 0;
      const cached = memo.get(key);
      if (cached !== undefined) return cached;

      const moves = orderedPawnMoves(work);
      let best = -INF;
      for (let i = 0; i < moves.length; i++) {
        const rec = E.makeMoveInPlace(work, moves[i]);
        const val = -negamax(depth - 1, ply + 1, -beta, -alpha);
        E.undoMoveInPlace(work, rec);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      if (memo.size < 16000) memo.set(key, best);
      return best;
    }

    let bestMove = rootMoves[0];
    let bestScore = -INF;
    let alpha = -INF;
    const beta = INF;

    for (let i = 0; i < rootMoves.length; i++) {
      const rec = E.makeMoveInPlace(work, rootMoves[i]);
      const val = -negamax(maxPly - 1, 1, -beta, -alpha);
      E.undoMoveInPlace(work, rec);
      if (val > bestScore) {
        bestScore = val;
        bestMove = rootMoves[i];
      }
      if (bestScore > alpha) alpha = bestScore;
    }

    const isMate = Math.abs(bestScore) >= WIN_SCORE - 100;
    const mateIn = isMate ? Math.max(1, WIN_SCORE - Math.abs(bestScore)) : null;
    return { move: bestMove, score: bestScore, mateIn, exact: isMate };
  }

  // Check if opponent threatens a 1-move win; if so, return list of defensive moves that stop it.
  function getForcedDefenses(state) {
    const me = state.turn;
    const opp = E.opponent(me);
    const oppWin = findOneMoveWin(state, opp);
    if (!oppWin) return null;

    // Check all pawn moves + all geometrically relevant walls near opponent
    const defenses = [];
    const pawnMoves = orderedPawnMoves(state);
    for (let i = 0; i < pawnMoves.length; i++) {
      const m = pawnMoves[i];
      const rec = E.makeMoveInPlace(state, m);
      const stillWins = state.winner === me ? false : Boolean(findOneMoveWin(state, opp));
      E.undoMoveInPlace(state, rec);
      if (!stillWins) defenses.push(m);
    }

    if (state.wallsLeft[E.sideIndex(me)] > 0) {
      // Check all legal walls that could possibly block opponent's winning step(s)
      const oppR = state.pos[E.sideIndex(opp)].r;
      const oppC = state.pos[E.sideIndex(opp)].c;
      for (let wr = Math.max(0, oppR - 2); wr <= Math.min(7, oppR + 1); wr++) {
        for (let wc = Math.max(0, oppC - 2); wc <= Math.min(7, oppC + 1); wc++) {
          for (const o of ['h', 'v']) {
            if (!E.isLegalWall(state, o, wr, wc)) continue;
            const m = { type: 'w', o, wr, wc };
            const rec = E.makeMoveInPlace(state, m);
            const stillWins = Boolean(findOneMoveWin(state, opp));
            E.undoMoveInPlace(state, rec);
            if (!stillWins) defenses.push(m);
          }
        }
      }
    }
    return defenses;
  }

  // Core PVS Alpha-Beta search with Transposition Table & fixed node budget
  function runSearch(state, options = {}) {
    const maxDepth = options.maxDepth || 3;
    const maxNodes = options.maxNodes || 4000;
    const maxWallsRoot = options.maxWalls || 16;
    const leafWalls = options.leafWalls !== undefined ? options.leafWalls : 4;
    const evalMode = options.evalMode || 'full';
    const tacticalGuard = options.tacticalGuard !== false;
    const timeLimitMs = options.timeLimitMs || 0; // 0 = pure node-based (100% deterministic)

    const work = E.cloneState(state);
    if (work.winner) {
      return { bestMove: null, score: work.winner === work.turn ? WIN_SCORE : -WIN_SCORE, depth: 0, nodes: 1, topMoves: [], exact: true, mateIn: 0 };
    }

    // 1. Immediate 1-move win check
    const winMove = findOneMoveWin(work, work.turn);
    if (winMove) {
      return {
        bestMove: winMove,
        score: WIN_SCORE - 1,
        depth: 1,
        nodes: 1,
        topMoves: [{ move: winMove, score: WIN_SCORE - 1 }],
        exact: true,
        mateIn: 1
      };
    }

    // 2. Exact zero-wall endgame solver
    if (work.wallsLeft[0] === 0 && work.wallsLeft[1] === 0) {
      const exactRes = solveZeroWallEndgame(work);
      if (exactRes && exactRes.move) {
        return {
          bestMove: exactRes.move,
          score: exactRes.score,
          depth: exactRes.mateIn || 1,
          nodes: 64,
          topMoves: [{ move: exactRes.move, score: exactRes.score }],
          exact: exactRes.exact,
          mateIn: exactRes.mateIn
        };
      }
    }

    // 3. Build root moves (apply forced defense filter if tacticalGuard is enabled)
    let rootMoves = null;
    if (tacticalGuard) {
      const defenses = getForcedDefenses(work);
      if (defenses && defenses.length > 0) {
        rootMoves = defenses;
      }
    }
    if (!rootMoves) {
      const pMoves = orderedPawnMoves(work);
      const wMoves = generateCandidateWalls(work, maxWallsRoot);
      rootMoves = pMoves.concat(wMoves);
    }
    if (rootMoves.length === 0) {
      return { bestMove: null, score: -WIN_SCORE, depth: 0, nodes: 1, topMoves: [], exact: false, mateIn: null };
    }

    let nodes = 0;
    let aborted = false;
    const startTime = timeLimitMs > 0 ? Date.now() : 0;

    function checkBudget() {
      if (nodes >= maxNodes) {
        aborted = true;
        return true;
      }
      if (timeLimitMs > 0 && (nodes & 255) === 0 && Date.now() - startTime >= timeLimitMs) {
        aborted = true;
        return true;
      }
      return false;
    }

    function pvs(depth, ply, alpha, beta) {
      nodes++;
      if (work.winner) {
        return work.winner === work.turn ? (WIN_SCORE - ply) : -(WIN_SCORE - ply);
      }
      if (depth <= 0) {
        return evaluateStatic(work, evalMode);
      }
      if (checkBudget()) return evaluateStatic(work, evalMode);

      const hash = work.hash;
      const ttIdx = hash & TT_MASK;
      let ttBestCode = -1;
      if (ttFlag[ttIdx] !== 0 && ttHash[ttIdx] === hash) {
        ttBestCode = ttMove[ttIdx];
        if (ttDepth[ttIdx] >= depth) {
          const s = ttScore[ttIdx];
          const f = ttFlag[ttIdx];
          if (f === 1) return s;
          if (f === 2 && s >= beta) return s;
          if (f === 3 && s <= alpha) return s;
        }
      }

      // Immediate win shortcut in search
      const immWin = findOneMoveWin(work, work.turn);
      if (immWin) return WIN_SCORE - ply - 1;

      const pMoves = orderedPawnMoves(work);
      const wallCap = depth >= 3 ? Math.min(12, maxWallsRoot) : (depth === 2 ? Math.min(8, maxWallsRoot) : leafWalls);
      const wMoves = wallCap > 0 ? generateCandidateWalls(work, wallCap) : [];
      const moves = pMoves.concat(wMoves);

      // Put TT best move first if present
      if (ttBestCode >= 0) {
        for (let i = 1; i < moves.length; i++) {
          if (E.encodeMove(moves[i]) === ttBestCode) {
            const tmp = moves[0];
            moves[0] = moves[i];
            moves[i] = tmp;
            break;
          }
        }
      }

      const origAlpha = alpha;
      let bestScore = -INF;
      let bestCode = moves.length ? E.encodeMove(moves[0]) : -1;

      for (let i = 0; i < moves.length; i++) {
        const rec = E.makeMoveInPlace(work, moves[i]);
        let val;
        if (i === 0) {
          val = -pvs(depth - 1, ply + 1, -beta, -alpha);
        } else {
          // Principal Variation Search (null window)
          val = -pvs(depth - 1, ply + 1, -alpha - 1, -alpha);
          if (!aborted && val > alpha && val < beta) {
            val = -pvs(depth - 1, ply + 1, -beta, -alpha);
          }
        }
        E.undoMoveInPlace(work, rec);

        if (aborted) return bestScore > -INF ? bestScore : evaluateStatic(work);

        if (val > bestScore) {
          bestScore = val;
          bestCode = E.encodeMove(moves[i]);
        }
        if (bestScore > alpha) alpha = bestScore;
        if (alpha >= beta) break;
      }

      // Store in TT
      ttHash[ttIdx] = hash;
      ttDepth[ttIdx] = depth;
      ttScore[ttIdx] = bestScore;
      ttMove[ttIdx] = bestCode;
      ttFlag[ttIdx] = bestScore <= origAlpha ? 3 : (bestScore >= beta ? 2 : 1);

      return bestScore;
    }

    // Iterative deepening at root
    let bestMove = rootMoves[0];
    let bestScore = -INF;
    let completedDepth = 0;
    let lastScores = rootMoves.map(m => ({ move: m, score: -INF }));

    for (let d = 1; d <= maxDepth; d++) {
      aborted = false;
      let curBest = rootMoves[0];
      let curBestScore = -INF;
      let alpha = -INF;
      const beta = INF;
      const iterResults = [];

      for (let i = 0; i < rootMoves.length; i++) {
        const m = rootMoves[i];
        const rec = E.makeMoveInPlace(work, m);
        let val;
        if (i === 0 || d === 1) {
          val = -pvs(d - 1, 1, -beta, -alpha);
        } else {
          val = -pvs(d - 1, 1, -alpha - 1, -alpha);
          if (!aborted && val > alpha && val < beta) {
            val = -pvs(d - 1, 1, -beta, -alpha);
          }
        }
        E.undoMoveInPlace(work, rec);

        if (aborted && d > 1) break;

        iterResults.push({ move: m, score: val });
        if (val > curBestScore) {
          curBestScore = val;
          curBest = m;
        }
        if (curBestScore > alpha) alpha = curBestScore;
      }

      if (!aborted || d === 1) {
        bestMove = curBest;
        bestScore = curBestScore;
        completedDepth = d;
        iterResults.sort((a, b) => b.score - a.score);
        lastScores = iterResults;
        // Reorder rootMoves for next iteration based on scores
        rootMoves = iterResults.map(x => x.move);
        if (Math.abs(bestScore) >= WIN_SCORE - 50) break;
      } else {
        break;
      }
    }

    const isMate = Math.abs(bestScore) >= WIN_SCORE - 100;
    const mateIn = isMate ? Math.max(1, WIN_SCORE - Math.abs(bestScore)) : null;

    return {
      bestMove,
      score: bestScore,
      depth: completedDepth,
      nodes,
      topMoves: lastScores.slice(0, 5),
      exact: isMate,
      mateIn
    };
  }

  // Convert internal score (side-to-move perspective) into win probability [0.01, 0.99]
  function scoreToWinProb(score) {
    if (score >= WIN_SCORE - 100) return 0.995;
    if (score <= -(WIN_SCORE - 100)) return 0.005;
    const p = 1 / (1 + Math.exp(-score / 260));
    return Math.max(0.01, Math.min(0.99, p));
  }

  // Adjust win probability for opponentLevel (1..6) without hiding true tactical disasters
  function adjustWinProbForOpponent(score, opponentLevel) {
    const objProb = scoreToWinProb(score);
    const lv = Number(opponentLevel);
    if (!Number.isInteger(lv) || lv < 1 || lv >= 6) return objProb;
    // Never mask forced loss or forced win
    if (Math.abs(score) >= WIN_SCORE - 100) return objProb;
    const model = OPP_MODEL[lv];
    if (!model) return objProb;
    // If position is already severely lost (< -450), dampen bonus so player still sees blunder warning
    const blunderFactor = score < -350 ? Math.max(0.25, 1 + (score + 350) / 500) : 1.0;
    const adjScore = score * model.scale + model.bonus * blunderFactor;
    return scoreToWinProb(adjScore);
  }

  function rolloutPV(state, firstMove, maxPlies = 4) {
    const cap = Math.max(1, Math.min(4, Number(maxPlies) || 4));
    const pv = [firstMove];
    if (cap <= 1 || !firstMove || !E.isLegalMove(state, firstMove)) return pv;
    const sim = E.cloneState(state);
    E.makeMoveInPlace(sim, firstMove);
    for (let ply = 1; ply < cap && !sim.winner; ply++) {
      const winM = findOneMoveWin(sim, sim.turn);
      let nextMove = winM;
      if (!nextMove) {
        const sr = runSearch(sim, { maxDepth: 2, maxNodes: 900, maxWalls: 8, leafWalls: 0, tacticalGuard: true });
        nextMove = sr.bestMove;
      }
      if (!nextMove || !E.isLegalMove(sim, nextMove)) break;
      pv.push(nextMove);
      E.makeMoveInPlace(sim, nextMove);
    }
    return pv;
  }

  // Choose a move for a given difficulty level (1..6).
  // Accepts either rng function or { rng, aiStyle } options.
  function chooseMove(state, level = 4, rngOrOpts = defaultRng) {
    const isFn = typeof rngOrOpts === 'function';
    const rng = isFn ? rngOrOpts : (typeof rngOrOpts?.rng === 'function' ? rngOrOpts.rng : defaultRng);
    const style = !isFn && Bril ? Bril.validAiStyle(rngOrOpts?.aiStyle || 'normal') : 'normal';
    const lv = Math.max(1, Math.min(6, Number(level) || 4));
    const cfg = LEVEL_CONFIG[lv];
    if (state.winner) return null;

    // L3-L6 always take immediate 1-move wins
    const winMove = findOneMoveWin(state, state.turn);
    if (winMove && (cfg.tacticalGuard || rng() > cfg.blunderRate)) {
      return winMove;
    }

    if (style !== 'normal') {
      const ev = evaluatePosition(state, {
        profile: 'fast',
        maxDepth: Math.min(cfg.depth, 3),
        maxNodes: 4000,
        maxWalls: 14,
        opponentLevel: lv,
        brilliantMode: style === 'magician' ? 'active' : 'prefer',
        ghostPlies: 2
      });
      if (ev.topMoves && ev.topMoves.length > 0) {
        const best = ev.topMoves[0];
        if (style === 'magician') {
          const magic = ev.topMoves.find(c => c.brilliant && (c.brilliant.isBrilliant || c.brilliant.badge === '◇') && (best.score - c.score) <= 90);
          if (magic && magic.move) return magic.move;
          if (best.move) return best.move;
        }
        if (style === 'sparring') {
          let chosen = best;
          let maxT = -1;
          for (const c of ev.topMoves) {
            if (!c.move || (best.score - c.score) > 160) continue;
            const sim = E.cloneState(state);
            E.makeMoveInPlace(sim, c.move);
            const tension = Bril.tacticalTension(E, sim);
            if (tension > maxT) { maxT = tension; chosen = c; }
          }
          if (chosen && chosen.move) return chosen.move;
        }
      }
    }

    // L4-L6: pure deterministic search
    if (cfg.deterministic) {
      clearTT();
      const res = runSearch(state, {
        maxDepth: cfg.depth,
        maxNodes: cfg.maxNodes,
        maxWalls: cfg.maxWalls,
        leafWalls: cfg.leafWalls,
        evalMode: cfg.evalMode,
        tacticalGuard: cfg.tacticalGuard
      });
      return res.bestMove;
    }

    // L1-L3: search with controlled noise / wall usage
    clearTT();
    const useWalls = rng() <= cfg.wallProb ? cfg.maxWalls : 0;
    const res = runSearch(state, {
      maxDepth: cfg.depth,
      maxNodes: cfg.maxNodes,
      maxWalls: useWalls,
      leafWalls: cfg.leafWalls,
      evalMode: cfg.evalMode,
      tacticalGuard: cfg.tacticalGuard
    });

    if (!res.topMoves || res.topMoves.length <= 1) return res.bestMove;

    // L1/L2 controlled blunder or noisy selection among top candidates
    if (cfg.blunderRate > 0 && rng() < cfg.blunderRate) {
      const pMoves = E.getLegalPawnMoves(state, state.turn);
      if (pMoves.length > 0) {
        return pMoves[Math.floor(rng() * pMoves.length)];
      }
    }

    let bestChoice = res.topMoves[0].move;
    let bestNoisy = -INF;
    for (let i = 0; i < res.topMoves.length; i++) {
      const item = res.topMoves[i];
      // Do not throw away forced win on L3
      if (cfg.tacticalGuard && item.score >= WIN_SCORE - 100) return item.move;
      const jitter = (rng() * 2 - 1) * cfg.noise;
      const noisy = item.score + jitter;
      if (noisy > bestNoisy) {
        bestNoisy = noisy;
        bestChoice = item.move;
      }
    }
    return bestChoice;
  }

  // Evaluate position using strongest engine (for "◎ Evaluate" UI and study mode)
  function evaluatePosition(state, options = {}) {
    const profile = options.profile || 'deep';
    const maxDepth = options.maxDepth || (profile === 'fast' ? 3 : 5);
    const maxNodes = options.maxNodes || (profile === 'fast' ? 5000 : 18000);
    const maxWalls = options.maxWalls || (profile === 'fast' ? 14 : 22);
    const opponentLevel = options.opponentLevel || null;

    clearTT();
    const res = runSearch(state, {
      maxDepth,
      maxNodes,
      maxWalls,
      tacticalGuard: true
    });

    const side = state.turn;
    const wDist = E.shortestPathDist(state, E.W);
    const bDist = E.shortestPathDist(state, E.B);
    const objectiveWinProb = scoreToWinProb(res.score);
    const winProb = opponentLevel ? adjustWinProbForOpponent(res.score, opponentLevel) : objectiveWinProb;

    // White-perspective win probability for gauge display
    const whiteObjectiveProb = side === E.W ? objectiveWinProb : (1 - objectiveWinProb);
    const whiteWinProb = side === E.W ? winProb : (1 - winProb);

    const ghostPlies = options.ghostPlies === undefined ? 4 : Math.max(0, Math.min(4, Number(options.ghostPlies) || 0));
    const brilliantMode = options.brilliantMode || 'prefer';
    const rawTop = res.topMoves.map((x, idx) => {
      const pv = (x.move && ghostPlies > 0 && idx < 3) ? rolloutPV(state, x.move, ghostPlies) : (x.move ? [x.move] : []);
      return {
        move: x.move,
        str: E.moveToStr(x.move),
        score: x.score,
        pv
      };
    });
    const rankedTop = Bril
      ? Bril.rankCandidates(E, state, rawTop, { mode: brilliantMode, ghostPlies })
      : rawTop;
    const topBest = rankedTop[0] ? rankedTop[0].move : res.bestMove;

    return {
      side,
      bestMove: topBest,
      bestMoveStr: topBest ? E.moveToStr(topBest) : '',
      score: res.score,
      depth: res.depth,
      nodes: res.nodes,
      exact: res.exact,
      mateIn: res.mateIn,
      wDist,
      bDist,
      objectiveWinProb,
      winProb,
      whiteObjectiveProb,
      whiteWinProb,
      opponentLevel: opponentLevel || null,
      topMoves: rankedTop
    };
  }

  return {
    LEVEL_CONFIG,
    OPP_MODEL,
    WIN_SCORE,
    clearTT,
    findOneMoveWin,
    evaluateStatic,
    generateCandidateWalls,
    solveZeroWallEndgame,
    scoreToWinProb,
    adjustWinProbForOpponent,
    chooseMove,
    evaluatePosition
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = QuoridorAI;
}
