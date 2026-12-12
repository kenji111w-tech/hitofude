"""アイコン画像を作る（オリジナルの図形）: python3 tools/make_icons.py"""
from PIL import Image, ImageDraw
import os
S = 2048
img = Image.new("RGB", (S, S), "#1f1c3d")
d = ImageDraw.Draw(img)
# ます目の点
for y in range(4):
    for x in range(4):
        cx, cy = 400 + x * 416, 400 + y * 416
        d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill="#3d3970")
P = lambda x, y: (400 + x * 416, 400 + y * 416)
# 家の形（一筆書きの定番をアレンジ）
pts = [P(0, 3), P(0, 1), P(1.5, 0), P(3, 1), P(3, 3), P(0, 3), P(3, 1), P(0, 1), P(3, 3)]
cols = ["#56B4E9", "#56B4E9", "#7fd1a8", "#b9e27a", "#F0E442", "#F0C419", "#f5a25a", "#ef7f6b", "#e86a92"]
for i in range(len(pts) - 1):
    d.line([pts[i], pts[i + 1]], fill="#ffffff", width=150)
for i in range(len(pts) - 1):
    d.line([pts[i], pts[i + 1]], fill=cols[i], width=100)
for p in set(pts):
    d.ellipse([p[0] - 95, p[1] - 95, p[0] + 95, p[1] + 95], fill="#fffdf6", outline="#1b1b1b", width=30)
# ゆび（スタート）
x, y = P(0, 3)
d.ellipse([x - 95, y - 95, x + 95, y + 95], fill="#F0E442", outline="#1b1b1b", width=30)
out = os.path.join(os.path.dirname(__file__), "..", "icons")
os.makedirs(out, exist_ok=True)
for n in (180, 192, 512):
    img.resize((n, n), Image.LANCZOS).save(os.path.join(out, f"icon-{n}.png"), optimize=True)
print("ok")
