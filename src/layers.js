/* Painel de camadas: lista scrollável com miniatura, nome e seleção,
   botão de nova camada, remoção de imagem e o recolorir da camada
   selecionada. A ordem da lista é a ordem de desenho — Personagem no
   topo é o fundo do token, a Borda vem por cima e camadas novas por
   cima de tudo. Clicar numa camada a seleciona: arrasto/zoom no canvas
   e o recolorir agem sobre ela. */
(() => {
'use strict';

const { $, state } = App;

const COR_PADRAO = '#d4af37';   // valor inicial do picker (index.html)

/* miniatura contida no quadradinho do painel */
function desenharThumb(canvas, layer) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!layer.img) return;
  const fit = Math.min(canvas.width  / layer.img.naturalWidth,
                       canvas.height / layer.img.naturalHeight);
  const w = layer.img.naturalWidth  * fit;
  const h = layer.img.naturalHeight * fit;
  g.drawImage(layer.img, (canvas.width - w)/2, (canvas.height - h)/2, w, h);
}

function camadaSelecionada() {
  return state.layers[state.selected] || null;
}

/* checkbox + swatch refletem a camada selecionada. O picker guarda a
   última cor usada: desmarcar ou trocar de camada não apaga a escolha
   — só o reset (controls.js) volta ao padrão. */
function sincronizarRecolor() {
  const layer = camadaSelecionada();
  const cor   = layer && layer.color ? layer.color : null;
  $('ctrl-frame-hue').checked = !!cor;
  if (cor) $('ctrl-frame-color').value = cor;
  $('swatch-frame-color').classList.toggle('off', !cor);
  $('preview-frame-color').style.background = $('ctrl-frame-color').value;
}
App.sincronizarRecolor = sincronizarRecolor;
App.COR_PADRAO = COR_PADRAO;   // controls.js usa no reset do picker

/* reconstrói a lista (poucas camadas: re-render total é simples e
   sempre consistente) */
function renderCamadas() {
  const lista = $('layers-list');
  lista.innerHTML = '';
  state.layers.forEach((layer, i) => {
    const row = document.createElement('div');
    row.className = 'layer-item'
      + (i === state.selected ? ' selected' : '')
      + (layer.img ? '' : ' empty');
    row.dataset.idx = i;

    const thumb = document.createElement('div');
    thumb.className = 'layer-thumb';
    thumb.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">'
      + '<path d="M12 5v14M5 12h14"/></svg>';
    const cv = document.createElement('canvas');
    cv.width = cv.height = 36;
    desenharThumb(cv, layer);
    thumb.appendChild(cv);

    const nome = document.createElement('span');
    nome.className = 'layer-name';
    nome.textContent = layer.name;
    nome.title = layer.name;

    const sub = document.createElement('span');
    sub.className = 'layer-sub';
    sub.textContent = layer.img ? Math.round(layer.scale * 100) + '%' : 'vazio';

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'layer-del';
    del.title = 'Remover imagem';
    del.textContent = '×';
    del.disabled = !layer.img;

    row.append(thumb, nome, sub, del);

    row.addEventListener('click', e => {
      if (e.target === del) return;         // o botão cuida do próprio clique
      selecionarCamada(i);
      if (!layer.img && layer.kind !== 'generic') {
        // slot vazio: clicar seleciona e abre o seletor da própria camada
        $(layer.kind === 'token' ? 'tokenImage' : 'frameImage').click();
      }
    });
    del.addEventListener('click', () => removerCamada(i));

    lista.appendChild(row);
  });
  sincronizarRecolor();
}
App.renderCamadas = renderCamadas;

function selecionarCamada(i) {
  if (i < 0 || i >= state.layers.length) return;
  state.selected = i;
  renderCamadas();
  App.redraw();     // contorno tracejado passa pra nova camada
}
App.selecionarCamada = selecionarCamada;

/* remove a imagem da camada: camadas novas saem da lista; os slots
   (personagem/borda) são permanentes e só descarregam */
function removerCamada(i) {
  const layer = state.layers[i];
  if (!layer || !layer.img) return;
  if (layer.kind === 'generic') {
    state.layers.splice(i, 1);
  } else {
    layer.img    = null;
    layer.hueImg = null;
    layer.color  = null;
    layer.x = 0; layer.y = 0; layer.scale = 1;
  }
  if (layer.kind === 'token') App.setZoneStatus('zone-token', false);
  if (layer.kind === 'frame') App.setZoneStatus('zone-frame', false);
  if (!state.layers.some(l => l.img)) $('drop-hint').classList.remove('hidden');
  selecionarCamada(Math.min(i, state.layers.length - 1));
}

let recolorRafId = 0;

function aplicarRecolor(layer, maxDim) {
  App.buildFrameHue(layer, maxDim);
  App.redraw();
}

App.inits.push(() => {
  $('btn-add-layer').addEventListener('click', () => $('newLayerImage').click());
  $('newLayerImage').addEventListener('change', function () {
    const f = this.files[0];
    if (f) App.carregarImagem('generic', f);
    this.value = '';
  });

  // recolorir da camada selecionada: checkbox liga/desliga, picker
  // atualiza ao vivo (no máximo uma reconstrução por frame, com a
  // última cor) e o change aplica em resolução total
  $('ctrl-frame-hue').addEventListener('change', function () {
    const layer = camadaSelecionada();
    if (!layer || !layer.img) { sincronizarRecolor(); return; }
    layer.color = this.checked ? $('ctrl-frame-color').value : null;
    if (layer.color) aplicarRecolor(layer);
    else { layer.hueImg = null; App.redraw(); }
    sincronizarRecolor();
  });

  $('ctrl-frame-color').addEventListener('input', function () {
    $('preview-frame-color').style.background = this.value;
    const layer = camadaSelecionada();
    if (!layer || !layer.img) return;
    layer.color = this.value;
    if (!recolorRafId) {
      recolorRafId = requestAnimationFrame(() => {
        recolorRafId = 0;
        const alvo = camadaSelecionada();    // sempre a camada atual
        if (alvo) aplicarRecolor(alvo, App.WS);   // 640px bastam na tela
      });
    }
  });
  $('ctrl-frame-color').addEventListener('change', function () {
    if (recolorRafId) {                      // cor confirmada: cancela a
      cancelAnimationFrame(recolorRafId);    // versão de arrasto e aplica
      recolorRafId = 0;                      // em resolução total
    }
    const layer = camadaSelecionada();
    if (layer && layer.color) aplicarRecolor(layer);
  });

  renderCamadas();
});
})();
