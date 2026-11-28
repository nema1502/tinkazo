# Agregar vistas previas en movimiento para elegir cada juego (#116)
Rama: `vistas-previas-juegos-116`. Entrega: local. Pruebas: `corepack pnpm@11`.

## Specs

S1 — Qué se quiere ([#116](https://github.com/nema1502/tinkazo/issues/116)):

> Incorporar una vista previa corta para cada juego, mediante un video liviano o el propio juego en tamaño reducido. La incorporación no debe frenar la carga de la página ni tapar la acción principal en el celular.

S2 — Cómo se comprueba ([#116](https://github.com/nema1502/tinkazo/issues/116)):

> 1. Ejecutar `node scripts/audit-ui.mjs`.
> 2. Ejecutar `pnpm check:paginas`.
> 3. Adjuntar capturas en celular y escritorio, cubriendo los dos temas.
> 4. Comprobar en las capturas del celular que la acción principal sigue visible y disponible.
> 5. Comparar la carga de la página antes y después del cambio.

S3 — Alcance residual, comentario de dirección del 25/11:

> Lo que falta:
> 1. Registrar la vista previa de cada juego del selector.
> 2. Medir con capturas y con el peso de la página que no tapa nada ni la hace más lenta (scripts/audit-ui.mjs y pnpm check:paginas).
>
> Queda en zona frente, para diciembre.

## Tasks

- T1 · S1–S3 · worker · hecho para el alcance: rebasada sobre `7f798914`; auditoría general con las mismas 12 fallas que `origin/main` (ninguna propia), `check:paginas` aprobado y capturas en `docs/capturas/116/` · candidata local, sin publicar. Risk: item 3 (ciclo del registro y montaje compartido de las vistas).

## Log

L1 — «si hay mas issues cada uno trabajalo en paralelo»

L2 — `main` en `6fc34820`. Worktree independiente, sin música ni publicación. Espejo de Engram pendiente de identificar el proyecto correcto.

L3 — Worker registró diez previas con escenas Canvas diferidas y silenciosas. RED inicial 5 fallos; GREEN 63/63; preservación 187/187. Typecheck y builds base/resultado en verde. Paquete inicial: +36 bytes brutos/+20 gzip en los 77 recursos estáticos medidos, excluidas imágenes/fuentes; escenas diferidas 7.333 bytes/3.334 gzip. La suite global venció a 600 s y regeneró tres archivos de marca ajenos al issue; no se restauraron. El auditor de navegador del host no encontró Chrome. Relanzadas la suite en una copia privada y la auditoría en contenedor sin red.

L4 — La persona autorizó respaldar y restaurar únicamente `public/marca/coleccion/frases.txt`, `public/marca/tinkazo-kit-marca.zip` y `public/marca/tinkazo-logos.zip` en este worktree. Copia comparada byte a byte en `/tmp/tinkazo-116-marca.sHL7vv`; `git diff --exit-code` para esos tres archivos terminó 0 tras la restauración.

L5 — El chequeo de páginas en Chromium aislado pasó con exit 0. `audit-ui.mjs` agotó el límite de 360 s (124); el recorrido general incluye sellado en red de Prueba, no disponible en el contenedor sin red. La suite aislada agotó 480 s (124) antes de informar totales; se lanzó contraste dirigido de los fallos comunes en `main`. No se declara auditoría general de interfaz ni suite global aprobadas.

L6 — Chromium aislado: el selector real se abre desde la espera del proyector. Se observaron diez vistas vivas por cada una de cuatro configuraciones (escritorio/celular y claro/oscuro), con Listo y Sorprendeme utilizables. Carga medida en ese recorrido: +714 bytes locales antes de abrir el selector y el mismo número de solicitudes; el módulo de escenas no se pidió hasta abrirlo. Las mediciones de tiempo de una sola pasada no son concluyentes. El fallback estático pasó con movimiento reducido y bloqueo del archivo de escenas. Se está revalidando la pausa en una pantalla que realmente hace scroll y el teclado con contraste de base. Evidencia: `/tmp/tinkazo-116-selector.zQTkjw`.

L7 — Ajustada la sonda para medir intersección real en un panel que hace scroll: pasaron pausa, reanudación, caducidad, reapertura, toque en el canvas y Escape. Teclado pasó en la base y el candidato. Diez pares de aperturas alternadas, con caché desactivada y sin red externa: misma cantidad de solicitudes, +36 bytes en la portada, sin descargar las escenas. Mediana candidata −96 ms en `load` y −82 ms en DOMContentLoaded; con dispersión amplia (−559 ms a +377 ms en `load`), no es una afirmación de mejora en producción. La parte offline de `audit-ui` quedó en ejecución; no equivale al recorrido completo que sella en testnet.

L8 — Verificación reanudada solo para #116 en worktrees paralelos bajo `/tmp/tinkazo-116-parallel.SWVGet`. Los seis informes de Vitest suman 21.732 aprobadas, 20 omitidas y 0 fallidas en 1.029 archivos sin duplicados. Se ejecutó solo 6/6 (exit 0; evidencia en `shard-6-git-isolated-out`); se conservaron 1–5 en `/tmp/tinkazo-suite-116.q1WqPf`. El 5 tiene JSON exitoso, pero no código de salida registrado. Revisión de capturas en `/tmp/tinkazo-116-selector.zQTkjw`: Listo y Sorprendeme visibles en celular claro y oscuro; `load-pairs.json` confirma +36 bytes y el mismo número de solicitudes en 9/10 pares, con cuatro solicitudes menos en el restante y sin descargar escenas en ninguno. El último PNG del auditor muestra el panel Freighter en celular horizontal oscuro; no permite determinar el paso exacto del timeout. No se repitió la auditoría completa.

L9 — Diagnóstico autorizado y ejecutado una sola vez (`celular-h`, oscuro, `--sin-juegos`, red aislada y perfil nuevo). Exit 1 en 111,6 s; 48/54 verificaciones. El modal de cuenta seguía abierto tras 90,24 s; el auditor omitió las etapas posteriores al login y cerró normalmente, sin operaciones pendientes. Cuatro comprobaciones de texto recibieron inglés y una de contraste falló. No se reprodujo el timeout histórico ni se determinó su causa. Evidencia: `/tmp/tinkazo-116-parallel.SWVGet/audit-ui/.evidence/audit-ui-116/diagnostic-summary.json` y `stderr.log:1393–1398`.

L10 — «Revisa donde nos quedamos y continua con toods los issues y prubeas que falten». La auditoría completa con Chromium y red de testnet terminó con exit 1 después de 7 min 29 s. Quedaron 142 capturas, pero el log de stdout se cortó antes del resumen. Se observan cuatro controles iniciales que recibieron inglés y siete alertas de contraste en la ventana de ingreso. En el fragmento disponible pasan los controles visibles de las diez miniaturas y del interruptor 3D. Sin total final no se da la auditoría por aprobada. Evidencia en `/tmp/gentle-shell-guido/gpje7HAm/tmp.OlEhv77NXS/` y `job-7.log`.

L11 — Sonda focalizada de Chromium, exit 0, base y candidato: sin fijar idioma el documento abre en inglés; `?lang=es` abre en español. En ambos, el auditor mide contraste 1:1 sobre el texto de respaldo de `<video>`, aunque su rango de texto tiene cero rectángulos y no se dibuja. El resultado identifica falsos positivos compartidos en esas comprobaciones, no cambia los criterios de auditoría ni sustituye su resumen completo. Evidencia: `job-11.log` y `/tmp/gentle-shell-guido/gpje7HAm/tmp.dxYRbNRbMc/comparison.json`.

L12 — Auditoría completa con stdout/stderr a archivos y `--json`: exit 1, 949/961 en 405 s, stderr vacío. Las 12 fallas fueron las cuatro comparaciones iniciales de cadenas en inglés y ocho alertas de contraste sobre el texto de respaldo del video. No hubo fallos de miniaturas ni del selector 3D en el resumen. No se modificaron el auditor ni sus umbrales. Capturas y salida completa en `/tmp/gentle-shell-guido/gpje7HAm/tmp.OXGpBedeYX/`, `job-13.log`.

L13 — Candidato local `5c9b02ea`. Verificación independiente: `git diff --check` exit 0, 63/63 pruebas enfocadas, tipos en verde y tres sondas de ciclo de vida aprobadas; el primer arnés de sondas salió 1 antes de probar por un error de API de TypeScript y se corrigió. Sin instalaciones, reejecución de navegador ni cambios de código. S1 y S3 conformes para el alcance; S2 conserva el rechazo de la auditoría general. No se abrió PR.

L14 — Rama rebasada por el agente principal sobre `origin/main` `7f798914` (candidato `1704e177`, sin conflictos); `pnpm install --frozen-lockfile` por las dependencias nuevas de `main`. Enfocadas: `espera-panel` y `vistas-previas-escenas` 63/63; vecinas `src/ui/espera*`, `recomendar`, `games-teaser` 270/270 en 11 archivos; `pnpm typecheck` exit 0. Builds de `origin/main` (copia por `git archive`) y del candidato servidos lado a lado: `check:paginas` del candidato aprobado (exit 0). `audit-ui.mjs --json` con Chrome del host y testnet, uno tras otro: base exit 1 y candidato exit 1, ambos 949/961, stderr vacío y la lista de fallas idéntica (`diff` sin diferencias): cuatro textos iniciales en inglés en escritorio oscuro y ocho de contraste sobre «Tu navegador no reproduce» (respaldo del `<video>` de `index.html`, que la rama no toca). Son de `main`, no de esta rama; no se corrigen acá. En el candidato pasan las miniaturas (10 de 10, cargadas, del tema, legibles), el congelado, el interruptor 3D y sin excepciones. Peso de la portada: mismos 75 recursos iniciales, +36 bytes brutos y +26 gzip; el trozo diferido de la espera +663/+299 y las escenas 5.351/2.435 solo al abrir el selector. Capturas con `scripts/capturar-vistas.mjs` desde la espera de `?demo=race&lead=600&n=12&nw=1`, escritorio 1440×900 y celular 390×844, claro y oscuro, con su par `-antes` de `main`: `docs/capturas/116/`. En celular, Sorprendeme y Listo quedan a la vista, también con la lista recorrida hasta el final. La franja sobre la imagen de las tarjetas de la fila de «Carrera de llamas» (nombre en dos renglones) aparece igual en `main`. Pendiente fuera de esta rama: la lista de fallas compartidas de `audit-ui` en `main`.
