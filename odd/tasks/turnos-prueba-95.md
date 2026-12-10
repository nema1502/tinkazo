# Issue #95: Recorrer el orden de turnos de punta a punta (parte de Prueba, 32 y 33)
Carril de la ronda de issues de GuidoSV7. Rama chore/issue-95-turnos-prueba.
La especificación es el cuerpo del issue tal cual: `gh issue view 95 --repo nema1502/tinkazo --comments`.

## Specs
- S1 Todo lo que pide el cuerpo del issue #95 (y sus comentarios), literal, sin agregar requisitos.
- S2 "Los agentes corren solo pruebas enfocadas y revisión de tipos."

## Tasks
- T1 · S1–S2 · worker · hecho en Prueba (32 sella y verifica, 33 apagado con la nota) · commit pendiente

## Log
- L1 (usuario, literal): "Forma de trabajo, desde ahora y hasta terminar todos los issues. Te autorizo a hacer commit, push, pull request, unir y desplegar sin pedirme permiso cada vez. [...] Los agentes corren solo pruebas enfocadas y revisión de tipos. [...] hacelo con issues sin asignar a nadie, o asignadas a guido salazar"
- L2 (worker, 6-dic): el auditor no tenía cómo correr 32 y 33. Se agregaron los casos F (tantas personas como `maxWinners` de testnet, hoy 32: sella, sortea y verifica) y G (una más: botón apagado, nota, barra y resumen del tope, no sella), que solo corren con `--casos F,G`. Lo que no usa navegador está en `scripts/lib/modos/tope.mjs` con su prueba `tope.test.mjs`. La revisión de palabras deja afuera las opciones del selector de modo (`.modo-op`) y la nota de los juegos que el orden apaga (`[data-sin-turnos]`, «Este juego es para premios.»): las dos hablan de premios a propósito.
- L3 (worker): `node scripts/audit-modos.mjs --base http://localhost:4795 --out docs/capturas/95 --casos G --temas light,dark` APROBADO 32/32. `--casos F --temas light,dark` APROBADO 72/72: cuatro órdenes de 32 sellados en la red de pruebas, y cada verificar.html dice «This draw checks out and it's on Stellar», con el orden como orden y los 32 en el mismo orden. Capturas en `docs/capturas/95/` (f-*, g-*; celular y escritorio, claro y oscuro; nombres «Participante NN»). Esa carpeta la ignora Git (`.gitignore`: `docs/capturas/*`).
- L4 (worker): `--casos A` en Prueba (celular y escritorio, oscuro) da RECHAZADO 73/75. Ya fallaba en main sin este cambio: a 320 px la lista de turnos parte palabras («Fernanda», «Rodríguez», «Mendoza») y «Avisarle» sale de la fila. Es CSS del sitio, fuera de esta tarea. Antes del filtro de palabras fallaba además por «Sortear premios» y «Este juego es para premios.».
- L5 (worker): `pnpm typecheck` en verde, `pnpm build` en verde (con `heavy`), `vitest run scripts/lib/modos/ scripts/lib/modos-comprobaciones.test.mjs` 14/14.
