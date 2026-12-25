# El libro numerado

Una serie con números seguidos, como «Bonos 2027» con su 1, su 2 y su 3. Cada número se abre una sola vez en la vida y da un solo resultado. Al final cualquiera recorre la serie y ve si falta alguno, cuál se gastó sin sortear y cuál se anuló.

Este documento es normativo. Quien siga estos pasos obtiene lo mismo que el código de `src/protocol/v3/` (`libro.ts`, `reglas.ts`, `auditoria-del-libro.ts` y `rehacer-del-libro.ts`). Si algo no coincide, el código tiene un error. Se apoya en el [protocolo v3](protocolo-v3.md) sin cambiarle nada: el contrato no sabe que existe el libro.

## 1. Para qué sirve, y qué no prueba

El número casi nunca es lo que falla en un sorteo. Falla que alguien lo repite hasta que le gusta y publica el último, o que se saltea el sorteo. Eso queda en la red, pero hay que ir a buscarlo. Con el libro queda contado: el que repite gasta otro número, y el que se saltea deja un hueco.

**Lo que no prueba:**

- **Que no haya otra cuenta u otra serie.** Quien quiera hacer trampa abre «Bonos 2027» con otra cuenta, o «Bonos 2027 bis» con la misma. Por eso **la cuenta y el nombre exacto de la serie se publican antes de abrir el número 1**, junto con la red y el contrato. Dos nombres pueden verse iguales y no serlo: lo que se compara es el número del evento (§2) y no cómo se ve.
- **Que la lista estuviera completa** ni que quienes figuran cumplan los requisitos. Las bases dicen cuántas personas había y cuántas quedaron afuera, y es la palabra de quien organiza.
- **Que el premio se entregó.**
- **Nada, en una red que se borra.** La red de prueba se reinicia cada tanto y ahí todos los números vuelven a estar libres. Sirve para ensayar.

## 2. La clave de un número

```
serie   = el nombre en NFC, recortado, sin caracteres de control ni saltos de línea, de 1 a 80 bytes en UTF-8
número  = un entero de 1 a 4.294.967.295, en decimal, sin ceros adelante ni separadores
clave   = SHA-256( UTF-8( "tinkazo-series/1" LF serie LF número ) )
evento  = el número durable de §5.1 del protocolo v3, con la cuenta que organiza y esa clave
```

`LF` es el byte 0x0A. No se admiten U+0000 a U+001F, U+007F a U+009F, U+2028 ni U+2029, en ningún lugar del nombre, tampoco en las puntas. El recorte es el de la lista canónica ([protocolo.md](protocolo.md), §1) y va después de pasar a NFC. La mitad suelta de un par sustituto no vale: no tiene bytes propios.

Cualquiera calcula el evento de un número antes de que exista. «Bonos 2027» número 3 de una cuenta es siempre el mismo, y el contrato lo deja abrir una vez.

## 3. La lista

Renglones canónicos, además en NFC, en un orden único:

1. **Primero la persona,** por los bytes de su texto en UTF-8. La persona es todo lo que va antes de ` (k/m)`, o el renglón entero si no lo lleva.
2. **Después `k`,** como número. «Ana (2/10)» va antes que «Ana (10/10)».

Es el mismo orden de la lista con códigos (`docs/lista-con-codigos.md`), y vale igual con nombres o con códigos. No es el orden de cada lenguaje: el de JavaScript compara de a 16 bits y pone un emoji antes que «ﬁ».

- **Las participaciones van completas.** Quien tiene `m` lleva de `(1/m)` a `(m/m)`, con `m` de 2 a 10. Quien tiene una sola va sin número: «Ana» y «Ana (1/1)» serían dos listas para la misma gente.
- **El grupo va al final de la persona, entre corchetes, después de un espacio y antes de las participaciones:** `0417 [hermanos] (2/3)`. Al revés no vale, porque el protocolo pide que `(k/m)` sea lo último del renglón (§8.5) y si no lo es cada renglón cuenta como otra persona. El nombre del grupo no lleva corchetes adentro ni espacios en las puntas.
- **De 2 a 100.000 renglones.**

