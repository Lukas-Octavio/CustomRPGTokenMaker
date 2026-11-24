/* Uploads: botões de status do painel (vermelho/faltando,
   verde/carregada), seletor de arquivo por clique e pop-up de
   drag-and-drop — personagem à esquerda, borda à direita. */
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

const uploadLoaders = {};   // chave do state -> load(file)

function setupUpload(zoneId, inputId, key, onLoad) {
  const zone  = $(zoneId);
  const input = $(inputId);
  zone.addEventListener('click', () => input.click());
  input.addEventListener('change', e => { const f = e.target.files[0]; if (f) load(f); });
  function load(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      state[key] = img;
      setZoneStatus(zoneId, true);
      if (onLoad) onLoad(img);
      App.redraw();
    };
    img.src = url;
  }
  uploadLoaders[key] = load;
}

function carregarImagem(key, file) {
  if (file && file.type.startsWith('image/') && uploadLoaders[key]) uploadLoaders[key](file);
}
App.carregarImagem = carregarImagem;

App.inits.push(() => {
  setupUpload('zone-token', 'tokenImage', 'tokenImg', () => {
    $('drop-hint').classList.add('hidden');
    state.imgX = 0; state.imgY = 0; state.imgScale = 1.0;
  });

  setupUpload('zone-frame', 'frameImage', 'frameImg', () => App.buildFrameHue());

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

  [['drop-token', 'tokenImg'], ['drop-frame', 'frameImg']].forEach(([id, key]) => {
    const z = $(id);
    z.addEventListener('dragover',  e => { e.preventDefault(); z.classList.add('dragover'); });
    z.addEventListener('dragleave', () => z.classList.remove('dragover'));
    z.addEventListener('drop', e => {
      e.preventDefault();
      z.classList.remove('dragover');
      carregarImagem(key, e.dataTransfer.files[0]);
    });
  });
});
})();
