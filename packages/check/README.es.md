# tinkazo-check

Un botón para cualquier página web. Junto a quien ganó, la gente toca **Comprobalo** y ve, ahí mismo, si el sorteo coincide con lo que guarda la red.

[In English](README.md)

```html
<script type="module" src="tinkazo-check.js"></script>
<tinkazo-check receipt="https://tinkazo.app/verificar.html#..."></tinkazo-check>
```

Mientras mira, cada uno de los cuatro renglones lo dice. Las tildes salen con el resultado, y solo en lo que el resultado confirma: la lista se guardó antes, el número es público, la cuenta da estos nombres, la red lo tiene.

También busca otro sorteo con la misma lista, que es como alguien podría repetir hasta que gane quien quiere. Si hay otro, si no pudo mirar, si lo que se guardó dice que no es el primer sorteo de ese grupo, o si la lista tiene códigos en vez de nombres, lo dice y nunca muestra las cuatro tildes. Los códigos son nuevos en cada sorteo, así que ahí nadie puede saber si la misma gente estuvo en otro.

## Ponerlo en tu página

Todavía no está publicado en ningún lado. Armalo desde este repositorio, con Node 24 y pnpm 11:

```bash
git clone https://github.com/nema1502/tinkazo.git
cd tinkazo
pnpm install
pnpm --filter "./packages/check" build
```

Copiá **los dos archivos** de `packages/check/dist` a la misma carpeta de tu sitio:

- `tinkazo-check.js` es el botón, menos de 5 KB comprimido. Es lo único que carga tu página.
- `tinkazo-check-more.js` hace la comprobación, menos de 180 KB comprimido. El botón lo busca justo a su lado, y recién cuando alguien toca.

**Armá y copiá los dos archivos de nuevo cuando Tinkazo cambia de contrato.** La lista de contratos viaja adentro ([deployments.json](../../src/stellar/deployments.json)). Una copia vieja no conoce un contrato nuevo: no confirma nada y pide abrir el comprobante en tinkazo.app. Y le sigue creyendo a uno que se reemplazó después de armarla.

Si tu sitio guarda los archivos por mucho tiempo, al copiarlos cambiá la dirección del primero: `tinkazo-check.js?v=2`. El segundo va solo, porque el botón pide justo el que se armó con él.

Hay una página para probar en [examples/index.html](examples/index.html), con un sorteo de verdad y el mismo con un nombre cambiado.

## El comprobante

**Poné el enlace entero**, con todo lo que viene después del `#`. El corto (`tinkazo.app/c/...`) no trae la lista, y el botón lo dice en vez de comprobar, también en la consola de tu página antes de que alguien toque. Abrí el enlace corto, esperá a que cargue la página y copiá su dirección.

El comprobante de un evento con varios sorteos todavía no se comprueba acá. El botón lo dice y ofrece abrirlo en tinkazo.app.

Para versiones posteriores a la v3 el botón avisa que el formato es más nuevo, no que sea un evento. Ofrece abrir el fragmento en tinkazo.app sin descargar la dirección recibida.

**Por defecto el enlace lleva todos los nombres de la lista, y queda escrito en tu página.** Quien mire el código de la página los puede leer a todos, no solo a quienes ganaron. Usalo donde esos nombres se puedan ver.

