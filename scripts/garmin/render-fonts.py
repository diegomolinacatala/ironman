"""Renders the digits of the watch face (Barlow, SIL Open Font License) as the bitmap fonts Connect IQ needs, one pair
per screen size, plus the launcher icon.

    python scripts/garmin/render-fonts.py     (needs Pillow and `npm ci`)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FACE = ROOT / 'garmin' / 'face'
BARLOW = ROOT / 'node_modules' / '@expo-google-fonts' / 'barlow'
WEIGHTS = {'Digits': '600SemiBold/Barlow_600SemiBold.ttf', 'Thin': '300Light/Barlow_300Light.ttf'}
SIZES = [218, 240, 260, 280, 360, 390, 416, 454, 466]
DEFAULT = 240
GLYPHS = '0123456789:'
PAD = 1


def render(name: str, path: Path, screen: int, folder: Path) -> None:
    font = ImageFont.truetype(str(path), round(screen * 0.31))
    top, bottom = font.getbbox('0123456789')[1::2]
    height = bottom - top
    # Every digit as wide as the widest, so the time does not jump from one minute to the next.
    digit = max(round(font.getlength(g)) for g in GLYPHS[:-1])
    widths = [digit] * 10 + [round(font.getlength(':'))]
    sheet = Image.new('L', (sum(widths) + PAD * len(widths), height), 0)
    draw = ImageDraw.Draw(sheet)
    chars, x = [], 0
    for glyph, width in zip(GLYPHS, widths):
        draw.text((x + (width - font.getlength(glyph)) / 2, -top), glyph, font=font, fill=255)
        chars.append(f'char id={ord(glyph)} x={x} y=0 width={width} height={height} xoffset=0 yoffset=0 xadvance={width} page=0 chnl=15')
        x += width + PAD
    stem = name.lower()
    sheet.save(folder / f'{stem}.png', optimize=True)
    (folder / f'{stem}.fnt').write_text('\n'.join([
        f'info face="Barlow {name}" size={height} bold=0 italic=0 charset="" unicode=1 stretchH=100 smooth=1 aa=1 padding=0,0,0,0 spacing=1,1 outline=0',
        f'common lineHeight={height} base={height} scaleW={sheet.width} scaleH={height} pages=1 packed=0 alphaChnl=0 redChnl=0 greenChnl=0 blueChnl=0',
        f'page id=0 file="{stem}.png"',
        f'chars count={len(chars)}',
        *chars,
    ]) + '\n', encoding='ascii', newline='\n')


for screen in SIZES:
    folder = FACE / ('resources' if screen == DEFAULT else f'resources-round-{screen}x{screen}') / 'fonts'
    folder.mkdir(parents=True, exist_ok=True)
    for name, file in WEIGHTS.items():
        render(name, BARLOW / file, screen, folder)
    (folder / 'fonts.xml').write_text(
        '<resources>\n    <fonts>\n'
        + ''.join(f'        <font id="{n}" filename="{n.lower()}.fnt" antialias="true" />\n' for n in WEIGHTS)
        + '    </fonts>\n</resources>\n', encoding='ascii', newline='\n')

icon = Image.open(ROOT / 'assets' / 'images' / 'icon-dark.png').convert('RGB').resize((80, 80), Image.LANCZOS)
icon.save(FACE / 'resources' / 'drawables' / 'launcher_icon.png', optimize=True)
