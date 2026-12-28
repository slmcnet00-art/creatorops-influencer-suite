"""공개 페이지에 쓰는 글자만 담은 글꼴을 만든다. 사용: python3 fonts.py <페이지> <Pretendard static 폴더> <출력 폴더>"""
import re, sys
from pathlib import Path
from fontTools import subset
page, src, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]); out.mkdir(parents=True, exist_ok=True)
used = {ord(c) for c in page.read_text(encoding="utf-8") if ord(c) > 31} | set(range(32, 127)) | {0xB7, 0x2026, 0x2192}
# 손님이 직접 적는 글자도 보이도록 보통 굵기에는 자주 쓰는 한글 2,350자를 모두 넣는다.
ks = {ord(bytes([a, b]).decode("euc-kr")) for a in range(0xB0, 0xC9) for b in range(0xA1, 0xFF)}
for name, w in [("Regular", 400), ("Medium", 500), ("SemiBold", 600), ("Bold", 700), ("ExtraBold", 800), ("Black", 900)]:
    f = next(p for e in ("otf", "ttf") for p in src.rglob(f"Pretendard-{name}.{e}"))
    o = subset.Options(); o.flavor = "woff2"; o.layout_features = ["*"]; o.hinting = False
    font = subset.load_font(str(f), o); s = subset.Subsetter(o); s.populate(unicodes=used | (ks if w == 400 else set())); s.subset(font)
    t = out / f"p{w}.woff2"; subset.save_font(font, str(t), o); print(t.name, t.stat().st_size // 1024, "KB")
