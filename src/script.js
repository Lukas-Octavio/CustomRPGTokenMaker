const WS = 640;

const mainCanva    = document.getElementById('main-canva');
const ctx          = mainCanva.getContext('2d');
mainCanva.width    = WS;
mainCanva.height   = WS;

const overlayCanva = document.getElementById('overlay-canva');
const octx         = overlayCanva.getContext('2d');
overlayCanva.width = WS;
overlayCanva.height= WS;

const state = {
  tokenImg:   null,
  frameImg:   null,
  frameColor: null,   // null = cores originais do PNG
  frameHueImg: null,  // cache do canvas recolorido (sombreado do desenho preservado)
  clipShape:  'circle',
  exportSize: 256,

  imgX: 0,
  imgY: 0,
  imgScale: 1.0,

  cropRadius: 0.42,
  frameRadius: 1.0,

  bgColor: '#232327',
  bgOpacity: 1,
};

const drag = {
  active: false,
  startX: 0, startY: 0,
  origImgX: 0, origImgY: 0,
};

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

function getPos(e) {
  const rect = overlayCanva.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (WS / rect.width),
    y: (e.clientY - rect.top)  * (WS / rect.height),
  };
}

function hitCropHandle(ex, ey) {
  const cropR = state.cropRadius * WS / 2;
  return Math.hypot(ex - (WS/2 + cropR), ey - WS/2) <= 13;
}

const dragCrop  = { active: false, startX: 0, origRadius: 0 };

overlayCanva.addEventListener('mousedown', e => {
  if (!state.tokenImg && !state.frameImg) return;
  const { x, y } = getPos(e);

  if (hitCropHandle(x, y)) {
    dragCrop.active     = true;
    dragCrop.startX     = x;
    dragCrop.origRadius = state.cropRadius;
    overlayCanva.style.cursor = 'ew-resize';
    e.preventDefault();
    return;
  }

  if (!state.tokenImg) return;
  drag.active   = true;
  drag.startX   = x;
  drag.startY   = y;
  drag.origImgX = state.imgX;
  drag.origImgY = state.imgY;
  overlayCanva.style.cursor = 'grabbing';
  e.preventDefault();
});

overlayCanva.addEventListener('mousemove', e => {
  const { x, y } = getPos(e);

  if (dragCrop.active) {
    const dx   = x - dragCrop.startX;
    const newR = Math.max(0.05, Math.min(0.99,
      dragCrop.origRadius + dx / (WS / 2)));
    state.cropRadius = newR;
    const pct = Math.round(newR * 100);
    document.getElementById('ctrl-crop-size').value = pct;
    document.getElementById('val-crop-size').textContent = pct + '%';
    redraw();
    return;
  }

  if (drag.active) {
    state.imgX = drag.origImgX + (x - drag.startX);
    state.imgY = drag.origImgY + (y - drag.startY);
    redraw();
    return;
  }

  if (hitCropHandle(x, y)) overlayCanva.style.cursor = 'ew-resize';
  else overlayCanva.style.cursor = state.tokenImg ? 'grab' : 'default';
});

overlayCanva.addEventListener('mouseup', () => {
  drag.active = dragCrop.active = false;
  overlayCanva.style.cursor = 'default';
});
overlayCanva.addEventListener('mouseleave', () => {
  drag.active = dragCrop.active = false;
});

overlayCanva.addEventListener('wheel', e => {
  e.preventDefault();
  state.imgScale = Math.max(0.2, Math.min(5, state.imgScale - e.deltaY * 0.001));
  redraw();
}, { passive: false });

document.getElementById('ctrl-frame-size').addEventListener('input', function() {
  state.frameRadius = parseInt(this.value) / 100;
  document.getElementById('val-frame-size').textContent = this.value + '%';
  redraw();
});

document.getElementById('ctrl-crop-size').addEventListener('input', function() {
  state.cropRadius = parseInt(this.value) / 100;
  document.getElementById('val-crop-size').textContent = this.value + '%';
  redraw();
});

document.querySelectorAll('[data-clip]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-clip]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.clipShape = btn.dataset.clip;
    redraw();
  });
});

document.getElementById('ctrl-bg-color').addEventListener('input', function() {
  state.bgColor = this.value;
  document.getElementById('preview-bg-color').style.background = this.value;
  redraw();
});
document.getElementById('ctrl-bg-opacity').addEventListener('input', function() {
  state.bgOpacity = parseInt(this.value) / 100;
  document.getElementById('val-bg-opacity').textContent = this.value + '%';
  redraw();
});

