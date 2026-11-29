from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(r"C:\Users\pc\.cursor\projects\z\assets")
OUT = Path(r"z:\모두의 봇\assets")
OUT.mkdir(parents=True, exist_ok=True)

ICON_SRC = ROOT / "modoo-bot-icon.jpg"
BANNER_SRC = ROOT / "modoo-bot-banner-blank.jpg"
FONT_B = Path(r"C:\Windows\Fonts\malgunbd.ttf")
FONT_R = Path(r"C:\Windows\Fonts\malgun.ttf")


def load(path):
    return Image.open(path).convert("RGBA")


def save_png(img, path, size=None):
    if size:
        img = img.resize(size, Image.Resampling.LANCZOS)
    rgb = Image.new("RGB", img.size, (10, 10, 16))
    rgb.paste(img, mask=img.split()[-1] if img.mode == "RGBA" else None)
    rgb.save(path, "PNG", optimize=True)


icon = load(ICON_SRC)
# keep centered circular badge
side = min(icon.size)
left = (icon.width - side) // 2
top = (icon.height - side) // 2
icon = icon.crop((left, top, left + side, top + side))
save_png(icon, OUT / "modoo-bot-icon.png", (1024, 1024))
save_png(icon, OUT / "modoo-bot-icon-512.png", (512, 512))

banner = load(BANNER_SRC).resize((1920, 1080), Image.Resampling.LANCZOS)
# darken right text area so leftover glyphs vanish
overlay = Image.new("RGBA", banner.size, (0, 0, 0, 0))
shade = Image.new("RGBA", (1280, 1080), (8, 8, 14, 210))
overlay.paste(shade, (700, 0))
overlay = overlay.filter(ImageFilter.GaussianBlur(18))
banner = Image.alpha_composite(banner, overlay)
draw = ImageDraw.Draw(banner)

title_font = ImageFont.truetype(str(FONT_B), 132)
sub_font = ImageFont.truetype(str(FONT_R), 46)
pill_font = ImageFont.truetype(str(FONT_R), 32)

x, y = 780, 310
# gradient-ish title: draw white then lavender hint
draw.text((x, y), "Modu Bot", font=title_font, fill=(245, 248, 255, 255))
draw.text((x, y + 150), "당신의 디스코드를 더 특별하게", font=sub_font, fill=(196, 186, 232, 255))

pills = ["티켓", "인증", "자동 역할", "로그", "그리고 더 많은 기능!"]
px, py = x, y + 250
for i, label in enumerate(pills):
    text = label if i == len(pills) - 1 else f"{label}   |   "
    draw.text((px, py), text, font=pill_font, fill=(220, 218, 235, 255))
    px += draw.textlength(text, font=pill_font)

save_png(banner, OUT / "modoo-bot-banner.png", (1920, 1080))
save_png(banner, OUT / "modoo-bot-cover.png", (1024, 576))
# discord bot profile banner-ish crop
save_png(banner.crop((0, 180, 1920, 900)).resize((1360, 480), Image.Resampling.LANCZOS), OUT / "modoo-bot-profile-banner.png")
print("OK")
