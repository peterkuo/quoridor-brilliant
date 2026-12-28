'use strict';

// Classic Quoridor openings, master strategies & tactical endgame studies.
const QuoridorClassics = (() => {
  const GAMES = [
    {
      id: 'reed-opening',
      category: 'opening',
      title: {
        'zh-TW': '里德開局（Reed Opening）',
        'zh-CN': '里德开局（Reed Opening）',
        en: 'Reed Opening',
        ja: 'リード定跡（Reed Opening）'
      },
      summary: {
        'zh-TW': '經典雙橫牆壓制開局：前兩手在 c3h、f3h 架設橫牆收窄中路，迫使對手走長路。',
        'zh-CN': '经典双横墙压制开局：前两手在 c3h、f3h 架设横墙收窄中路，迫使对手走长路。',
        en: 'Classic opening placing horizontal walls on c3h and f3h to funnel the opponent toward the flanks.',
        ja: '序盤にc3hとf3hの横壁を配置し、相手の進路を中央へ絞り込む定跡。'
      },
      qfen: null,
      moves: ['c3h', 'e8', 'f3h', 'e7', 'e2', 'e6', 'e3', 'd6v', 'e4', 'f5h', 'd4', 'e5']
    },
    {
      id: 'shiller-opening',
      category: 'opening',
      title: {
        'zh-TW': '席勒直牆開局（Shiller Opening）',
        'zh-CN': '席勒直墙开局（Shiller Opening）',
        en: 'Shiller Opening',
        ja: 'シラー縦壁定跡（Shiller Opening）'
      },
      summary: {
        'zh-TW': '雙方直進中路搶占主動後，以垂直擋板切割對手橫移空間並搶先面對面跳棋。',
        'zh-CN': '双方直进中路抢占主动后，以垂直挡板切割对手横移空间并抢先面对面跳棋。',
        en: 'Central pawn race followed by vertical wall placement to cut lateral mobility and claim jump tempo.',
        ja: '中央を直進し、縦壁で相手の横移動を制限しつつジャンプの先手を取る展開。'
      },
      qfen: null,
      moves: ['e2', 'e8', 'e3', 'e7', 'e4', 'e6', 'c4v', 'e5', 'e6', 'd5h', 'd6', 'f5h']
    },
    {
      id: 'mirror-break',
      category: 'strategy',
      title: {
        'zh-TW': '破鏡對策（Mirror Strategy Counter）',
        'zh-CN': '破镜对策（Mirror Strategy Counter）',
        en: 'Breaking the Mirror Strategy',
        ja: 'ミラー戦法の打破'
      },
      summary: {
        'zh-TW': '面對模仿對稱推進的對手，利用偏心橫牆與關鍵直牆打破對稱並搶得兩步優勢。',
        'zh-CN': '面对模仿对称推进的对手，利用偏心横墙与关键直墙打破对称并抢得两步优势。',
        en: 'Disrupting symmetrical mimicry with an asymmetric wall pair to seize a 2-step tempo lead.',
        ja: '対称に追随する相手に対し、非対称な壁で均衡を崩し2手得を狙う。'
      },
      qfen: null,
      moves: ['e2', 'e8', 'e3', 'e7', 'e4', 'e6', 'e5', 'e4', 'd4h', 'f4h', 'f5', 'c4v', 'g5', 'e3']
    },
    {
      id: 'sidewall-fortress',
      category: 'strategy',
      brilliantPlies: [9, 11],
      title: {
        'zh-TW': '側翼迴廊封鎖（Sidewall Fortress）',
        'zh-CN': '侧翼回廊封锁（Sidewall Fortress）',
        en: 'Sidewall Corridor Trap',
        ja: 'サイドウォール封鎖'
      },
      summary: {
        'zh-TW': '誘敵深入一側後，用連續直橫牆築起單行迴廊，讓對手多繞 6 步以上。',
        'zh-CN': '诱敌深入一侧后，用连续直横墙筑起单行回廊，让对手多绕 6 步以上。',
        en: 'Luring the opponent to one wing before sealing a deep corridor that costs 6+ extra steps.',
        ja: '相手を端に誘導し、連続した壁で深い回廊を作って大幅に遠回りさせる戦術。'
      },
      qfen: null,
      moves: ['e2', 'e8', 'e3', 'e7', 'd3h', 'f7', 'f3h', 'g7', 'f6v', 'h7', 'g5h', 'h6', 'f3', 'i6']
    },
    {
      id: 'diagonal-jump-tactic',
      category: 'endgame',
      brilliantPlies: [1],
      title: {
        'zh-TW': '殘局斜跳穿牆術',
        'zh-CN': '残局斜跳穿墙术',
        en: 'Diagonal Jump Breakthrough',
        ja: '終盤の斜めジャンプ突破'
      },
      summary: {
        'zh-TW': '對手背後有橫牆阻擋直跳時，善用斜跳切入側翼搶先一步衝線。',
        'zh-CN': '对手背后有横墙阻挡直跳时，善用斜跳切入侧翼抢先一步冲线。',
        en: 'Using a diagonal jump around a wall behind the opponent pawn to slip into the winning lane.',
        ja: '相手の背後に壁がある局面で、斜めジャンプを活かして勝ち筋へ抜ける手筋。'
      },
      qfen: 'e6 e7 2 2 h:d7,f6 v:d6,f7 w',
      moves: ['f7', 'e6', 'f8', 'e5', 'f9']
    },
    {
      id: 'last-wall-defense',
      category: 'endgame',
      brilliantPlies: [1],
      title: {
        'zh-TW': '最後一牆絕境逆轉',
        'zh-CN': '最后一墙绝境逆转',
        en: 'Last-Wall Turnaround',
        ja: '最後の1枚での逆転'
      },
      summary: {
        'zh-TW': '雙方皆逼近底線且僅剩 1 片擋板，找出唯一能迫使對手繞遠路的致勝落牆點。',
        'zh-CN': '双方皆逼近底线且仅剩 1 片挡板，找出唯一能迫使对手绕远路的致胜落墙点。',
        en: 'Both pawns are near the goal with one wall left; find the sole wall placement that flips the race.',
        ja: '互いにゴール寸前で残り壁1枚。相手の進路を逆転させる唯一の壁を見つける終盤題。'
      },
      qfen: 'e7 e2 1 0 h:c1,f1 v:d1 w',
      moves: ['d2h', 'f2', 'e8', 'g2', 'e9']
    },
    {
      id: 'pure-race-jump',
      category: 'endgame',
      brilliantPlies: [1],
      title: {
        'zh-TW': '無牆賽跑精確跳棋',
        'zh-CN': '无墙赛跑精确跳棋',
        en: 'Zero-Wall Exact Jump Race',
        ja: '壁なしレースの精密ジャンプ'
      },
      summary: {
        'zh-TW': '雙方擋板歸零的純路徑競速，利用面對面直跳省下 1 步精準險勝。',
        'zh-CN': '双方挡板归零的纯路径竞速，利用面对面直跳省下 1 步精准险胜。',
        en: 'Pure zero-wall endgame where timing a face-to-face jump saves the decisive tempo.',
        ja: '壁を使い切った純粋な競争で、対面ジャンプの1手得で勝ち切る終盤。'
      },
      qfen: 'e5 e6 0 0 h:c5,f5 v:- w',
      moves: ['e7', 'e5', 'e8', 'e4', 'e9']
    },
    {
      id: 'gate-defense',
      category: 'strategy',
      brilliantPlies: [5],
      title: {
        'zh-TW': '城門防禦與反擊（Gate Defense）',
        'zh-CN': '城门防御与反击（Gate Defense）',
        en: 'Gate Defense & Counter',
        ja: 'ゲート防御と反撃'
      },
      summary: {
        'zh-TW': '在己方半場預留雙出口「城門」，防止被封鎖成單一路徑的同時反手封鎖對手。',
        'zh-CN': '在己方半场预留双出口“城门”，防止被封锁成单一路径的同时反手封锁对手。',
        en: 'Building a two-gate defensive frame that resists encirclement while counter-attacking the center.',
        ja: '自陣に2つの出口を残して包囲を防ぎつつ、中央から反撃する布陣。'
      },
      qfen: null,
      moves: ['e2', 'e8', 'e3', 'e7', 'd2v', 'f7v', 'e4', 'e6', 'd5h', 'f6', 'e5', 'b5h']
    }
  ];

  function localized(obj, lang) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    return obj[lang] || obj.en || obj['zh-TW'] || Object.values(obj)[0] || '';
  }

  function list(lang = 'en', category = 'all', query = '') {
    const q = String(query || '').trim().toLowerCase();
    return GAMES.filter(g => {
      if (category === 'brilliant') {
        if (!Array.isArray(g.brilliantPlies) || g.brilliantPlies.length === 0) return false;
      } else if (category && category !== 'all' && g.category !== category) return false;
      if (!q) return true;
      const t = localized(g.title, lang).toLowerCase();
      const s = localized(g.summary, lang).toLowerCase();
      const tEn = (g.title.en || '').toLowerCase();
      return t.includes(q) || s.includes(q) || tEn.includes(q) || g.id.includes(q);
    }).map(g => ({
      id: g.id,
      category: g.category,
      brilliantPlies: Array.isArray(g.brilliantPlies) ? g.brilliantPlies.slice() : [],
      title: localized(g.title, lang),
      summary: localized(g.summary, lang),
      qfen: g.qfen,
      moves: g.moves.slice()
    }));
  }

  function getById(id, lang = 'en') {
    const g = GAMES.find(x => x.id === id);
    if (!g) return null;
    return {
      id: g.id,
      category: g.category,
      brilliantPlies: Array.isArray(g.brilliantPlies) ? g.brilliantPlies.slice() : [],
      title: localized(g.title, lang),
      summary: localized(g.summary, lang),
      qfen: g.qfen,
      moves: g.moves.slice()
    };
  }

  return { GAMES, list, getById };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = QuoridorClassics;
}
