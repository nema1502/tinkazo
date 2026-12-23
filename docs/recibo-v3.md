# El recibo de un evento con tandas

Es lo que hace falta para comprobar un evento del contrato v3 años después, sin preguntarle nada a Tinkazo. La especificación manda: qué tiene que llevar está en [protocolo-v3.md](protocolo-v3.md), §13.1, y cómo se comprueba, en §13.2. Acá está cómo se escribe, qué contesta quien lo comprueba y cuánto pesa.

El código está en `src/recibo-v3`. No usa la red ni ninguna pantalla: recibe el recibo y lo que se pudo mirar afuera, y devuelve un resultado. Lo usa la página que comprueba ([más abajo](#la-página-que-comprueba)). Desde el 22 de diciembre de 2026 hay un contrato v3 oficial en la red de prueba, y el recibo de una noche jugada en él da verde: está en `scripts/lib/noche-v3/recibo-de-una-noche.json`, y cómo se armó, en [deployments.md](deployments.md#la-noche-en-la-red-de-prueba).

## Cómo se escribe

Un objeto JSON. Va en la parte del enlace que está después del `#`, que no viaja a ningún servidor, comprimido como los comprobantes de la v2: se escribe con `encodeFragment` y se lee con `leerEnlace`. También puede ir en un archivo.

```json
{
  "v": 3,
  "net": "testnet",
  "contract": "CA6XX3CDLAF7TISSTQ3CKKEE3RIPI46XOH7UJIZFWCRC5RHVNR56Y3GB",
  "wasm": "3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c",
  "organizer": "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY",
  "key": "1111111111111111111111111111111111111111111111111111111111111111",
  "room": 100001,
  "list": ["Ana Quispe", "Beto Salas", "Nora Rojas", "Zoe Aguilar"],
  "open": {
    "hash": "a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
    "ledger": 6000010,
    "time": 1789568265
  },
  "batches": [
    {
      "signature": "b55e7cb2d5c613ee0b2e28d6750aabbb78c39dcc96bd9d38c2c2e12198df95571de8e8e402a0cc48871c7089a2b3af4b",
      "labels": ["1. Parlante"]
    },
    {
      "seal": {
        "hash": "b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2",
        "ledger": 6000020,
        "time": 1789568307,
        "time_ms": 1789568307640
      },
      "signature": "b6b6a585449b66eb12e875b64fcbab3799861a00e4dbf092d99e969a5eac57dd3f798acf61e705fe4f093db926626807",
      "labels": ["2. Taza"],
      "salt": "5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a"
    }
  ],
  "close": {
    "hash": "c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3c3",
    "ledger": 6000030,
    "time": 1789568349
  }
}
```

| Campo | Qué es | Si falta |
|---|---|---|
| `v` | 3. Un número más grande es de una versión más nueva, y se dice así | No es un recibo de estos |
| `net`, `contract`, `organizer`, `key` | La red, el contrato, la cuenta que organiza y la clave del evento | No se lee |
| `wasm` | El sha256 del código del contrato | Se compara igual con el oficial |
| `room` | El número de sala | No se muestra, salvo que lo diga la red |
| `list` | La lista final, en su orden | No se lee |
| `open`, `close` | Las transacciones de apertura y de cierre | Sin `open` no se lee. Sin `close`, ver abajo |
| `batches[].seal` | La transacción del sello de esa tanda | Solo puede faltar en la 1, si se selló al abrir |
| `batches[].signature` | La firma de drand de su ronda, comprimida: 48 bytes | Se usa la que trae el sello que sigue, si la trae. Si no, esa tanda queda sin resultado |
| `batches[].labels` | Las etiquetas de sus premios, con su número | La tanda queda en amarillo |
| `batches[].salt` | La sal de quienes llegaron en esa tanda, desde la 2 | Si llegó alguien, la huella de la lista no da |

Cada transacción lleva su `hash` siempre, y además lo que se tenga: `envelope` (el sobre firmado) y `result` (el valor devuelto y los avisos, en `InvokeHostFunctionSuccessPreImage`), los dos en XDR y base64, `ledger`, `time` en segundos y `time_ms` en milisegundos. Los bytes van en hexadecimal y en minúsculas. Un entero que no entra justo en un número de JSON va como texto decimal. Un campo de más no molesta. Uno mal escrito hace que no se lea nada, y se dice cuál es.

**Hay topes,** muy por encima de lo que trae un recibo bueno, para que un enlace armado con mala intención no trabe el celular de quien lo abre:

- **Lo que ocupa abierto:** 8.000.000 de bytes. Un texto corto puede ocupar cientos de megas al descomprimirse, así que `leerEnlace` cuenta mientras descomprime y corta al pasarse.
- **Todo junto:** 4.000.000 de letras entre la lista, las etiquetas, los sobres y los resultados.
- **Cada campo:** 100.000 líneas, 1.000 letras por línea o etiqueta, 400.000 por sobre y 100.000 por resultado.

Uno que se pasa no se lee. Si es por un campo, se dice cuál, y si es por los otros dos, `muy-grande`. En un navegador que no sabe descomprimir contesta `navegador-viejo`, y no que el recibo está mal.

La cantidad de personas de cada tanda sale de los argumentos del sello, y el contrato acepta cualquiera. Si pasa de las líneas de la lista es rojo (`lista-cantidad`), y la revisión para ahí: no elige a nadie entre millones que no existen. El orden de todos se calcula solo con la lista que se selló y la firma ya comprobada: con 100.000 líneas son un millón de cuentas, y tarda varios segundos.

**El secreto del evento no va nunca.** De él sale la sal de cada tanda, y con él se sabrían las de las tandas que todavía no se compartieron. Van solo las sales de las tandas que están en el recibo.

**Los bytes del resultado se guardan esa misma noche.** Los servidores de la red los tienen unos 7 días. Después queda solo su hash, y sin ellos no se prueba el número de sala ni una llamada que vino por dentro de otro contrato.

## Cuánto pesa y cuánto tarda

Medido el 22 de diciembre de 2026 con Node 24 en una máquina común de GitHub. Las transacciones pesan lo que las del ensayo en la red de prueba. Lo mide `src/recibo-v3/noche-grande.test.ts`.

| Evento | Con los sobres y los resultados | Sin ellos |
|---|---|---|
| 4 tandas y 47 personas | 7.069 letras | 1.732 letras |
| 20 tandas y 2.000 líneas | 33.793 letras | 17.135 letras |

El enlace corto y el archivo llevan todo. El enlace largo puede ir sin los sobres ni los resultados: van igual los hashes, las horas, las firmas, las etiquetas y las sales, y los sobres se leen del historial de la red por su hash.

Comprobar la noche de 20 tandas y 2.000 líneas tarda menos de 100 milisegundos, más las firmas: unos 620 milisegundos las 20. En un celular de gama media cada firma puede pasar de un segundo. Por eso la revisión las recibe ya miradas, y `revisarConFirmas` las pide de a una a quien las haga en otro hilo.

## Qué contesta

- **Rojo:** algo no coincide. Con uno solo de estos el recibo no vale.
- **Amarillo:** nada está mal, y falta algo por comprobar.
- **Verde:** las cuentas dan, con todo lo que hacía falta para hacerlas, también el código que corre el contrato. Lo que declaró quien organiza queda igual a la vista, en un renglón amarillo de su tanda.

**Un verde no lo prueba todo.** El resultado trae siempre, en `limites`, lo que §13.3 dice que un recibo no prueba: la hora de los bloques y los números públicos se suponen buenos, puede haber otro evento con la misma lista, las ausencias y los retiros son la palabra de quien organiza, y un nombre puede no ser de nadie. Si el evento no se abrió con la clave que no se puede volver a usar, tampoco prueba que fue la primera vez. Ahí va también lo que esta revisión no mira y la red sí puede contestar, que está al final de este documento: siempre los bloques, y otra apertura solo si la clave es común, porque con la única no puede haberla. No cambian el color, y quien muestra un verde las muestra al lado.

Cada tanda lleva además su color, que dice si quedó comprobado quién se llevó sus premios. Cuenta lo suyo y lo de las otras partes que lo decide:

- la apertura pesa en todas,
- la llamada que sigue pesa en la anterior, porque trae sus ausencias: el sello de la tanda 3 en la 2, y el cierre en la última. Sin el cierre, la última no es verde,
- lo que está mal o falta en el sello o en el número de una tanda pesa en las que siguen, porque quien ganó no vuelve a entrar,
- las etiquetas y las participaciones pesan solo en la suya.

Si lo que da rojo o falta es del evento entero (la lista, el código, la cantidad de tandas o lo que guarda la red), vale para todas. Y si la lista no es la que se selló, los premios salen con su línea y sin ningún nombre.

Cada rojo dice en qué paso de §13.2 cayó y de qué tanda es:

| Paso | Qué da rojo |
|---|---|
| 1 | `contrato-ajeno`, `codigo-ajeno`, `otro-numero` |
| 2 | `transaccion-fallida`, `sobre-distinto`, `bloque-distinto`, `hora-distinta`, `resultado-distinto`, `otra-llamada`, `tanda-salteada`, `sala-distinta` |
| 3 | `no-pasa` (con el error del contrato), `otro-evento`, `otra-apertura`, `fuera-de-orden` |
| 4 | `lista-no-canonica`, `lista-cantidad`, `lista-huella` |
| 5 | `firma` |
| 6 | `elegidos-distintos` |
| 7 | `programa` |
| 8 | `dos-premios`, `misma-persona` |
| 9 | `mas-tandas`, `menos-tandas`, `ya-cerro` |
| 10 | `estado-distinto`, `avisos-distintos` |

El paso 11 pasa de las líneas a los nombres y no puede fallar. Qué quiere decir cada uno, qué falta en un amarillo y qué renglones se muestran está en `src/recibo-v3/tipos.ts`.

**Si se comprueba contra algo anunciado,** quien llama lo pasa en `anunciado`: el número del evento entero, o la cuenta y la clave juntas. Si el recibo es de otro evento es rojo, `otro-numero` con `anunciado` en el detalle, aunque sus cuentas den. Sin ese dato la revisión dice que el recibo es bueno, y no que es el que se esperaba.

**Un sello no dice de qué apertura es.** Una clave común se puede volver a abrir cuando su evento venció, y el sello lleva el número del evento, que es el mismo en las dos. Lo distinguen su aviso, que trae la hora de su apertura, y el orden: un sello que entró antes que la apertura del recibo es de otra. Es `fuera-de-orden`.

**La hora de una apertura que nadie confirma la pudo correr quien armó el recibo.** Con una apertura que nunca entró y sellos de verdad pegados atrás, el estado, los avisos y el cierre del evento parecerían de otra apertura. No lo son si no pueden convivir con la del recibo, porque hay una sola viva a la vez: cada una vive como poco hasta un día después de su plazo y de la hora de su último número, y hasta ahí el número del evento no se puede volver a abrir. Correr la hora no alcanza para esconder el evento, tampoco con la tanda 1 adentro de la apertura: la firma de su número es de verdad, y a qué hora nació no se elige. De una de antes cuenta también que la red la haya visto viva después de la apertura del recibo. También si el aviso de un sello del recibo trae otra hora de apertura. Es `otra-apertura`, en la apertura. Lo que es de otra época de verdad se avisa y no contradice.

**Un recibo sin ninguna tanda** vale solo si el evento se abrió sin sellar ninguna. Si la apertura selló la primera y el recibo no la trae es `tanda-salteada`: nadie compararía su lista.

**Un recibo sin el cierre** nunca es verde: es amarillo (`sin-cierre`), porque puede haber cambios de la última tanda que no se ven o que todavía no se anotaron. Si la red tiene el evento abierto y con las mismas tandas lleva además el renglón `sigue-abierto`, para que se lea que la noche sigue y no que falta algo. Si la red cuenta más tandas es rojo (`mas-tandas`, con la cantidad): el que se compartió en la mitad de la noche dejó de ser el recibo del evento, y hace falta el último.

**Lo que cuenta la red se compara con lo que trae el recibo,** se haya podido rehacer hasta el final o no. Un cierre o un sello que no existe corta la revisión y deja amarillo, y no tapa lo demás: si la red cuenta más tandas es rojo igual, y si todas las tandas se rehicieron, la lista se comprueba entera. Un evento cerrado ya no suma tandas, así que si la red dice que cerró con menos de las que trae el recibo también es rojo (`menos-tandas`). Cuántas hubo lo dice el estado, el aviso del cierre o, cuando la red ya no guarda ninguno de los dos, la transacción que lo cerró. El cierre que trae el recibo no cuenta por sí solo, aunque se rehaga entero o el historial tenga una transacción con ese hash: vale la llamada que cerró esta apertura, y ninguna otra. Una transacción que no llama a ningún contrato, como un pago, puesta como apertura, sello o cierre es `otra-llamada`, traiga los bytes que traiga. Si no se llegó al último sello y la red dice cuántas líneas tenía, la lista tiene que ser de ese largo (`lista-cantidad`).

**Un nodo atrasado no contradice nada.** Puede contar menos tandas o ver el evento abierto cuando ya se cerró, y eso se le cree solo si su bloque es de después de la última transacción del recibo. Si el recibo no dice en qué bloque entró, y nadie de afuera lo dice, no se le cree. Contar de más no puede: si cuenta más tandas, o dice que se cerró, vale siempre.

**Dos premios de la misma persona en la última tanda** no son rojo. Se queda con el primero y el otro pasa al suplente. Si el evento está cerrado se lee `ya-tenia-otro`, y si sigue abierto, `falta-anotar`.

## La página que comprueba

`verificar.html` reconoce el recibo por `v: 3`, sin mirar ninguna bandera, y recién ahí baja `src/verify-v3.ts`. El comprobante de un sorteo de la v2 no baja nada de esto. En la página, un sorteo es una tanda.

**Qué le pregunta a la red** (`src/comprobar-v3/juntar.ts`): las transacciones del recibo al historial, y si no la tiene o tarda más de 3 segundos, a los nodos. El código del contrato, y si los nodos no lo tienen a mano, la transacción que lo creó. El evento guardado y sus avisos. A un contrato que no es oficial no le pregunta nada. Las transacciones o el código que no contestaron quedan sin mirar, y así nunca es verde. El evento guardado y sus avisos pueden contradecir al recibo o confirmarlo, pero no hacen falta para el verde: la red los borra con los días, y las transacciones alcanzan. Para contestar espera 30 segundos en total: si la red está trabada lo hace con lo que llegó. Buscar otros eventos con la misma lista de antes de la apertura va después, con su propia espera de hasta 25 segundos, y mientras tanto la página dice que falta mirar eso. Las transacciones usan hasta dos tercios de lo que queda, para que alcance para el cierre y las firmas, y los avisos no esperan al historial si el recibo dice en qué bloque se abrió.

**Qué completa.** Dos cosas que son públicas y se comprueban igual: el cierre, por su aviso o en la cuenta de quien organizó, y la firma de un número que ya salió. Un recibo que se compartió antes de cerrar da verde después del cierre, si trae todas las tandas. El cierre tiene que ser el de esa apertura: el mismo número se puede volver a abrir cuando el evento venció, y el cierre de la otra no se suma. Si el que aparece cerró una apertura que no puede convivir con la del recibo, tampoco se suma, y la revisión da rojo. Uno que entró por dentro de otro contrato sí se suma: falta leerlo, queda en amarillo (`por-dentro`) y el enlace no pasa por viejo. Si el cierre que trae el recibo no está en el historial, o es una transacción que no cerró este evento, busca también el de verdad, salvo que el estado o los avisos ya cuenten con cuántas tandas cerró. No cambia uno por otro: lo usa para contar cuántas tandas hubo. En la cuenta de quien organizó busca desde la última transacción que es de este evento, hasta 500 más adelante. Si la red no confirma ninguna, el bloque lo dice solo el recibo: busca desde ese y, si no aparece, en las últimas 500 que mandó esa cuenta. Más allá no mira, y tampoco ve un cierre que hizo otra cuenta: ahí el final sigue sin confirmar, el resultado es amarillo y el titular no cuenta los sorteos.

**Qué suma al color de la revisión.** Si la misma lista de la tanda 1 se selló en otro evento de la misma cuenta, o de otra cuenta antes de que la huella de este fuera pública, el titular es amarillo. Es pública desde su primer sello, o desde la apertura si ahí se anunció la lista. También si no se pudo mirar. Hasta que termina de mirarlo no dice que todo cuadra. Los avisos duran unos 7 días. En un evento más viejo ya no hay dónde buscar: el verde queda, porque las cuentas dan igual y volver a comprobar no lo arreglaría, y el mismo veredicto dice que no se sabe si la lista se usó en otro evento y, si la clave es común, si el número ya se había abierto. Si el evento es de estos días y el nodo que contestó no llega hasta su apertura, la falla es del nodo: es amarillo, como si no hubiera contestado.

**De quién es otro evento con la misma lista.** El aviso del sello dice qué cuenta selló, y puede ser un aparato. Quién organiza sale del evento guardado y, si la red ya lo borró, del aviso de su apertura, buscado desde lo más viejo que haya: un evento sellado después que este se pudo haber abierto antes. Se averigua de hasta 1.000 que la red todavía guarde y 20 que ya borró. Si son más, la página dice que son demasiados y no que falló la conexión, porque volver a mirar da lo mismo. Si de uno sellado después no se supo de quién es, la búsqueda queda sin terminar y el titular es amarillo: §13.2 pide avisar el de la misma cuenta y no contar el de otra, y sin saber cuál de los dos es no se puede decir que no hay otro. Uno sellado antes se muestra igual, sin decir de qué cuenta es.

**Cuándo no busca.** Con la lista de ejemplo del sitio, que la sella cualquiera que lo prueba, lo dice, no la busca y no hace esperar el veredicto. Es la de ejemplo si la lista entera lo es: si en otro sorteo entró alguien más, la busca como a cualquiera. Sin ningún sorteo no hay lista, y la pregunta no aparece. Si no se pudo leer el sello de la tanda 1 no se sabe qué lista buscar: es algo que no se pudo mirar, y nunca «no aparece en ningún otro».

**Qué comprobaciones llevan el visto bueno.** La lista y quién ganó, solo si alguien de afuera confirma los sellos. Quién ganó, además, si confirma el cierre que trae el recibo, porque ahí van las ausencias de la última tanda. Un evento inventado se rehace entero, y no hay con qué compararlo: por eso el titular tampoco cuenta sus sorteos y sus premios.

**Qué tarjeta va en rojo.** Con un problema del evento entero, todas. La de una tanda que no se llegó a rehacer, si lo que cortó la noche fue ella o una de antes. La que solo no se pudo leer sigue diciendo que falta algo.

**Cuándo nombra a quien ganó.** Con un rojo, nunca. En amarillo, solo si alguien de afuera del recibo confirma el sello de esa tanda, los de antes y la llamada que le sigue: si no, un enlace inventado abierto sin conexión mostraría a quien eligió quien lo armó.

**Cuándo dice que la lista se cerró.** La hora, los pasos y en qué sorteos entró alguien salen solo si alguien de afuera confirma ese sello, los de antes y la apertura. La lista se titula «La lista que se cerró» si además se rehicieron todas las tandas. Si no, «La lista del enlace», y las cantidades del resumen son las de lo que se rehízo.

**Cuándo dice que quedó viejo.** Si lo único rojo es que hubo más tandas o que ya se cerró, el rótulo es «Enlace viejo» y no «Algo no cuadra»: lo que trae cuadra, y hace falta el último. El color es rojo igual. Con la cara nueva, un rojo del paso 9 pone también en rojo la marca del resultado, y la misma lista en otro evento deja en duda la de la lista.

**Qué no lista como faltante.** Lo que ya cuenta el titular, y el final de una noche que la red dice que sigue abierta: todavía no pasó.

**Qué contesta al buscarse.** «No se llevó un premio» sale solo con el evento cerrado y todas las tandas rehechas. Antes dice que por ahora no, porque un premio puede pasar por una ausencia y puede haber otra tanda. Si quedó una tanda sin comprobar y la persona no está en las otras, dice que no se sabe. En una tanda para sacar el orden de todos, dice el puesto.

**Qué se manda.** El enlace corto. Si se llegó con el largo, el corto se pide cuando alguien va a tocar Mandar y no por abrir la página, porque el servicio tiene un tope por día. En una compu se lo espera hasta 0,8 segundos, y si no sale va el largo. Si todavía no se ve a nadie que haya ganado, el mensaje invita a seguir el evento y no promete quién ganó.

**Las dos búsquedas** (`src/comprobar-v3/otros.ts`) salen de los avisos: por el número de sala, que da cuántos sorteos, premios y líneas hubo y nunca un nombre, y por la huella de la lista.

`node scripts/check-verificacion.mjs` abre en Chrome el recibo de la noche de prueba y el mismo con una cosa cambiada por vez. Esa noche se jugó con una lista que ya tenían otras: a los casos que tienen que dar verde no les llega lo de antes de su apertura. Las noches nuevas llevan cada una su lista.

## Qué no mira

Lo que sale de la red lo trae quien llama, y lo que no trajo queda dicho en el resultado: nunca se da por bueno. La página busca otra apertura del mismo número en los avisos que la red todavía guarda, unos 7 días. Si hay un hueco raro entre las horas de los bloques de al lado no lo mira todavía nadie. Las dos van dichas en `limites`: `falta-mirar-los-bloques` siempre, y `falta-buscar-otra-apertura` si el evento se abrió con una clave común.
