/* Interação direta no canvas: arrastar e dar zoom na camada
   SELECIONADA (seleção feita no painel de camadas) e redimensionar o
   recorte pelo handle verde. Como no app original: o personagem se
   move dentro do recorte (centro nunca sai dele), a borda fica
   centrada e só escala, camadas livres vão a qualquer lugar.
   Só escreve em App.state e pede repaint via App.redraw. */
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

function camadaAtiva() {
  const l = state.layers[state.selected];
  return l && l.img ? l : null;
}

/* o personagem se move DENTRO do recorte: o centro da imagem é
   limitado ao círculo dele (o desenho já é clipado no render) */
function clampAoRecorte(layer) {
  const cropR = state.cropRadius * WS / 2;
  const d = Math.hypot(layer.x, layer.y);
  if (d > cropR && d > 0) {
    layer.x = layer.x / d * cropR;
    layer.y = layer.y / d * cropR;
  }
}

const drag = {
  active: false,
  startX: 0, startY: 0,
  origX: 0, origY: 0,
};
const dragCrop = { active: false, startX: 0, origRadius: 0 };

App.inits.push(() => {
  overlayCanva.addEventListener('mousedown', e => {
    if (!state.layers.some(l => l.img)) return;
    const { x, y } = getPos(e);

    if (hitCropHandle(x, y)) {
      dragCrop.active     = true;
      dragCrop.startX     = x;
      dragCrop.origRadius = state.cropRadius;
      overlayCanva.style.cursor = 'ew-resize';
      e.preventDefault();
      return;
    }

    const alvo = camadaAtiva();
    if (!alvo) return;
    if (alvo.kind === 'frame') return;   // borda centrada: só a roda escala
    drag.active = true;
    drag.startX = x;
    drag.startY = y;
    drag.origX  = alvo.x;
    drag.origY  = alvo.y;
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
      const alvo = camadaAtiva();
      if (alvo) {
        alvo.x = drag.origX + (x - drag.startX);
        alvo.y = drag.origY + (y - drag.startY);
        if (alvo.kind === 'token') clampAoRecorte(alvo);
        App.redraw();
      }
      return;
    }

    if (hitCropHandle(x, y)) overlayCanva.style.cursor = 'ew-resize';
    else {
      const alvo = camadaAtiva();
      overlayCanva.style.cursor = alvo && alvo.kind !== 'frame' ? 'grab' : 'default';
    }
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
    const alvo = camadaAtiva();
    if (!alvo) return;
    alvo.scale = Math.max(0.2, Math.min(5, alvo.scale - e.deltaY * 0.001));
    App.sincronizarEscala();   // painel acompanha: sub da linha e slider da borda
    App.redraw();
  }, { passive: false });
});
})();
