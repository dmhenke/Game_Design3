/* Draws the home-screen icons with the game's own artwork. Needs Playwright: node tools/make-icons.js */
'use strict';
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), root = path.join(__dirname, '..');
  await p.setContent('<canvas id="c"></canvas>');
  await p.addScriptTag({ path: path.join(root, 'js/sim.js') });
  await p.addScriptTag({ path: path.join(root, 'js/render.js') });
  for (const n of [192, 512]) {
    const url = await p.evaluate(size => {
      const c = document.getElementById('c'); c.width = c.height = size;
      const g = c.getContext('2d'), R = PetriRender; g.scale(size / 200, size / 200);
      g.fillStyle = '#14333b'; g.fillRect(0, 0, 200, 200);
      g.fillStyle = '#cfe4e2'; g.beginPath(); g.arc(100, 100, 86, 0, 7); g.fill();
      g.fillStyle = '#f4dc95'; g.beginPath(); g.arc(100, 100, 77, 0, 7); g.fill();
      const put = (k, x, y, a, r, col) => { g.save(); g.translate(x, y); g.rotate(a); R.organism(g, k, 0, r, col, null, 0.4, 2, 0.3); g.restore(); };
      put(1, 90, 112, 0, 40, R.COLORS[2]); put(0, 128, 62, -0.6, 20, R.COLORS[1]); put(2, 147, 118, 2.6, 20, R.COLORS[0]);
      return c.toDataURL('image/png');
    }, n);
    fs.writeFileSync(path.join(root, 'icons', `icon-${n}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
  await b.close();
})();
