"""
`/live/total/`「総合ランキング」の OG カード画像(1200x630)を生成する。

出力: tsuioku-no-kirameki/images/og-live-total.png
      (+ 確認用のセーフ枠つき build/store-listing/og-live-total_guide.png)

★ /live/ の og-live-ranking.png とは別ファイル。
  総合は「配信をまたぐ・応援者メイン」、いま支えるは「リアルタイム・配信ごと」。
  取り違えないよう、題と URL ピルをページ専用にする。

★ X 向けの保存形式
  RGB の truecolor PNG(カラー種別 2)。パレット(indexed)や RGBA は X が黙って落として
  灰色プレビューになることがある(2026-12-26 実測・og-live-ranking.png の 256 色減色が該当)。
  数字は載せない(ページに無い順位・人数を画像に入れない)。
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHAR_DIR = os.path.join(ROOT, "extension", "images", "yukkuri-charactore-english")
LOGO = os.path.join(ROOT, "extension", "images", "logo", "kimito-link-ginga-color.png")
OUT_DIR = os.path.join(ROOT, "tsuioku-no-kirameki", "images")
GUIDE_DIR = os.path.join(ROOT, "build", "store-listing")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(GUIDE_DIR, exist_ok=True)

FONT_CANDIDATES_BOLD = [
    os.environ.get("OG_FONT_BOLD", "").strip(),
    os.environ.get("OG_FONT_PATH", "").strip(),
    r"C:\Windows\Fonts\BIZ-UDGothicB.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJKjp-Bold.otf",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    "/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf",
]
FONT_CANDIDATES_REG = [
    os.environ.get("OG_FONT_REG", "").strip(),
    r"C:\Windows\Fonts\BIZ-UDGothicR.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJKjp-Regular.otf",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    "/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf",
]

W, H = 1200, 630
NAVY_TOP = (8, 15, 34)
NAVY_MID = (16, 34, 70)
NAVY_BOT = (20, 55, 92)
CREAM = (255, 250, 244)
ORANGE = (200, 114, 28)
GOLD = (246, 196, 83)
INK = (26, 18, 8)
SAFE = (96, 50, 1104, 580)


def _pick_font(candidates):
    for p in candidates:
        if p and os.path.exists(p):
            return p
    raise SystemExit("japanese font not found (set OG_FONT_PATH or install Noto/WQY)")


FONT_BOLD = _pick_font(FONT_CANDIDATES_BOLD)
FONT_REG = _pick_font(FONT_CANDIDATES_REG)


def f(path, size):
    return ImageFont.truetype(path, size)


def bg():
    img = Image.new("RGB", (W, H), NAVY_TOP)
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        a, b = (NAVY_TOP, NAVY_MID) if t < 0.55 else (NAVY_MID, NAVY_BOT)
        tt = t / 0.55 if t < 0.55 else (t - 0.55) / 0.45
        c = tuple(int(a[i] + (b[i] - a[i]) * tt) for i in range(3))
        d.line([(0, y), (W, y)], fill=c)
    band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    bd.polygon([(0, 480), (W, 50), (W, 250), (0, 630)], fill=(120, 150, 210, 46))
    band = band.filter(ImageFilter.GaussianBlur(60))
    img.paste(band, (0, 0), band)
    rnd = random.Random(20261226)
    for _ in range(260):
        x, y = rnd.randrange(W), rnd.randrange(H)
        r = rnd.choice([1, 1, 1, 2, 2, 3])
        col = rnd.choice([(255, 255, 255), (220, 232, 255), (255, 236, 220)])
        alpha = rnd.randrange(90, 230)
        dot = Image.new("RGBA", (r * 2 + 1, r * 2 + 1), (0, 0, 0, 0))
        ImageDraw.Draw(dot).ellipse([0, 0, r * 2, r * 2], fill=col + (alpha,))
        img.paste(dot, (x, y), dot)
    return img


def logo_card(img, x, y, w, h):
    card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle([0, 0, w - 1, h - 1], radius=28, fill=CREAM + (255,), outline=(255, 255, 255, 220), width=3)
    glow = Image.new("RGBA", (w + 80, h + 80), (0, 0, 0, 0))
    ImageDraw.Draw(glow).rounded_rectangle([0, 0, w + 79, h + 79], radius=60, fill=(140, 185, 255, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(30))
    img.paste(glow, (x - 40, y - 40), glow)
    lg = Image.open(LOGO).convert("RGBA")
    lw = w - 36
    lg = lg.resize((lw, int(lg.height * lw / lg.width)), Image.LANCZOS)
    card.paste(lg, ((w - lg.width) // 2, (h - lg.height) // 2), lg)
    img.paste(card, (x, y), card)


def char(img, folder, fn, box_h, xy):
    p = os.path.join(CHAR_DIR, folder, fn)
    c = Image.open(p).convert("RGBA")
    r = box_h / c.height
    c = c.resize((max(1, int(c.width * r)), box_h), Image.LANCZOS)
    sh = Image.new("RGBA", c.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([c.width * 0.18, c.height * 0.82, c.width * 0.82, c.height * 0.98], fill=(0, 0, 0, 110))
    sh = sh.filter(ImageFilter.GaussianBlur(10))
    img.paste(sh, (xy[0], xy[1] + 10), sh)
    img.paste(c, xy, c)


def pill(d, x, y, text, fnt, fill, color):
    tw = d.textlength(text, font=fnt)
    h = fnt.size + 22
    d.rounded_rectangle([x, y, x + tw + 44, y + h], radius=h // 2, fill=fill)
    d.text((x + 22, y + 10), text, font=fnt, fill=color)
    return x + tw + 44


def main():
    img = bg()
    d = ImageDraw.Draw(img)

    logo_card(img, 110, 150, 300, 236)

    # 右: スマホのカードでも読める大きさ。「総合ランキング」「応援者メイン」を主役にする。
    tx = 450
    d.text((tx, 118), "総合ランキング", font=f(FONT_BOLD, 72), fill=CREAM)
    d.text((tx, 210), "応援者メイン", font=f(FONT_BOLD, 64), fill=GOLD)
    d.text((tx, 300), "配信をまたいで一番応援している人", font=f(FONT_BOLD, 30), fill=(232, 240, 255))
    d.text((tx, 348), "今週・今月・全期間 ／ ギフト・広告・コメント", font=f(FONT_REG, 24), fill=(190, 205, 235))
    pill(d, tx, 400, "tsuioku-no-kirameki.com/live/total/", f(FONT_BOLD, 24), ORANGE, (255, 255, 255))
    pill(d, tx, 470, "応援者メイン", f(FONT_BOLD, 24), CREAM, INK)

    char(img, "tanunee", "tanuki-yukkuri-smile-mouth-open.png", 132, (100, 448))
    char(img, "konta", "kitsune-yukkuri-smile-mouth-open.png", 132, (300, 448))
    char(img, "link", "link-yukkuri-smile-mouth-open.png", 156, (200, 424))

    out = os.path.join(OUT_DIR, "og-live-total.png")
    # ★RGB truecolor。quantize しない(X が indexed PNG を落とすため)。
    img.convert("RGB").save(out, "PNG", optimize=True)

    g = img.copy()
    gd = ImageDraw.Draw(g)
    gd.rectangle(list(SAFE), outline=(255, 80, 80), width=3)
    g.save(os.path.join(GUIDE_DIR, "og-live-total_guide.png"), "PNG")

    im = Image.open(out)
    print(im.size, os.path.getsize(out), im.mode)


if __name__ == "__main__":
    main()
