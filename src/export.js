/* Exportação do token em PNG no tamanho escolhido. */
(() => {
'use strict';

const { state } = App;

function exportToken() {
  // borda recolorida com cache de arrasto (resolução de tela)? reconstrói cheia
  if (state.frameColor && state.frameHueImg &&
      state.frameHueImg.width < state.frameImg.naturalWidth) {
    App.buildFrameHue();
  }
  const out = state.exportSize;
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = out;
  App.renderToken(tmp.getContext('2d'), out);
  const link = document.createElement('a');
  link.download = `token_${out}x${out}.png`;
  link.href = tmp.toDataURL('image/png');
  link.click();
}

App.inits.push(() => {
  App.$('btn-export-sm').addEventListener('click', exportToken);
});
})();