El orden es para que la misma gente dé siempre la misma huella y una lista repetida se note. **No frena una lista falsa.** Con nombres se cambia una letra, y con códigos se cambian las sales. En los dos casos alcanzan unas decenas de intentos, y menos de un segundo, para que salga quien uno quiere si el número público ya se conoce. Lo que lo frena es que la red diga a qué hora se selló (§9).

## 4. Las bases

Un texto JSON que se publica antes de sellar. Su SHA-256 va en `terms`, y lo que se sella son **los bytes exactos**: un salto de línea de más al final es otra huella.

```json
{
  "v": 1,
  "lang": "es",
  "series": "Bonos 2027",
  "number": 3,
  "what": "Un bono de útiles para cada persona que salga",
  "register": {
    "total": 412,
    "left_out": [
      {
        "why": "Sin el formulario firmado",
        "count": 12
      }
    ]
  },
  "people": 400,
  "lines": 520,
  "rule": {
    "name": "pick",
    "places": 25,
    "words": "Salen los primeros 25 del orden. Si alguien no puede, entra el que sigue."
  },
  "repeats": {
    "name": "one-per-person",
    "words": "Una persona sale una sola vez. Si vuelve a salir con otra de sus participaciones, se saltea y se sigue."
  },
  "if_no_number": {
    "name": "void",
    "wait_days": 7,
    "words": "Si el número público no sale en 7 días, este número del libro queda anulado, y sigue anulado aunque el número público aparezca después."
  },
  "notes": []
}
```

**Cómo se escribe.** UTF-8 sin marca al principio, los campos en ese orden, dos espacios por nivel, un salto LF entre renglones y ninguno al final, y las listas vacías como `[]`. Es lo que da `JSON.stringify(bases, null, 2)`. Veinte mil bytes como mucho.

**Cómo se lee.** Se leen los campos, se vuelven a escribir con estas reglas y tiene que dar los mismos bytes. Si no, no son unas bases del libro. Así no puede haber un campo repetido que dos programas lean distinto, uno de más, ni unas palabras que digan otra cosa que la regla.

| Campo | Qué es |
|---|---|
| `lang` | `es` o `en`: en qué idioma van las palabras |
| `series`, `number` | Los de §2. La serie va ya en NFC y recortada |
| `what` | Qué se reparte. Un renglón, 1.000 bytes |
| `register` | Cuántas **personas** había en el registro de origen, y cuántas quedaron afuera por cada motivo. Los motivos van sin nombres |
| `people` | `total` menos las que quedaron afuera. Tiene que ser la cantidad de personas de la lista, al menos 2 |
| `lines` | Cuántos renglones tiene la lista: más que personas, si alguien tiene varias participaciones |
| `rule` | Cómo se lee el orden (§5) |
| `repeats` | Que nadie sale dos veces (§5). Va siempre, también si nadie tiene más de una participación |
| `if_no_number` | Qué pasa si el número público no sale. Va siempre |
| `notes` | Lo que este número dice de los anteriores (§7) |

Los textos que escribe quien organiza van en NFC, recortados, en un renglón y sin caracteres de control. `people`, las `words` y el `hash` de cada nota no los escribe nadie: salen de lo demás.

**Si el número público no sale.** El número del libro se anula a los 7 días, y sigue anulado aunque después el número público aparezca. Hace falta decirlo antes, porque drand, al volver, publica las rondas atrasadas, y mientras el evento viva cualquiera puede grabar ese sorteo. Sin esta regla habría dos resultados y alguien elegiría cuál mostrar. La anulación se escribe en las bases del número que sigue (§7).

## 5. Las tres maneras de leer el orden

El contrato da el orden completo de los renglones (§7.3 del protocolo). La regla dice cómo se lee, y queda sellada antes de que exista el número público.

**Primero, para las tres:** se recorre el orden, y de cada persona vale el primer renglón que sale. Los demás se saltean y se sigue. Se llama `one-per-person`.

