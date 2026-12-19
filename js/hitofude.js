/* ④ 一筆書きパズル */
(function () {
  'use strict';
  var $ = NT.$;
  var GAME = 'hitofude';
  /* 仮決めの数字 */
  var SIZES = { // むずかしさごとの 点・線の数（企画書どおり）とます目
    easy:   { n: [4, 5],  e: [5, 6],   cols: 3, rows: 3 },
    normal: { n: [6, 8],  e: [9, 12],  cols: 4, rows: 4 },
    hard:   { n: [9, 12], e: [14, 20], cols: 4, rows: 5 }
  };
  // 「あそぶ」の Lv ごとの範囲（かんたん→ふつう）、上級の Lv ごとの範囲（むずかしい）
  var LV_RANGE = {
    normal: [null, ['easy', [4, 5], [5, 6]], ['easy', [5, 5], [6, 6]], ['normal', [6, 7], [9, 10]], ['normal', [7, 8], [10, 12]], ['normal', [8, 8], [11, 12]]],
    hard: [null, ['hard', [9, 10], [14, 16]], ['hard', [9, 11], [15, 17]], ['hard', [10, 11], [16, 18]], ['hard', [11, 12], [17, 19]], ['hard', [12, 12], [18, 20]]]
  };
  var BASE = { easy: 300, normal: 500, hard: 800 };
  var PER_SEC = 5, PER_UNDO = 20, HINT_COST = 100, MIN_SCORE = 50;
  var STAR_SEC_PER_EDGE = 2.5; // ★3 のめやす：線1本 2.5秒
  var HARD_OPEN_LV = 3;        // あそぶ Lv.3 以上で ★3 なら 上級が開く

  /* ---------- 生成：ます目の上を「歩いて」線を引く → その歩いた順が一筆書き ---------- */
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  function key(a, b) { return a < b ? a + '-' + b : b + '-' + a; }
  function orient(p, q, r) { var v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return v > 0 ? 1 : v < 0 ? -1 : 0; }
  function onSeg(p, q, r) { return Math.min(p[0], r[0]) <= q[0] && q[0] <= Math.max(p[0], r[0]) && Math.min(p[1], r[1]) <= q[1] && q[1] <= Math.max(p[1], r[1]); }
  /* 2本の線が 端の点どうし以外で ふれるか */
  function crosses(a, b, c, d) {
    var shared = (a[0] === c[0] && a[1] === c[1]) || (a[0] === d[0] && a[1] === d[1]) || (b[0] === c[0] && b[1] === c[1]) || (b[0] === d[0] && b[1] === d[1]);
    var o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
    if (shared) {
      // 同じ点から出る2本が重なる（一直線で同じ向き）ときだけ だめ
      if (o1 === 0 && o2 === 0) {
        var p = (a[0] === c[0] && a[1] === c[1]) || (a[0] === d[0] && a[1] === d[1]) ? a : b;
        var q1 = p === a ? b : a, q2 = (c[0] === p[0] && c[1] === p[1]) ? d : c;
        return (q1[0] - p[0]) * (q2[0] - p[0]) + (q1[1] - p[1]) * (q2[1] - p[1]) > 0;
      }
      return false;
    }
    if (o1 !== o2 && o3 !== o4) return true;
    if (o1 === 0 && onSeg(a, c, b)) return true;
    if (o2 === 0 && onSeg(a, d, b)) return true;
    if (o3 === 0 && onSeg(c, a, d)) return true;
    if (o4 === 0 && onSeg(c, b, d)) return true;
    return false;
  }
  function between(rng, r) { return r[0] + Math.floor(rng() * (r[1] - r[0] + 1)); }
  /* spec: {cols, rows, n:[min,max], e:[min,max]} → {cols, rows, nodes:[[x,y]], edges:[[i,j]], path:[ノード番号]} */
  function generate(rng, spec) {
    for (var attempt = 0; attempt < 2000; attempt++) {
      var N = between(rng, spec.n), E = between(rng, spec.e);
      if (E < N - 1) E = N - 1;
      var res = walk(rng, spec.cols, spec.rows, N, E);
      if (res) return res;
    }
    throw new Error('generate failed');
  }
  function walk(rng, cols, rows, N, E) {
    var pts = [];
    for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) pts.push([x, y]);
    var id = {}; // pts の番号 → nodes の番号
    var nodes = [], edges = [], used = {}, path = [];
    function nodeOf(pi) { if (id[pi] === undefined) { id[pi] = nodes.length; nodes.push(pts[pi]); } return id[pi]; }
    var cur = Math.floor(rng() * pts.length);
    nodeOf(cur); path.push(id[cur]);
    for (var step = 0; step < E; step++) {
      var needNew = N - nodes.length, left = E - step;
      var cand = [];
      for (var pi = 0; pi < pts.length; pi++) {
        if (pi === cur) continue;
        var dx = pts[pi][0] - pts[cur][0], dy = pts[pi][1] - pts[cur][1];
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2 || gcd(Math.abs(dx), Math.abs(dy)) !== 1) continue; // 線の途中に ます目の点が来ない
        var isNew = id[pi] === undefined;
        if (!isNew && used[key(id[cur], id[pi])]) continue;
        var ok = true;
        for (var k = 0; k < edges.length && ok; k++) {
          if (crosses(pts[cur], pts[pi], nodes[edges[k][0]], nodes[edges[k][1]])) ok = false;
        }
        if (ok) cand.push({ pi: pi, isNew: isNew, w: (Math.abs(dx) + Math.abs(dy) >= 3 ? 0.35 : 1) });
      }
      var wantNew;
      if (needNew >= left) wantNew = true;
      else if (needNew <= 0) wantNew = false;
      else wantNew = rng() < Math.min(0.9, (needNew / left) * 1.4);
      var pool = cand.filter(function (c) { return c.isNew === wantNew; });
      if (!pool.length) {
        if (needNew >= left || needNew <= 0) return null;
        pool = cand;
      }
      if (!pool.length) return null;
      var tot = 0; pool.forEach(function (c) { tot += c.w; });
      var r = rng() * tot, pick = pool[pool.length - 1];
      for (var j = 0; j < pool.length; j++) { r -= pool[j].w; if (r < 0) { pick = pool[j]; break; } }
      var a = id[cur], b = nodeOf(pick.pi);
      edges.push([a, b]); used[key(a, b)] = 1;
      path.push(b);
      cur = pick.pi;
    }
    if (nodes.length !== N || edges.length !== E) return null;
    // 小さい盤を まんなかに寄せる
    var minX = 99, minY = 99, maxX = 0, maxY = 0;
    nodes.forEach(function (p) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); });
    return { cols: maxX - minX + 1, rows: maxY - minY + 1, nodes: nodes.map(function (p) { return [p[0] - minX, p[1] - minY]; }), edges: edges, path: path };
  }
  function degrees(pz) {
    var d = pz.nodes.map(function () { return 0; });
    pz.edges.forEach(function (e) { d[e[0]]++; d[e[1]]++; });
    return d;
  }
  function oddNodes(pz) { return degrees(pz).map(function (v, i) { return v % 2 ? i : -1; }).filter(function (i) { return i >= 0; }); }
  function specFor(mode, L) {
    var r = LV_RANGE[mode][L];
    var s = SIZES[r[0]];
    return { size: r[0], cols: s.cols, rows: s.rows, n: r[1], e: r[2] };
  }
  function dailySpec() { var s = SIZES.normal; return { size: 'normal', cols: s.cols, rows: s.rows, n: s.n, e: s.e }; }
  function dailySeed(date) { return NT.hash('hitofude-daily|' + (date || NT.today())); }

  /* ---------- 盤を描く ---------- */
  var U = 100, PAD = 50;
  function px(p) { return [PAD + p[0] * U, PAD + p[1] * U]; }
  function boardSVG(pz, cls) {
    var W = PAD * 2 + (pz.cols - 1) * U, H = PAD * 2 + (pz.rows - 1) * U;
    var h = '<svg class="pz ' + (cls || '') + '" viewBox="0 0 ' + W + ' ' + H + '" data-w="' + W + '" data-h="' + H + '">';
    h += '<g class="grid">';
    for (var y = 0; y < pz.rows; y++) for (var x = 0; x < pz.cols; x++) { var q = px([x, y]); h += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="4"/>'; }
    h += '</g><g class="edges">';
    pz.edges.forEach(function (e, i) {
      var a = px(pz.nodes[e[0]]), b = px(pz.nodes[e[1]]);
      h += '<line class="edge" data-e="' + i + '" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>';
    });
    h += '</g><g class="drawn"></g><line class="rubber" x1="0" y1="0" x2="0" y2="0" visibility="hidden"/><g class="nodes">';
    pz.nodes.forEach(function (n, i) {
      var q = px(n);
      h += '<g class="node" data-n="' + i + '"><circle class="halo" cx="' + q[0] + '" cy="' + q[1] + '" r="30"/><circle class="dot" cx="' + q[0] + '" cy="' + q[1] + '" r="15"/></g>';
    });
    h += '</g><g class="sparks"></g></svg>';
    return h;
  }

  /* ---------- 状態 ---------- */
  var S = null;
  var demo = { cols: 3, rows: 3, nodes: [[0, 2], [1, 0], [2, 2], [0, 1], [2, 1]], edges: [[3, 1], [1, 4], [4, 3], [3, 0], [0, 2], [2, 4]], path: [] };
  var G = NT.shell({
    id: GAME, no: '④', title: '一筆書きパズル', unit: '点',
    catch: 'すべての線を 1回ずつ、指で なぞろう',
    kyuTut: '同じ線は 1回だけ。ひとふでで なぞろう',
    kyuResult: 'おつかれさま！ きれいに なぞれたね',
    hero: '<div class="hero-pz">' + boardSVG(demo, 'demo') + '</div>',
    modes: [
      { id: 'normal', label: 'あそぶ', sub: 'かんたん → ふつう' },
      { id: 'hard', label: '上級', sub: 'むずかしい（点9〜12）', lockText: 'あそぶ Lv.' + HARD_OPEN_LV + ' 以上で ★3 を とると ひらく' }
    ],
    recordModes: [{ id: 'normal', label: 'あそぶ', unit: '点' }, { id: 'hard', label: '上級', unit: '点' }, { id: 'daily', label: '今日の一問', unit: '点' }],
    readyExtra: '<button class="btn dark wide daily-btn" id="daily"><span>今日の一問 <small id="daily-date"></small></span><span class="daily-sub" id="daily-sub"></span></button>',
    onPaintReady: paintDaily,
    onStart: start,
    tutorial: tutorial
  });

  function dailyStreak() {
    var last = NT.store.getExtra(GAME, 'daily_last', '');
    var n = NT.store.getExtra(GAME, 'daily_streak', 0) || 0;
    if (!NT.isDate(last)) return 0;
    if (last === NT.today() || last === NT.addDays(NT.today(), -1)) return n;
    return 0;
  }
  function paintDaily(g) {
    var b = $('#daily');
    if (!b) return;
    b.hidden = !!(g || G).isChallenge;
    $('#daily-date').textContent = NT.shortDate(NT.today());
    var done = NT.store.getExtra(GAME, 'daily_last', '') === NT.today();
    $('#daily-sub').textContent = (done ? 'きょうは クリアずみ・' : '') + 'れんぞく ' + dailyStreak() + '日';
  }
  $('#daily').addEventListener('click', function () {
    if (!NT.store.tutorialSeen(GAME)) { G.openTutorial(); return; }
    G.start({ daily: true });
  });

  function start(mode, opts) {
    var daily = !!opts.daily && !G.isChallenge;
    var L = G.isChallenge ? 3 : G.level(mode);
    var spec, rng;
    if (G.isChallenge) { spec = dailySpec(); rng = NT.rng(NT.challengeSeed(GAME)); }
    else if (daily) { spec = dailySpec(); rng = NT.rng(dailySeed()); }
    else { spec = specFor(mode, L); rng = NT.rng((Math.random() * 4294967296) >>> 0); }
    var pz = generate(rng, spec);
    S = { mode: daily ? 'daily' : mode, daily: daily, level: L, size: spec.size, pz: pz, path: [], usedE: {}, undos: 0, hint: false, startAt: performance.now(), done: false, timers: [], down: false };
    $('#board').innerHTML = boardSVG(pz);
    $('#pz-title').textContent = G.isChallenge ? '今日のチャレンジ' : daily ? '今日の一問 ' + NT.shortDate(NT.today()) : (mode === 'hard' ? '上級' : 'あそぶ') + ' Lv.' + L;
    $('#pz-count').textContent = '0 / ' + pz.edges.length;
    $('#undo-n').textContent = '0';
    $('#hint').disabled = false;
    $('#hint').classList.remove('used');
    $('#pmsg').innerHTML = 'すきな 点から なぞってね';
    G.show('scr-play');
    NT.sound.bgmStart();
    tick();
  }
  var raf = 0;
  function tick() {
    cancelAnimationFrame(raf);
    var my = S;
    (function f() {
      if (S !== my || S.done) return;
      $('#ptime').textContent = ((performance.now() - S.startAt) / 1000).toFixed(1);
      raf = requestAnimationFrame(f);
    })();
  }
  function edgeIndex(a, b) {
    var E = S.pz.edges;
    for (var i = 0; i < E.length; i++) if ((E[i][0] === a && E[i][1] === b) || (E[i][0] === b && E[i][1] === a)) return i;
    return -1;
  }
  function end() { return S.path.length ? S.path[S.path.length - 1].n : -1; }
  function svg() { return $('#board svg'); }
  function paint() {
    var s = svg(), pz = S.pz;
    var drawn = '';
    S.path.forEach(function (st, k) {
      if (st.e < 0) return;
      var e = pz.edges[st.e], a = px(pz.nodes[S.path[k - 1].n]), b = px(pz.nodes[st.n]);
      drawn += '<line class="lit' + (k === S.path.length - 1 ? ' fresh' : '') + '" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" style="--h:' + Math.round(200 - 160 * (k / pz.edges.length)) + '"/>';
    });
    s.querySelector('.drawn').innerHTML = drawn;
    [].forEach.call(s.querySelectorAll('.edge'), function (l) { l.classList.toggle('used', !!S.usedE[l.getAttribute('data-e')]); });
    var cur = end();
    [].forEach.call(s.querySelectorAll('.node'), function (g) {
      var i = +g.getAttribute('data-n');
      g.classList.toggle('cur', i === cur);
      g.classList.toggle('start', S.path.length > 0 && i === S.path[0].n);
    });
    var cnt = Object.keys(S.usedE).length;
    $('#pz-count').textContent = cnt + ' / ' + pz.edges.length;
    if (!S.done && S.path.length) {
      var left = pz.edges.length - cnt;
      var canGo = pz.edges.some(function (e, i) { return !S.usedE[i] && (e[0] === cur || e[1] === cur); });
      $('#pmsg').innerHTML = left && !canGo ? '<b class="ng">いきどまり！</b> 「1手もどす」か「やりなおし」' : 'のこり ' + left + '本';
      if (left && !canGo && !S.stuckShown) { S.stuckShown = true; NT.sound.play('miss'); }
      if (canGo) S.stuckShown = false;
    }
  }
  /* 点 i へ進む（できたら true） */
  function go(i) {
    if (!S || S.done) return false;
    if (!S.path.length) { S.path.push({ n: i, e: -1 }); NT.sound.play('tap'); paint(); return true; }
    var cur = end();
    if (i === cur) return false;
    var ei = edgeIndex(cur, i);
    if (ei < 0 || S.usedE[ei]) return false;
    S.usedE[ei] = 1;
    S.path.push({ n: i, e: ei });
    NT.sound.play('clack', Object.keys(S.usedE).length);
    paint();
    if (Object.keys(S.usedE).length === S.pz.edges.length) clear();
    return true;
  }
  function undo() {
    if (!S || S.done || !S.path.length) return;
    var st = S.path.pop();
    if (st.e >= 0) delete S.usedE[st.e];
    S.undos++;
    $('#undo-n').textContent = S.undos;
    NT.sound.play('undo');
    paint();
    if (!S.path.length) $('#pmsg').innerHTML = 'すきな 点から なぞってね';
  }
  function reset() {
    if (!S || S.done || !S.path.length) return;
    S.path = []; S.usedE = {};
    S.undos++;
    $('#undo-n').textContent = S.undos;
    NT.sound.play('undo');
    paint();
    $('#pmsg').innerHTML = 'すきな 点から なぞってね';
  }
  function hint() {
    if (!S || S.done || S.hint) return;
    S.hint = true;
    $('#hint').disabled = true; $('#hint').classList.add('used');
    var odd = oddNodes(S.pz);
    if (odd.length) {
      odd.forEach(function (i) { svg().querySelector('.node[data-n="' + i + '"]').classList.add('hinted'); });
      $('#pmsg').innerHTML = 'ひかっている 点の <b>どちらか</b> から はじめよう（−' + HINT_COST + '点）';
    } else {
      $('#pmsg').innerHTML = 'この形は <b>どこからでも</b> 書けます（−' + HINT_COST + '点）';
    }
    NT.sound.play('swap');
  }
  $('#undo').addEventListener('click', undo);
  $('#reset').addEventListener('click', reset);
  $('#hint').addEventListener('click', hint);

  /* ---------- なぞる操作 ---------- */
  function toSvg(e) {
    var s = svg(), m = s.getScreenCTM();
    if (!m) return [-999, -999];
    var p = s.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    var q = p.matrixTransform(m.inverse());
    return [q.x, q.y];
  }
  function nodeNear(p, rad) {
    var best = -1, bd = 1e9;
    S.pz.nodes.forEach(function (n, i) {
      var q = px(n), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) { bd = d; best = i; }
    });
    return bd <= rad ? best : -1;
  }
  function rubber(p) {
    var l = svg().querySelector('.rubber');
    if (!p || !S.path.length) { l.setAttribute('visibility', 'hidden'); return; }
    var a = px(S.pz.nodes[end()]);
    l.setAttribute('x1', a[0]); l.setAttribute('y1', a[1]); l.setAttribute('x2', p[0]); l.setAttribute('y2', p[1]);
    l.setAttribute('visibility', 'visible');
  }
  var board = $('#board');
  board.addEventListener('pointerdown', function (e) {
    if (!S || S.done || !svg()) return;
    e.preventDefault();
    try { board.setPointerCapture(e.pointerId); } catch (x) { /* noop */ }
    S.down = true;
    var p = toSvg(e), i = nodeNear(p, 44);
    if (i >= 0) go(i);
    rubber(p);
  });
  board.addEventListener('pointermove', function (e) {
    if (!S || !S.down || S.done) return;
    var p = toSvg(e), i = nodeNear(p, 34);
    if (i >= 0 && i !== end()) go(i);
    rubber(S.done ? null : p);
  });
  function up() { if (S) { S.down = false; if (svg()) rubber(null); } }
  board.addEventListener('pointerup', up);
  board.addEventListener('pointercancel', up);

  /* ---------- クリア ---------- */
  function starsFor(sec, undos, usedHint, E) {
    var T = E * STAR_SEC_PER_EDGE;
    var s = sec <= T && undos <= 1 ? 3 : sec <= T * 2 && undos <= 4 ? 2 : 1;
    if (usedHint) s = Math.min(s, 2);
    return s;
  }
  function scoreFor(size, sec, undos, usedHint) {
    return Math.max(MIN_SCORE, Math.round(BASE[size] - sec * PER_SEC - undos * PER_UNDO - (usedHint ? HINT_COST : 0)));
  }
  function clear() {
    S.done = true;
    cancelAnimationFrame(raf);
    var sec = (performance.now() - S.startAt) / 1000;
    S.sec = sec;
    var s = svg();
    s.classList.add('cleared');
    // きらめき
    var sp = '';
    S.pz.nodes.forEach(function (n, i) {
      var q = px(n);
      sp += '<path class="spark" style="animation-delay:' + (i * 60) + 'ms" d="M' + q[0] + ' ' + (q[1] - 34) + 'l7 27 27 7-27 7-7 27-7-27-27-7 27-7z"/>';
    });
    s.querySelector('.sparks').innerHTML = sp;
    NT.sound.play('sparkle');
    var stars = starsFor(sec, S.undos, S.hint, S.pz.edges.length);
    S.stars = stars;
    $('#pmsg').innerHTML = '<span class="clear-stars" id="clear-stars">' + starHTML(stars) + '</span><b class="ok">クリア！</b>';
    $('#scr-play').classList.add('won');
    var my = S;
    S.timers.push(setTimeout(function () { if (S === my) finish(); }, 1900));
  }
  function starHTML(n) {
    var h = '';
    for (var i = 1; i <= 3; i++) h += '<svg class="star' + (i <= n ? ' on' : '') + '" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6 L61.8 37.6 L95.6 38.9 L69 59.7 L78.2 92.1 L50 73.5 L21.8 92.1 L31 59.7 L4.4 38.9 L38.2 37.6 Z"/></svg>';
    return '<span class="stars" aria-label="ほし ' + n + 'こ">' + h + '</span>';
  }
  function stop() {
    if (!S) return;
    S.timers.forEach(clearTimeout);
    cancelAnimationFrame(raf);
    S = null;
    NT.sound.bgmStop();
    $('#scr-play').classList.remove('won');
  }
  $('#quit').addEventListener('click', function () { stop(); G.paintReady(); G.show('scr-ready'); });
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (!S || S.done) return;
    if (document.hidden) hiddenAt = performance.now();
    else if (hiddenAt) { S.startAt += performance.now() - hiddenAt; hiddenAt = 0; }
  });

  function finish() {
    var my = S;
    stop();
    var sec = Math.round(my.sec * 10) / 10;
    var score = scoreFor(my.size, my.sec, my.undos, my.hint);
    var rec = { score: score, stars: my.stars, sec: sec, undos: my.undos, hint: my.hint, edges: my.pz.edges.length, lv: my.level };
    var notes = [];
    var streakNow = null;
    if (my.daily) {
      var last = NT.store.getExtra(GAME, 'daily_last', '');
      if (last !== NT.today()) {
        var n = last === NT.addDays(NT.today(), -1) ? (NT.store.getExtra(GAME, 'daily_streak', 0) || 0) + 1 : 1;
        NT.store.setExtra(GAME, 'daily_streak', n);
        NT.store.setExtra(GAME, 'daily_last', NT.today());
        notes.push('今日の一問 クリア！ れんぞく ' + n + '日');
      }
      streakNow = dailyStreak();
    } else if (!G.isChallenge) {
      var m = G.adjustLevel(my.mode, my.stars === 3, my.stars === 1);
      if (m) notes.push(m);
      if (my.mode === 'normal' && my.stars === 3 && my.level >= HARD_OPEN_LV) { var o = G.openHard(); if (o) notes.push(o); }
    }
    var tag = my.daily ? '今日の一問' : G.modeLabel(my.mode) + ' Lv.' + my.level;
    G.finish({
      mode: my.mode, recordMode: my.mode, rec: rec, notes: notes, modeTag: tag,
      badgeHTML: '<div class="res-stars" id="res-stars">' + starHTML(my.stars) + '</div>',
      extraHTML: '<div class="panel res-pz"><div class="res-pz-head"><h3>クリアした 形</h3>' +
        '<button type="button" class="replay-btn" id="replay" aria-label="なぞった じゅんに もう一度 見る">▶ もう一度 見る</button></div>' +
        boardSVG(my.pz, 'cleared small') + '</div>',
      stats: [[sec.toFixed(1) + '<small>秒</small>', 'タイム', 'res-sec'], [my.undos + '<small>回</small>', 'もどした 回数', 'res-undo'], [my.hint ? 'つかった' : 'なし', 'ヒント', 'res-hint']],
      shareLines: [starText(my.stars) + ' ' + sec.toFixed(1) + '秒・もどす ' + my.undos + '回'].concat(streakNow !== null ? ['📅 れんぞく ' + streakNow + '日'] : []),
      cardLines: ['タイム ' + sec.toFixed(1) + '秒', 'もどした 回数 ' + my.undos + '回・ヒント ' + (my.hint ? 'つかった' : 'なし'), '線 ' + my.pz.edges.length + '本'].concat(streakNow !== null ? ['今日の一問 れんぞく ' + streakNow + '日'] : []),
      cardStars: my.stars, cardStarMax: 3, cardArt: cardArt(my.pz), lineMax: 370,
      chDetail: { stars: my.stars },
      againOpts: { daily: my.daily }
    });
    // 結果の形も ぜんぶ光らせる
    var rs = document.querySelector('.res-pz svg');
    if (rs) [].forEach.call(rs.querySelectorAll('.edge'), function (l) { l.classList.add('used', 'glowall'); });
    if (my.daily) paintDaily();
    // なぞった じゅん（いまの問題だけ・メモリーの中だけ。保存はしない）
    R = { pz: my.pz, route: my.path.map(function (p) { return p.n; }), timers: [], playing: false };
    var rb = $('#replay');
    if (rb) rb.addEventListener('click', replay);
  }

  /* ---------- もう一度 見る：自分が なぞった じゅんに 線を 引きなおす（見た目と音だけ） ---------- */
  var R = null;
  function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function replayStep(n) { return Math.max(160, Math.min(420, Math.round(3600 / Math.max(1, n)))); } // 全部で 4秒くらいまで
  function replayStop() {
    if (!R) return;
    R.timers.forEach(clearTimeout); R.timers = []; R.playing = false;
    var b = $('#replay'); if (b) b.classList.remove('playing');
  }
  function replay() {
    var s = document.querySelector('.res-pz svg');
    if (!R || !s) return;
    replayStop();
    var pz = R.pz, route = R.route, still = reduced(), step = replayStep(route.length - 1);
    var my = R;
    R.playing = true;
    $('#replay').classList.add('playing');
    s.classList.remove('cleared');
    s.classList.add('replaying');
    if (still) s.classList.add('still');
    [].forEach.call(s.querySelectorAll('.edge'), function (l) { l.classList.remove('used', 'glowall'); });
    s.querySelector('.drawn').innerHTML = '';
    function mark(k) {
      [].forEach.call(s.querySelectorAll('.node'), function (g) {
        var i = +g.getAttribute('data-n');
        g.classList.toggle('cur', i === route[k]);
        g.classList.toggle('start', i === route[0]);
      });
    }
    function alive() { return R === my && my.playing && document.body.contains(s) && !$('#scr-result').hidden; }
    mark(0);
    NT.sound.play('tap');
    route.forEach(function (n, k) {
      if (!k) return;
      my.timers.push(setTimeout(function () {
        if (!alive()) { replayStop(); return; }
        var a = px(pz.nodes[route[k - 1]]), b = px(pz.nodes[n]), len = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]));
        var ns = 'http://www.w3.org/2000/svg', l = document.createElementNS(ns, 'line');
        l.setAttribute('class', 'lit' + (still ? '' : ' draw'));
        l.setAttribute('x1', a[0]); l.setAttribute('y1', a[1]); l.setAttribute('x2', b[0]); l.setAttribute('y2', b[1]);
        l.setAttribute('style', '--h:' + Math.round(200 - 160 * (k / (route.length - 1))) + ';--len:' + len + ';--dur:' + Math.round(step * 0.85) + 'ms');
        s.querySelector('.drawn').appendChild(l);
        mark(k);
        NT.sound.play('clack', k);
      }, k * step));
    });
    my.timers.push(setTimeout(function () {
      if (!alive()) { replayStop(); return; }
      s.classList.remove('replaying', 'still');
      s.classList.add('cleared');
      [].forEach.call(s.querySelectorAll('.node'), function (g) { g.classList.remove('cur', 'start'); });
      NT.sound.play('sparkle');
      replayStop();
    }, route.length * step + 120));
  }
  /* 結果の画像に クリアした形（右上・ぜんぶ光った線） */
  function cardArt(pz) {
    return function (g, W) {
      var box = 240, x0 = W - box - 40, y0 = 420, n = Math.max(pz.cols, pz.rows) - 1 || 1, u = (box - 40) / n;
      var ox = x0 + 20 + (box - 40 - (pz.cols - 1) * u) / 2, oy = y0 + 20 + (box - 40 - (pz.rows - 1) * u) / 2;
      function P(p) { return [ox + p[0] * u, oy + p[1] * u]; }
      g.fillStyle = '#1B2340'; g.beginPath(); if (g.roundRect) g.roundRect(x0, y0, box, box, 24); else g.rect(x0, y0, box, box); g.fill();
      g.lineCap = 'round'; g.strokeStyle = '#FFD84A'; g.lineWidth = 10; g.beginPath();
      pz.edges.forEach(function (e) { var a = P(pz.nodes[e[0]]), b = P(pz.nodes[e[1]]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); });
      g.stroke();
      g.fillStyle = '#FFFFFF';
      pz.nodes.forEach(function (q) { var a = P(q); g.beginPath(); g.arc(a[0], a[1], 9, 0, Math.PI * 2); g.fill(); });
    };
  }
  function starText(n) { return new Array(n + 1).join('⭐') + new Array(4 - n).join('☆'); }

  /* ---------- お手本 ---------- */
  function tutorial(G, stage) {
    var pz = { cols: 3, rows: 2, nodes: [[0, 1], [1, 0], [2, 1], [1, 1]], edges: [[0, 1], [1, 2], [2, 3], [3, 0], [1, 3]], path: [] };
    stage.innerHTML = '<div class="tut-pz" id="tut-pz">' + boardSVG(pz) + '</div>';
    var hand = G.tutHand();
    var order = [1, 0, 3, 2, 1, 3];
    var drawn = [];
    function nodeEl(i) { return $('#tut-pz .node[data-n="' + i + '"] .dot'); }
    function draw() {
      var h = '';
      for (var k = 1; k < drawn.length; k++) {
        var a = px(pz.nodes[drawn[k - 1]]), b = px(pz.nodes[drawn[k]]);
        h += '<line class="lit" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" style="--h:' + (200 - 30 * k) + '"/>';
      }
      $('#tut-pz .drawn').innerHTML = h;
    }
    G.tutCap('すきな 点に 指を おいて…');
    order.forEach(function (n, k) {
      G.tutAt(500 + k * 900, function () {
        G.handTo(hand, nodeEl(n));
        G.tutAt(450, function () { drawn.push(n); draw(); NT.sound.play('clack', k); });
      });
    });
    G.tutAt(1500, function () { G.tutCap('線を <em>なぞって</em> つぎの 点へ。<br>同じ線は 2回 通れません'); });
    G.tutAt(500 + order.length * 900 + 300, function () {
      $('#tut-pz svg').classList.add('cleared');
      NT.sound.play('sparkle');
      G.tutCap('ぜんぶの 線を 通ったら クリア！<br>こまったら <em>1手もどす</em>・<em>ヒント</em>');
      G.tutDone();
    });
  }

  G.firstTutorial();

  // テスト・確認用（遊びには影響しない）
  window.__hitofude = {
    G: G,
    generate: function (seed, size) { var s = SIZES[size]; return generate(NT.rng(seed), { cols: s.cols, rows: s.rows, n: s.n, e: s.e }); },
    generateSpec: function (seed, mode, L) { return generate(NT.rng(seed), specFor(mode, L)); },
    daily: function (date) { return generate(NT.rng(dailySeed(date)), dailySpec()); },
    crosses: crosses,
    sizes: SIZES,
    starsFor: starsFor, scoreFor: scoreFor,
    puzzle: function () { return S ? { nodes: S.pz.nodes, edges: S.pz.edges, path: S.pz.path, cols: S.pz.cols, rows: S.pz.rows, size: S.size, mode: S.mode } : null; },
    replayPz: function () { return R ? { nodes: R.pz.nodes, edges: R.pz.edges } : null; },
    replayInfo: function () { return R ? { route: R.route.slice(), playing: R.playing, step: replayStep(R.route.length - 1) } : null; },
    progress: function () { return S ? { path: S.path.map(function (p) { return p.n; }), used: Object.keys(S.usedE).length, undos: S.undos, done: S.done } : null; },
    nodeXY: function (i) {
      var s = svg(), q = px(S.pz.nodes[i]), p = s.createSVGPoint(); p.x = q[0]; p.y = q[1];
      var r = p.matrixTransform(s.getScreenCTM());
      return [r.x, r.y];
    }
  };
})();
