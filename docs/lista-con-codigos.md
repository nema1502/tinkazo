# La lista con códigos

Este documento es normativo. Cualquier programa que siga estos pasos obtiene los mismos códigos, la misma lista y la misma huella. Si algo de acá y el código difieren, el código tiene un error.

El comprobante de un sorteo lleva la lista entera: quien recibe el enlace puede leer todos los nombres. Con una lista de códigos, cada persona entra con un código en vez de su nombre, y el comprobante abre solo a quienes salieron.

Ningún contrato cambia. Para el contrato la lista siempre fueron renglones de texto, y un código es un renglón. El sello, el número público, la selección y la verificación son los de [protocolo.md](protocolo.md), sin una letra distinta.

**Vale para los sorteos de esa versión, la 2.** Un evento con tandas ([protocolo-v3.md](protocolo-v3.md)) con códigos todavía no está definido: ahí la lista solo crece y quien llega va al final, así que no puede seguir el orden de §3, y quien vuelve entra con un "2" al lado, que ya no es un código.

El módulo es `src/protocol/codigos.ts`.

## 1. El código

```
sal     = 16 bytes al azar, una por persona y por sorteo
código  = Crockford32( SHA-256( UTF-8("tinkazo-codigo/1") ‖ 0x0A ‖ UTF-8(nombre) ‖ 0x0A ‖ sal )[0..20] )
```

**El nombre.** Se rechaza si trae un salto de línea (`U+000A` o `U+000D`) en cualquier lugar, o la mitad suelta de un par sustituto. Después se pasa a la forma NFC de Unicode y se recorta: se sacan de las dos puntas los caracteres `U+0009` a `U+000D`, `U+0020`, `U+00A0`, `U+1680`, `U+2000` a `U+200A`, `U+2028`, `U+2029`, `U+202F`, `U+205F`, `U+3000` y `U+FEFF`. No puede quedar vacío. Nada más cambia: "Ana  Paz" con dos espacios en el medio, "ana paz" y "Ana Paz" son tres nombres y dan tres códigos. Una coma, un emoji o un nombre que termina en "(2/3)" valen, porque el nombre ya no es el renglón.

**La versión de Unicode.** La forma NFC sale de las tablas de Unicode 16 o de una posterior. Con una anterior, unas pocas letras de alfabetos que se sumaron después no se juntan, y el mismo nombre da otro código. Las versiones nuevas no cambian lo que ya estaba. Con un carácter que se sumó después de la 16, dos programas con tablas distintas pueden no coincidir. El módulo usa las tablas del navegador o del programa donde corre.

**La sal.** Sale del azar del sistema (`crypto.getRandomValues`), nunca de una cuenta que se pueda repetir ni de un dato de la persona. No se usa la misma para dos personas ni para dos sorteos. En la cuenta entran sus 16 bytes. Escrita, son 32 hexadecimales en minúsculas. Puede ser cualquier valor. El módulo descarta y vuelve a pedir la que una planilla leería como un número (§6).

**Las letras.** Los 20 primeros bytes de la huella son 160 bits. Se leen del primero al último, de a cinco, con el más pesado adelante, y cada grupo es una letra de `0123456789ABCDEFGHJKMNPQRSTVWXYZ`. Son 32 letras justas, siempre en mayúsculas. No están la I, la L, la O ni la U.

Un ejemplo: "Ana Quispe" con la sal `732d6fcd4bd70cad16db9033c9faccc7` da `HCZY62S4ZJ028KHVCMQNBVEF12VHX20Q`.

### Por qué 160 bits

Quien organiza arma los códigos, así que es quien podría hacer trampa con ellos: buscar antes de sellar dos nombres que den el mismo código, y elegir después del sorteo cuál muestra. Encontrar un par así cuesta la raíz de la cantidad de códigos posibles. Con un código de 80 bits son unas 2^40 cuentas, que hoy se hacen con equipos comunes. Con 160 bits son 2^80, que no están al alcance de nadie.

Por eso el código se compara siempre entero. En pantalla se muestran las primeras ocho letras para que se pueda leer, y con esas ocho no se afirma nada: son 40 bits, y dos que empiecen igual se encuentran enseguida.

Los 128 bits de la sal cuidan lo otro. Sin sal, o con una que se adivina, cualquiera prueba nombres hasta que uno da el código.

## 2. Los renglones

