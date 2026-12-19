"""手ざわり（クリアのあとの「もう一度 見る」）のテスト。見た目と音だけで、点数・★・記録は変わらない。
使い方:  python3 tests/test_feel.py [--no-shots]"""
import json
import sys
import time

from playwright.sync_api import sync_playwright
from helpers import check, new_page, no_overflow, start_server, stored
import helpers

R = "hitofude/"
SPY = """window.__snd = []; (function wrap(){ if (!window.NT || !NT.sound || !NT.sound.play) return setTimeout(wrap, 5);
  var p = NT.sound.play; NT.sound.play = function (n, a) { window.__snd.push([n, a]); return p.apply(this, arguments); }; })();"""


def storage(se=True):
    return json.dumps({"tutorial": {"hitofude": True}, "settings": {"se": se, "bgm": False}})


def trace(pg, nodes):
    for n in nodes:
        x, y = pg.evaluate("__hitofude.nodeXY(%d)" % n)
        pg.mouse.click(x, y)


def play(pg, daily=False, undo=False):
    pg.click("#daily" if daily else "#start")
    pg.wait_for_timeout(250)
    path = pg.evaluate("__hitofude.puzzle().path")
    if undo:  # 1本 引いて もどしてから（もどした分は 見なおしに 出ない）
        trace(pg, path[:2])
        pg.click("#undo")
        pg.evaluate("window.__undone = 1")
        trace(pg, path[1:])
    else:
        trace(pg, path)
    pg.wait_for_selector("#scr-result:not([hidden])", timeout=8000)
    pg.wait_for_timeout(300)
    return path


def watch(pg):
    """もう一度 見る を押して、線が 1本ずつ 増えるのを 数える"""
    pg.evaluate("window.__snd.length = 0")
    info = pg.evaluate("__hitofude.replayInfo()")
    pg.locator("#replay").scroll_into_view_if_needed()
    pg.click("#replay")
    counts = []
    for _ in range(len(info["route"]) + 1):
        counts.append(pg.evaluate("document.querySelectorAll('.res-pz .drawn line').length"))
        pg.wait_for_timeout(info["step"])
    pg.wait_for_function("!__hitofude.replayInfo().playing", timeout=8000)
    lines = pg.evaluate("""[...document.querySelectorAll('.res-pz .drawn line')].map(l => [+l.getAttribute('x1'), +l.getAttribute('y1'), +l.getAttribute('x2'), +l.getAttribute('y2'), l.classList.contains('draw')])""")
    return info, counts, lines


def expected_lines(pg, route):
    pz = pg.evaluate("__hitofude.replayPz()")
    P = lambda i: [50 + pz["nodes"][i][0] * 100, 50 + pz["nodes"][i][1] * 100]
    return [P(route[k - 1]) + P(route[k]) for k in range(1, len(route))]


def stamp_hit(pg, sel):
    pg.locator(sel).scroll_into_view_if_needed()
    pg.wait_for_timeout(200)
    return pg.evaluate("""(sel)=>{const R=e=>e&&e.getClientRects().length?e.getBoundingClientRect():null;
      const s=R(document.querySelector('.kyb-stamp')), b=R(document.querySelector(sel));
      return !!(s&&b&&!(s.right<=b.left||s.left>=b.right||s.bottom<=b.top||s.top>=b.bottom))}""", sel)


