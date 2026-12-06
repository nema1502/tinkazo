# Issue #264: Para quién, con un dibujo en cada tarjeta
Carril de la ronda de issues de GuidoSV7. Rama feature/issue-264-para-quien-dibujos.
La especificación es el cuerpo del issue tal cual: `gh issue view 264 --repo nema1502/tinkazo --comments`.

## Specs
- S1 Todo lo que pide el cuerpo del issue #264 (y sus comentarios), literal, sin agregar requisitos.
- S2 "Los agentes corren solo pruebas enfocadas y revisión de tipos."

## Tasks
- T1 · S1–S2 · worker · hecho, verificado · commit pendiente (lo hace el agente principal)

## Log
- L1 (usuario, literal): "Forma de trabajo, desde ahora y hasta terminar todos los issues. Te autorizo a hacer commit, push, pull request, unir y desplegar sin pedirme permiso cada vez. [...] Los agentes corren solo pruebas enfocadas y revisión de tipos. [...] hacelo con issues sin asignar a nadie, o asignadas a guido salazar"
- L2 (worker, T1): cuatro dibujos SVG en línea en `#para-quien .cards3`, uno por tarjeta dentro de `span.ico[aria-hidden="true"]` (proyector con tres personas, pizarrón con caballete, mesa con laptop y taza, stand con toldo). Trazo igual al de los íconos de los modos de Sortear: viewBox 0 0 24 24, fill none, stroke currentColor, stroke-width 2, uniones redondeadas. El color del trazo es `var(--on-accent)` (regla nueva `.cards3 .ico svg`, 28 px) sobre los acentos de siempre por variable; ningún color fijo. Sin dados, cartas, fichas ni boletos. Textos de las tarjetas, puertas, pasos y tarjeta de campaña sin tocar.
- L3 (worker, T1, evidencia): prueba nueva `src/portada-para-quien.test.ts`. ROJO antes del cambio: 3 fallidas, 1 pasa (la de textos). VERDE: `pnpm exec vitest run src/portada-para-quien.test.ts src/portada-puertas.test.ts` 2 archivos, 48/48. `pnpm typecheck` sin errores. `heavy -- pnpm exec vite build` exit 0. Capturas de la sección en español con `$CHROME` contra `vite preview --port 4291`: `docs/capturas/264/para-quien-{1440x900,1366x768,390x844,320x640}-{claro,oscuro}.png`, sin scroll de costado en las 8. `node scripts/audit-ui.mjs --base http://localhost:4291` (no se puede limitar a la portada): 949/961; las 12 fallas son las ya conocidas en main (4 de textos en inglés por el idioma del navegador y 8 de contraste en el texto de reserva del `<video>`), ninguna de scroll ni en `#para-quien`.