El renglón de una persona es su código. Si tiene más de una chance, lleva un renglón por cada una, `código (k/m)`, con las reglas de [protocolo-v3.md](protocolo-v3.md), §8.5: `m` es cuántas tiene, de 2 a 10, y `k` va de 1 a `m`. Están todas. Con una sola chance va el código sin nada.

Al leer, `código (1/1)` es un código con una chance mal escrita, no un nombre: se puede abrir, y lleva el aviso `odd-chances` (§5). Con cualquier otro final, como `(3/2)` o `(1/11)`, el renglón entero es un nombre a la vista.

La lista son esos renglones en el orden de §3, y su huella es la de siempre:

```
list_hash = SHA-256( UTF-8( r_0 ‖ "\n" ‖ r_1 ‖ "\n" ‖ … ‖ r_{n−1} ) )
```

**Los repetidos se miran antes.** Con códigos, alguien anotado dos veces tiene el doble de chances y nadie lo ve. Quien arma la lista compara los nombres antes de hacer los códigos. Si hay dos iguales, tiene que decir que son dos personas: el módulo se frena hasta que lo diga (`sameName: "two-people"`).

No se comparan como están escritos. "María Peña", "maria  peña" y "MARÍA PEÑA." son el mismo. De cada nombre, ya pasado por §1, se compara esto:

1. Se sacan los selectores de variación, `U+FE00` a `U+FE0F` y `U+E0100` a `U+E01EF`, y se vuelve a pasar a NFC y a recortar como en §1. No se ven: ❤️ lleva uno detrás y ❤ no.
2. Se pasa a la forma NFKD y se sacan los caracteres `U+0300` a `U+036F`, que son las tildes, y las marcas que encierran a otra letra (`Me` de Unicode).
3. Se pasa a minúsculas y después a mayúsculas, con el cambio completo de Unicode y sin las reglas de ningún idioma: "ß", su mayúscula "ẞ" y "SS" terminan iguales.
4. Si no queda ninguna letra ni ningún número (`L` y `Nd`), como en un nombre de puros emojis, se compara lo que dejó el paso 1.
5. Si no, quedan las letras, las marcas y los números (`L`, `M` y `Nd`). Lo demás se saca. Donde lo que se sacó, uno o varios caracteres seguidos, separaba dos números queda un solo espacio: "Mesa 1-12" y "Mesa 1 - 12" son el mismo, y "Mesa 11-2" y "Mesa 112" son otros dos.

Esto solo sirve para avisar. Al código entra el nombre como se escribió. Otro programa puede avisar de más parecidos, y nunca de menos. A quien está dos veces con nombres distintos, como "Ana Quispe" y "Ana Q.", no lo encuentra nadie.

**Corregir la lista.** Antes de sellar, quien sigue en la lista conserva su sal y su código, así lo que ya recibió sigue valiendo. Hay que pedirlo (`correcting: true`): sin eso, el módulo no acepta una persona que ya trae su sal.

**Lo que se rechaza.** Una lista con algo de esto no se arma. Se mira en este orden. Todo lo que va de `bad-chances` a `bad-salt` se mira persona por persona, de la primera a la última:

| Motivo | Qué pasa |
|---|---|
| `too-few` | Hay menos de dos personas. Se cuentan personas y no renglones: una sola con tres chances no alcanza |
| `bad-chances` | Las chances no son un entero de 1 a 10. Si no se dicen, es una |
| `salt-given` | Trae su sal y no se pidió corregir la lista |
| `line-break`, `broken-text`, `empty-name` | El nombre no vale (§1) |
| `bad-salt` | La sal no son 32 hexadecimales en minúsculas |
| `same-name` | Dos nombres iguales, comparados como arriba, y no se dijo que son dos personas |
| `same-salt` | Dos personas con la misma sal, aunque se llamen distinto |

**En otro sorteo, todas las sales son nuevas.** Con la sal de antes el código es el mismo, y la de quien ya salió está publicada: cualquiera vería que esa persona está en la lista nueva, aunque no salga. De la lista guardada de un sorteo anterior se usan solo los nombres y las chances.

## 3. El orden, uno solo

El orden de la lista entra en la huella, y la misma gente en otro orden da otra huella. Todo programa que arma una lista usa este:

1. **Primero la persona**, por los bytes UTF-8 de su código, de menor a mayor.
2. **Después `k`**, como número, de menor a mayor.

No es el orden de los bytes del renglón entero, que pone "(10/10)" antes que "(2/10)".

