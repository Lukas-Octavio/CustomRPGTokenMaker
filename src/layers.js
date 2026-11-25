/* Painel de camadas: área com fundo próprio, slots fixos (Personagem/
   Borda) tracejados e compactos no topo, separados por um divisor das
   camadas livres; lista scrollável com miniatura, nome, selo "fixa" e
   seleção; botão de nova camada; remoção de imagem; recolorir e
   opacidade da camada selecionada. O tamanho do recorte mora aqui:
   a linha aparece quando a camada do personagem está selecionada, e a
   borda ganha seu slider de dimensão (limitado ao tamanho do canvas),
   ambos junto do recolorir e da opacidade. A zona do recorte (grid de
   formatos) também mora aqui, ligada à camada do personagem; lista e
   controles compartilham a mesma caixa e o cabeçalho dos controles
   nomeia a camada selecionada. A ordem da lista é a ordem de desenho —
   Personagem no topo é o fundo do token, a Borda vem por cima e
   camadas novas por cima de tudo. Clicar numa camada a seleciona:
   arrasto/zoom no canvas e o recolorir agem sobre ela. */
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

/* slider de opacidade reflete a camada selecionada; sem imagem o
   controle desliga (linha esmaecida) — o mesmo padrão do recolorir */
function sincronizarOpacidade() {
  const layer = camadaSelecionada();
  const op    = layer && layer.img ? layer.opacity : 1;
  const pct   = Math.round(op * 100);
  $('ctrl-layer-opacity').value = pct;
  $('val-layer-opacity').textContent = pct + '%';
  $('row-layer-opacity').classList.toggle('off', !(layer && layer.img));
}

/* slider de dimensão da borda: % do canvas ocupado pela maior dimensão
   dela — o ajuste inicial da borda é exatamente o canvas inteiro, então
   100% = tamanho do canvas (o limite do app original). A roda pode
   passar de 100%; o slider para no máximo */
function sincronizarTamanhoBorda(layer) {
  const pct = Math.max(20, Math.min(100, Math.round(layer.scale * 100)));
  $('ctrl-frame-size').value = pct;
  $('val-frame-size').textContent = pct + '%';
}

/* controles que só existem na camada certa: a zona e o tamanho do
   recorte acompanham a camada do personagem e o tamanho da borda a
   camada da borda — clicar na camada certa faz o slider e o grid de
   formas aparecerem junto do recolorir e da opacidade; sem imagem a
   linha/grid só desliga (esmaece). O cabeçalho do bloco nomeia a
   camada selecionada, ecoando a linha acesa da lista */
function sincronizarControlesCamada() {
  const layer = camadaSelecionada();
  const token = layer && layer.kind === 'token';
  const frame = layer && layer.kind === 'frame';
  $('row-crop-size').classList.toggle('hidden', !token);
  $('row-crop-size').classList.toggle('off', !(token && layer.img));
  $('row-crop-shape').classList.toggle('hidden', !token);
  $('row-crop-shape').classList.toggle('off', !(token && layer.img));
  $('row-frame-size').classList.toggle('hidden', !frame);
  $('row-frame-size').classList.toggle('off', !(frame && layer.img));
  const nome = $('sel-layer-name');
  nome.textContent = layer ? layer.name : '—';
  nome.title = layer ? layer.name : '';
  if (token) {                            // o handle do canvas pode ter
    const pct = Math.round(state.cropRadius * 100);   // mexido no recorte
    $('ctrl-crop-size').value = pct;
    $('val-crop-size').textContent = pct + '%';
  }
  if (frame) sincronizarTamanhoBorda(layer);
}

/* a roda do canvas muda a escala da camada selecionada: o painel
   acompanha — o "%" da linha e, na borda, o slider de tamanho */
function sincronizarEscala() {
  const layer = camadaSelecionada();
  if (!layer || !layer.img) return;
  const sub = document.querySelector(
    '.layer-item[data-idx="' + state.selected + '"] .layer-sub');
  if (sub) sub.textContent = Math.round(layer.scale * 100) + '%';
  if (layer.kind === 'frame') sincronizarTamanhoBorda(layer);
}
App.sincronizarEscala = sincronizarEscala;   // interactions.js usa na roda

/* reconstrói a lista (poucas camadas: re-render total é simples e
   sempre consistente). Slots fixos ganham classe própria, selo e o
   divisor que os separa das camadas livres */
function renderCamadas() {
  const lista = $('layers-list');
  lista.innerHTML = '';
  let divisorFeito = false;
  state.layers.forEach((layer, i) => {
    if (!divisorFeito && layer.kind === 'generic') {
      const div = document.createElement('div');
      div.className = 'layers-divider';
      lista.appendChild(div);
      divisorFeito = true;
    }

    const row = document.createElement('div');
    row.className = 'layer-item'
      + (layer.kind === 'generic' ? '' : ' layer-slot')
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

    row.append(thumb, nome);

    if (layer.kind !== 'generic') {
      const tag = document.createElement('span');
      tag.className = 'layer-tag';
      tag.textContent = 'fixa';
      tag.title = layer.kind === 'token'
        ? 'Camada fixa: a imagem vive dentro do recorte'
        : 'Camada fixa: centrada no token, redimensiona com a roda';
      row.appendChild(tag);
    }

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'layer-del';
    del.title = 'Remover imagem';
    del.textContent = '×';
    del.disabled = !layer.img;
    row.append(sub, del);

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
  if (!divisorFeito) {                       // só slots: divisor fecha o grupo
    const div = document.createElement('div');
    div.className = 'layers-divider';
    lista.appendChild(div);
  }
  sincronizarRecolor();
  sincronizarOpacidade();
  sincronizarControlesCamada();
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
    layer.img     = null;
    layer.hueImg  = null;
    layer.color   = null;
    layer.x = 0; layer.y = 0; layer.scale = 1; layer.opacity = 1;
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

  // opacidade da camada selecionada: slider atualiza ao vivo — só um
  // globalAlpha por drawImage, sem cache a reconstruir
  $('ctrl-layer-opacity').addEventListener('input', function () {
    $('val-layer-opacity').textContent = this.value + '%';
    const layer = camadaSelecionada();
    if (!layer || !layer.img) return;
    layer.opacity = parseInt(this.value) / 100;
    App.redraw();
  });

  // dimensão da borda (camada da borda selecionada): % do canvas que a
  // maior dimensão dela ocupa; 100% = borda do tamanho do canvas
  $('ctrl-frame-size').addEventListener('input', function () {
    $('val-frame-size').textContent = this.value + '%';
    const layer = camadaSelecionada();
    if (!layer || layer.kind !== 'frame' || !layer.img) return;
    layer.scale = parseInt(this.value) / 100;
    sincronizarEscala();     // o "%" da linha acompanha o novo tamanho
    App.redraw();
  });

  // valores clicáveis/digitáveis, como os demais control-value do painel
  App.bindEditableValue('val-layer-opacity', 'ctrl-layer-opacity');
  App.bindEditableValue('val-frame-size',    'ctrl-frame-size');

  renderCamadas();
});
})();
