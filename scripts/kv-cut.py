#!/usr/bin/env python3
"""바탕 있는 키비주얼 → 누끼 + 품질 검사(12-10 사용자 「누끼를 따서 배경컬러라도 바꾼다던지」).
kv-whitecut.py(흰 바탕만)의 일반판: 흰색만이 아니라 단색·단순(선형) 그라데이션 바탕을 다룬다.
  1) 테두리 픽셀로 바탕 모델(채널마다 평면 c = a + b·x + c·y)을 맞춘다 — 잔차가 크면 「단순 바탕 아님」으로 쓰지 않는다.
  2) 바탕 모델과 가까운 픽셀 중 테두리에서 이어진 것만 투명(그림 안쪽 같은 색은 남는다) — PIL 만(numpy 없이).
  3) 품질: 잘림(주인공이 위·왼쪽·오른쪽 변에 닿음 — 아래 변은 지면 아래에 붙이면 되므로 허용) · 헤일로(경계 띠가 바탕색과 비슷) · 주인공 너무 작음/큼.
  python3 scripts/kv-cut.py <입력> <출력.png> [문턱(기본 26)]
  → stdout JSON: {ok, why:[…], opaque, src:[w,h], bbox:[x0,y0,x1,y1](원본 좌표), px:[w,h], bg:{tl,tr,bl,br,mean}, resid, touch:{top,left,right,bottom}, halo, area}
"""
import sys, json
from PIL import Image, ImageChops, ImageDraw, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
thr = int(sys.argv[3]) if len(sys.argv) > 3 else 26
ROUGH_MAX = 0.4   # 12-10 보정: 일러스트 케이스 0.14 · 질감 3D 0.26 · 어두운 광채 0.45
im0 = Image.open(src)
alpha0 = im0.getchannel('A') if im0.mode in ('RGBA', 'LA') else None
im = im0.convert('RGB'); W0, H0 = im.size
k = min(1.0, 1600 / max(W0, H0))
if k < 1: im = im.resize((round(W0 * k), round(H0 * k)), Image.LANCZOS)
w, h = im.size
why = []
hexof = lambda c: '#%02x%02x%02x' % tuple(max(0, min(255, round(v))) for v in c)

if alpha0 is not None and alpha0.getextrema()[0] < 200:
    print(json.dumps({"ok": False, "why": ["이미 투명 바탕(누끼본)"], "src": [W0, H0]})); sys.exit(0)

