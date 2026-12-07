"""Génère l'icône et le splash de G-STOCK à partir du logo (3 barres citron sur violet).
Usage : python3 assets/brand/make-icons.py  (depuis apps/mobile)."""
import json, os
from PIL import Image, ImageDraw, ImageFont

VIOLET, LIME = (0x3B, 0x1E, 0x8F), (0xC6, 0xF4, 0x32)
SS = 4  # suréchantillonnage pour des bords lisses

def bars(draw, cx, cy, size):
    # Mêmes proportions que <Logo> (components/ui.tsx).
    w, h, gap = size * 0.52, size * 0.085, size * 0.07
    total = 3 * h + 2 * gap
    y = cy - total / 2
    for i in range(3):
        bw = w - i * size * 0.06
        draw.rounded_rectangle([cx - bw / 2, y, cx + bw / 2, y + h], radius=h / 2, fill=LIME)
        y += h + gap

def tile(px, shape="square", logo_scale=1.0, bg=True):
    s = px * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if bg:
        if shape == "square":
            d.rectangle([0, 0, s, s], fill=VIOLET)
        elif shape == "rounded":
            d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.22, fill=VIOLET)
        else:
            d.ellipse([0, 0, s - 1, s - 1], fill=VIOLET)
    bars(d, s / 2, s / 2, s * logo_scale)
    return img.resize((px, px), Image.LANCZOS)

res = "android/app/src/main/res"
for dpi, k in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
    os.makedirs(f"{res}/mipmap-{dpi}", exist_ok=True)
    tile(int(48 * k), "rounded", 0.9).save(f"{res}/mipmap-{dpi}/ic_launcher.png")
    tile(int(48 * k), "circle", 0.85).save(f"{res}/mipmap-{dpi}/ic_launcher_round.png")
    # Icône adaptative (Android 8+) : premier plan 108 dp, logo dans la zone sûre.
    tile(int(108 * k), logo_scale=0.62, bg=False).save(f"{res}/mipmap-{dpi}/ic_launcher_foreground.png")
    # Logo du splash Android 12+ (icône 240 dp, contenu dans le cercle central).
    os.makedirs(f"{res}/drawable-{dpi}", exist_ok=True)
    tile(int(240 * k), logo_scale=0.55, bg=False).save(f"{res}/drawable-{dpi}/splash_icon.png")

# iOS : une seule icône 1024 px (Xcode dérive les autres tailles), sans transparence.
ios = "ios/GStock/Images.xcassets/AppIcon.appiconset"
tile(1024, "square", 0.9).convert("RGB").save(f"{ios}/icon-1024.png")
json.dump({"images": [{"filename": "icon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
           "info": {"author": "xcode", "version": 1}}, open(f"{ios}/Contents.json", "w"), indent=2)

# Logo + nom pour les écrans de démarrage (fond transparent, posé sur du violet).
def wordmark(px_w):
    s = SS
    W, H = px_w * s, int(px_w * 0.62) * s
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bars(d, W / 2, H * 0.32, W * 0.42)
    f = ImageFont.truetype("assets/fonts/Manrope-ExtraBold.ttf", int(W * 0.13))
    d.text((W / 2, H * 0.8), "G-STOCK", font=f, fill=(255, 255, 255), anchor="mm")
    return img.resize((px_w, int(px_w * 0.62)), Image.LANCZOS)

sp = "ios/GStock/Images.xcassets/SplashLogo.imageset"
os.makedirs(sp, exist_ok=True)
for k in (1, 2, 3):
    wordmark(200 * k).save(f"{sp}/splash{'' if k == 1 else f'@{k}x'}.png")
json.dump({"images": [{"filename": f"splash{'' if k == 1 else f'@{k}x'}.png", "idiom": "universal", "scale": f"{k}x"} for k in (1, 2, 3)],
           "info": {"author": "xcode", "version": 1}}, open(f"{sp}/Contents.json", "w"), indent=2)
for dpi, k in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
    wordmark(int(200 * k)).save(f"{res}/drawable-{dpi}/splash_logo.png")
print("ok")