Con una lista de nombres vale lo mismo, con los bytes UTF-8 del nombre en lugar del código, tal como se sella y sin el "(k/m)". No es el orden de texto de JavaScript, que compara mitades de UTF-16: con un emoji y una letra de ancho completo da al revés. Si un mismo nombre aparece sin número y con número, va primero sin número. Con el mismo `k`, primero el `m` menor.

La especificación del sorteo acepta cualquier orden, y el sitio sella la lista en el orden en que se pegó. Esto no cambia: una lista en otro orden se verifica igual. El orden único es de lo que arma un programa.

**Lo que este orden no hace.** Hace que la misma gente dé la misma lista. No frena a quien fabrica un sorteo con un número que ya conoce: con códigos le alcanza con cambiar las sales hasta que salga quien quiere, y son tantos intentos como renglones, unas decenas en una lista de decenas de personas. Lo que lo frena es la prueba de que el sello entró en la red antes de que el número existiera, y eso solo lo dice la red.

## 4. El comprobante

El comprobante de siempre (`src/protocol/proof.ts`) lleva los códigos sin cambiar de versión:

- `names` son los renglones de §2.
- `opened` es un campo nuevo y opcional: los renglones que salieron, abiertos.

```json
{
  "v": 2,
  "names": ["7F0V…", "HCZY62S4ZJ028KHVCMQNBVEF12VHX20Q", "…"],
  "opened": [{ "line": "HCZY62S4ZJ028KHVCMQNBVEF12VHX20Q", "name": "Ana Quispe", "salt": "732d6fcd4bd70cad16db9033c9faccc7" }]
}
```

Va una entrada por cada renglón que salió, con `line` escrito como en la lista. Quien salió con dos de sus chances tiene dos entradas, con el mismo nombre y la misma sal.

**La sal de quien no salió no va nunca,** ni en el comprobante ni en otro lugar público. Con la sal y una lista de nombres se prueba uno por uno hasta dar con la persona. Antes del sorteo no se abre a nadie.

**Un lector que no conoce el campo lo ignora.** El de la versión 2 deja pasar lo que no conoce, y lo sellado es la lista de códigos: un comprobante con códigos da verde en un lector anterior a este documento, que muestra códigos donde irían los nombres.

**El enlace pesa más.** Un código es azar y no se comprime. Medido con el comprobante de un sorteo de tres que salen: con 40 personas son 1.728 letras y con nombres 519, con 300 son 9.335 y 1.840, y con 5.000 son 144.167 y 21.551. Para mandarlo conviene el enlace corto, que llega hasta unos 9.000 renglones (256 KiB). Con más no se arma, y el comprobante va en un archivo, con el enlace largo entero.

## 5. Cómo se comprueba

El sorteo se revisa como siempre ([protocolo.md](protocolo.md), §7), con los renglones tal como vienen. Los nombres se revisan aparte, sin red. Por cada entrada de `opened`: el renglón está en `names`, y el nombre y la sal dan el código de ese renglón, comparado entero.

`openedInReceipt(proof, drawn)` recibe el comprobante y, aparte, las posiciones que salieron. Son lugares de `names` contados desde 0, y se calculan como dice [protocolo.md](protocolo.md), §5: el comprobante no las trae. **Sin ellas no se sabe quién salió, y `did-not-come-out` y `still-closed` no se miran.** Que no estén no quiere decir que todo cierre.

Devuelve cada renglón con su nombre y su estado. El nombre de quien se abrió es el que queda después de §1, en NFC y recortado, y no como venía en `opened`:

| Estado | Qué quiere decir |
|---|---|
| `open` | El nombre da ese código. Vale para todos los renglones de esa persona |
| `closed` | Es un código y nadie lo abrió |
| `wrong` | Lo abrieron con algo que no da ese código. No se muestra ningún nombre. Vale para todos los renglones de esa persona, aunque otra entrada la abra bien |
| `name` | No es un código: es el nombre a la vista, como en una lista de siempre |

Lo que no cierra vuelve con su motivo. En rojo (`problems`):

| Motivo | Qué pasó |
|---|---|
| `name-does-not-match` | El nombre con esa sal da otro código. Cambió el nombre o cambió la sal: no se puede saber cuál |
| `not-in-list` | Abre un renglón que no es un código de la lista: no está, o es un nombre a la vista. No cambia el estado de ningún renglón |
| `bad-salt`, `empty-name`, `line-break`, `broken-text` | La sal o el nombre no están escritos como dice §1 |
| `malformed`, `too-many` | El campo no es un arreglo, o a una entrada le falta `line`, `name` o `salt`, o alguno no es texto. O abre más renglones que los que hay |

