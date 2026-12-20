// Lays a faint paper-fibre texture over the whole screen, made once at start-up from seeded
// noise, so the sky, sea and HUD all read as if printed on warm paper.

import { createRng } from './random.js';

export function applyPaperGrain(element) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const rng = createRng(4242);
  for (let i = 0; i < size * size; i++) {
    const v = 200 + rng.next() * 55;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v * 0.98;
    img.data[i * 4 + 2] = v * 0.94;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // Long thin fibres.
  g.strokeStyle = 'rgba(150, 130, 100, 0.18)';
  for (let i = 0; i < 90; i++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    const a = rng.next() * Math.PI;
    const l = 6 + rng.next() * 18;
    g.lineWidth = 0.5 + rng.next();
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  element.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}
