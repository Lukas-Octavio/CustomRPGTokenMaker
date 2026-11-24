/* Bootstrap: roda o wiring empilhado pelos módulos (na ordem de carga
   dos scripts) e desenha o estado inicial. */
(() => {
'use strict';

App.inits.forEach(fn => fn());
App.redraw();
})();
