"""④ 一筆書きパズルの通しテスト（Playwright / python）
使い方:  python3 tests/test_hitofude.py [--no-shots] [名前の一部]"""
import json
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import (BROKEN, NO_STORAGE, check, new_page, no_health_words, no_overflow, page_errors, pwa_checks,
                     shot, start_server, stored, summary)

R = "hitofude/"


def pz(pg):
    return pg.evaluate("__hitofude.puzzle()")


def prog(pg):
    return pg.evaluate("__hitofude.progress()")


def xy(pg, n):
    return pg.evaluate("__hitofude.nodeXY(%d)" % n)


def tap_node(pg, n):
    x, y = xy(pg, n)
    pg.mouse.click(x, y)


def drag_path(pg, nodes):
    x, y = xy(pg, nodes[0])
    pg.mouse.move(x, y)
    pg.mouse.down()
    for n in nodes[1:]:
        x2, y2 = xy(pg, n)
        pg.mouse.move(x2, y2, steps=6)
    pg.mouse.up()


# ---- 生成のきまりを python 側で べつに確かめる ----
def seg_bad(a, b, c, d):
    """端の点どうし以外で ふれる・重なるなら True"""
    def orient(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return (v > 0) - (v < 0)

    def on(p, q, r):
        return min(p[0], r[0]) <= q[0] <= max(p[0], r[0]) and min(p[1], r[1]) <= q[1] <= max(p[1], r[1])
    shared = set(map(tuple, (a, b))) & set(map(tuple, (c, d)))
    o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
    if shared:
        if o1 == 0 and o2 == 0:
            p = list(shared)[0]
            q1 = b if tuple(a) == p else a
            q2 = d if tuple(c) == p else c
            return (q1[0] - p[0]) * (q2[0] - p[0]) + (q1[1] - p[1]) * (q2[1] - p[1]) > 0
        return False
    if o1 != o2 and o3 != o4:
        return True
    return (o1 == 0 and on(a, c, b)) or (o2 == 0 and on(a, d, b)) or (o3 == 0 and on(c, a, d)) or (o4 == 0 and on(c, b, d))


def validate(p, nr, er):
    nodes, edges = p["nodes"], p["edges"]
    n, e = len(nodes), len(edges)
    errs = []
    if not (nr[0] <= n <= nr[1] and er[0] <= e <= er[1]):
        errs.append("count %d %d" % (n, e))
    if len(set(map(tuple, nodes))) != n:
        errs.append("same point")
    keys = set()
    for a, b in edges:
        if a == b:
            errs.append("loop")
        k = (min(a, b), max(a, b))
        if k in keys:
            errs.append("double edge")
        keys.add(k)
    for i in range(e):
        for j in range(i + 1, e):
            A, B = nodes[edges[i][0]], nodes[edges[i][1]]
            C, D = nodes[edges[j][0]], nodes[edges[j][1]]
            if seg_bad(A, B, C, D):
                errs.append("cross")
    for (a, b) in edges:
        A, B = nodes[a], nodes[b]
        for k, P in enumerate(nodes):
            if k in (a, b):
                continue
            if (B[0] - A[0]) * (P[1] - A[1]) == (B[1] - A[1]) * (P[0] - A[0]) and min(A[0], B[0]) <= P[0] <= max(A[0], B[0]) and min(A[1], B[1]) <= P[1] <= max(A[1], B[1]):
                errs.append("node on edge")
    adj = {i: set() for i in range(n)}
    deg = [0] * n
    for a, b in edges:
        adj[a].add(b); adj[b].add(a); deg[a] += 1; deg[b] += 1
    seen, st = {0}, [0]
    while st:
        u = st.pop()
        for v in adj[u]:
            if v not in seen:
                seen.add(v); st.append(v)
    if len(seen) != n:
        errs.append("not connected")
    odd = sum(1 for d in deg if d % 2)
    if odd not in (0, 2):
        errs.append("odd %d" % odd)
    # 生成のときの道すじが 本当に一筆書きになっている
    path = p["path"]
    used = set()
    for u, v in zip(path, path[1:]):
        k = (min(u, v), max(u, v))
        if k not in keys or k in used:
            errs.append("path"); break
        used.add(k)
    if len(used) != e:
        errs.append("path len")
    return errs


def test_generation(browser, base):
    print("[1] 生成のきまり（各むずかしさ1000回：交差なし・連結・一筆書き可能）")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"hitofude": True}}))
    pg.goto(base + R)
    sizes = pg.evaluate("__hitofude.sizes")
    for size in ("easy", "normal", "hard"):
        ps = pg.evaluate("(function(){var a=[];for(var i=0;i<1000;i++)a.push(__hitofude.generate(%d+i,'%s'));return a;})()" % ({"easy": 1, "normal": 50000, "hard": 90000}[size], size))
        bad = []
        for k, p in enumerate(ps):
            e = validate(p, sizes[size]["n"], sizes[size]["e"])
            if e:
                bad.append((k, e[:2]))
        ns = sorted(set(len(p["nodes"]) for p in ps))
        es = sorted(set(len(p["edges"]) for p in ps))
        check("%s：点%s 線%s・すべて きまりどおり（1000回）" % (size, ns, es), not bad and ns == list(range(sizes[size]["n"][0], sizes[size]["n"][1] + 1)), bad[:3])
    odd0 = pg.evaluate("(function(){var z=0;for(var i=0;i<300;i++){var p=__hitofude.generate(7+i,'normal');var d=p.nodes.map(function(){return 0});p.edges.forEach(function(e){d[e[0]]++;d[e[1]]++});if(d.every(function(v){return v%2===0}))z++;}return z;})()")
    check("奇数点0（どこからでも）の形も出る", odd0 > 0, odd0)
    a = pg.evaluate("JSON.stringify(__hitofude.daily('2026-12-12'))")
    b = pg.evaluate("JSON.stringify(__hitofude.daily('2026-12-12'))")
    c = pg.evaluate("JSON.stringify(__hitofude.daily('2026-12-13'))")
    check("今日の一問：同じ日は同じ・日が変わると別", a == b and a != c)
    sc = pg.evaluate("[__hitofude.scoreFor('normal',10,0,false),__hitofude.scoreFor('normal',10,2,true),__hitofude.scoreFor('easy',999,9,true),__hitofude.starsFor(20,1,false,10),__hitofude.starsFor(20,1,true,10),__hitofude.starsFor(40,3,false,10),__hitofude.starsFor(60,0,false,10),__hitofude.starsFor(10,5,false,10)]")
    check("得点（500−秒×5−戻す×20−ヒント100、下限50）と★（タイム・戻した回数）", sc == [450, 310, 50, 3, 2, 2, 1, 1], sc)
    ctx.close()


