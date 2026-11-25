/* RPG Token Maker — núcleo compartilhado.

   Cria o namespace App, o estado único do app e o par de canvas do
   workspace. Cada módulo (render, interactions, uploads, layers,
   controls, export) é um IIFE que lê/escreve App.state e empurra seu
   wiring na fila App.inits; main.js roda a fila e dá o primeiro redraw.

   Ordem de carga (index.html): app → render → interactions → uploads
   → layers → controls → export → main. Scripts clássicos de propósito:
   o app abre por file:// sem servidor, e ES modules são bloqueados por
   CORS nesse cenário. */
'use strict';

window.App = {
  WS: 640,              // lado do canvas do workspace (px)
  inits: [],            // wiring dos módulos, rodado por main.js em ordem
  $: id => document.getElementById(id),
};

/* Valores iniciais escalares — única fonte de verdade: o state nasce
   daqui e o reset (controls.js) volta pra cá. */
App.DEFAULTS = {
  clipShape:  'circle',
  exportSize: 256,
  cropRadius: 0.42,     // fração do meio-raio do workspace
  bgColor:   '#232327',
  bgOpacity: 1,
};

/* Camadas: cada imagem do token é uma camada com posição, escala,
   recolor e opacidade próprios. kind 'token' = personagem (clipado
   pelo recorte, com o fundo atrás), 'frame' = borda (centrada, só
   escala — como no app original), 'generic' = camadas novas criadas no
   painel. A ordem do array é a ordem de desenho: token no fundo, borda
   por cima, camadas novas por cima de tudo. */
let layerSeq = 0;
App.novaCamada = (kind, name) => ({
  id:     ++layerSeq,
  kind,                   // 'token' | 'frame' | 'generic'
  name,                   // rótulo no painel
  img:    null,           // HTMLImageElement
  x: 0, y: 0,             // deslocamento do centro (px do workspace)
  scale:  1,              // multiplicador sobre o ajuste inicial
  opacity: 1,             // alfa da imagem (0–1); o fundo tem o dele
  color:  null,           // hex de recolorir; null = cores originais
  hueImg: null,           // cache do canvas recolorido (sombreado preservado)
});

App.camadasIniciais = () => [
  App.novaCamada('token', 'Personagem'),
  App.novaCamada('frame', 'Borda'),
];

App.state = Object.assign(
  { layers: App.camadasIniciais(), selected: 0 },
  App.DEFAULTS,
);

/* Canvas do workspace: o principal (token renderizado) e o de
   interação por cima (contornos, handle). Mesma resolução WS×WS. */
const mainCanva    = App.$('main-canva');
const overlayCanva = App.$('overlay-canva');
mainCanva.width    = mainCanva.height    = App.WS;
overlayCanva.width = overlayCanva.height = App.WS;
App.canvas = {
  main: mainCanva,
  overlay: overlayCanva,
  ctx:  mainCanva.getContext('2d'),
  octx: overlayCanva.getContext('2d'),
};