Que `opened` no esté no es un problema. Hay uno como mucho por cada entrada, en el orden de `opened`: `at` es su lugar ahí, desde 0, y `line` es el renglón que trae. Primero se mira la forma, después si el renglón está, y después el nombre y la sal en el orden de §2. Con `malformed`, `line` va en `null`. Si lo que no vale es el campo entero, hay uno solo, con `at` y `line` en `null`, y no se mira ninguna entrada.

En amarillo (`notices`), solo si la lista tiene algún código:

| Motivo | Qué pasó | Qué renglón lleva y cuántos son |
|---|---|---|
| `did-not-come-out` | Abre a alguien que no salió con ningún renglón | El renglón abierto, con su "(k/m)". Uno por cada entrada así, en el orden de `opened`, también si está en rojo por el nombre o la sal |
| `still-closed` | Un renglón salió y no se abrió | El renglón que salió, con su "(k/m)". Uno por cada uno, en el orden en que salieron |
| `same-name` | Dos personas abiertas llevan el mismo nombre, comparado como en §2. Son dos que se llaman igual, o una que está dos veces | El código, sin "(k/m)". Se cuentan las personas en `open`, en el orden en que `opened` las abre: con el mismo nombre, la primera no lleva aviso y cada una de las otras lleva uno. Con tres iguales son dos avisos |
| `out-of-order` | La lista no sigue el orden de §3 | `null`. Uno solo |
| `odd-chances` | Los renglones de una persona no son los de §2: uno solo sin número, o de `(1/m)` a `(m/m)` una vez cada uno. Falta uno, se repite, no dicen la misma `m`, van unos con número y otro sin, o va como `(1/1)` | El código, sin "(k/m)". Uno por persona, en el orden de la lista |
| `name-in-sight` | Un nombre suelto entre los códigos | El renglón entero. Uno por renglón, en el orden de la lista |

Van en el orden de esta tabla.

Un rojo de acá no dice que el sorteo esté mal. Dice que ese nombre no es, o no se sabe si es, el de quien salió.

La página de verificación todavía no muestra los nombres abiertos: da su veredicto de siempre, con los códigos donde irían los nombres. En un celular, un código entero no entra en el ancho de la lista y se sale del borde.

**Reconoce que son códigos por su forma** (`src/forma-de-codigo.ts`), con uno que haya entre los renglones, y avisa que no se puede saber si la misma gente estuvo en otro sorteo (§7). No dice que ningún sello repite la lista. Si no pudo buscar otros sellos lo dice también, y si leyó solo los más nuevos dice cuántos: los mismos códigos los puede sellar otra vez quien los guardó. Marca los de la misma cantidad de renglones, sin bajar el verde, y sí lo baja si se selló otra vez con los mismos códigos. Se busca a cada persona por su código, entero o por sus primeras 8 letras: a quien escribe su nombre le dice que ahí no se puede, y no que no aparece. El botón de `packages/check` hace lo mismo y no pone las cuatro tildes. Como la forma es lo único que se ve, `packages/sdk` no sella sin códigos un identificador escrito como uno.

Comprobado en la red de prueba el 25 de diciembre de 2026, con 40 personas y tres que salen: el sorteo 1910 da verde en esa página, sin haberla cambiado, y del enlace salen los tres nombres abiertos y ninguno de los otros 37. La misma gente se selló tres veces con la misma cuenta (1910, 1911 y 1912). Por la huella cada sello se encuentra solo a sí mismo, y por la cuenta aparecen los otros dos. Esa red se borra cada tanto, y con ella estos sorteos.

## 6. El archivo de quien organiza

Quien organiza guarda un archivo `.csv` con cuatro columnas: nombre, código, sal y chances. Es el único lugar donde están juntos. **Ese archivo no se publica, no se manda a un grupo y no va en el comprobante.** Con él se abre a quienes salieron y se le dice a cada persona cuál es su código. Si se pierde, el sorteo sigue siendo válido, y solo quien guardó su sal puede mostrar cuál es su código.