// valores clicáveis: clique abre um input para digitar, roda do mouse sobe/
// desce um passo. reaproveita o wiring do slider via evento 'input'
function bindEditableValue(spanId, sliderId) {
  const span   = document.getElementById(spanId);
  const slider = document.getElementById(sliderId);
  const min  = parseFloat(slider.min);
  const max  = parseFloat(slider.max);
  const stp  = parseFloat(slider.step) || 1;
  const sfx  = span.textContent.trim().replace(/^[\d.]+/, '');   // sufixo '%'

  const aplicar = v => {
    slider.value = v;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  };

  span.classList.add('editable');
  span.title = 'Clique para digitar ou role para ajustar';

  span.addEventListener('wheel', e => {
    if (span.querySelector('input')) return;    // editando: roda não mexe
    e.preventDefault();
    const v = Math.max(min, Math.min(max,
      Math.round((parseFloat(slider.value) + (e.deltaY < 0 ? stp : -stp)) / stp) * stp));
    aplicar(v);
  }, { passive: false });

  span.addEventListener('click', () => {
    if (span.querySelector('input')) return;
    const ed = document.createElement('input');
    ed.type = 'text';
    ed.inputMode = 'numeric';
    ed.className = 'value-edit';
    ed.value = slider.value;
    span.textContent = '';                      // o span vira só o input
    span.appendChild(ed);
    ed.focus();
    ed.select();

    let done = false;
    const fechar = () => {                      // Esc: volta ao valor atual
      if (done) return;
      done = true;
      document.removeEventListener('pointerdown', fora, true);
      ed.remove();
      span.textContent = slider.value + sfx;
    };
    const confirmar = () => {
      if (done) return;
      done = true;
      document.removeEventListener('pointerdown', fora, true);
      const n = parseInt(ed.value.replace(/\D/g, ''), 10);
      ed.remove();
      if (isNaN(n)) { span.textContent = slider.value + sfx; return; }
      aplicar(Math.max(min, Math.min(max, Math.round(n / stp) * stp)));
    };
    // elementos que engolem o foco (o canvas dá preventDefault no mousedown,
    // que cancela o blur) precisam confirmar na captura do pointerdown
    const fora = ev => {
      if (done || span.contains(ev.target)) return;
      confirmar();
    };
    document.addEventListener('pointerdown', fora, true);

    ed.addEventListener('keydown', ev => {
      if (ev.key === 'Enter')       { ev.preventDefault(); confirmar(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); fechar(); }
    });
    ed.addEventListener('blur', confirmar);    // clicar fora confirma também
  });
}

bindEditableValue('val-crop-size',  'ctrl-crop-size');
bindEditableValue('val-bg-opacity', 'ctrl-bg-opacity');
bindEditableValue('val-frame-size', 'ctrl-frame-size');

const frameHueCheck = document.getElementById('ctrl-frame-hue');
const frameSwatch   = document.getElementById('swatch-frame-color');
const frameColorInp = document.getElementById('ctrl-frame-color');
let frameHueRafId   = 0;

function applyFrameHue(maxDim) {
  buildFrameHue(maxDim);
  redraw();
}

frameHueCheck.addEventListener('change', () => {
  frameSwatch.classList.toggle('off', !frameHueCheck.checked);
  state.frameColor = frameHueCheck.checked ? frameColorInp.value : null;
  applyFrameHue();
});

frameColorInp.addEventListener('input', () => {
  document.getElementById('preview-frame-color').style.background = frameColorInp.value;
  state.frameColor = frameColorInp.value;
  if (!frameHueRafId) {                            // atualização ao vivo: no
    frameHueRafId = requestAnimationFrame(() => {  // máximo uma por frame,
      frameHueRafId = 0;                           // sempre com a última cor;
      applyFrameHue(WS);                           // 640px bastam na tela
    });
  }
});
frameColorInp.addEventListener('change', () => {
  if (frameHueRafId) {                             // cor confirmada: cancela a
    cancelAnimationFrame(frameHueRafId);           // versão de arrasto e aplica
    frameHueRafId = 0;                             // em resolução total
  }
  applyFrameHue();
});

document.querySelectorAll('[data-size]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-size]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.exportSize = parseInt(btn.dataset.size);
  });
});

function setZoneStatus(zoneId, loaded) {
  const zone = document.getElementById(zoneId);
  zone.classList.toggle('ok', loaded);
  zone.classList.toggle('missing', !loaded);
  zone.querySelector('.status-hint').textContent = loaded ? 'carregada' : 'faltando';
}

const uploadLoaders = {};

function setupUpload(zoneId, inputId, key, onLoad) {
  const zone  = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', e => { const f = e.target.files[0]; if (f) load(f); });
  function load(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      state[key] = img;
      setZoneStatus(zoneId, true);
      if (onLoad) onLoad(img);
      redraw();
    };
    img.src = url;
  }
  uploadLoaders[key] = load;
}

