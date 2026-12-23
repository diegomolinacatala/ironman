// Renders assets/brand/mark.svg into the app icons (light, dark, tinted), splash, favicon and Android icons.
// Usage (needs @resvg/resvg-js, not a project dependency): node scripts/render-brand-assets.cjs assets/brand/mark.svg assets/images
const { Resvg } = require('@resvg/resvg-js');
const fs = require('fs');
const path = require('path');

const [, , svgPath, outDir] = process.argv;
const NIGHT = '#101825';
/** Side of the square that frames the mark (572 × 632) when it stands without its tile. */
const TIGHT = 640;

const mark = /<g id="mark">([\s\S]*?)<\/g>/.exec(fs.readFileSync(svgPath, 'utf8'))[1];
const recolor = (map) => mark.replace(/fill="(#[0-9A-F]{6})"/g, (_, hex) => `fill="${map[hex]}"`);
const svg = (inner, { bg, box = 1024 } = {}) => {
  const origin = 512 - box / 2;
  const tile = bg ? `<rect x="${origin}" y="${origin}" width="${box}" height="${box}" fill="${bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${origin} ${origin} ${box} ${box}">${tile}${inner}</svg>`;
};
const render = (source, size, file) => {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.writeFileSync(path.join(outDir, file), png);
  console.log(file, size, png.length);
};

const SWIM = '#2F80C9';
const BIKE = '#7B61D1';
const RUN = '#12928C';
// iOS: full bleed squares (iOS masks the corners). The tinted one is greyscale: iOS adds the colour.
render(svg(mark, { bg: '#FFFFFF' }), 1024, 'icon.png');
render(svg(mark, { bg: NIGHT }), 1024, 'icon-dark.png');
render(svg(recolor({ [SWIM]: '#FFFFFF', [BIKE]: '#C4C4C4', [RUN]: '#8F8F8F' }), { bg: '#000000' }), 1024, 'icon-tinted.png');
// Splash and favicon: the mark alone, on whatever is behind.
render(svg(mark, { box: TIGHT }), 512, 'splash-icon.png');
render(svg(mark, { box: TIGHT }), 48, 'favicon.png');
// Android adaptive: white background and the mark inside the 66% safe circle.
render(svg('', { bg: '#FFFFFF' }), 512, 'android-icon-background.png');
render(svg(mark, { box: 1400 }), 512, 'android-icon-foreground.png');
render(svg(recolor({ [SWIM]: '#000000', [BIKE]: '#000000', [RUN]: '#000000' }), { box: 1400 }), 432, 'android-icon-monochrome.png');
