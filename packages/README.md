# Los paquetes

Lo que se puede usar afuera del sitio. El sitio no los importa.

- [sdk](sdk/README.es.md), `tinkazo`: sorteos desde un programa.
- [mcp](mcp/README.es.md), `tinkazo-mcp`: sorteos desde un asistente, en la computadora de quien lo usa.
- [check](check/README.es.md), `tinkazo-check`: el botón Comprobalo, para la página de cualquiera. Todavía no se publica.

## Un sorteo con veinte códigos, incluso si se corta la conexión

[El ejemplo TypeScript](sdk/examples/resume.ts) usa la entrada pública de `tinkazo` sin juego. Para probarlo acá sin cuentas ni conexión externa, desde la raíz con las dependencias instaladas:

```bash
pnpm exec vitest run packages/sdk/examples.test.mjs -t "retoma veinte"
```

La prueba reemplaza la red y conecta el ejemplo al SDK local. Fuera de la prueba, las funciones usan Testnet y el SDK crea una cuenta de prueba para firmar. No uses datos reales: el título es público y quien tenga el comprobante puede leer la lista. C01 a C20 son etiquetas ficticias, no secretos ni los códigos que arma `codes: true`.

1. Revisá `request`: dos ganadores y un suplente. Tras confirmar, llamá a `start()` **una vez** y guardá el objeto devuelto (el comprobante entero y la lista) antes de seguir.
2. Si se corta después de guardar, recuperá el objeto y llamá a `finish(saved)`. Retoma con el comprobante y la misma lista, sin volver a sellar. El comprobante dice además qué transacción selló la lista, y con eso el sorteo se puede comprobar aunque la red ya no lo guarde: con el número solo, no. Si no llegaste a obtener el comprobante, no vuelvas a empezar a ciegas: consultá la [guía del SDK](sdk/README.es.md).
3. Compará `verification` con `result`. Pasá el mismo `result.receipt` al [botón Comprobalo](check/README.es.md). La prueba coteja por separado el orden de los ganadores y el suplente con el lector del botón.
4. Si una billetera deja `recorded: false`, el resultado ya existe: usá `record()` sobre el sorteo retomado para registrarlo. Repetir la presentación no registra ni elige de nuevo.

Este recorrido no llama a una API HTTP de proyectos. El [servidor de ejemplo](sdk/examples/server.mjs) corre en tu propia aplicación.

## Armar y probar los paquetes

Los tres importan `src/protocol` y lo llevan adentro al armarse: no hay una segunda versión de las cuentas. `en-el-armado.ts` controla qué entra de `src/`.

Se eligen por su carpeta y no por su nombre: el proyecto entero también se llama `tinkazo`.

```bash
pnpm --filter "./packages/*" typecheck
pnpm --filter "./packages/*" build
pnpm exec vitest run packages       # contra una red de mentira, sin salir a internet
node packages/check-built.mjs       # lo armado, como lo recibe quien lo instala, y los ejemplos con sus tipos
node packages/distribution/test.mjs # lo mismo, empaquetado e instalado en otra carpeta, con npm y Chrome
```

`pruebas/red-de-mentira.ts` hace de Stellar y de drand, con su propio reloj. `firmas.json` trae firmas de drand de verdad.
