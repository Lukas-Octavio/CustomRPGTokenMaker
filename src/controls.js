/* Controles do painel esquerdo + reset: cor de fundo, valores
   clicáveis e tamanho de export. O slider de recorte e o grid de
   formatos seguem aqui (escrevem em state.cropRadius/state.clipShape)
   mesmo morando agora nos controles da camada — layers.js liga/desliga
   por camada, junto do recolorir, da opacidade e do tamanho da borda.
   Escreve em App.state e pede repaint via App.redraw. */
(() => {
'use strict';

const { $, state } = App;

/* valores clicáveis: clique abre um input para digitar, roda do mouse sobe/
   desce um passo. reaproveita o wiring do slider via evento 'input' */
function bindEditableValue(spanId, sliderId) {
  const span   = $(spanId);
  const slider = $(sliderId);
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
App.bindEditableValue = bindEditableValue;   // layers.js usa na opacidade

/* volta ao estado de fábrica: state, camadas, controles, botões de
   status e canvas. valores derivam de App.DEFAULTS — nada duplicado. */
function resetar() {
  Object.assign(state, App.DEFAULTS);
  state.layers   = App.camadasIniciais();
  state.selected = 0;

  const cropPct = Math.round(state.cropRadius * 100);
  const opPct   = Math.round(state.bgOpacity * 100);
  $('ctrl-crop-size').value = cropPct;
  $('val-crop-size').textContent = cropPct + '%';
  $('ctrl-frame-size').value = 100;          // borda volta ao tamanho do canvas
  $('val-frame-size').textContent = '100%';
  $('ctrl-bg-color').value = state.bgColor;
  $('preview-bg-color').style.background = state.bgColor;
  $('ctrl-bg-opacity').value = opPct;
  $('val-bg-opacity').textContent = opPct + '%';

  document.querySelectorAll('[data-clip]').forEach(b =>
    b.classList.toggle('active', b.dataset.clip === state.clipShape));
  document.querySelectorAll('[data-size]').forEach(b =>
    b.classList.toggle('active', parseInt(b.dataset.size) === state.exportSize));

  App.setZoneStatus('zone-token', false);
  App.setZoneStatus('zone-frame', false);
  $('drop-hint').classList.remove('hidden');

  // reconstrói a lista e sincroniza o recolorir; picker volta ao padrão
  $('ctrl-frame-color').value = App.COR_PADRAO;
  App.renderCamadas();
  App.limparPreviews();
  App.redraw();     // state vazio: só limpa workspace e overlay
}
App.resetar = resetar;

App.inits.push(() => {
  $('ctrl-crop-size').addEventListener('input', function() {
    state.cropRadius = parseInt(this.value) / 100;
    $('val-crop-size').textContent = this.value + '%';
    App.redraw();
  });

  document.querySelectorAll('[data-clip]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-clip]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.clipShape = btn.dataset.clip;
      App.redraw();
    });
  });

  $('ctrl-bg-color').addEventListener('input', function() {
    state.bgColor = this.value;
    $('preview-bg-color').style.background = this.value;
    App.redraw();
  });
  $('ctrl-bg-opacity').addEventListener('input', function() {
    state.bgOpacity = parseInt(this.value) / 100;
    $('val-bg-opacity').textContent = this.value + '%';
    App.redraw();
  });

  bindEditableValue('val-crop-size',  'ctrl-crop-size');
  bindEditableValue('val-bg-opacity', 'ctrl-bg-opacity');

  document.querySelectorAll('[data-size]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-size]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.exportSize = parseInt(btn.dataset.size);
    });
  });

  $('btn-reset').addEventListener('click', resetar);
});
})();
