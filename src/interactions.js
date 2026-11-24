/* Interação direta no canvas: arrastar a imagem, zoom na roda do
   mouse e redimensionar o recorte pelo handle verde. Só escreve em
   App.state e pede repaint via App.redraw. */
(() => {
'use strict';

const { WS, state } = App;
const overlayCanva = App.canvas.overlay;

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

const drag = {
  active: false,
  startX: 0, startY: 0,
  origImgX: 0, origImgY: 0,
};
const dragCrop = { active: false, startX: 0, origRadius: 0 };

App.inits.push(() => {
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
      App.$('ctrl-crop-size').value = pct;
      App.$('val-crop-size').textContent = pct + '%';
      App.redraw();
      return;
    }

    if (drag.active) {
      state.imgX = drag.origImgX + (x - drag.startX);
      state.imgY = drag.origImgY + (y - drag.startY);
      App.redraw();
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
    App.redraw();
  }, { passive: false });
});
})();
