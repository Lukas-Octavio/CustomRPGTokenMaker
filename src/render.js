/* Pipeline de desenho: formatos de recorte, recolorização HSL da
   borda, render do token em qualquer tamanho (workspace, preview e
   export), overlay de interação e limpeza dos previews. */
(() => {
'use strict';

const { WS, state } = App;
const { ctx, octx } = App.canvas;

function buildClipShape(c, shape, r, cx, cy) {
  switch (shape) {
    case 'circle':
      c.arc(cx, cy, r, 0, Math.PI * 2);
      break;
    case 'square': {
      const s = r * 2;
      const corner = s * 0.07;
      c.roundRect(cx - r, cy - r, s, s, corner);
      break;
    }
    case 'hexagon':
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        i === 0 ? c.moveTo(cx + r*Math.cos(a), cy + r*Math.sin(a))
                : c.lineTo(cx + r*Math.cos(a), cy + r*Math.sin(a));
      }
      c.closePath();
      break;
    default:
      c.rect(cx - r, cy - r, r*2, r*2);
  }
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];               // cinza: sem hue
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r)      h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else                h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function buildFrameHue(maxDim) {
  state.frameHueImg = null;
  if (!state.frameImg || !state.frameColor) return;

  // cor do picker no espaço HSL: H dita a família, S escala a saturação do
  // desenho, L re-centra o brilho — área de saturação/brilho funciona de fato
  const n = parseInt(state.frameColor.slice(1), 16);
  const [targetH, targetS, targetL] = rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);

  // setor do círculo cromático do hue alvo: constante para todos os pixels
  const hp    = targetH * 6;
  const setor = Math.floor(hp) % 6;
  const xc    = 1 - Math.abs((hp % 2) - 1);   // razão X/C do setor

  // durante o arrasto basta a resolução de tela (maxDim); a versão cheia
  // é reconstruída no change do picker e antes do export
  const k = maxDim ? Math.min(1, maxDim / Math.max(
    state.frameImg.naturalWidth, state.frameImg.naturalHeight)) : 1;
  const w = Math.max(1, Math.round(state.frameImg.naturalWidth  * k));
  const h = Math.max(1, Math.round(state.frameImg.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const hctx = c.getContext('2d', { willReadFrequently: true });
  hctx.drawImage(state.frameImg, 0, 0, w, h);
  const data = hctx.getImageData(0, 0, w, h);
  const d = data.data;

  // conversão aberta em linhas, sem chamadas nem alocação por pixel: o loop
  // roda milhões de vezes por cor. resultado = HSL(H do picker, S do pixel
  // × S do picker, L do pixel re-centrado no L do picker)
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    let max = r > g ? r : g; if (b > max) max = b;
    let min = r < g ? r : g; if (b < min) min = b;
    const sum = max + min;
    const l = sum / 510;
    let lo = targetL + l - 0.5;              // brilho do picker re-centra
    if (lo < 0) lo = 0; else if (lo > 1) lo = 1;
    if (max === min || targetS === 0) {      // sem saturação: tom de cinza
      const v = lo * 255;
      d[i] = d[i + 1] = d[i + 2] = v;
      continue;
    }
    const df = max - min;
    const s = (l > 0.5 ? df / (510 - sum) : df / sum) * targetS;
    const cC = (1 - Math.abs(2 * lo - 1)) * s;
    const cX = cC * xc;
    const m  = lo - cC / 2;
    const vC = (cC + m) * 255, vX = (cX + m) * 255, v0 = m * 255;
    d[i]     = setor === 0 || setor === 5 ? vC : setor === 1 || setor === 4 ? vX : v0;
    d[i + 1] = setor === 1 || setor === 2 ? vC : setor === 0 || setor === 3 ? vX : v0;
    d[i + 2] = setor === 3 || setor === 4 ? vC : setor === 2 || setor === 5 ? vX : v0;
  }
  hctx.putImageData(data, 0, 0);
  state.frameHueImg = c;
}

function frameSource() {
  return state.frameHueImg || state.frameImg;
}

function renderToken(c, outSize) {
  c.clearRect(0, 0, outSize, outSize);

  const scale     = outSize / WS;
  const ocx       = outSize / 2;
  const ocy       = outSize / 2;
  const cropR_out = state.cropRadius * (WS / 2) * scale;

  if (state.tokenImg) {
    const iw  = state.tokenImg.naturalWidth;
    const ih  = state.tokenImg.naturalHeight;
    const baseR  = state.cropRadius * WS / 2;
    const baseFit = Math.max(baseR*2 / iw, baseR*2 / ih) * state.imgScale;
    const dw  = iw * baseFit;
    const dh  = ih * baseFit;
    const wsCenterX = WS/2 + state.imgX;
    const wsCenterY = WS/2 + state.imgY;
    const outImgCX = wsCenterX * scale;
    const outImgCY = wsCenterY * scale;
    const outDW = dw * scale;
    const outDH = dh * scale;

    c.save();
    c.beginPath();
    buildClipShape(c, state.clipShape, cropR_out, ocx, ocy);
    c.clip();
    c.fillStyle = hexToRgba(state.bgColor, state.bgOpacity);
    c.fillRect(0, 0, outSize, outSize);
    c.drawImage(state.tokenImg,
      outImgCX - outDW/2, outImgCY - outDH/2, outDW, outDH);
    c.restore();
  }

  if (state.frameImg) {
    const frameR_out = state.frameRadius * (WS / 2) * scale;
    const fsz = frameR_out * 2;
    c.drawImage(frameSource(), ocx - frameR_out, ocy - frameR_out, fsz, fsz);
  }
}