def test_first_play(browser, base):
    print("[2] お手本 → なぞってクリア → 結果・記録")
    ctx, pg = new_page(browser, base, touch=False)
    pg.goto(base + R)
    check("最初の1回は お手本", pg.is_visible("#tut"))
    pg.wait_for_selector("#tut-actions:not([hidden])", timeout=12000)
    check("健康効果をうたう言葉がない", no_health_words(pg.inner_text("body")))
    pg.click("#tut-start")
    p = pz(pg)
    check("Lv.1 は かんたん（点4〜5・線5〜6）", p["size"] == "easy" and 4 <= len(p["nodes"]) <= 5 and 5 <= len(p["edges"]) <= 6, p)
    path = p["path"]
    # 指でなぞる（ドラッグ）で前半、タップで後半
    drag_path(pg, path[:3])
    check("なぞると線が光る", prog(pg)["used"] == 2 and pg.locator("#board .lit").count() == 2, prog(pg))
    # 使った線は もう通れない
    tap_node(pg, path[1])
    check("同じ線は2回 通れない", prog(pg)["used"] == 2)
    shot(pg, "hitofude-play.png")
    for n in path[3:]:
        tap_node(pg, n)
    pg.wait_for_timeout(500)
    check("ぜんぶ通ってクリア・きらめき・★", prog(pg)["done"] and pg.locator("#board .spark").count() == len(p["nodes"]) and pg.locator("#clear-stars .star.on").count() == 3)
    shot(pg, "hitofude-clear.png")
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
    res = pg.inner_text("#scr-result")
    st = stored(pg)
    m = st["games"]["hitofude"]["modes"]["normal"]
    check("記録（点・★・タイム・戻した回数）", m["best"] == m["last"]["score"] and m["last"]["stars"] == 3 and m["last"]["undos"] == 0)
    check("★3 で むずかしさが上がる", "Lv.2 に あがりました" in res)
    check("スタンプ（共有）", "hitofude" in st["stamps"].get(pg.evaluate("NT.today()"), []))
    text = pg.inner_text("#share-text")
    check("共有文（ネタバレなし）", "一筆書き" in text and "⭐⭐⭐" in text and "[" not in text, text)
    ctx.close()


