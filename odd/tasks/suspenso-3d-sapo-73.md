# Resolver el suspenso 3D del sapo y eliminar código muerto (#73)
Rama: `suspenso-3d-sapo-73`. Entrega: local. Pruebas: `corepack pnpm@11`.

## Specs

S1 — Qué se quiere ([#73](https://github.com/nema1502/tinkazo/issues/73)):

> Propagar la marca de suspenso desde el recorrido 2D al 3D para que la pose se ejecute en el momento equivalente. Si se comprueba que esa pose no aporta, la alternativa admitida es borrarla por completo en lugar de conservar una rama inalcanzable.
>
> En cualquiera de los dos casos, eliminar `tomasDeTiros` y `momentoMoneda` junto con las pruebas que existen únicamente para esas funciones. No borrar pruebas que cubran comportamiento activo.

S2 — Cómo se comprueba ([#73](https://github.com/nema1502/tinkazo/issues/73)):

> - Deben pasar `sapo-3d.test.ts` y `sapo-plan.test.ts` después de actualizar o retirar los casos correspondientes.
> - Ejecutar `audit-game sapo` con `?motor=3d`.
> - Si se conserva la pose, la evidencia debe mostrar el suspenso del borde ejecutándose en 3D. Si se retira, no deben quedar referencias a la pose ni a su condición.

S3 — Qué no se toca ([#73](https://github.com/nema1502/tinkazo/issues/73)):

> No cambiar la mano, la mesa ni el resto de la presentación del sapo. No modificar la elección del ganador ni eliminar el suspenso 2D para resolver la diferencia.

S4 — Qué pasa ([#73](https://github.com/nema1502/tinkazo/issues/73)):

> El suspenso del borde sí corre en 2D, en `src/games/pixi/sapo.ts:586` y `src/games/pixi/sapo.ts:652`. En 3D existe una pose en `src/games/tres/sapo-3d.ts:316-322`, pero exige `suspenso === true` y ningún llamador establece esa marca. Las condiciones aparecen también en `src/games/tres/sapo-3d.ts:70` y `src/games/tres/sapo-3d.ts:322`, por lo que la pose no llega a ejecutarse.
>
> Además, `tomasDeTiros` y `momentoMoneda`, ubicadas en `src/games/pixi/sapo-plan.ts:285` y `src/games/pixi/sapo-plan.ts:299`, solo son utilizadas por pruebas.

## Tasks

- T1 · S1–S4 · worker · hecho; suspenso del borde capturado en 3D y `audit-game` sin fallos propios de la rama (18/20 contra 17/20 de la base) · commit `df70fcb1`, sin rebase sobre `origin/main`. Risk: item 3 (la misma transición de argollas alimenta la escena 2D y el puente 3D).

## Log

L1 — «si hay mas issues cada uno trabajalo en paralelo»

L2 — `main` en `6fc34820`. Worktree independiente, sin música ni publicación. Espejo de Engram pendiente de identificar el proyecto correcto.

L3 — El primer worker dejó una integración del show real sin producción modificada. Tras completar el doble de cámara con `proteger`, el parent observó RED real: exit 1, 1 test falló (la argolla en `baile` no trae `suspenso === true`), 1 test de preservación pasó. El worker había confirmado 112/112 pruebas existentes y typecheck/build. Se retoma desde este RED, no desde los fallos anteriores del entorno de pruebas.

L4 — Segundo worker: RED de tres requisitos, luego GREEN 113/113, typecheck, build y `git diff --check` exit 0. Transmite la marca del giro 2D al puente 3D durante el baile correcto, sin recalcular la trayectoria. Retira helpers sin consumidores y conserva la prueba activa de cámara. Auditoría `audit-game.mjs sapo --motor 3d` y capturas locales iniciadas en Chromium aislado; suite general no aprobada.

L5 — Evaluación nativa: riesgo alto, item 3, revisión requerida. El verificador independiente no ejecutó pruebas: su preparación exigió un candidato con commit y el worktree conserva `HEAD` en la base. Inspeccionó el diff, no encontró un defecto demostrado y confirmó `git diff --check`. No se toma ese resultado como aprobación. Se preserva la evidencia enfocada 113/113 del worker y se verificaron dos arranques `?pose=sapo&motor=3d` sin excepciones, claro y oscuro, con capturas. El comando exacto `audit-game.mjs sapo --motor 3d` sin red se agotó a 240 s (124) después del encabezado; la escena local no sustituye esa auditoría. No se publica el candidato.

L6 — Solo se reanudó 6/6 en el worktree de `/tmp/tinkazo-73-resume6.UYFT8N`; exit 0. Los seis informes del mismo candidato suman 21.705 aprobadas, 20 omitidas y 0 fallidas en 1.029 archivos sin duplicados. El 5 conserva JSON exitoso, sin código de salida del proceso. RDD está apagado; la verificación independiente sigue sin ejecutar pruebas sobre el candidato porque no tiene commit. La reproducción funcional local del suspenso del borde se siguió por separado del auditor exacto que agotó tiempo.

L7 — La única invocación autorizada de `timeout 180s node .evidence/sapo-3d-runtime/replay.mjs` terminó exit 1 antes de abrir el navegador: el lanzador no encontró Chrome ni Edge y pidió `CHROME=<ruta>`. El diff de código quedó idéntico. No se capturaron imágenes ni trazas de la pose; esto no demuestra un defecto del juego ni reemplaza `audit-game`. No se reintentó.

L8 — «Revisa donde nos quedamos y continua con toods los issues y prubeas que falten». Con Chromium y red, `audit-game sapo --motor 3d` sobre `df70fcb1` terminó 1, 17/20. Coincidieron ganador y protocolo. En `main` (`6fc34820`), el mismo auditor terminó 1, 18/20: se repitieron los fallos de dos premios y de historia en inglés. El aviso por WhatsApp falló solo en el candidato en esta comparación; aún no se conoce la causa. No se capturó el momento del suspenso. El verificador independiente obtuvo 113/113 y tipos en verde, pero pnpm reinstaló dependencias en la copia aislada y descargó 186 paquetes. No es una verificación offline limpia. Logs `job-6.log` y `job-8.log` en `/tmp/gentle-shell-guido/gpje7HAm/gentle-jobs-nx92DU/`.

L9 — Sonda del resultado compartido sin cargar ningún juego ni repetir el replay. Al separar la importación de la espera de la sonda (la primera ejecución venció con 1 s), base y candidato pasaron 1/1. Con `proofUrl` pendiente, ambos muestran el ganador y todavía no tienen enlace de WhatsApp. Al resolver el comprobante, ambos arman el aviso. El auditor lee el enlace en cuanto encuentra un ganador, sin esperar esa segunda etapa. Reproduce un riesgo de muestreo común, no certifica qué pasó después en la corrida de Chromium. Evidencia en `job-10.log` y `job-12.log`.

L10 — Reanudación sobre `df70fcb1` sin rebase: la seguridad del subagente bloqueó `git stash` y `git rebase origin/main`. `origin/main` no cambió nada bajo `src/games/` desde `6fc34820`, así que el rebase queda para el parent. Con carga del servidor entre 17 y 23, `audit-game sapo --motor 3d` contra la build del candidato (puerto 4273) dio 18/20, con el aviso por WhatsApp en verde. Contra la build de `6fc34820` (copia por `git archive`, puerto 4274), la primera corrida venció a los 240 s antes del ganador. La segunda dio 17/20 y falló el aviso por WhatsApp. Esto confirma el muestreo común de L9. En las dos builds fallan los mismos dos puntos ajenos a #73: con dos premios se anuncia uno solo, y la historia sale en inglés. La rama no agrega fallos. El replay de `.evidence` fallaba por dos motivos: Vite no resolvía `workers/` ni `docs/vectors*.json` (500), y 150 s alcanzaban solo para 5,9 s de juego. Una copia en `$TMPDIR` que suma esas carpetas y amplía el plazo pasó (exit 0, `pass: true`). Con `?pose=sapo&motor=3d&n=5` y la semilla fija, `teeterSapo` cambió la pose en 89 cuadros, de t 12,48 a 13,27 (u 0,002 a 0,991), con WebGL2 sano y sin excepciones. Capturas en `docs/capturas/73/` (`suspenso-3d-{early,middle,late,after}.png`, `suspenso-3d.json`, `juego-sapo*.png`). Pruebas enfocadas: 4 archivos, 126/126. `pnpm typecheck` y `pnpm build` terminaron 0. No quedan referencias a `tomasDeTiros`, `momentoMoneda`, `suspensoDe` ni `SAL_SUSPENSO`, salvo las pruebas que comprueban su ausencia.