Lo escribe `organizerFile` y lo lee `readOrganizerFile`: UTF-8 con la marca del principio, todas las celdas entre comillas y saltos de línea de Windows. **La primera fila son los títulos:** `nombre`, `código`, `sal` y `chances`, o `name`, `code`, `salt` y `chances`. Si lo que se selló de cada persona es un id y no un nombre, `packages/sdk` titula `id` la primera columna, y así al leerlo sabe devolverlo como id. En español separa con punto y coma y en inglés con comas, como la planilla de cada idioma. Dos cuidados:

- Una planilla cambia lo que lee. Ejecuta lo que empieza como una fórmula, y toma por número, fecha o verdadero y falso lo que se le parece: "00123" queda en 123 y "Julio 2" en jul-02. Lleva un apóstrofo adelante todo nombre que tenga un número, que empiece con `=`, `+`, `-`, `@`, `#` o un apóstrofo, o que sea `true`, `false`, `verdadero` o `falso`. Al leer se saca.
- Una sal de puros dígitos, o con una sola `e` entre dígitos, una planilla la toma por un número y la redondea. El módulo no reparte sales así.

Al leer se acepta lo que deja una planilla al guardarlo:

- Los dos separadores. Se lee con cada uno y vale el que devuelve más personas, no el primer signo que aparece: una planilla que separa con punto y coma guarda "Quispe, Ana" sin comillas.
- La fila entera metida en la primera celda, que es lo que pasa cuando la planilla usa el otro separador.
- La codificación vieja de Windows, si al módulo se le pasan los bytes del archivo y no el texto.
- El archivo sin la fila de títulos: si la primera ya trae un código o una sal, es una persona. Si los títulos quedaron más abajo, esa fila sale entre las que no dan su código.
- Las filas cortadas con un salto de línea, con un retorno de carro o con los dos juntos.

Cada fila se vuelve a comprobar, y se dice cuáles ya no dan su código. Guardado con la codificación vieja, un nombre con un emoji o con letras de otro alfabeto se pierde y no hay cómo recuperarlo. Los formatos viejos de Mac usan otra codificación, que no se lee: las filas con tildes salen entre las que no dan su código. Por eso el original se guarda sin tocar y se trabaja sobre una copia.

Comprobado con Excel en español el 25 de diciembre de 2026: los archivos que guardó son los de `src/protocol/codigos.planilla.json`.

## 7. Sellar varias veces la misma lista

Hoy la misma lista da siempre la misma huella, y así se descubre que alguien la selló varias veces hasta que le gustó el resultado. Lo hacen la página de verificación y `Tinkazo.earlier()`, y lo pide [protocolo-v3.md](protocolo-v3.md), §13.3.

**Con códigos eso deja de funcionar.** Cada sorteo lleva sales nuevas, así que la huella cambia siempre, y buscar la misma huella no encuentra nada. No es un defecto que se arregle: si dos listas de la misma gente se reconocieran, también se reconocería a la gente.

**Lo que queda es la cuenta, y con otra cuenta no queda nada.** La comprobación de una lista con códigos tiene que mostrar los otros sellos de la misma cuenta en esos días, en amarillo si los hay. No acusa: puede ser otro sorteo de otra gente. Dice cuántos son y deja mirarlos. Hoy ninguna página lo hace (§5): está la búsqueda, y le falta la pantalla.

Esquivarlo es gratis o casi. Abrir otra cuenta no cuesta nada o muy poco, y hay programas que abren una nueva cada vez que se conectan, como el paquete cuando no se le dice con cuál firmar. Con nombres, la misma lista sellada desde otra cuenta se encuentra por la huella. Con códigos no: quien sella desde varias cuentas y publica el sorteo que le gustó no deja ningún rastro que una los sellos. A la vista queda solo que otra cuenta selló una lista del mismo largo a la misma hora, que puede ser de cualquiera, y con un renglón más ni eso.

Por eso mirar la cuenta sirve si se sabía de antes cuál es: quien organiza la publica antes de sellar, por donde anuncia el sorteo, y quien comprueba mira que el sello sea de esa. **Que no aparezcan otros sellos no prueba que la lista se selló una sola vez.** Dice, y solo si no quedó nada sin mirar, que esa cuenta no selló otra cosa en ese contrato en esos días. De los demás días no dice nada.

Numerar los sorteos de antemano y publicar cuántos van a ser también ayuda, pero es una promesa de quien organiza. Ningún contrato la guarda ni la hace cumplir.

