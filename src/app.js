/* RPG Token Maker — núcleo compartilhado.

   Cria o namespace App, o estado único do app e o par de canvas do
   workspace. Cada módulo (render, interactions, uploads, controls,
   export) é um IIFE que lê/escreve App.state e empurra seu wiring na
   fila App.inits; main.js roda a fila e dá o primeiro redraw.

   Ordem de carga (index.html): app → render → interactions → uploads
   → controls → export → main. Scripts clássicos de propósito: o app
   abre por file:// sem servidor, e ES modules são bloqueados por CORS
   nesse cenário. */
'use strict';

window.App = {
  WS: 640,              // lado do canvas do workspace (px)
  inits: [],            // wiring dos módulos, rodado por main.js em ordem
  $: id => document.getElementById(id),
};

/* Valores iniciais — única fonte de verdade: o state nasce daqui e o
   reset (controls.js) volta pra cá. */
App.DEFAULTS = {
  tokenImg:    null,    // HTMLImageElement
  frameImg:    null,    // HTMLImageElement
  frameColor:  null,    // null = cores originais do PNG
  frameHueImg: null,    // cache do canvas recolorido (sombreado preservado)
  clipShape:   'circle',
  exportSize:  256,

  imgX: 0, imgY: 0, imgScale: 1.0,

  cropRadius:  0.42,    // fração do meio-raio do workspace
  frameRadius: 1.0,

  bgColor:   '#232327',
  bgOpacity: 1,
};

App.state = Object.assign({}, App.DEFAULTS);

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
