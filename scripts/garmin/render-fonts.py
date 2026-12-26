"""Renders the letters of the watch face (Barlow, SIL Open Font License) as the bitmap fonts Connect IQ needs, one set
per screen size, plus the launcher icon.

    python scripts/garmin/render-fonts.py     (needs Pillow and `npm ci`)
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FACE = ROOT / 'garmin' / 'face'
BARLOW = ROOT / 'node_modules' / '@expo-google-fonts' / 'barlow'
SEMIBOLD = '600SemiBold/Barlow_600SemiBold.ttf'
MEDIUM = '500Medium/Barlow_500Medium.ttf'
TIME = '0123456789:'
# Latin-1, what buildWatchFace leaves in the texts.
TEXT = ''.join(map(chr, [*range(0x20, 0x7F), *range(0xA1, 0xAD), *range(0xAE, 0x100)]))
# name: file, em as a fraction of the screen, glyphs. The same fractions as src/features/watchFace/WatchFacePreview.tsx.
FONTS = {
    'Digits': (SEMIBOLD, 0.27, TIME),
    'Thin': ('300Light/Barlow_300Light.ttf', 0.27, TIME),
    'Small': (MEDIUM, 0.065, TEXT),
    'Medium': (SEMIBOLD, 0.082, TEXT),
    'Large': (SEMIBOLD, 0.1, TEXT),
}
SIZES = [218, 240, 260, 280, 360, 390, 416, 454, 466]
DEFAULT = 240
# shortcut: one bit per pixel for the texts of the smallest screens, whose oldest watches have 96 KB for everything;
# smooth them if the simulator shows room to spare.
CRISP_TEXT = 240
ROW = 512
PAD = 1


def smooth(name: str, screen: int) -> bool:
    return screen > CRISP_TEXT or name in ('Digits', 'Thin')


def render(name: str, screen: int, folder: Path) -> None:
    file, em, glyphs = FONTS[name]
    size = round(screen * em)
    font = ImageFont.truetype(str(BARLOW / file), size)
    cap_top, cap_bottom = font.getbbox('H', anchor='ls')[1::2]
    # Capitals and digits in the middle of the line, so centring a text centres what the eye sees.
    height = cap_bottom - cap_top if glyphs == TIME else round(size * 1.24)
    baseline = (height + cap_bottom - cap_top) // 2
    digit = max(round(font.getlength(g)) for g in '0123456789')
    cells, x, row = [], 0, 0
    for glyph in glyphs:
        # Every digit as wide as the widest, so the time does not jump from one minute to the next.
        advance = digit if glyph.isascii() and glyph.isdigit() else round(font.getlength(glyph))
        left, _, right, _ = font.getbbox(glyph, anchor='ls')
        shift = (advance - font.getlength(glyph)) / 2 if glyph.isdigit() else 0
        before = max(0, math.ceil(-left - shift))
        width = max(advance, math.ceil(right + shift)) + before
        if x + width > ROW:
            x, row = 0, row + 1
        cells.append((glyph, x, row * (height + PAD), width, before, shift, advance))
        x += width + PAD
    sheet = Image.new('L', (ROW, (row + 1) * (height + PAD)), 0)
    draw = ImageDraw.Draw(sheet)
    chars = []
    for glyph, x, y, width, before, shift, advance in cells:
        draw.text((x + before + shift, y + baseline), glyph, font=font, fill=255, anchor='ls')
        chars.append(f'char id={ord(glyph)} x={x} y={y} width={width} height={height} xoffset={-before} yoffset=0 xadvance={advance} page=0 chnl=15')
    stem = name.lower()
    sheet.save(folder / f'{stem}.png', optimize=True)
    (folder / f'{stem}.fnt').write_text('\n'.join([
        f'info face="Barlow {name}" size={size} bold=0 italic=0 charset="" unicode=1 stretchH=100 smooth=1 aa=1 padding=0,0,0,0 spacing=1,1 outline=0',
        f'common lineHeight={height} base={baseline} scaleW={sheet.width} scaleH={sheet.height} pages=1 packed=0 alphaChnl=0 redChnl=0 greenChnl=0 blueChnl=0',
        f'page id=0 file="{stem}.png"',
        f'chars count={len(chars)}',
        *chars,
    ]) + '\n', encoding='ascii', newline='\n')


for screen in SIZES:
    folder = FACE / ('resources' if screen == DEFAULT else f'resources-round-{screen}x{screen}') / 'fonts'
    folder.mkdir(parents=True, exist_ok=True)
    for name in FONTS:
        render(name, screen, folder)
    (folder / 'fonts.xml').write_text(
        '<resources>\n    <fonts>\n'
        + ''.join(f'        <font id="{n}" filename="{n.lower()}.fnt" antialias="{str(smooth(n, screen)).lower()}" />\n' for n in FONTS)
        + '    </fonts>\n</resources>\n', encoding='ascii', newline='\n')

icon = Image.open(ROOT / 'assets' / 'images' / 'icon-dark.png').convert('RGB').resize((80, 80), Image.LANCZOS)
icon.save(FACE / 'resources' / 'drawables' / 'launcher_icon.png', optimize=True)