def test_undo_hint(browser, base):
    print("[3] 1手もどす・やりなおし・ヒント・いきどまり")
    seed = {"tutorial": {"hitofude": True}, "settings": {"se": False, "bgm": False}, "games": {"hitofude": {"extra": {"lv_normal": 4}}}}
    ctx, pg = new_page(browser, base, storage=json.dumps(seed), touch=False)
    pg.goto(base + R)
    pg.click("#start")
    p = pz(pg)
    check("Lv.4 は ふつう（点7〜8・線10〜12）", p["size"] == "normal" and 7 <= len(p["nodes"]) <= 8 and 10 <= len(p["edges"]) <= 12, (len(p["nodes"]), len(p["edges"])))
    for n in p["path"][:4]:
        tap_node(pg, n)
    pg.click("#undo")
    pr = prog(pg)
    check("1手もどす", pr["used"] == 2 and pr["undos"] == 1 and pg.inner_text("#undo-n") == "1")
    pg.click("#reset")
    pr = prog(pg)
    check("やりなおし（回数に入る）", pr["used"] == 0 and pr["path"] == [] and pr["undos"] == 2)
    pg.click("#hint")
    deg = [0] * len(p["nodes"])
    for a, b in p["edges"]:
        deg[a] += 1; deg[b] += 1
    odd = [i for i, d in enumerate(deg) if d % 2]
    lit = pg.eval_on_selector_all("#board .node.hinted", "e=>e.map(x=>+x.dataset.n)")
    if odd:
        check("ヒント：奇数の点を光らせる", sorted(lit) == odd and "どちらか" in pg.inner_text("#pmsg"), (lit, odd))
    else:
        check("ヒント：奇数の点なし→どこからでも", lit == [] and "どこからでも" in pg.inner_text("#pmsg"))
    check("ヒントは1回だけ", pg.is_disabled("#hint"))
    # いきどまり：わざと行きづまる道をさがして なぞる
    stuck = pg.evaluate("""(function(){var p=__hitofude.puzzle(),E=p.edges,n=p.nodes.length;
      function nb(u,used){var r=[];E.forEach(function(e,i){if(used[i])return;if(e[0]===u)r.push([e[1],i]);else if(e[1]===u)r.push([e[0],i]);});return r;}
      var best=null;
      function dfs(u,used,path,cnt){var m=nb(u,used);if(!m.length){if(cnt<E.length&&!best)best=path.slice();return;}
        for(var k=0;k<m.length&&!best;k++){used[m[k][1]]=1;path.push(m[k][0]);dfs(m[k][0],used,path,cnt+1);path.pop();used[m[k][1]]=0;}}
      for(var s=0;s<n&&!best;s++)dfs(s,{}, [s],0);return best;})()""")
    if stuck:
        for k in stuck:
            tap_node(pg, k)
        check("いきどまりを知らせる", "いきどまり" in pg.inner_text("#pmsg"), pg.inner_text("#pmsg"))
    pg.click("#reset")
    for n in p["path"]:
        tap_node(pg, n)
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
    sc = int(pg.inner_text("#res-num").replace("点", "").strip())
    check("ヒント・戻すで点がへる（★は2以下）", sc <= 500 - 100 - 3 * 20 and pg.locator("#res-stars .star.on").count() <= 2, sc)
    ctx.close()


