/* Uploads: botões de status do painel direito (vermelho/faltando,
   verde/carregada), seletor por clique, pop-up de drag-and-drop —
   personagem à esquerda, borda à direita — e a carga por kind:
   'token' e 'frame' alimentam os slots do painel de camadas,
   'generic' cria uma camada nova. */
(() => {
'use strict';

const { $, state } = App;

function setZoneStatus(zoneId, loaded) {
  const zone = $(zoneId);
  zone.classList.toggle('ok', loaded);
  zone.classList.toggle('missing', !loaded);
  zone.querySelector('.status-hint').textContent = loaded ? 'carregada' : 'faltando';
}
App.setZoneStatus = setZoneStatus;

/* carrega o arquivo numa camada existente: posição/escala voltam ao
   padrão (nova imagem, nova colocação), o cache de recolor da imagem
   anterior é descartado e a cor escolhida é reaplicada — trocar a
   borda mantém o recolor ativo */
function carregarNaCamada(layer, file) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    layer.img    = img;
    layer.x      = 0;
    layer.y      = 0;
    layer.scale  = 1;
    layer.hueImg = null;
    if (layer.color) App.buildFrameHue(layer);
    if (layer.kind === 'token') setZoneStatus('zone-token', true);
    if (layer.kind === 'frame') setZoneStatus('zone-frame', true);
    $('drop-hint').classList.add('hidden');     // workspace tem conteúdo
    App.selecionarCamada(state.layers.indexOf(layer));
  };
  img.src = url;
}

function carregarImagem(kind, file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (kind === 'generic') {
    const nome  = (file.name || '').replace(/\.[^.]+$/, '');
    const layer = App.novaCamada('generic', nome || 'Camada');
    state.layers.push(layer);
    carregarNaCamada(layer, file);
    return;
  }
  const layer = state.layers.find(l => l.kind === kind);
  if (layer) carregarNaCamada(layer, file);
}
App.carregarImagem = carregarImagem;

function setupUpload(zoneId, inputId, kind) {
  const zone  = $(zoneId);
  const input = $(inputId);
  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', e => {
    const f = e.target.files[0];
    if (f) carregarImagem(kind, f);
    e.target.value = '';     // permitir repetir o mesmo arquivo
  });
}

App.inits.push(() => {
  setupUpload('zone-token', 'tokenImage', 'token');
  setupUpload('zone-frame', 'frameImage', 'frame');

  // pop-up de drag-and-drop: aparece enquanto o usuário segura um
  // arquivo sobre a janela (contador evita flicker entre elementos)
  const dropOverlay = $('drop-overlay');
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

  [['drop-token', 'token'], ['drop-frame', 'frame']].forEach(([id, kind]) => {
    const z = $(id);
    z.addEventListener('dragover',  e => { e.preventDefault(); z.classList.add('dragover'); });
    z.addEventListener('dragleave', () => z.classList.remove('dragover'));
    z.addEventListener('drop', e => {
      e.preventDefault();
      z.classList.remove('dragover');
      carregarImagem(kind, e.dataTransfer.files[0]);
    });
  });
});
})();