| Regla | Campos, en orden | Qué da |
|---|---|---|
| `pick` | `name`, `places`, `words` | Las primeras `places` personas. Las demás quedan en espera, en su orden |
| `split` | `name`, `into`, `words` | Todas las personas, repartidas por turno: la primera a la primera sala, la segunda a la segunda, y al terminar se vuelve a empezar. Ninguna sala tiene más de una persona de diferencia con otra |
| `seats` | `name`, `places`, `reserved`, `words` | `places` lugares. Primero, por cada reserva `{ "group", "places" }` en el orden en que está escrita, las primeras personas de ese grupo. Después, los lugares que falten, para las primeras del orden que todavía no tienen, sean del grupo que sean. Las demás quedan en espera |

En `seats`, una reserva que sobra pasa al resto, y quien es de un grupo y no entró por su reserva compite por el resto como todos. La reserva la ocupa la primera persona del grupo que sale, aunque hubiera entrado igual sin ella: **asegura un mínimo y no suma lugares.**

**Si alguien no puede,** en `pick` y en `seats` se lo saca del orden y se lee de nuevo. El resultado no depende de en qué orden avisaron, y nadie que tenía lugar lo pierde. En `split` esa persona sale de su sala y nadie más se mueve. Que alguien no puede es la palabra de quien organiza, y no queda en el contrato: se publica con el resultado.

**Qué tiene que cumplir.** `places` va de 1 a la cantidad de personas. Las salas son 2 o más, distintas, y no más que las personas. Las reservas son de grupos distintos, suman `places` como mucho, y cada grupo tiene al menos una persona en la lista: así un grupo mal escrito se nota antes. En `seats` nadie está en dos grupos ni con grupo y sin grupo. En las otras dos reglas unos corchetes son parte del nombre. Los nombres de salas y de grupos ocupan hasta 80 bytes.

**Las palabras son siempre las mismas.** Con `N` los lugares:

| Regla | En español | En inglés |
|---|---|---|
| `pick` con 1 | Sale el primero del orden. Si no puede, entra el que sigue. | The first in the order is selected. If they cannot, the next one steps in. |
| `pick` | Salen los primeros N del orden. Si alguien no puede, entra el que sigue. | The first N in the order are selected. If someone cannot, the next one steps in. |
| `split` | Todos se reparten por turno, siguiendo el orden, entre: SALAS. Si alguien no puede, nadie cambia de lugar. | Everyone is shared out in turn, following the order, among: SALAS. If someone cannot, nobody changes place. |
| `seats` | Lugares: N. Primero se llenan los reservados, siguiendo el orden: RESERVAS. El resto es para los que siguen, tengan grupo o no. Un lugar reservado que sobra pasa al resto. Si alguien no puede, entra el que sigue, y en un lugar reservado, el que sigue de su grupo. | Places: N. The reserved ones are filled first, following the order: RESERVAS. The rest go to whoever comes next, with or without a group. A reserved place left over joins the rest. If someone cannot, the next one steps in, and in a reserved place, the next one of that group. |
| `one-per-person` | Una persona sale una sola vez. Si vuelve a salir con otra de sus participaciones, se saltea y se sigue. | A person is selected only once. If another of their entries comes up, it is skipped and the draw goes on. |
| `void` | Si el número público no sale en 7 días, este número del libro queda anulado, y sigue anulado aunque el número público aparezca después. | If the public number does not come out within 7 days, this number of the book is void, and it stays void even if the public number appears later. |

`SALAS` son los nombres unidos por una coma y un espacio. `RESERVAS`, lo mismo con `2 para hermanos` en español y `2 for hermanos` en inglés.

**Hoy el comprobante no conoce la regla ni trae las bases.** Si alguien con varias participaciones sale dos veces, `verificar.html` lo muestra en un renglón amarillo, «Ya había ganado en esta tanda», y deja ese lugar vacío. El orden es el bueno. Lo que falta es leerlo con la regla de las bases, que por eso la llevan con su nombre.

## 6. Cómo se abre, y cómo se cierra

Es «un solo sorteo por pedido» de §5.4 del protocolo, entero:

