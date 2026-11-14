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
    c.drawImage(state.frameImg, ocx - frameR_out, ocy - frameR_out, fsz, fsz);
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
    ctx.drawImage(state.frameImg, ccx - frameR, ccy - frameR, fsz, fsz);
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
  document.getElementById('stat-pos').textContent = `X: ${Math.round(x)}  Y: ${Math.round(y)}`;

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

document.querySelectorAll('[data-size]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-size]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.exportSize = parseInt(btn.dataset.size);
  });
});

function setupUpload(zoneId, inputId, thumbId, key, onLoad) {
  const zone  = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  const thumb = document.getElementById(thumbId);
  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', e => { const f = e.target.files[0]; if (f) load(f); });
  zone.addEventListener('dragover',  e => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); zone.classList.remove('dragover');
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) load(f);
  });
  function load(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      state[key] = img;
      thumb.src  = url;
      zone.classList.add('has-image');
      if (onLoad) onLoad(img);
      redraw();
    };
    img.src = url;
  }
}

setupUpload('zone-token', 'tokenImage', 'thumb-token', 'tokenImg', img => {
  document.getElementById('drop-hint').classList.add('hidden');
  state.imgX = 0; state.imgY = 0; state.imgScale = 1.0;
  document.getElementById('stat-info').textContent =
    `Imagem: ${img.naturalWidth}×${img.naturalHeight}`;
});

setupUpload('zone-frame', 'frameImage', 'thumb-frame', 'frameImg', () => {});

document.getElementById('workspace').addEventListener('dragover', e => e.preventDefault());
document.getElementById('workspace').addEventListener('drop', e => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (!f || !f.type.startsWith('image/')) return;
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => {
    state.tokenImg = img;
    state.imgX = 0; state.imgY = 0; state.imgScale = 1.0;
    document.getElementById('drop-hint').classList.add('hidden');
    document.getElementById('stat-info').textContent =
      `Imagem: ${img.naturalWidth}×${img.naturalHeight}`;
    redraw();
  };
  img.src = url;
});

function updatePreviews() {
  if (!state.tokenImg) return;
  [
    { id: 'preview', size: 160 },
    { id: 'prev-64', size: 64  },
    { id: 'prev-32', size: 32  },
  ].forEach(({ id, size }) => {
    renderToken(document.getElementById(id).getContext('2d'), size);
  });
}

function exportToken() {
  const out = state.exportSize;
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = out;
  renderToken(tmp.getContext('2d'), out);
  const link = document.createElement('a');
  link.download = `token_${out}x${out}.png`;
  link.href = tmp.toDataURL('image/png');
  link.click();
}
document.getElementById('btn-export').addEventListener('click', exportToken);
document.getElementById('btn-export-sm').addEventListener('click', exportToken);

document.getElementById('btn-reset').addEventListener('click', () => {
  state.tokenImg  = null;
  state.frameImg  = null;
  state.imgX      = 0;
  state.imgY      = 0;
  state.imgScale  = 1.0;
  state.cropRadius = 0.42;
  state.frameRadius = 1.0;
  document.getElementById('ctrl-crop-size').value = 42;
  document.getElementById('val-crop-size').textContent = '42%';
  document.getElementById('ctrl-frame-size').value = 100;
  document.getElementById('val-frame-size').textContent = '100%';
  ['zone-token','zone-frame'].forEach(id =>
    document.getElementById(id).classList.remove('has-image'));
  document.getElementById('drop-hint').classList.remove('hidden');
  document.getElementById('stat-info').textContent = 'Sem imagem';
  ctx.clearRect(0, 0, WS, WS);
  octx.clearRect(0, 0, WS, WS);
  [{ id:'preview',size:160},{id:'prev-64',size:64},{id:'prev-32',size:32}]
    .forEach(({id,size}) => document.getElementById(id).getContext('2d').clearRect(0,0,size,size));
});

redraw();