def test_daily_streak_hard(browser, base):
    print("[4] 今日の一問・連続クリア日数・上級")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"hitofude": True}}))
    pg.goto(base + R)
    yday = pg.evaluate("NT.addDays(NT.today(),-1)")
    ctx.close()
    seed = {"tutorial": {"hitofude": True}, "settings": {"se": False, "bgm": False},
            "games": {"hitofude": {"extra": {"daily_last": yday, "daily_streak": 4, "lv_normal": 3}}}}
    pzs = []
    for touch in (False, True):
        ctx, pg = new_page(browser, base, storage=json.dumps(seed), touch=touch)
        pg.goto(base + R)
        check("連続クリア日数の表示（4日）", "れんぞく 4日" in pg.inner_text("#daily-sub"))
        pg.click("#daily")
        p = pz(pg)
        pzs.append(json.dumps([p["nodes"], p["edges"]]))
        check("今日の一問は ふつう", p["size"] == "normal" and p["mode"] == "daily")
        if not touch:
            for n in p["path"]:
                tap_node(pg, n)
            pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
            check("クリアで れんぞく5日", "れんぞく 5日" in pg.inner_text("#scr-result") and stored(pg)["games"]["hitofude"]["extra"]["daily_streak"] == 5)
            check("今日の一問の記録", stored(pg)["games"]["hitofude"]["modes"]["daily"]["plays"] == 1)
            # 上級：Lv.3 で ★3 → 開く
            pg.click("#res-ready")
            check("今日はクリアずみ表示", "クリアずみ" in pg.inner_text("#daily-sub"))
            check("上級はまだ閉じている", "locked" in pg.get_attribute('[data-mode="hard"]', "class"))
            pg.click("#start")
            p2 = pz(pg)
            for n in p2["path"]:
                tap_node(pg, n)
            pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
            check("Lv.3 で ★3 → 上級が開く", "上級モードが ひらきました" in pg.inner_text("#scr-result"))
            pg.click("#res-ready")
            pg.click('[data-mode="hard"]')
            pg.click("#start")
            p3 = pz(pg)
            check("上級は むずかしい（点9〜12・線14〜20）", p3["size"] == "hard" and 9 <= len(p3["nodes"]) <= 12 and 14 <= len(p3["edges"]) <= 20)
            pg.click("#quit")
        else:
            pg.click("#quit")
        ctx.close()
    check("今日の一問：別の端末でも同じ形", pzs[0] == pzs[1])


def test_challenge_last(browser, base):
    print("[5] 今日のチャレンジ（4本目＝さいご）")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"hitofude": True}}))
    pg.goto(base + R)
    today = pg.evaluate("NT.today()")
    ctx.close()
    seed = {"tutorial": {"hitofude": True}, "settings": {"se": False, "bgm": False},
            "challenge": {today: {"scores": {"stroop": 320, "memory": 1100, "domino": 18}, "detail": {"stroop": {"score": 320, "acc": 0.9}, "memory": {"score": 1100, "acc": 0.8}}}}}
    shapes = []
    for touch in (False, True):
        ctx, pg = new_page(browser, base, storage=json.dumps(seed), touch=touch)
        pg.goto(base + R + "?challenge=1")
        check("チャレンジ表示（今日の一問ボタンなし）", pg.is_visible("#ch-banner") and pg.is_hidden("#daily") and pg.is_hidden("#modes"))
        pg.click("#start")
        p = pz(pg)
        shapes.append(json.dumps([p["nodes"], p["edges"]]))
        if not touch:
            for n in p["path"]:
                tap_node(pg, n)
            pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
            sc = pg.evaluate("NT.store.challenge().scores.hitofude")
            total = pg.inner_text("#ch-total")
            check("さいごに ごうけい点（4本・③は1枚50点）", str(320 + 1100 + 18 * 50 + sc) in total, total)
            text = pg.inner_text("#share-text")
            check("絵文字の共有文（4本・ごうけい・ネタバレなし）", text.count("✅") == 4 and "ごうけい" in text and "⭐" in text and "🟩" in text, text)
            check("トップへ もどる リンク", pg.get_attribute("#ch-home", "href") == "../nou-tore/")
        else:
            pg.click("#quit")
        ctx.close()
    check("同じ日は同じ問題", shapes[0] == shapes[1])