Con [códigos](../sdk/README.es.md#adentro-de-tu-app), el enlace deja a la vista todos los códigos, y el nombre y la sal de quienes ya abriste. Para no mostrar ningún nombre, poné el comprobante de antes del sorteo o uno preparado con `codes` y sin abrir. Nunca pongas ahí los papeles ni el archivo. El botón y `tinkazo:checked` dan el nombre de quienes salieron si el enlace lo trae y da su código. Si no, queda el código. El aviso no lleva la lista ni las sales.

Si el comprobante lo escribe otra persona, ponelo con `setAttribute("receipt", enlace)` y no pegando texto en tu HTML.

## Qué puede decir

| `status` | Qué quiere decir |
| --- | --- |
| `valid` | Coincide con lo que guarda la red. Mirá también `repeated` |
| `pending` | La lista está guardada y todavía falta el resultado |
| `not-sealed` | La cuenta da, pero nadie guardó la lista antes |
| `not-found` | La red no tiene este sorteo |
| `unreachable` | No pudo mirar. No dice nada del sorteo, y ofrece probar de nuevo |
| `invalid` | Algo no coincide, y dice qué. Si el único problema es `foreign-contract`, el botón dice que no lo pudo confirmar y que nadie se guíe por esos nombres |

Si el sorteo es de la red de prueba, lo dice. Después de cada comprobación el elemento manda `tinkazo:checked`, con el mismo resultado que da `Tinkazo.verify` en [`tinkazo`](../sdk/README.es.md) y un dato más, `repeated`:

```js
document.addEventListener("tinkazo:checked", (e) => console.log(e.detail.status, e.detail.repeated));
```

También lleva `round` (`number` y `url`), `hashHex` y `contract`, como los da `Tinkazo.verify`.

| `repeated` | Si hay otro sorteo con la misma lista |
| --- | --- |
| `no` | No hay otro en el contrato |
| `yes` | Hay otro. **No lo muestres como si estuviera todo bien** |
| `not-first` | No se encontró otro, y lo que se guardó con la lista dice que no es el primer sorteo de este grupo. **No lo muestres como si estuviera todo bien** |
| `not-in-latest` | No hay otro entre los 2000 más nuevos. Los de antes no se miraron, y `onlyLatest` es `true` |
| `not-looked` | No se pudo mirar, o `status` no es `valid`. Si lo que se guardó dice que no es el primer sorteo, el botón también lo dice |
| `coded` | La lista tiene códigos, y entre las que se miraron no hay otra con los mismos. **No quiere decir que esta gente estuvo en un solo sorteo** |
| `sample` | Es la lista de ejemplo del sitio, que la guarda cualquiera que lo prueba |

`onlyLatest` es `true` cuando hay más de 2000 sorteos y se miraron solo los más nuevos. Puede venir con `not-in-latest`, `coded` y `not-first`, y el botón también lo dice.

Si el enlace no se puede leer, o el segundo archivo no carga, no se comprobó nada y no hay aviso.

## Cómo se ve

Toma la letra, su tamaño y el color del texto de tu página, así que anda en las claras y en las oscuras. Para cambiarlos:

```css
tinkazo-check {
  --tinkazo-check-color: #191919;
  --tinkazo-check-accent: #6c4ce0; /* el borde de los botones y los dibujos */
  --tinkazo-check-background: #ffffff;
  --tinkazo-check-font: Georgia, serif;
}
```

- `lang="es"` o `lang="en"` elige el idioma. Sin eso usa el de la página, también si cambia después, e inglés si no es español.
- `no-footer` saca el renglón que dice Con Tinkazo.

No hay ninguna opción para cambiar el resultado ni sus palabras.

## Si tu página tiene una política de contenido

Anda con `script-src 'self'`, sin `unsafe-inline` y sin permiso para estilos. Tiene que poder preguntarle a la red:

```
connect-src https://mainnet.sorobanrpc.com https://rpc.lightsail.network https://horizon.stellar.org https://soroban-testnet.stellar.org https://rpc.ankr.com https://horizon-testnet.stellar.org https://api.drand.sh https://api2.drand.sh https://api3.drand.sh https://drand.cloudflare.com
```

Esas son todas las direcciones con las que habla, y solo después de un toque. No usa cookies, no cuenta nada y no nos avisa de nada. Como en cualquier pedido, esos servicios ven la dirección de quien pregunta. Los nombres no les llegan.

## Navegadores viejos

Safari antes de la versión 16.4 no puede abrir la mayoría de los comprobantes, y el botón dice que el navegador es de una versión vieja. Con una política estricta, ahí se ve sin estilos.

## Lo que no hace

- **No dice si la lista estaba bien.** Comprueba que la lista se guardó antes de que existiera el número y que los nombres salen de ese número. No que estaban todos, ni que el premio se entregó.
- **No encuentra todos los otros sorteos.** Encuentra otro con exactamente la misma lista, en el mismo contrato y mientras el contrato lo guarda. Con los nombres en otro orden es otra lista. La página del comprobante muestra más.
- **No responde por la página donde está.** Quien escribe una página puede dibujar un botón igual. Para estar seguro, abrí el enlace del comprobante en tinkazo.app.

MIT. Los dos archivos llevan arriba nuestra licencia y las del código ajeno que va adentro: la librería de Stellar (Apache 2.0) y noble (MIT), entre otras. Dejalas ahí al copiarlos.