def main():
    srv, base = start_server()
    t0 = time.time()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        print("[1] クリアのあと「もう一度 見る」：自分が なぞった じゅんに 1本ずつ 線を 引く")
        ctx, pg = new_page(browser, base, storage=storage(), init=SPY, touch=False)
        pg.goto(base + R)
        path = play(pg, undo=True)
        st = stored(pg)
        before = json.dumps(st["games"]["hitofude"])
        check("結果に「もう一度 見る」", pg.is_visible("#replay") and "もう一度 見る" in pg.inner_text("#replay"))
        info, counts, lines = watch(pg)
        check("おぼえている じゅん＝なぞった じゅん（もどした分は 入らない）", info["route"] == path, (info["route"], path))
        check("線が 1本ずつ 増える", counts[0] <= 1 and counts == sorted(counts) and len(set(counts)) >= len(path) - 1, counts)
        check("線の数・じゅんが なぞったとおり", [l[:4] for l in lines] == expected_lines(pg, path), lines)
        check("動きは 線を 引く アニメ（draw）", all(l[4] for l in lines))
        snd = pg.evaluate("window.__snd")
        check("音：1本ごとに カチッ・おわりに きらり", [s[1] for s in snd if s[0] == "clack"] == list(range(1, len(path))) and snd[-1][0] == "sparkle", snd)
        check("おわると もとの光った形に もどる", pg.evaluate("document.querySelector('.res-pz svg').classList.contains('cleared') && !document.querySelector('.res-pz svg').classList.contains('replaying')"))
        # 途中で もう一度 押すと はじめから
        pg.click("#replay"); pg.wait_for_timeout(info["step"] * 2 + 50); pg.click("#replay"); pg.wait_for_timeout(30)
        check("もう一度 押すと はじめから", pg.evaluate("document.querySelectorAll('.res-pz .drawn line').length") <= 1)
        pg.wait_for_function("!__hitofude.replayInfo().playing", timeout=8000)
        check("見ても 記録・点数は 変わらない", json.dumps(stored(pg)["games"]["hitofude"]) == before)
        check("はみ出さない", no_overflow(pg))
        # 「もう一度」で 次の問題 → 前の 見なおしは 止まり、次の問題の じゅんに なる
        pg.click("#replay"); pg.wait_for_timeout(50)
        pg.click("#again")
        pg.wait_for_timeout(info["step"] * 2)
        check("別の画面に 行くと 止まる（音が 続かない）", not pg.evaluate("__hitofude.replayInfo().playing"))
        ctx.close()

        print("[2] 今日の一問でも 見られる")
        ctx, pg = new_page(browser, base, storage=storage(), init=SPY, touch=False)
        pg.goto(base + R)
        path = play(pg, daily=True)
        check("今日の一問の結果に「もう一度 見る」", pg.is_visible("#replay") and "今日の一問" in pg.inner_text("#scr-result"))
        info, counts, lines = watch(pg)
        check("今日の一問：なぞった じゅんで 引きなおす", info["route"] == path and [l[:4] for l in lines] == expected_lines(pg, path))
        ctx.close()

        print("[3] 動きを減らす設定：線は じゅんに 出るが 引く動きは なし")
        ctx, pg = new_page(browser, base, storage=storage(), init=SPY, touch=False)
        pg.emulate_media(reduced_motion="reduce")
        pg.goto(base + R)
        path = play(pg)
        info, counts, lines = watch(pg)
        check("動きを減らす：draw なし・線の数は 同じ", len(lines) == len(path) - 1 and not any(l[4] for l in lines))
        ctx.close()

        print("[4] 音オフ：見なおしても 音は 鳴らない（音の設定は そのまま）")
        ctx, pg = new_page(browser, base, storage=storage(se=False), init=SPY, touch=False)
        pg.goto(base + R)
        play(pg)
        pg.evaluate("""window.__osc = 0; const AC = window.AudioContext || window.webkitAudioContext;
          const o = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); }; 0""")
        watch(pg)
        check("音オフでは 音が 出ない", pg.evaluate("window.__osc") == 0, pg.evaluate("window.__osc"))
        ctx.close()

        print("[5] 3サイズで「もう一度 見る」と 刻印が 重ならない・はみ出さない")
        for w, h in ((320, 568), (375, 667), (390, 844)):
            ctx, pg = new_page(browser, base, width=w, height=h, storage=storage(), init=SPY, touch=False)
            pg.goto(base + R)
            play(pg)
            pg.wait_for_timeout(300)
            check("%dx%d：刻印と 重ならない・はみ出さない" % (w, h), not stamp_hit(pg, "#replay") and no_overflow(pg))
            ctx.close()
        browser.close()
    srv.shutdown()
    sys.exit(helpers.summary(t0))


if __name__ == "__main__":
    main()