| Argumento de `open` | Valor |
|---|---|
| `key` | La clave de §2 |
| `flags` | `DURABLE_KEY` y `FIXED_LIST`, y ninguna otra: 3 |
| `max_batches` | 1 |
| `devices` | Ninguno, o uno solo que sea un contrato (abajo, la manera a) |
| `list_lock` | La huella de la lista y su cantidad |
| `terms` | La huella de las bases |
| `not_before` | 0 |
| `ends_at` | El mismo que `valid_until`, a 5 minutos |
| `tail_days` | 30. Con más días hay más tiempo para auditar sin recibos |
| `meta` | La serie, un espacio, `#` y el número |
| `first` | La tanda 1, sellada en la misma llamada: toda la lista, sin suplentes y sin retiros. Con margen de 60 segundos |

Hasta 300 renglones, un lugar por renglón, con las etiquetas `1. Lugar 1`, `2. Lugar 2` y así: es un orden y no una lista de premios. Con más de 300, un solo lugar con la etiqueta `Orden completo` (§7.3 del protocolo). El orden no depende de cuántos lugares se graben.

Si `open` da `EventExists`, ese número ya se abrió. **No quiere decir que se sorteó.** No se abre otro: se mira qué pasó con ese (§8).

**El cierre es parte de la receta.** El comprobante de un evento sin cerrar nunca es verde, tampoco con una sola tanda (§13.2 del protocolo). Hay tres maneras:

- **(a) En la misma llamada que abre.** Un contrato chico llama a `open` y a `close`, y figura como el único aparato. Quien organiza firma una sola vez. Es la única excepción a no tener aparatos. Como la llamada viene por dentro de otro contrato, los bytes de su resultado se guardan ese mismo día: sin ellos el comprobante no se puede completar.
- **(b) Con una segunda firma** de quien organiza, cuando quiera, desde que se abrió.
- **(c) Solo.** Lo puede cerrar cualquier cuenta cuando pasó `ends_at` y media hora desde que nació el número. Por eso `ends_at` va corto.

El cierre va sin ausencias. En el libro no cambian nada: quien no puede se reemplaza con la regla (§5), y no con los suplentes del contrato. **Cerrar no graba.** Si se cierra antes del número público, después alguien tiene que grabarlo.

## 7. Corregir y anular

Un número no se borra ni se vuelve a abrir. Lo que se puede hacer es decir algo de él en las bases de un número **que se abre después**. Así queda sellado, con su fecha, y no se puede sacar.

```json
{
  "tag": "tinkazo-book-note/1",
  "kind": "void",
  "series": "Bonos 2027",
  "number": 3,
  "reason": "La lista no tenía a todos",
  "replaced_by": 4
}
```

- **`void`, anular:** ese número no vale. Tampoco si después tuvo resultado.
- **`correction`, corregir:** ese número vale, y algo de lo que se publicó de él estaba mal.
- `replaced_by` es el número que lo reemplaza, posterior al anulado y no más nuevo que el que lleva la nota, o `null`.

Ese texto se publica suelto, escrito como las bases, y su SHA-256 es la huella de la nota. En `notes` de las bases va cada una con `kind`, `number`, `reason`, `replaced_by` y `hash`, en ese orden. No más de 50, y no dos del mismo tipo sobre el mismo número.

- **Vale la primera anulación.** Anular después el número que la llevaba no revive al otro.
- **Hasta que no se abre un número con la nota, no está anulado.** Un aviso en una página no es una anulación del libro.
- **También se puede anular un número que quedó libre,** y es la manera de explicar un hueco. Si alguien lo abre más tarde, ya nació anulado.
- **Anular con el resultado a la vista es posible, y se ve.** La auditoría dice si la nota se selló cuando el número público ya había nacido.

## 8. La auditoría

Recibe la cuenta, la serie, hasta qué número, cómo mirar la red y, si se tienen, las bases y las listas publicadas. Conviene pedir unos números de más: los libres del final no son huecos.

