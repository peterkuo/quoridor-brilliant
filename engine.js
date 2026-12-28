'use strict';

// Quoridor (步步為營) core rules engine — 9x9 board, 10 walls per player,
// face-to-face & diagonal jumps, BFS path-legality validation, QFEN & algebraic notation.
const QuoridorEngine = (() => {
  const SIZE = 9;
  const WALL_GRID = 8; // 8x8 wall intersections
  const INITIAL_WALLS = 10;
  const W = 'w'; // Player 1 (bottom e1 -> row 0 / rank 9)
  const B = 'b'; // Player 2 (top e9 -> row 8 / rank 1)
  const FILES = 'abcdefghi';

  // Deterministic PRNG for Zobrist hashing (xorshift32)
  const ZOBRIST = (() => {
    let seed = 0x51a7c9e3;
    const next = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return seed >>> 0;
    };
    const p0 = new Uint32Array(81);
    const p1 = new Uint32Array(81);
    const w0 = new Uint32Array(11);
    const w1 = new Uint32Array(11);
    const hW = new Uint32Array(64);
    const vW = new Uint32Array(64);
    for (let i = 0; i < 81; i++) { p0[i] = next(); p1[i] = next(); }
    for (let i = 0; i < 11; i++) { w0[i] = next(); w1[i] = next(); }
    for (let i = 0; i < 64; i++) { hW[i] = next(); vW[i] = next(); }
    const turnB = next();
    return { p0, p1, w0, w1, hW, vW, turnB };
  })();

  // Reusable static BFS buffers (zero GC per BFS call)
  const bfsQueue = new Uint8Array(81);
  const bfsVisited = new Uint32Array(81);
  const bfsDist = new Int16Array(81);
  const bfsParent = new Int8Array(81);
  let bfsStamp = 1;

  function nextStamp() {
    bfsStamp++;
    if (bfsStamp >= 0x7ffffff0) {
      bfsVisited.fill(0);
      bfsStamp = 1;
    }
    return bfsStamp;
  }

  function sideIndex(side) {
    return side === W ? 0 : 1;
  }

  function opponent(side) {
    return side === W ? B : W;
  }

  function goalRow(side) {
    return side === W ? 0 : 8;
  }

  function coordToSq(r, c) {
    return FILES[c] + String(9 - r);
  }

  function sqToCoord(sq) {
    if (typeof sq !== 'string' || sq.length !== 2) return null;
    const c = FILES.indexOf(sq[0].toLowerCase());
    const rank = Number(sq[1]);
    if (c < 0 || !Number.isInteger(rank) || rank < 1 || rank > 9) return null;
    return { r: 9 - rank, c };
  }

  function wallToStr(o, wr, wc) {
    return FILES[wc] + String(8 - wr) + o;
  }

  function strToWall(str) {
    if (typeof str !== 'string' || str.length !== 3) return null;
    const wc = FILES.indexOf(str[0].toLowerCase());
    const rank = Number(str[1]);
    const o = str[2].toLowerCase();
    if (wc < 0 || wc > 7 || !Number.isInteger(rank) || rank < 1 || rank > 8 || (o !== 'h' && o !== 'v')) {
      return null;
    }
    return { o, wr: 8 - rank, wc };
  }

  function moveToStr(move) {
    if (!move) return '';
    if (move.type === 'm') return coordToSq(move.r, move.c);
    if (move.type === 'w') return wallToStr(move.o, move.wr, move.wc);
    return '';
  }

  function strToMove(str) {
    if (typeof str !== 'string') return null;
    const s = str.trim().toLowerCase();
    if (s.length === 2) {
      const sq = sqToCoord(s);
      return sq ? { type: 'm', r: sq.r, c: sq.c } : null;
    }
    if (s.length === 3) {
      const w = strToWall(s);
      return w ? { type: 'w', o: w.o, wr: w.wr, wc: w.wc } : null;
    }
    return null;
  }

  function encodeMove(move) {
    if (move.type === 'm') return move.r * 9 + move.c;
    return (move.o === 'h' ? 100 : 200) + move.wr * 8 + move.wc;
  }

  function decodeMove(code) {
    if (code < 100) return { type: 'm', r: (code / 9) | 0, c: code % 9 };
    if (code < 200) {
      const idx = code - 100;
      return { type: 'w', o: 'h', wr: (idx / 8) | 0, wc: idx % 8 };
    }
    const idx = code - 200;
    return { type: 'w', o: 'v', wr: (idx / 8) | 0, wc: idx % 8 };
  }

  function computeHash(state) {
    let h = ZOBRIST.p0[state.pos[0].r * 9 + state.pos[0].c] ^
            ZOBRIST.p1[state.pos[1].r * 9 + state.pos[1].c] ^
            ZOBRIST.w0[state.wallsLeft[0]] ^
            ZOBRIST.w1[state.wallsLeft[1]];
    for (let i = 0; i < 64; i++) {
      if (state.hWalls[i]) h ^= ZOBRIST.hW[i];
      if (state.vWalls[i]) h ^= ZOBRIST.vW[i];
    }
    if (state.turn === B) h ^= ZOBRIST.turnB;
    return h >>> 0;
  }

  function createInitialState() {
    const state = {
      pos: [{ r: 8, c: 4 }, { r: 0, c: 4 }],
      wallsLeft: [INITIAL_WALLS, INITIAL_WALLS],
      hWalls: new Uint8Array(64),
      vWalls: new Uint8Array(64),
      turn: W,
      winner: null,
      ply: 0,
      hash: 0
    };
    state.hash = computeHash(state);
    return state;
  }

  function cloneState(state) {
    return {
      pos: [{ r: state.pos[0].r, c: state.pos[0].c }, { r: state.pos[1].r, c: state.pos[1].c }],
      wallsLeft: [state.wallsLeft[0], state.wallsLeft[1]],
      hWalls: new Uint8Array(state.hWalls),
      vWalls: new Uint8Array(state.vWalls),
      turn: state.turn,
      winner: state.winner,
      ply: state.ply,
      hash: state.hash
    };
  }

  // Check if moving 1 orthogonal step from (r,c) by (dr,dc) is unobstructed by board edge or wall.
  function canStep(state, r, c, dr, dc) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) return false;
    if (dr === -1) {
      // Moving up: check horizontal wall on row r-1 covering column c
      const wr = r - 1;
      const base = wr * 8;
      if (c < 8 && state.hWalls[base + c]) return false;
      if (c > 0 && state.hWalls[base + c - 1]) return false;
      return true;
    }
    if (dr === 1) {
      // Moving down: check horizontal wall on row r covering column c
      const base = r * 8;
      if (c < 8 && state.hWalls[base + c]) return false;
      if (c > 0 && state.hWalls[base + c - 1]) return false;
      return true;
    }
    if (dc === -1) {
      // Moving left: check vertical wall on col c-1 covering row r
      const wc = c - 1;
      if (r < 8 && state.vWalls[r * 8 + wc]) return false;
      if (r > 0 && state.vWalls[(r - 1) * 8 + wc]) return false;
      return true;
    }
    if (dc === 1) {
      // Moving right: check vertical wall on col c covering row r
      if (r < 8 && state.vWalls[r * 8 + c]) return false;
      if (r > 0 && state.vWalls[(r - 1) * 8 + c]) return false;
      return true;
    }
    return false;
  }

  // Fast BFS shortest path distance (ignoring opponent pawn) from player's current cell to goal row.
  // Returns -1 if blocked.
  function shortestPathDist(state, side) {
    const idx = sideIndex(side);
    const startR = state.pos[idx].r;
    const startC = state.pos[idx].c;
    const targetR = goalRow(side);
    if (startR === targetR) return 0;

    const stamp = nextStamp();
    const startSq = startR * 9 + startC;
    bfsVisited[startSq] = stamp;
    bfsDist[startSq] = 0;
    let head = 0, tail = 0;
    bfsQueue[tail++] = startSq;

    const hW = state.hWalls;
    const vW = state.vWalls;

    while (head < tail) {
      const sq = bfsQueue[head++];
      const d = bfsDist[sq];
      const r = (sq / 9) | 0;
      const c = sq - r * 9;
      const nd = d + 1;

      // Expand toward goal first for faster early exit
      if (targetR === 0) {
        // Up
        if (r > 0) {
          const base = (r - 1) * 8;
          if (!((c < 8 && hW[base + c]) || (c > 0 && hW[base + c - 1]))) {
            const nsq = sq - 9;
            if (bfsVisited[nsq] !== stamp) {
              if (r - 1 === 0) return nd;
              bfsVisited[nsq] = stamp;
              bfsDist[nsq] = nd;
              bfsQueue[tail++] = nsq;
            }
          }
        }
      } else {
        // Down
        if (r < 8) {
          const base = r * 8;
          if (!((c < 8 && hW[base + c]) || (c > 0 && hW[base + c - 1]))) {
            const nsq = sq + 9;
            if (bfsVisited[nsq] !== stamp) {
              if (r + 1 === 8) return nd;
              bfsVisited[nsq] = stamp;
              bfsDist[nsq] = nd;
              bfsQueue[tail++] = nsq;
            }
          }
        }
      }

      // Left
      if (c > 0) {
        const wc = c - 1;
        if (!((r < 8 && vW[r * 8 + wc]) || (r > 0 && vW[(r - 1) * 8 + wc]))) {
          const nsq = sq - 1;
          if (bfsVisited[nsq] !== stamp) {
            bfsVisited[nsq] = stamp;
            bfsDist[nsq] = nd;
            bfsQueue[tail++] = nsq;
          }
        }
      }
      // Right
      if (c < 8) {
        if (!((r < 8 && vW[r * 8 + c]) || (r > 0 && vW[(r - 1) * 8 + c]))) {
          const nsq = sq + 1;
          if (bfsVisited[nsq] !== stamp) {
            bfsVisited[nsq] = stamp;
            bfsDist[nsq] = nd;
            bfsQueue[tail++] = nsq;
          }
        }
      }

      // Opposite vertical direction
      if (targetR === 0) {
        if (r < 8) {
          const base = r * 8;
          if (!((c < 8 && hW[base + c]) || (c > 0 && hW[base + c - 1]))) {
            const nsq = sq + 9;
            if (bfsVisited[nsq] !== stamp) {
              bfsVisited[nsq] = stamp;
              bfsDist[nsq] = nd;
              bfsQueue[tail++] = nsq;
            }
          }
        }
      } else {
        if (r > 0) {
          const base = (r - 1) * 8;
          if (!((c < 8 && hW[base + c]) || (c > 0 && hW[base + c - 1]))) {
            const nsq = sq - 9;
            if (bfsVisited[nsq] !== stamp) {
              bfsVisited[nsq] = stamp;
              bfsDist[nsq] = nd;
              bfsQueue[tail++] = nsq;
            }
          }
        }
      }
    }
    return -1;
  }

  // Returns { dist, path } where path is array of cell indices [startSq, ..., goalSq], or null if blocked.
  function shortestPath(state, side) {
    const idx = sideIndex(side);
    const startR = state.pos[idx].r;
    const startC = state.pos[idx].c;
    const targetR = goalRow(side);
    const startSq = startR * 9 + startC;
    if (startR === targetR) return { dist: 0, path: [startSq] };

    const stamp = nextStamp();
    bfsVisited[startSq] = stamp;
    bfsDist[startSq] = 0;
    bfsParent[startSq] = -1;
    let head = 0, tail = 0;
    bfsQueue[tail++] = startSq;

    const dirs = targetR === 0
      ? [[-1, 0], [0, -1], [0, 1], [1, 0]]
      : [[1, 0], [0, -1], [0, 1], [-1, 0]];

    let goalSq = -1;
    while (head < tail) {
      const sq = bfsQueue[head++];
      const r = (sq / 9) | 0;
      const c = sq - r * 9;
      const nd = bfsDist[sq] + 1;
      for (let i = 0; i < 4; i++) {
        const dr = dirs[i][0], dc = dirs[i][1];
        if (!canStep(state, r, c, dr, dc)) continue;
        const nr = r + dr, nc = c + dc;
        const nsq = nr * 9 + nc;
        if (bfsVisited[nsq] === stamp) continue;
        bfsVisited[nsq] = stamp;
        bfsDist[nsq] = nd;
        bfsParent[nsq] = sq;
        if (nr === targetR) {
          goalSq = nsq;
          head = tail;
          break;
        }
        bfsQueue[tail++] = nsq;
      }
    }
    if (goalSq < 0) return null;
    const path = [];
    for (let cur = goalSq; cur !== -1; cur = bfsParent[cur]) path.push(cur);
    path.reverse();
    return { dist: path.length - 1, path };
  }

  // Geometric wall placement check (O(1), before BFS check)
  function canPlaceWallGeometry(state, o, wr, wc) {
    if (wr < 0 || wr >= WALL_GRID || wc < 0 || wc >= WALL_GRID) return false;
    const idx = wr * 8 + wc;
    if (state.hWalls[idx] || state.vWalls[idx]) return false;
    if (o === 'h') {
      if (wc > 0 && state.hWalls[idx - 1]) return false;
      if (wc < 7 && state.hWalls[idx + 1]) return false;
      return true;
    }
    if (o === 'v') {
      if (wr > 0 && state.vWalls[idx - 8]) return false;
      if (wr < 7 && state.vWalls[idx + 8]) return false;
      return true;
    }
    return false;
  }

  // Full wall legality check (remaining walls + geometry + BFS path existence for both players)
  function isLegalWall(state, o, wr, wc, ignoreWallCount = false) {
    if (!ignoreWallCount) {
      const idx = sideIndex(state.turn);
      if (state.wallsLeft[idx] <= 0) return false;
    }
    if (!canPlaceWallGeometry(state, o, wr, wc)) return false;
    const arr = o === 'h' ? state.hWalls : state.vWalls;
    const wIdx = wr * 8 + wc;
    arr[wIdx] = 1;
    const okW = shortestPathDist(state, W) >= 0;
    const okB = okW && shortestPathDist(state, B) >= 0;
    arr[wIdx] = 0;
    return okB;
  }

  // Check why a wall placement is illegal (for UX feedback)
  function checkWallReason(state, o, wr, wc, ignoreWallCount = false) {
    if (!ignoreWallCount && state.wallsLeft[sideIndex(state.turn)] <= 0) return 'noWalls';
    if (wr < 0 || wr >= WALL_GRID || wc < 0 || wc >= WALL_GRID) return 'outOfBounds';
    const idx = wr * 8 + wc;
    if (state.hWalls[idx] || state.vWalls[idx]) return 'overlap';
    if (o === 'h') {
      if ((wc > 0 && state.hWalls[idx - 1]) || (wc < 7 && state.hWalls[idx + 1])) return 'overlap';
    } else if (o === 'v') {
      if ((wr > 0 && state.vWalls[idx - 8]) || (wr < 7 && state.vWalls[idx + 8])) return 'overlap';
    } else {
      return 'invalid';
    }
    const arr = o === 'h' ? state.hWalls : state.vWalls;
    arr[idx] = 1;
    const okW = shortestPathDist(state, W) >= 0;
    const okB = okW && shortestPathDist(state, B) >= 0;
    arr[idx] = 0;
    if (!okB) return 'blocksPath';
    return 'ok';
  }

  // Legal pawn moves for current turn (includes face-to-face straight jump & diagonal jumps)
  function getLegalPawnMoves(state, side = state.turn) {
    if (state.winner) return [];
    const meIdx = sideIndex(side);
    const oppIdx = 1 - meIdx;
    const r = state.pos[meIdx].r;
    const c = state.pos[meIdx].c;
    const or = state.pos[oppIdx].r;
    const oc = state.pos[oppIdx].c;
    const moves = [];
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    for (let i = 0; i < 4; i++) {
      const dr = dirs[i][0], dc = dirs[i][1];
      if (!canStep(state, r, c, dr, dc)) continue;
      const nr = r + dr, nc = c + dc;
      if (nr !== or || nc !== oc) {
        moves.push({ type: 'm', r: nr, c: nc });
      } else {
        // Facing opponent directly: try straight jump first
        if (canStep(state, or, oc, dr, dc)) {
          moves.push({ type: 'm', r: or + dr, c: oc + dc });
        } else {
          // Straight jump blocked by wall or board edge -> diagonal jumps
          const sideDirs = [[-dc, dr], [dc, -dr]];
          for (let j = 0; j < 2; j++) {
            const sdr = sideDirs[j][0], sdc = sideDirs[j][1];
            if (canStep(state, or, oc, sdr, sdc)) {
              moves.push({ type: 'm', r: or + sdr, c: oc + sdc });
            }
          }
        }
      }
    }
    return moves;
  }

  function getLegalWallMoves(state) {
    if (state.winner) return [];
    if (state.wallsLeft[sideIndex(state.turn)] <= 0) return [];
    const moves = [];
    for (let wr = 0; wr < WALL_GRID; wr++) {
      for (let wc = 0; wc < WALL_GRID; wc++) {
        if (isLegalWall(state, 'h', wr, wc)) moves.push({ type: 'w', o: 'h', wr, wc });
        if (isLegalWall(state, 'v', wr, wc)) moves.push({ type: 'w', o: 'v', wr, wc });
      }
    }
    return moves;
  }

  function getLegalMoves(state) {
    if (state.winner) return [];
    return getLegalPawnMoves(state).concat(getLegalWallMoves(state));
  }

  function isLegalMove(state, move) {
    if (!move || state.winner) return false;
    if (move.type === 'm') {
      const pMoves = getLegalPawnMoves(state);
      for (let i = 0; i < pMoves.length; i++) {
        if (pMoves[i].r === move.r && pMoves[i].c === move.c) return true;
      }
      return false;
    }
    if (move.type === 'w') {
      return isLegalWall(state, move.o, move.wr, move.wc);
    }
    return false;
  }

  // In-place makeMove / undoMove for fast AI search (returns undo record)
  function makeMoveInPlace(state, move) {
    const meIdx = sideIndex(state.turn);
    const prevHash = state.hash;
    const prevTurn = state.turn;
    const prevWinner = state.winner;

    if (move.type === 'm') {
      const prevR = state.pos[meIdx].r;
      const prevC = state.pos[meIdx].c;
      const zP = meIdx === 0 ? ZOBRIST.p0 : ZOBRIST.p1;
      state.hash = (state.hash ^ zP[prevR * 9 + prevC] ^ zP[move.r * 9 + move.c] ^ ZOBRIST.turnB) >>> 0;
      state.pos[meIdx].r = move.r;
      state.pos[meIdx].c = move.c;
      state.ply++;
      if (move.r === goalRow(prevTurn)) {
        state.winner = prevTurn;
      }
      state.turn = opponent(prevTurn);
      return { type: 'm', meIdx, prevR, prevC, prevHash, prevTurn, prevWinner };
    } else {
      const wIdx = move.wr * 8 + move.wc;
      const zW = meIdx === 0 ? ZOBRIST.w0 : ZOBRIST.w1;
      const oldWalls = state.wallsLeft[meIdx];
      state.wallsLeft[meIdx] = oldWalls - 1;
      if (move.o === 'h') {
        state.hWalls[wIdx] = 1;
        state.hash = (state.hash ^ zW[oldWalls] ^ zW[oldWalls - 1] ^ ZOBRIST.hW[wIdx] ^ ZOBRIST.turnB) >>> 0;
      } else {
        state.vWalls[wIdx] = 1;
        state.hash = (state.hash ^ zW[oldWalls] ^ zW[oldWalls - 1] ^ ZOBRIST.vW[wIdx] ^ ZOBRIST.turnB) >>> 0;
      }
      state.ply++;
      state.turn = opponent(prevTurn);
      return { type: 'w', meIdx, o: move.o, wIdx, prevHash, prevTurn, prevWinner };
    }
  }

  function undoMoveInPlace(state, rec) {
    if (rec.type === 'm') {
      state.pos[rec.meIdx].r = rec.prevR;
      state.pos[rec.meIdx].c = rec.prevC;
    } else {
      state.wallsLeft[rec.meIdx]++;
      if (rec.o === 'h') state.hWalls[rec.wIdx] = 0;
      else state.vWalls[rec.wIdx] = 0;
    }
    state.turn = rec.prevTurn;
    state.winner = rec.prevWinner;
    state.hash = rec.prevHash;
    state.ply--;
  }

  // Pure immutable applyMove (validates legality)
  function applyMove(state, move) {
    if (!isLegalMove(state, move)) return null;
    const next = cloneState(state);
    makeMoveInPlace(next, move);
    return next;
  }

  // QFEN serialization: "<wSq> <bSq> <wWalls> <bWalls> h:<list|-> v:<list|-> <turn>"
  function toQFEN(state) {
    const wSq = coordToSq(state.pos[0].r, state.pos[0].c);
    const bSq = coordToSq(state.pos[1].r, state.pos[1].c);
    const hList = [];
    const vList = [];
    for (let wr = 0; wr < 8; wr++) {
      for (let wc = 0; wc < 8; wc++) {
        if (state.hWalls[wr * 8 + wc]) hList.push(FILES[wc] + String(8 - wr));
        if (state.vWalls[wr * 8 + wc]) vList.push(FILES[wc] + String(8 - wr));
      }
    }
    const hStr = hList.length ? hList.join(',') : '-';
    const vStr = vList.length ? vList.join(',') : '-';
    return `${wSq} ${bSq} ${state.wallsLeft[0]} ${state.wallsLeft[1]} h:${hStr} v:${vStr} ${state.turn}`;
  }

  function fromQFEN(qfen) {
    if (typeof qfen !== 'string') return null;
    const parts = qfen.trim().split(/\s+/);
    if (parts.length < 7) return null;
    const wSq = sqToCoord(parts[0]);
    const bSq = sqToCoord(parts[1]);
    if (!wSq || !bSq) return null;
    if (wSq.r === bSq.r && wSq.c === bSq.c) return null;
    const wLeft = Number(parts[2]);
    const bLeft = Number(parts[3]);
    if (!Number.isInteger(wLeft) || wLeft < 0 || wLeft > INITIAL_WALLS) return null;
    if (!Number.isInteger(bLeft) || bLeft < 0 || bLeft > INITIAL_WALLS) return null;
    if (!parts[4].startsWith('h:') || !parts[5].startsWith('v:')) return null;
    const turn = parts[6].toLowerCase();
    if (turn !== W && turn !== B) return null;

    const state = {
      pos: [wSq, bSq],
      wallsLeft: [wLeft, bLeft],
      hWalls: new Uint8Array(64),
      vWalls: new Uint8Array(64),
      turn,
      winner: null,
      ply: 0,
      hash: 0
    };

    const hRaw = parts[4].slice(2);
    if (hRaw && hRaw !== '-') {
      for (const item of hRaw.split(',')) {
        const w = strToWall(item + 'h');
        if (!w || !canPlaceWallGeometry(state, 'h', w.wr, w.wc)) return null;
        state.hWalls[w.wr * 8 + w.wc] = 1;
      }
    }
    const vRaw = parts[5].slice(2);
    if (vRaw && vRaw !== '-') {
      for (const item of vRaw.split(',')) {
        const w = strToWall(item + 'v');
        if (!w || !canPlaceWallGeometry(state, 'v', w.wr, w.wc)) return null;
        state.vWalls[w.wr * 8 + w.wc] = 1;
      }
    }

    // Validate both players have open path to goal
    if (shortestPathDist(state, W) < 0 || shortestPathDist(state, B) < 0) return null;
    if (wSq.r === 0) state.winner = W;
    else if (bSq.r === 8) state.winner = B;
    state.hash = computeHash(state);
    return state;
  }

  // Parse move sequence text (supports numbered PGN-like notation or space-separated tokens, plus optional [QFEN "..."] header)
  function parseMoveList(text) {
    if (typeof text !== 'string') return null;
    const trimmed = text.trim();
    if (!trimmed) return null;

    // Try direct QFEN first
    const directQfen = fromQFEN(trimmed);
    if (directQfen) return { startState: directQfen, moves: [] };

    let startState = createInitialState();
    let body = trimmed;

    const qfenMatch = trimmed.match(/\[(?:QFEN|FEN)\s+"([^"]+)"\]/i);
    if (qfenMatch) {
      const parsed = fromQFEN(qfenMatch[1]);
      if (!parsed) return null;
      startState = parsed;
      body = trimmed.replace(/\[[^\]]*\]/g, ' ');
    } else {
      body = trimmed.replace(/\[[^\]]*\]/g, ' ');
    }

    // Strip comments in braces or parentheses and move numbers like "1." or "12..."
    body = body
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/;[^\n]*/g, ' ')
      .replace(/\b\d+\.+/g, ' ')
      .replace(/\b(?:1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
      .trim();

    if (!body) return { startState, moves: [] };
    const tokens = body.split(/[\s,;]+/).filter(Boolean);
    const moves = [];
    let cur = cloneState(startState);
    for (const tok of tokens) {
      const mv = strToMove(tok);
      if (!mv) return null;
      const next = applyMove(cur, mv);
      if (!next) return null;
      moves.push(mv);
      cur = next;
    }
    return { startState, moves };
  }

  function formatMoveList(moves, startState = null) {
    const lines = [];
    if (startState) {
      const initialQfen = toQFEN(createInitialState());
      const curQfen = toQFEN(startState);
      if (curQfen !== initialQfen) {
        lines.push(`[QFEN "${curQfen}"]`);
      }
    }
    const pairs = [];
    for (let i = 0; i < moves.length; i += 2) {
      const num = (i >> 1) + 1;
      const m1 = moveToStr(moves[i]);
      const m2 = moves[i + 1] ? ' ' + moveToStr(moves[i + 1]) : '';
      pairs.push(`${num}. ${m1}${m2}`);
    }
    if (pairs.length) lines.push(pairs.join('  '));
    return lines.join('\n');
  }

  // Mirror state horizontally (left-right symmetry) for property-based testing
  function mirrorStateH(state) {
    const out = {
      pos: [
        { r: state.pos[0].r, c: 8 - state.pos[0].c },
        { r: state.pos[1].r, c: 8 - state.pos[1].c }
      ],
      wallsLeft: [state.wallsLeft[0], state.wallsLeft[1]],
      hWalls: new Uint8Array(64),
      vWalls: new Uint8Array(64),
      turn: state.turn,
      winner: state.winner,
      ply: state.ply,
      hash: 0
    };
    for (let wr = 0; wr < 8; wr++) {
      for (let wc = 0; wc < 8; wc++) {
        if (state.hWalls[wr * 8 + wc]) out.hWalls[wr * 8 + (7 - wc)] = 1;
        if (state.vWalls[wr * 8 + wc]) out.vWalls[wr * 8 + (7 - wc)] = 1;
      }
    }
    out.hash = computeHash(out);
    return out;
  }

  function mirrorMoveH(move) {
    if (move.type === 'm') return { type: 'm', r: move.r, c: 8 - move.c };
    return { type: 'w', o: move.o, wr: move.wr, wc: 7 - move.wc };
  }

  return {
    SIZE,
    WALL_GRID,
    INITIAL_WALLS,
    W,
    B,
    FILES,
    sideIndex,
    opponent,
    goalRow,
    coordToSq,
    sqToCoord,
    wallToStr,
    strToWall,
    moveToStr,
    strToMove,
    encodeMove,
    decodeMove,
    computeHash,
    createInitialState,
    cloneState,
    canStep,
    shortestPathDist,
    shortestPath,
    canPlaceWallGeometry,
    isLegalWall,
    checkWallReason,
    getLegalPawnMoves,
    getLegalWallMoves,
    getLegalMoves,
    isLegalMove,
    makeMoveInPlace,
    undoMoveInPlace,
    applyMove,
    toQFEN,
    fromQFEN,
    parseMoveList,
    formatMoveList,
    mirrorStateH,
    mirrorMoveH
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = QuoridorEngine;
}
