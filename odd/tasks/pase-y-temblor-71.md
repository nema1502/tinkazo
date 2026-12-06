# Issue #71: Corregir y activar el pase de tarjetas y el temblor del hero
Carril de la ronda de issues de GuidoSV7. Rama fix/issue-71-pase-y-temblor.
La especificación es el cuerpo del issue tal cual: `gh issue view 71 --repo nema1502/tinkazo --comments`.

## Specs
- S1 Todo lo que pide el cuerpo del issue #71 (y sus comentarios), literal, sin agregar requisitos.
- S2 "Los agentes corren solo pruebas enfocadas y revisión de tipos."

## Tasks
- T1 · S1–S2 · worker · hecho (pruebas enfocadas y tipos en verde) · commit pendiente

## Log
- L1 (usuario, literal): "Forma de trabajo, desde ahora y hasta terminar todos los issues. Te autorizo a hacer commit, push, pull request, unir y desplegar sin pedirme permiso cada vez. [...] Los agentes corren solo pruebas enfocadas y revisión de tipos. [...] hacelo con issues sin asignar a nadie, o asignadas a guido salazar"
- L2 (worker, T1): la dependencia de "espera otra rama" no frena: el cuerpo del issue dice que el pedido 125 ya está en main, y `ATENCION_PRENDIDA` está en origin/main (7f798914).
  - Pase (`src/ui/espera.ts`, solo `marcarPase`): la elegida (`aria-pressed="true"`) nunca recibe `pase-atras`, que es la clase que en styles.css la deja en opacidad 0,5. No hace falta tocar styles.css.
  - Temblor (`src/estilos-atencion.ts`): `TEMBLOR_VECES = 2` por página. Las interacciones no devuelven las sacudidas gastadas, y al gastarlas no queda temporizador ni escucha. Esto cubre también el recuadro final de la demo. Con `seVe`, el botón no tiembla ni gasta una vez si él o un ancestro está oculto (`hidden`, `display: none`, `visibility: hidden`), ni si otra capa lo tapa (`elementFromPoint`) o quedó fuera de la pantalla.
  - Interruptores: pase y temblor en `true`, destello y hoverVivo siguen en `false` (#70 no se toca).
  - RED: `pnpm exec vitest run src/estilos-atencion.test.ts src/ui/espera.test.ts` dio 8 fallidas y 111 pasadas. GREEN: 119/119. Vecinas: `pnpm exec vitest run src/ui/espera-*.test.ts src/main.test.ts src/pagina.test.ts src/boton-entrar-visible.test.ts src/portada-puertas.test.ts` dio 125/125. `pnpm typecheck` salió con código 0.
  - En "si nace el número con la ruleta andando" el pase se apaga a mano: esas pruebas cuentan los temporizadores de la ruleta, y el del pase (armado al abrir el panel) entraba en la base.
  - Captura: `docs/capturas/71/temblor-portada.mp4` (27,5 s, Chrome sin ventana a 1920×1080, `vite` local). Cuenta exactamente 2 temblores en 30 s. La ignora `.gitignore` (`docs/capturas/*`): para subirla hace falta `git add -f` o adjuntarla al pedido. `scripts/capturas-video.mjs` solo graba escenas de juegos (`?pose=`), así que la grabación se hizo con un guion ad hoc fuera del repo.
  - Del pase no quedó video: en `?demo=race` la ronda llega en segundos y el show tapa la espera antes del pase (6 s quieto). El video en proyector o pantalla grande es hardware real y no se hizo.