| Estado | Qué pasó | Color |
|---|---|---|
| `free` | Nunca se abrió | Gris. Si hay otro usado después es un hueco, y pide una explicación |
| `opened-not-sealed` | Se gastó el número sin sellar ninguna lista. No hay resultado | Amarillo |
| `sealed-waiting` | Sellado, y el número público todavía no nació | Gris |
| `sealed-not-recorded` | El número público ya nació y nadie lo grabó. **El resultado existe,** y se calcula con la firma de esa ronda | Amarillo, con quiénes salieron |
| `drawn-not-closed` | Sorteado, falta cerrar | Amarillo, con desde cuándo lo puede cerrar cualquiera |
| `drawn-once` | Sorteado y cerrado | Verde |
| `could-draw-more` | Se abrió con más de una tanda permitida | Rojo, aunque se haya cerrado con una sola |
| `unknown` | No se pudo mirar | Ninguno. Se dice, con el motivo |

**La marca de la clave no alcanza.** `durable_key_used` contesta que sí con un número abierto y nunca sorteado, y con uno que admite 64 tandas. Se miran el evento y su tanda, y si la red ya los borró, sus avisos.

**Lo que nadie grabó tiene resultado.** Decir que no hay le sirve justo a quien no le gustó lo que salió. Si no se consigue la firma de la ronda, el estado es el mismo y se dice que falta la firma, no que falta el resultado.

**`unknown` nunca se convierte en otro estado.** Pasa si la red no contesta (`could-not-look`), si el número se usó y ya no hay ni estado ni avisos (`already-gone`), o si lo que contestó no cuadra consigo mismo (`does-not-add-up`). Un número libre seguido solo de números que no se pudieron mirar es un hueco posible, y va aparte.

**Cuánto tiempo se puede mirar.** El evento vive en la red los días de `tail_days`, 30 en la receta, y con los bloques de hoy cerca del doble. Los avisos duran unos 7 días. Después queda la marca, que no se borra nunca y dice que el número se usó, y hace falta el comprobante de ese número. **El comprobante de cada número se guarda y se publica el mismo día.**

**Lo que cambia el color.** Con las bases o la lista publicadas distintas de las selladas, rojo. Con un sorteo que se apartó de la receta de §6, o unas bases que no hablan de esa lista, amarillo como poco. Que no se hayan publicado no cambia el color, y se dice.

**Encima del estado,** sin cambiarlo:

- **Anulado** (§7): por cuál número, cuándo, por qué, cuál lo reemplaza y si el número público ya había nacido. Si además hubo resultado se muestran los dos datos, y vale la anulación.
- **Corregido** (§7).
- **Podría tener una nota que no se leyó,** si falta mirar las bases de algún número posterior.
- **Se abrió después que uno mayor:** un hueco que se llenó más tarde.
- **La misma lista que otro número:** no es una falta, y es donde conviene mirar.

De la red se cree lo mismo que en el resto del proyecto ([amenazas.md](amenazas.md)): que el nodo al que se le pregunta no miente. Lo grabado, además, se compara con lo que da la cuenta.

## 9. Rehacer sin red

Con la lista, las bases, los argumentos de la apertura, la firma de la ronda y la hora del sello se rehace todo, sin internet. **Lo mejor que se puede contestar es que las cuentas cierran** (`adds-up`), y nunca que el sorteo vale. La hora del sello la trae quien entrega la carpeta. Con una hora de ayer, el número público ya se conocía, y se prueban listas hasta que sale quien uno quiere. Esa carpeta cierra igual que una de verdad.

Lo único que prueba cuándo se selló es la red: que ese número del libro esté abierto, con esa huella de la lista y esas bases. Una carpeta falsa se cae ahí, porque el número está libre o tiene otra lista.

## 10. Los casos

[vectors-libro.json](vectors-libro.json) trae claves, órdenes de lista, bases, notas y sorteos de las tres reglas con 2, 10, 300, 301 y 1.000 renglones, con grupos y participaciones. Los escribe `scripts/vectores-libro.mjs` con el módulo, y los rehace `scripts/rehacer-libro.mjs`, hecho aparte desde este documento y sin importar nada de `src/`.

