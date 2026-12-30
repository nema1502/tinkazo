# Día de la comunidad: un sorteo gratis en Testnet

[In English](README.md)

Para una página o un servicio que sortea con **códigos** y tiene que retomar el
mismo sorteo después de un corte, aunque solo se hayan guardado los papeles.
Para sortear con nombres mirá [web.html](../web.html). Si ya tenés el
comprobante y tu lista, [resume.ts](../resume.ts). Para una app con billetera,
[your-app.ts](../your-app.ts).

Veinte personas inventadas, dos puestos y una suplencia. La página recomienda la
carrera de llamas antes de conectar. Muestra códigos comprobados, no el juego.
El comprobante abre la página que lo comprueba, y muestra los id de las tres
personas que salieron. Nunca le pases los papeles privados al botón ni los
pongas en una dirección.

## HTML solo

Con los dos paquetes armados desde la misma revisión, copiá estos archivos en
una carpeta vacía, afuera del repositorio:

- `index.html` y `campaign.js`, de acá
- `offline.js` y `tinkazo.browser.js`, de `packages/sdk/dist`
- `tinkazo-check.js` y `tinkazo-check-more.js`, de `packages/check/dist`

Servila por HTTPS o en localhost. Tocá **Empezar o retomar**: tarda cerca de un
minuto. Después recargá y tocá de nuevo. Tiene que abrir el mismo
comprobante. La página se prepara al abrirla y no al tocar, y si no puede lo
dice ahí mismo. El botón baja lo que comprueba recién cuando hace falta. En esta
demostración, de una sola pestaña, lo que se guarda en el navegador es de una
sola campaña. Usá un origen propio y datos inventados. Si borrás lo guardado, el
sorteo ya no se puede retomar.

## TypeScript con tu propia pantalla

Usá el paquete armado acá como `tinkazo` en un proyecto de módulos ES. Copiá
`app.ts` y `campaign.js`, prendé `allowJs` y mostrá `game`. Llamá a `prepare()`
al abrir tu pantalla y a `await run(store)` para sortear. Dejá las dos listas del resultado separadas y
en su orden. Es otra demostración, salvo que le des el mismo estado guardado.

En un servicio, corré la campaña en el servidor desde el principio. Dale un
lugar privado y duradero donde guardar, con uno solo que escriba por campaña.
Cada guardado tiene que quedar escrito antes de contestar. Al leer, devolvé
undefined **solo** si la campaña es nueva, y lanzá un error si no se pudo leer.
Guardá todos los campos que llegan. Otro proceso puede volver a llamar a run con
la página cerrada. Si no se llegó a guardar el comprobante, run busca el sello
por su transacción y por sus papeles, y nunca vuelve a sellar en ese mismo
llamado.

Al guardar llega undefined cuando no se selló nada y ya no puede entrar: en el
momento si nunca se mandó, y tres minutos después si no se sabía. También cuando
la red de prueba se borró, y el error dice `erased: true`. La próxima vez empieza
de nuevo. Si el error dice `lost: true`, pasó más de un cuarto de hora y no se
sabe si esa lista se selló. El registro queda, con sus papeles, y run no empieza
otro sorteo hasta que lo apartes: antes averiguá qué pasó. Con cualquier otro
error el registro también queda: volvé a llamar a run en vez de borrar lo
guardado. No
tomes como registro del servidor lo que mande un navegador.

## Comprobarlo acá

Desde la raíz del repositorio, corré
`pnpm exec vitest run packages/sdk/examples/community/community.test.mjs`.
La prueba usa la red simulada del proyecto y no necesita ninguna API HTTP.
Nada de esto se publica: los paquetes todavía no están en npm.
