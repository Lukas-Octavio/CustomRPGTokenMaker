/* Pipeline de desenho: formatos de recorte, recolorização HSL por
   camada, render do token em qualquer tamanho (workspace, preview e
   export — um pipeline só), overlay de interação e limpeza dos
   previews. */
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

function buildFrameHue(layer, maxDim) {
  layer.hueImg = null;
  if (!layer.img || !layer.color) return;

  // cor do picker no espaço HSL: H dita a família, S escala a saturação do
  // desenho, L re-centra o brilho — área de saturação/brilho funciona de fato
  const n = parseInt(layer.color.slice(1), 16);
  const [targetH, targetS, targetL] = rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);

  // setor do círculo cromático do hue alvo: constante para todos os pixels
  const hp    = targetH * 6;
  const setor = Math.floor(hp) % 6;
  const xc    = 1 - Math.abs((hp % 2) - 1);   // razão X/C do setor

  // durante o arrasto basta a resolução de tela (maxDim); a versão cheia
  // é reconstruída no change do picker e antes do export
  const k = maxDim ? Math.min(1, maxDim / Math.max(
    layer.img.naturalWidth, layer.img.naturalHeight)) : 1;
  const w = Math.max(1, Math.round(layer.img.naturalWidth  * k));
  const h = Math.max(1, Math.round(layer.img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const hctx = c.getContext('2d', { willReadFrequently: true });
  hctx.drawImage(layer.img, 0, 0, w, h);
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
  layer.hueImg = c;
}

function frameSource(layer) {
  return layer.hueImg || layer.img;
}

/* ajuste inicial da camada (antes do scale do usuário): o personagem
   sempre COBRE o recorte (mesmo que ele cresça depois), a borda ocupa
   o workspace inteiro e uma camada nova CADE dentro do recorte */
function fitDaCamada(layer) {
  const iw = layer.img.naturalWidth, ih = layer.img.naturalHeight;
  const cropR = state.cropRadius * WS / 2;
  if (layer.kind === 'token') return Math.max(cropR*2 / iw, cropR*2 / ih);
  if (layer.kind === 'frame') return WS / Math.max(iw, ih);
  return Math.min(cropR*2 / iw, cropR*2 / ih);
}

/* retângulo desenhado da camada no espaço do workspace (WS×WS) */
function retDaCamada(layer) {
  const fit = fitDaCamada(layer) * layer.scale;
  return {
    cx: WS / 2 + layer.x,
    cy: WS / 2 + layer.y,
    w:  layer.img.naturalWidth  * fit,
    h:  layer.img.naturalHeight * fit,
  };
}

const tokenCamada = () => state.layers.find(l => l.kind === 'token');

/* pipeline completo num canvas qualquer e em qualquer tamanho: fundo +
   personagem clipado, scrim fora do recorte e as demais camadas por
   cima na ordem do array. redraw() e renderToken() são o mesmo desenho
   em resoluções diferentes — um caminho só, sem cópia. */
function desenharPipeline(c, size) {
  c.clearRect(0, 0, size, size);

  const k     = size / WS;
  const cropR = state.cropRadius * (WS / 2) * k;
  const ocx   = size / 2;
  const ocy   = size / 2;
  const token = tokenCamada();

  if (token && token.img) {
    const r = retDaCamada(token);
    c.save();
    c.beginPath();
    buildClipShape(c, state.clipShape, cropR, ocx, ocy);
    c.clip();
    c.fillStyle = hexToRgba(state.bgColor, state.bgOpacity);
    c.fillRect(0, 0, size, size);
    c.globalAlpha = token.opacity;          // opacidade da IMAGEM; fundo tem a sua
    c.drawImage(token.img, (r.cx - r.w/2)*k, (r.cy - r.h/2)*k, r.w*k, r.h*k);
    c.restore();
  }

  if (token && token.img) {
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath();
    c.rect(0, 0, size, size);
    buildClipShape(c, state.clipShape, cropR, ocx, ocy);
    c.fill('evenodd');
    c.restore();
  }

  state.layers.forEach(layer => {
    if (layer.kind === 'token' || !layer.img) return;
    const r = retDaCamada(layer);
    c.save();
    c.globalAlpha = layer.opacity;
    c.drawImage(frameSource(layer),
      (r.cx - r.w/2)*k, (r.cy - r.h/2)*k, r.w*k, r.h*k);
    c.restore();
  });
}

// previews oficiais; os minis 64/32 estão comentados no HTML e o guard
// pula quem não existe — descomentar o HTML reativa sem mexer aqui
const PREVIEWS = [
  { id: 'preview', size: 256 },
  { id: 'prev-64', size: 64  },
  { id: 'prev-32', size: 32  },
];

function updatePreviews() {
  if (!state.layers.some(l => l.img)) return;
  PREVIEWS.forEach(({ id, size }) => {
    const c = App.$(id);
    if (c) desenharPipeline(c.getContext('2d'), size);
  });
}

function drawOverlay() {
  octx.clearRect(0, 0, WS, WS);
  if (!state.layers.some(l => l.img)) return;

  const ccx   = WS / 2;
  const ccy   = WS / 2;
  const token = tokenCamada();

  if (token && token.img) {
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

  // contorno tracejado da camada selecionada: é nela que arrasto e zoom
  // do canvas agem — seleciona no painel de camadas. No personagem o
  // contorno é clipado ao recorte: a imagem vive dentro dele
  const sel = state.layers[state.selected];
  if (sel && sel.img) {
    const r = retDaCamada(sel);
    octx.save();
    if (sel.kind === 'token') {
      octx.beginPath();
      buildClipShape(octx, state.clipShape, state.cropRadius * WS / 2, ccx, ccy);
      octx.clip();
    }
    octx.strokeStyle = 'rgba(95,174,100,0.55)';
    octx.lineWidth   = 1.5;
    octx.setLineDash([7, 5]);
    octx.strokeRect(r.cx - r.w/2 + 0.5, r.cy - r.h/2 + 0.5, r.w, r.h);
    octx.setLineDash([]);
    octx.restore();
  }
}

function redraw() {
  desenharPipeline(ctx, WS);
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
App.renderToken    = desenharPipeline;
App.redraw         = redraw;
App.limparPreviews = limparPreviews;
})();