setupUpload('zone-token', 'tokenImage', 'tokenImg', () => {
  document.getElementById('drop-hint').classList.add('hidden');
  state.imgX = 0; state.imgY = 0; state.imgScale = 1.0;
});

setupUpload('zone-frame', 'frameImage', 'frameImg', () => buildFrameHue());

function carregarImagem(key, file) {
  if (file && file.type.startsWith('image/') && uploadLoaders[key]) uploadLoaders[key](file);
}

// pop-up de drag-and-drop: aparece enquanto o usuário segura um arquivo sobre a janela
const dropOverlay = document.getElementById('drop-overlay');
let dragDepth = 0;

window.addEventListener('dragenter', e => {
  if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dropOverlay.classList.add('hidden');
});
window.addEventListener('dragend', () => { dragDepth = 0; dropOverlay.classList.add('hidden'); });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
});

[['drop-token', 'tokenImg'], ['drop-frame', 'frameImg']].forEach(([id, key]) => {
  const z = document.getElementById(id);
  z.addEventListener('dragover',  e => { e.preventDefault(); z.classList.add('dragover'); });
  z.addEventListener('dragleave', () => z.classList.remove('dragover'));
  z.addEventListener('drop', e => {
    e.preventDefault();
    z.classList.remove('dragover');
    carregarImagem(key, e.dataTransfer.files[0]);
  });
});

function updatePreviews() {
  if (!state.tokenImg) return;
  // prev-64/prev-32 estão comentados no HTML; o guard pula quem não existe
  // (descomentar o HTML reativa os minis sem mexer aqui)
  [
    { id: 'preview', size: 256 },
    { id: 'prev-64', size: 64  },
    { id: 'prev-32', size: 32  },
  ].forEach(({ id, size }) => {
    const c = document.getElementById(id);
    if (c) renderToken(c.getContext('2d'), size);
  });
}

function exportToken() {
  // borda recolorida com cache de arrasto (resolução de tela)? reconstrói cheia
  if (state.frameColor && state.frameHueImg &&
      state.frameHueImg.width < state.frameImg.naturalWidth) {
    buildFrameHue();
  }
  const out = state.exportSize;
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = out;
  renderToken(tmp.getContext('2d'), out);
  const link = document.createElement('a');
  link.download = `token_${out}x${out}.png`;
  link.href = tmp.toDataURL('image/png');
  link.click();
}
document.getElementById('btn-export-sm').addEventListener('click', exportToken);

document.getElementById('btn-reset').addEventListener('click', () => {
  state.tokenImg  = null;
  state.frameImg  = null;
  state.imgX      = 0;
  state.imgY      = 0;
  state.imgScale  = 1.0;
  state.cropRadius = 0.42;
  state.frameRadius = 1.0;
  state.frameColor = null;
  state.frameHueImg = null;
  state.bgColor   = '#232327';
  state.bgOpacity = 1;
  state.clipShape = 'circle';
  state.exportSize = 256;
  document.getElementById('ctrl-crop-size').value = 42;
  document.getElementById('val-crop-size').textContent = '42%';
  document.getElementById('ctrl-frame-size').value = 100;
  document.getElementById('val-frame-size').textContent = '100%';
  document.getElementById('ctrl-bg-color').value = '#232327';
  document.getElementById('preview-bg-color').style.background = '#232327';
  document.getElementById('ctrl-bg-opacity').value = 100;
  document.getElementById('val-bg-opacity').textContent = '100%';
  document.querySelectorAll('[data-clip]').forEach(b =>
    b.classList.toggle('active', b.dataset.clip === 'circle'));
  document.querySelectorAll('[data-size]').forEach(b =>
    b.classList.toggle('active', parseInt(b.dataset.size) === 256));
  document.getElementById('ctrl-frame-hue').checked = false;
  document.getElementById('swatch-frame-color').classList.add('off');
  const fcInput = document.getElementById('ctrl-frame-color');
  fcInput.value = '#d4af37';
  document.getElementById('preview-frame-color').style.background = '#d4af37';
  setZoneStatus('zone-token', false);
  setZoneStatus('zone-frame', false);
  document.getElementById('drop-hint').classList.remove('hidden');
  ctx.clearRect(0, 0, WS, WS);
  octx.clearRect(0, 0, WS, WS);
  [{ id:'preview',size:256},{id:'prev-64',size:64},{id:'prev-32',size:32}]
    .forEach(({id,size}) => { const c = document.getElementById(id);
                              if (c) c.getContext('2d').clearRect(0,0,size,size); });
});

redraw();