def test_broken_storage(browser, base):
    print("[6] localStorage が空・壊れている・使えない")
    cases = dict(BROKEN)
    cases["空"] = None
    for name, raw in list(cases.items()) + [("使えない", "NOSTORE")]:
        before = len(page_errors)
        ctx, pg = new_page(browser, base, init=NO_STORAGE, touch=False) if raw == "NOSTORE" else new_page(browser, base, storage=raw, touch=False)
        pg.goto(base + R)
        if pg.is_visible("#tut"):
            pg.click("#tut-skip")
        pg.click("#daily")
        p = pz(pg)
        for n in p["path"]:
            tap_node(pg, n)
        pg.wait_for_selector("#scr-result:not([hidden])", timeout=6000)
        check("%s でも動く" % name, len(page_errors) == before, page_errors[before:])
        ctx.close()


def test_widths(browser, base):
    print("[7] 幅 320 / 390 / 430")
    for w, h in ((320, 568), (390, 844), (430, 932)):
        ctx, pg = new_page(browser, base, width=w, height=h, storage=json.dumps({"tutorial": {"hitofude": True}, "settings": {"se": False, "bgm": False}, "games": {"hitofude": {"extra": {"hardOpen": True}}}}))
        pg.goto(base + R)
        a = no_overflow(pg)
        pg.click("#show-tut")
        pg.wait_for_selector("#tut-actions:not([hidden])", timeout=12000)
        tbox = pg.evaluate("(function(){var r=document.querySelector('.tut-box').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth})()")
        pg.click("#tut-skip")
        pg.click('[data-mode="hard"]')
        pg.click("#start")
        b = no_overflow(pg)
        info = pg.evaluate("""(function(){var p=__hitofude.puzzle(),pts=p.nodes.map(function(_,i){return __hitofude.nodeXY(i);}),md=1e9;
          for(var i=0;i<pts.length;i++)for(var j=i+1;j<pts.length;j++)md=Math.min(md,Math.hypot(pts[i][0]-pts[j][0],pts[i][1]-pts[j][1]));
          var t=document.querySelector('.tools').getBoundingClientRect();
          return {inside:pts.every(function(q){return q[0]>=0&&q[0]<=innerWidth&&q[1]>=0&&q[1]<=t.top;}),gap:md,tools:t.bottom<=innerHeight+1};})()""")
        pg.click("#quit")
        check("幅%d：はみ出しなし・点が画面内・点の間%.0fpx（≧44）・ボタンが画面内・お手本が画面内" % (w, info["gap"]), a and b and info["inside"] and info["gap"] >= 44 and info["tools"] and tbox,
              dict(ready=a, play=b, info=info, tut=tbox))
        ctx.close()


def test_pwa(browser, base):
    print("[8] ホーム画面用・BGM")
    ctx, pg = new_page(browser, base, storage=json.dumps({"tutorial": {"hitofude": True}}))
    pg.goto(base + R)
    pg.click("#start")
    check("BGM が鳴る", pg.evaluate("NT.sound.isBgmPlaying()"))
    pg.click("#quit")
    check("やめたら止まる", not pg.evaluate("NT.sound.isBgmPlaying()"))
    pwa_checks(pg, R)
    ctx.close()


def main():
    srv, base = start_server()
    t0 = time.time()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for fn in (test_generation, test_first_play, test_undo_hint, test_daily_streak_hard, test_challenge_last, test_broken_storage, test_widths, test_pwa):
            if only and not any(o in fn.__name__ for o in only):
                continue
            try:
                fn(browser, base)
            except Exception as e:
                check(fn.__name__ + " が途中で止まった", False, repr(e)[:300])
        browser.close()
    srv.shutdown()
    sys.exit(summary(t0))


if __name__ == "__main__":
    main()
