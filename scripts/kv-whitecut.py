#!/usr/bin/env python3
"""흰 바탕 키비주얼 → 누끼(11-25 사용자 「흰 배경 키비를 어두운 배경이랑 잇는 건 살릴 수 없음, 차라리 누끼 따서 올리기」).
테두리에서 이어진 거의 흰 영역만 투명으로(PIL flood fill — numpy·cv2 없이). 그림 안쪽 흰색은 남는다. 남은 그림 상자로 잘라 저장.
  python3 scripts/kv-whitecut.py <입력> <출력.png> [문턱(기본 18)]
  → stdout JSON: {"opaque": 불투명 비율, "src": [원본 w, h], "bbox": [x0, y0, x1, y1](원본 좌표), "px": [출력 w, h]}
(11-27 이식: 원본 좌표 bbox 를 같이 내 — 잘린 뒤 주인공 상자·비율을 다시 맞추게)
"""
import sys, json
from PIL import Image, ImageDraw, ImageChops, ImageFilter
src, dst = sys.argv[1], sys.argv[2]; thr = int(sys.argv[3]) if len(sys.argv) > 3 else 18
im = Image.open(src).convert('RGB'); w, h = im.size; cp = im.copy()
seeds = [(x, y) for x in range(0, w, max(1, w // 24)) for y in (0, h - 1)] + [(x, y) for y in range(0, h, max(1, h // 24)) for x in (0, w - 1)]
for xy in seeds:
    if sum(cp.getpixel(xy)) > 3 * 232 and cp.getpixel(xy) != (255, 0, 255): ImageDraw.floodfill(cp, xy, (255, 0, 255), thresh=thr)
r, g, b = cp.split()
key = ImageChops.multiply(ImageChops.multiply(r.point(lambda v: 255 if v == 255 else 0), g.point(lambda v: 255 if v == 0 else 0)), b.point(lambda v: 255 if v == 255 else 0))
alpha = ImageChops.invert(key).filter(ImageFilter.GaussianBlur(0.8))
out = im.convert('RGBA'); out.putalpha(alpha)
bb = alpha.point(lambda v: 255 if v > 10 else 0).getbbox() or (0, 0, w, h)
out = out.crop(bb)
out.save(dst)
a = out.getchannel('A')
print(json.dumps({"opaque": round(sum(1 for v in a.getdata() if v > 128) / (a.width * a.height), 3), "src": [w, h], "bbox": list(bb), "px": [out.width, out.height]}))