# 1) 테두리 표본 → 평면 맞춤(최소제곱, 3×3 정규방정식)
step = max(1, min(w, h) // 200)
pts = [(x, y) for x in range(0, w, step) for y in (0, 1, h - 2, h - 1)] + [(x, y) for y in range(0, h, step) for x in (0, 1, w - 2, w - 1)]
px = im.load()
def solve3(A, b):
    import copy
    M = [A[i][:] + [b[i]] for i in range(3)]
    for c in range(3):
        p = max(range(c, 3), key=lambda r: abs(M[r][c])); M[c], M[p] = M[p], M[c]
        if abs(M[c][c]) < 1e-9: return None
        for r in range(3):
            if r != c:
                f = M[r][c] / M[c][c]; M[r] = [M[r][j] - f * M[c][j] for j in range(4)]
    return [M[i][3] / M[i][i] for i in range(3)]
def fit(samples):
    S = [[0.0] * 3 for _ in range(3)]; B = [[0.0] * 3 for _ in range(3)]
    for (x, y) in samples:
        u, v = x / w, y / h; f = (1.0, u, v); c = px[x, y]
        for i in range(3):
            for j in range(3): S[i][j] += f[i] * f[j]
            for ch in range(3): B[ch][i] += f[i] * c[ch]
    return [solve3(S, B[ch]) for ch in range(3)]
def resid_of(coef, samples):
    out = []
    for (x, y) in samples:
        u, v = x / w, y / h; c = px[x, y]
        out.append(max(abs(c[ch] - (coef[ch][0] + coef[ch][1] * u + coef[ch][2] * v)) for ch in range(3)))
    return out
coef = fit(pts)
if None in coef: print(json.dumps({"ok": False, "why": ["바탕 모델 실패"], "src": [W0, H0]})); sys.exit(0)
# 주인공이 테두리에 닿은 표본은 빼고 한 번 더(잔차 상위 30% 제외)
rs = resid_of(coef, pts); cut_r = sorted(rs)[int(len(rs) * 0.7)]
inl = [p for p, r in zip(pts, rs) if r <= max(cut_r, thr)]
coef = fit(inl) if len(inl) > 30 else coef
rs2 = sorted(resid_of(coef, inl)); resid = rs2[int(len(rs2) * 0.9)] if rs2 else 999
bgc = lambda u, v: [coef[ch][0] + coef[ch][1] * u + coef[ch][2] * v for ch in range(3)]
bg = {"tl": hexof(bgc(0, 0)), "tr": hexof(bgc(1, 0)), "bl": hexof(bgc(0, 1)), "br": hexof(bgc(1, 1)), "mean": hexof(bgc(0.5, 0.5))}
inlier_frac = len(inl) / max(1, len(pts))
if resid > thr * 0.8 or inlier_frac < 0.6: why.append(f"바탕이 단색·단순 그라데이션이 아님(테두리 잔차 {round(resid)} · 바탕 테두리 {round(inlier_frac * 100)}%)")

# 2) 바탕 평면 그림 → 차이 → 바탕 같은 픽셀(255) → 테두리에서 이어진 것만 128 로 채움
G = 64
plane = Image.new('RGB', (G, G))
pp = plane.load()
for yy in range(G):
    for xx in range(G): pp[xx, yy] = tuple(max(0, min(255, round(c))) for c in bgc((xx + 0.5) / G, (yy + 0.5) / G))
plane = plane.resize((w, h), Image.BILINEAR)
d = ImageChops.difference(im, plane); r_, g_, b_ = d.split()
dmax = ImageChops.lighter(ImageChops.lighter(r_, g_), b_)
near = dmax.point(lambda v: 255 if v <= thr else 0)
fill = near.copy()
for (x, y) in pts:
    if fill.getpixel((x, y)) == 255: ImageDraw.floodfill(fill, (x, y), 128)
bgmask = fill.point(lambda v: 255 if v == 128 else 0)             # 255 = 지울 바탕
subj = ImageChops.invert(bgmask)                                   # 255 = 주인공
subj = subj.filter(ImageFilter.MinFilter(3))                       # 1px 깎아 바탕 섞인 테두리(헤일로) 제거
alpha = subj.filter(ImageFilter.GaussianBlur(0.7))

# 3) 품질
hist = subj.histogram(); area = sum(hist[128:]) / (w * h)
if area < 0.03: why.append(f"주인공이 너무 작음({round(area * 100)}%)")
if area > 0.92: why.append(f"지울 바탕이 거의 없음(주인공 {round(area * 100)}%)")
def side_frac(box):
    reg = subj.crop(box); hh = reg.histogram(); return sum(hh[128:]) / max(1, reg.width * reg.height)
touch = {"top": side_frac((0, 0, w, 2)), "bottom": side_frac((0, h - 2, w, h)), "left": side_frac((0, 0, 2, h)), "right": side_frac((w - 2, 0, w, h))}
touch = {k2: round(v, 3) for k2, v in touch.items()}
cutsides = [s for s in ('top', 'left', 'right') if touch[s] > 0.03]
if cutsides: why.append("주인공이 그림 변에서 잘림(" + ", ".join({'top': '위', 'left': '왼쪽', 'right': '오른쪽'}[s] for s in cutsides) + ") — 새 지면에 올리면 잘린 단면이 보인다")
# 헤일로(12-10 보정 0.15: 일러스트 케이스 0.002 · 깨끗한 평면 0.05 · 유리·그림자 3D 0.24 너덜): 남긴 주인공의 바깥 2px 띠 중 바탕색과 가까운(2×문턱 이내) 비율
inner = subj.filter(ImageFilter.MinFilter(5))
band = ImageChops.subtract(subj, inner)                            # 255 = 경계 띠
near2 = dmax.point(lambda v: 255 if v <= thr * 1.6 else 0)
both = ImageChops.multiply(band, near2)
bn = sum(band.histogram()[128:]); hn = sum(both.histogram()[128:])
halo = round(hn / bn, 3) if bn else 0.0
# 거친 가장자리: 주인공 모양을 매끈하게(흐림→문턱) 만든 것과의 차이 / 경계 띠 — 유리·반투명·그림자처럼 바탕이 비치는 곳이 너덜하게 남으면 크다
smooth = subj.filter(ImageFilter.GaussianBlur(3)).point(lambda v: 255 if v >= 128 else 0)
xor = ImageChops.difference(subj.point(lambda v: 255 if v >= 128 else 0), smooth)
rough = round(sum(xor.histogram()[128:]) / bn, 3) if bn else 0.0
if rough > ROUGH_MAX: why.append(f"가장자리가 너덜함(거칠기 {rough}) — 반투명·그림자·그라데이션이 남는다")
if halo > 0.15: why.append(f"가장자리에 바탕색 테두리(헤일로) {round(halo * 100)}%")

out = im.convert('RGBA'); out.putalpha(alpha)
bb = alpha.point(lambda v: 255 if v > 10 else 0).getbbox() or (0, 0, w, h)
out = out.crop(bb)
out.thumbnail((1000, 1000), Image.LANCZOS)   # 앱 localStorage 에 틀로 들어간다 — 1000px 이면 충분
out.save(dst, optimize=True)
a = out.getchannel('A'); ah = a.histogram()
inv = 1 / k
print(json.dumps({
    "ok": not why, "why": why,
    "opaque": round(sum(ah[129:]) / (a.width * a.height), 3),
    "src": [W0, H0], "bbox": [round(bb[0] * inv), round(bb[1] * inv), round(bb[2] * inv), round(bb[3] * inv)],
    "px": [out.width, out.height], "bg": bg, "resid": round(resid, 1), "touch": touch, "halo": halo, "rough": rough, "area": round(area, 3),
}, ensure_ascii=False))