`otherSealsOf` (`src/stellar/otros-sellos.ts`) los busca por cuenta y no por huella, en el contrato del comprobante, de tres días antes del sello a tres días después. Dice también lo que no pudo mirar de ese tramo: lo que el contrato ya borró (guarda 7 días en la red de prueba y 120 en la principal), lo que quedó más allá de los 2.000 sorteos que se leen, o los días que todavía no pasaron. No ve los sellos de otra cuenta, los de otro contrato, ni los de fuera de esos días.

**Con la misma cuenta también se esquiva: alcanza con separar los sellos más de tres días.** El contrato acepta un número de hasta 30 días después, así que se puede sellar la misma gente varias veces en un mes, y esta búsqueda no lo muestra ni dice que le faltó mirar. Los otros sellos siguen en la cuenta mientras el contrato los guarde, y quien la mira entera los ve. Antes de que una página use la búsqueda, tiene que mirar todos los que la cuenta tenga en el contrato.

## 8. Qué prueba y qué no

- **Prueba** que quien se muestra es la persona que estaba en ese renglón cuando se selló la lista. Quien organiza no puede cambiarla después.
- **No es anónimo.** Quien organiza sabe quién es cada código, y de quienes salen se publica el nombre.
- **No prueba que cada código sea de una persona real.** Un código inventado se ve igual que uno de verdad. Para eso cada persona recibe el suyo antes del sorteo, con su sal, y se busca en la lista publicada. Si la mitad de los renglones no son de nadie, solo se nota comparando la cantidad con algo de afuera: los inscriptos, las entradas, los legajos.
- **No prueba que dos personas no hayan recibido el mismo código.** Si se llaman igual y les mandan el mismo, las dos creen que están y hay un solo lugar.
- **No prueba que una persona no esté varias veces.** Con códigos distintos parece varias, cada una con sus chances, y en la lista no se nota. Solo se ve si salen dos y se abren con el mismo nombre (`same-name`).
- **Esconde los nombres, no la forma de la lista.** Se ve cuántos códigos hay, no cuántas personas, y cuántas chances tiene cada código. Si uno solo tiene diez y todos saben quién es, su código se reconoce.
- **Quien da su sal se muestra.** Con el nombre y la sal cualquiera encuentra el renglón. Mandarlos es decir quién es, y cada quien decide si lo hace.
- **No impide elegir las sales.** Quien organiza las reparte. Con un solo sello no le sirve para torcer el resultado, porque el número público no existe cuando la lista se sella. Sellando varias veces sí: las sales hacen que esas listas no se reconozcan entre sí, y puede publicar la que le convino (§7).
- **No prueba que la lista se selló una sola vez.** Con nombres, la misma lista desde otra cuenta se encuentra. Con códigos no, y abrir otra cuenta es gratis o casi (§7).

## 9. Los casos de prueba

[vectors-codigos.json](vectors-codigos.json) trae los códigos, las listas con su huella, lo que se rechaza, las aperturas que valen y que no, y comprobantes enteros con el estado de cada renglón y lo que no cierra. Los pasan dos programas que no comparten nada: el módulo (`src/protocol/codigos.test.ts`) y `scripts/rehacer-codigos.mjs`, escrito desde este documento y sin importar nada del proyecto.

Cómo se leen:

- **`codes`, `invalid` y `openings`** van de a una persona. En `invalid`, `reason` es el motivo. Un nombre con medio emoji no se puede escribir en un JSON que lea cualquier programa, así que va en `name_utf16`, con el número de cada una de sus unidades UTF-16.
- **`lists` y `rejected`** traen a la gente como llegó, cada una con su sal, porque con sales al azar no habría qué comparar. `"correcting": true` es que se pidió corregir la lista (§2), y sin eso una sal ya puesta se rechaza. `"sameName": "two-people"` es que se dijo que son dos personas. En `rejected`, `reason` es el motivo. En `lists`, con `"coded": false` los renglones llevan el nombre y solo se mira el orden de §3.
- **`generated`** son listas largas que arma cada programa, con las sales de la cuenta que dice `generated_salt`. Se comparan cuántos renglones hay, el primero, el último y la huella.
- **`receipts`** trae el comprobante (`names` y `opened`) y, en `drawn`, los lugares que salieron. Si `drawn` no está, no se saben. `lines` es el estado y el nombre de cada renglón de `names`, en su orden. En `problems` y `notices`, `kind` es el motivo de las tablas de §5.

```bash
node scripts/rehacer-codigos.mjs docs/vectors-codigos.json
```
