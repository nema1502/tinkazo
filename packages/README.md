# Los paquetes

Lo que se puede usar afuera del sitio. El sitio no los importa.

- [sdk](sdk/README.es.md), `tinkazo`: sorteos desde un programa.
- [mcp](mcp/README.es.md), `tinkazo-mcp`: sorteos desde un asistente, en la computadora de quien lo usa.
- [check](check/README.es.md), `tinkazo-check`: el botón Comprobalo, para la página de cualquiera. Todavía no se publica.

Los tres importan `src/protocol` y lo llevan adentro al armarse: no hay una segunda versión de las cuentas. `en-el-armado.ts` controla qué entra de `src/`.

Se eligen por su carpeta y no por su nombre: el proyecto entero también se llama `tinkazo`.

```bash
pnpm --filter "./packages/*" typecheck
pnpm --filter "./packages/*" build
pnpm exec vitest run packages       # contra una red de mentira, sin salir a internet
node packages/check-built.mjs       # lo armado, como lo recibe quien lo instala, y el ejemplo para una app
```

`pruebas/red-de-mentira.ts` hace de Stellar y de drand, con su propio reloj. `firmas.json` trae firmas de drand de verdad.