// previews oficiais; os minis 64/32 estão comentados no HTML e o guard
// pula quem não existe — descomentar o HTML reativa sem mexer aqui
const PREVIEWS = [
  { id: 'preview', size: 256 },
  { id: 'prev-64', size: 64  },
  { id: 'prev-32', size: 32  },
];

function updatePreviews() {
  if (!state.tokenImg) return;
  PREVIEWS.forEach(({ id, size }) => {
    const c = App.$(id);
    if (c) renderToken(c.getContext('2d'), size);
  });
}

function drawOverlay() {
  octx.clearRect(0, 0, WS, WS);
  if (!state.tokenImg && !state.frameImg) return;

  const ccx   = WS / 2;
  const ccy   = WS / 2;

  if (state.tokenImg) {
    const cropR = state.cropRadius * WS / 2;

    octx.save();
    octx.strokeStyle = 'rgba(80,200,120,0.85)';
    octx.lineWidth   = 1.5;
    octx.setLineDash([5, 4]);
    octx.beginPath();
    buildClipShape(octx, state.clipShape, cropR, ccx, ccy);
    octx.stroke();
    octx.setLineDash([]);
    octx.restore();

    const chx = ccx + cropR;
    const chy = ccy;
    octx.beginPath();
    octx.arc(chx, chy, 9, 0, Math.PI*2);
    octx.fillStyle   = 'rgba(80,200,120,0.95)';
    octx.fill();
    octx.strokeStyle = '#fff';
    octx.lineWidth   = 1.5;
    octx.stroke();
    octx.save();
    octx.strokeStyle = '#fff'; octx.lineWidth = 1.5;
    octx.beginPath();
    octx.moveTo(chx-4, chy); octx.lineTo(chx+4, chy);
    octx.moveTo(chx+2, chy-3); octx.lineTo(chx+5, chy); octx.lineTo(chx+2, chy+3);
    octx.stroke();
    octx.restore();
  }

  if (state.frameImg) {
    const frameR = state.frameRadius * WS / 2;
    octx.save();
    octx.strokeStyle = 'rgba(95,174,100,0.55)';
    octx.lineWidth   = 1.5;
    octx.setLineDash([7, 5]);
    octx.strokeRect(ccx - frameR + 0.5, ccy - frameR + 0.5, frameR*2, frameR*2);
    octx.setLineDash([]);
    octx.restore();
  }
}

function redraw() {
  ctx.clearRect(0, 0, WS, WS);

  const cropR = state.cropRadius * WS / 2;
  const ccx   = WS / 2;
  const ccy   = WS / 2;

  if (state.tokenImg) {
    const iw  = state.tokenImg.naturalWidth;
    const ih  = state.tokenImg.naturalHeight;
    const fit = Math.max(cropR*2 / iw, cropR*2 / ih) * state.imgScale;
    const dw  = iw * fit;
    const dh  = ih * fit;
    const dx  = ccx + state.imgX - dw/2;
    const dy  = ccy + state.imgY - dh/2;

    ctx.save();
    ctx.beginPath();
    buildClipShape(ctx, state.clipShape, cropR, ccx, ccy);
    ctx.clip();
    ctx.fillStyle = hexToRgba(state.bgColor, state.bgOpacity);
    ctx.fillRect(0, 0, WS, WS);
    ctx.drawImage(state.tokenImg, dx, dy, dw, dh);
    ctx.restore();
  }

  if (state.tokenImg) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.rect(0, 0, WS, WS);
    buildClipShape(ctx, state.clipShape, cropR, ccx, ccy);
    ctx.fill('evenodd');
    ctx.restore();
  }

  if (state.frameImg) {
    const frameR = state.frameRadius * WS / 2;
    const fsz = frameR * 2;
    ctx.drawImage(frameSource(), ccx - frameR, ccy - frameR, fsz, fsz);
  }

  updatePreviews();
  drawOverlay();
}

function limparPreviews() {
  PREVIEWS.forEach(({ id, size }) => {
    const c = App.$(id);
    if (c) c.getContext('2d').clearRect(0, 0, size, size);
  });
}

App.buildFrameHue  = buildFrameHue;
App.renderToken    = renderToken;
App.redraw         = redraw;
App.limparPreviews = limparPreviews;
})();
