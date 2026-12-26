# El libro numerado

Una serie con números seguidos, como «Bonos 2027» con su 1, su 2 y su 3. Cada número se abre una sola vez en la vida y da un solo resultado. Cualquiera recorre la serie y ve si falta alguno, cuál se gastó sin sortear y cuál se anuló. La red guarda cada número unas semanas (§8): más allá hace falta su comprobante, y comprobar que sea el de ese número (§8).

Este documento es normativo. Quien siga estos pasos obtiene lo mismo que el código de `src/protocol/v3/` (`libro.ts`, `texto-del-libro.ts`, `reglas.ts`, `auditoria-del-libro.ts` y `rehacer-del-libro.ts`) y de `src/recibo-v3/numero-del-libro.ts`. Si algo no coincide, el código tiene un error. **Hoy se usa desde un programa** que llame a esos módulos: todavía no hay una página ni un guion que abra un número, recorra la serie de otro o rehaga su carpeta. Se apoya en el [protocolo v3](protocolo-v3.md) sin cambiarle nada: el contrato no sabe que existe el libro.

## 1. Para qué sirve, y qué no prueba

El número casi nunca es lo que falla en un sorteo. Falla que alguien lo repite hasta que le gusta y publica el último, o que se saltea el sorteo. Eso queda en la red, pero hay que ir a buscarlo. Con el libro queda contado: el que repite gasta otro número, y el que se saltea deja un hueco.

**Lo que no prueba:**

- **Que no haya otra cuenta u otra serie.** Quien quiera hacer trampa abre «Bonos 2027» con otra cuenta, o «Bonos 2027 bis» con la misma. Por eso **la cuenta y el nombre exacto de la serie se publican antes de abrir el número 1**, junto con la red y el contrato. Dos nombres pueden verse iguales y no serlo, con una letra de otro alfabeto por ejemplo: lo que se compara es el número del evento (§2) y no cómo se ve.
- **Cuál de los números era el del sorteo que se anunció.** A quien no le gustó lo que salió en el 3 puede sortear lo mismo en el 4, y si no anula ninguno **los dos quedan en verde.** Queda contado, y nada lo marca. La auditoría avisa solo si las dos listas son idénticas (§8), y alcanza con cambiar una letra de un renglón para que no lo haga. Por eso **antes de abrir cada número se publica para qué sorteo es, con sus bases.** La red no sabe cuándo se publicaron: lo tiene que mirar quien audita. Un número sin bases publicadas antes de abrirlo se lee como un intento sin explicar, sea cual sea su color.
- **Que la lista estuviera completa** ni que quienes figuran cumplan los requisitos. Las bases dicen cuántas personas había y cuántas quedaron afuera, y es la palabra de quien organiza.
- **Que el premio se entregó.**
- **Nada, en una red que se borra.** La red de prueba se reinicia cada tanto y ahí todos los números vuelven a estar libres. Sirve para ensayar.

## 2. La clave de un número

```
serie   = el nombre en NFC, recortado, sin caracteres de control, saltos de línea ni nada escondido (§3), de 1 a 80 bytes en UTF-8
número  = un entero de 1 a 4.294.967.295, en decimal, sin ceros adelante ni separadores
clave   = SHA-256( UTF-8( "tinkazo-series/1" LF serie LF número ) )
evento  = el número durable de §5.1 del protocolo v3, con la cuenta que organiza y esa clave
```

`LF` es el byte 0x0A. No se admiten U+0000 a U+001F, U+007F a U+009F, U+2028 ni U+2029, en ningún lugar del nombre, tampoco en las puntas. El recorte es el de la lista canónica, con los caracteres que dice [protocolo-v3.md](protocolo-v3.md) §2, y va después de pasar a NFC. Entre ellos están U+00A0 y U+FEFF, que no todos los lenguajes quitan. La mitad suelta de un par sustituto no vale: no tiene bytes propios. Después de recortar tampoco se admite nada de lo que §3 llama escondido, ni otro espacio que el común, ni dos seguidos.

Cualquiera calcula el evento de un número antes de que exista. «Bonos 2027» número 3 de una cuenta es siempre el mismo, y el contrato lo deja abrir una vez.

## 3. La lista

Renglones canónicos, además en NFC, en un orden único. Es el mismo de [la lista con códigos](lista-con-codigos.md) (§3):

1. **Primero la persona,** por los bytes de su texto en UTF-8. La persona es todo lo que va antes de ` (k/m)`, o el renglón entero si no lo lleva.
2. **Después `k`,** como número. «Ana (2/10)» va antes que «Ana (10/10)».

No es el orden de cada lenguaje: el de JavaScript compara de a 16 bits y pone un emoji antes que «ﬁ».

- **Las participaciones van completas.** Quien tiene `m` lleva de `(1/m)` a `(m/m)`, con `m` de 2 a 10. Quien tiene una sola va sin número: «Ana» y «Ana (1/1)» serían dos listas para la misma gente.
- **El grupo va al final de la persona, entre corchetes, después de un espacio y antes de las participaciones:** `0417 [hermanos] (2/3)`. Al revés no vale, porque el protocolo pide que `(k/m)` sea lo último del renglón (§8.5) y si no lo es cada renglón cuenta como otra persona. El nombre del grupo no lleva corchetes adentro ni espacios en las puntas.
- **Ningún renglón lleva** U+0000 a U+001F, U+007F a U+009F, U+2028, U+2029 ni la mitad suelta de un par sustituto, como la serie (§2). Un tabulador en el medio, que la lista canónica admite, acá no vale.
- **Nada escondido.** La lista se publica para que se la mire, y dos renglones que se ven iguales serían dos personas: saldrían dos veces y pasarían el tope de diez participaciones. Abajo está qué se rechaza.
- **De 2 a 100.000 renglones.**

**Qué se rechaza por escondido.** Va carácter por carácter, y no por las categorías de Unicode, que cambian con cada versión:

- **Los que no se ven, o se ven como un espacio:** U+00AD, U+034F, U+061C, U+115F, U+1160, U+17B4, U+17B5, U+180B a U+180F, U+200B, U+200E, U+200F, U+202A a U+202E, U+2060 a U+206F, U+2800, U+3164, U+FE00 a U+FE0D, U+FEFF, U+FFA0, U+FFF0 a U+FFFC, U+1BCA0 a U+1BCA3, U+1D173 a U+1D17A y U+E0000 a U+E0FFF. Entre los últimos están los que arman las banderas de Inglaterra, Escocia y Gales, que por eso no van.
- **Los cuatro que unen:** U+200C, U+200D, U+FE0E y U+FE0F. Hacen falta en muchos emojis y en algunos idiomas, y valen solo justo después de un carácter que no es ASCII. Al principio, o después de una letra común, un número, un espacio o un paréntesis, no.
- **Los espacios:** el único es U+0020, y nunca dos seguidos. No van U+00A0, U+1680, U+2000 a U+200A, U+202F, U+205F ni U+3000. Con dos espacios antes de `(1/2)`, la persona sería «Ana » y no «Ana».

Esto vale también para el nombre de la serie, de una sala y de un grupo. En los demás textos de las bases (§4) valen los dos primeros puntos.

**Dos personas que se ven iguales no van juntas.** Cómo se ve una persona es su texto sin los cuatro que unen, pasado otra vez a NFC. Si dos personas distintas dan el mismo, la lista no vale (`same-look`). Es el caso de un corazón con U+FE0F y otro sin él. **Con las salas, los grupos y las personas sin su grupo es la misma regla** (§5): lo que se ve igual no vale como distinto.

**Lo que ninguna regla nota:** una letra de otro alfabeto que se dibuja igual, una mayúscula, una tilde de menos o un apellido más. Quien mira la lista tiene que buscarlos.

Una lista que no vale tiene un código. Si le caben varios, es el primero de esta tabla:

| Código | Qué pasa |
|---|---|
| `too-few`, `too-many` | Menos de 2 renglones, o más de 100.000 |
| `not-clean` | Un renglón que no es canónico: repetido, con espacios en las puntas, con una coma, de menos de 2 caracteres, sin NFC, con un carácter que no va o con algo escondido |
| `bad-entries` | Unas participaciones mal escritas, como `(3/2)` o `(1/11)`, o puestas antes del grupo. Abajo está la regla |
| `same-look` | Dos personas distintas que se ven iguales |
| `missing-entries` | A una persona le falta alguna de las suyas, está también sin número, o lleva `(1/1)` |
| `not-in-order` | No está en el orden único |

**Cuáles están mal escritas.** Un texto parece llevar participaciones si termina en un espacio, `(`, dígitos, `/`, dígitos y `)`, con dígitos de 0 a 9 y algo antes de ese espacio. Están bien escritas si `1 ≤ k ≤ m ≤ 10` y ninguno de los dos números empieza con cero. Un renglón da `bad-entries` en dos casos: si parece llevarlas y están mal escritas, o si su persona termina en un grupo y lo que va antes de ese ` [grupo]` parece llevarlas, bien o mal escritas. En cualquier otro lugar del renglón son parte del nombre: `Ana (3/2) La Paz` y `Ana(3/2)` valen.

El orden es para que la misma gente dé siempre la misma huella y una lista repetida se note. **No frena una lista falsa.** Alcanza con cambiar una letra de un renglón: son unas decenas de intentos, y menos de un segundo, para que salga quien uno quiere si el número público ya se conoce. Lo que lo frena es que la red diga a qué hora se selló (§9).

## 4. Las bases

Un texto JSON que se publica antes de abrir el número (§1). Su SHA-256 va en `terms`, y lo que se sella son **los bytes exactos**: un salto de línea de más al final es otra huella.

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
  "order": {
    "name": "whole-order",
    "words": "El comprobante muestra el orden completo de la lista, y ese orden todavía no es el resultado. El resultado sale de leerlo con la regla."
  },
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
    "words": "Si el número público no sale en 7 días, este número del libro se anula con una nota en otro que se abra después. Con esa nota sigue anulado aunque el número público aparezca más tarde."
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
| `register` | Cuántas **personas** había en el registro de origen, y cuántas quedaron afuera por cada motivo. Los motivos van sin nombres, cada uno en 1.000 bytes como mucho, y `total` y cada `count` son 1 o más |
| `people` | `total` menos las que quedaron afuera. Al leer las bases se calcula de nuevo: si dice otra cosa, dan otros bytes (`bases-not-as-written`). Tiene que ser la cantidad de personas de la lista, al menos 2 |
| `lines` | Cuántos renglones tiene la lista: más que personas, si alguien tiene varias participaciones |
| `order` | Que el orden del comprobante no es el resultado (§5). Va siempre |
| `rule` | Cómo se lee el orden (§5) |
| `repeats` | Que nadie sale dos veces (§5). Va siempre, también si nadie tiene más de una participación |
| `if_no_number` | Qué pasa si el número público no sale. Va siempre |
| `notes` | Lo que este número dice de los anteriores (§7) |

Los textos que escribe quien organiza van en NFC, recortados, en un renglón, sin caracteres de control y sin nada escondido (§3). Ninguno va vacío, tampoco un motivo ni el nombre de una sala o de un grupo. `people`, las `words` y el `hash` de cada nota no los escribe nadie: salen de lo demás.

Unas bases que no valen tienen uno de estos códigos. Si les caben varios, sirve cualquiera:

| Código | Qué está mal |
|---|---|
| `bases-too-long` | Pasan de 20.000 bytes |
| `bases-not-as-written` | No es JSON, falta o sobra un campo, o al escribirlas de nuevo dan otros bytes |
| `bad-text` | `lang` o `what` |
| `bad-series`, `bad-number` | La serie, que se rechaza con el mismo código en §2, o el número |
| `bad-register` | Un `total` o un `count` que no es 1 o más, un motivo que no vale, y con las personas que da la resta, menos de 2 o más que los renglones |
| `bad-rule` | La regla, sin mirar la lista (§5) |
| `bad-note` | Una nota (§7) |

**Si el número público no sale.** A los 7 días quien organiza anula el número con una nota en otro que se abre después (§7), y no de otra manera: hasta que esa nota no se sella, el número no está anulado. Con la nota sigue anulado aunque el número público aparezca. Hace falta decirlo antes, porque drand, al volver, publica las rondas atrasadas, y mientras el evento viva cualquiera puede grabar ese sorteo. Si drand vuelve pasados los 7 días y antes de la nota, quien organiza ya puede saber qué salió. Entonces se ve: la auditoría dice que se anuló después de la hora de su número.

## 5. Las tres maneras de leer el orden

El contrato da el orden completo de los renglones (§7.3 del protocolo). La regla dice cómo se lee, y queda sellada antes de que exista el número público.

**Primero, para las tres:** se recorre el orden, y de cada persona vale el primer renglón que sale. Los demás se saltean y se sigue. Se llama `one-per-person`.

| Regla | Campos, en orden | Qué da |
|---|---|---|
| `pick` | `name`, `places`, `words` | Las primeras `places` personas. Las demás quedan en espera, en su orden |
| `split` | `name`, `into`, `words` | Todas las personas, repartidas por turno: la primera a la primera sala, la segunda a la segunda, y al terminar se vuelve a empezar. Ninguna sala tiene más de una persona de diferencia con otra. Con participaciones distintas la chance de cada sala puede no ser pareja (abajo) |
| `seats` | `name`, `places`, `reserved`, `words` | `places` lugares. Primero, por cada reserva `{ "group", "places" }` en el orden en que está escrita, las primeras personas de ese grupo. Después, los lugares que falten, para las primeras del orden que todavía no tienen, sean del grupo que sean. Las demás quedan en espera |

**En `split` nadie queda afuera, y las participaciones igual pesan.** Quien tiene más suele salir antes, y entonces la chance de cada sala puede no ser pareja. **A cuál se cae más depende de toda la lista.** Con dos salas, si Ana tiene 3 participaciones y otras tres personas tienen 1, Ana cae en la primera 65 de cada 100 veces. Si Ana y Beto tienen 3 y Nora 1, es Nora la que cae en la primera 79 de cada 100, y ellos 61, porque lo más común es que salga tercera. Quien arma la lista lo puede calcular antes. **Si las salas no dan lo mismo, la lista va con una sola participación por persona.** Las palabras que se sellan avisan siempre, y no nombran ninguna sala.

En `seats`, una reserva que sobra pasa al resto, y quien es de un grupo y no entró por su reserva compite por el resto como todos. La reserva la ocupa la primera persona del grupo que sale, aunque hubiera entrado igual sin ella: **asegura un mínimo y no suma lugares.**

**Cómo se listan.** Cada lugar lleva tres cosas: el renglón, contado desde 0, la persona y su destino. El destino es la sala en `split`, y en `seats` el grupo, solo si esa persona ocupa una reserva. En lo demás no hay destino. Quienes tienen lugar, quienes esperan y los renglones salteados van siempre en el orden del sorteo, también quien entró por una reserva. Los lugares vacíos son los que sobran de `places` cuando no alcanza la gente. En `split` son 0.

**Si alguien no puede,** en `pick` y en `seats` se lo saca y se lee de nuevo. Se saca después de saltear los renglones repetidos: los otros renglones de esa persona siguen contados como salteados, y el que valía no queda en ningún lado. El resultado no depende de en qué orden avisaron, y nadie que tenía lugar lo pierde. En `seats`, el lugar reservado que deja pasa al que sigue de su grupo. Si esa persona ya tenía un lugar del resto, ese lugar pasa al que sigue del orden, que puede no ser del grupo aunque haya otros del grupo esperando. En `split` esa persona sale de su sala y nadie más se mueve. Que alguien no puede es la palabra de quien organiza, y no queda en el contrato: se publica con el resultado.

**Qué tiene que cumplir.** `places` va de 1 a la cantidad de personas. Las salas son 2 o más, distintas a la vista (§3), sin comas en el nombre, y no más que las personas. Las reservas son una o más, de grupos distintos a la vista, de 1 lugar o más, suman `places` como mucho, y cada grupo tiene al menos una persona en la lista. Los nombres de salas y de grupos ocupan hasta 80 bytes.

En `seats` los corchetes deciden. Cada persona va sin ninguno, o es justo un texto sin corchetes ni espacios en las puntas, un espacio y `[grupo]`. `0417[hermanos]`, `0417 [hermanos ]` y `0417 [a] [b]` no valen, porque esa persona perdería la reserva o estaría dos veces. Dos grupos que se ven iguales y no están escritos igual tampoco valen, sean los dos de la lista o uno de la lista y otro de una reserva (`bad-group-on-the-list`). Nadie está en dos grupos ni con grupo y sin grupo: se compara cómo se ve la persona sin su grupo, y `José [a]` con `José [b]` es la misma aunque uno lleve un U+200D. En las otras dos reglas unos corchetes son parte del nombre.

**Un grupo de la lista que no tiene reserva se confirma antes de abrir.** `Hermanos` al lado de `hermanos` puede ser otro grupo o un error, y el programa no lo sabe. Le muestra esos grupos a quien organiza, sin repetir y en el orden en que aparecen en la lista, y sin su sí no abre. Lo que no va entre corchetes no es un grupo: `0417 (hermanos)` es un nombre como cualquiera y compite sin reserva. Por eso conviene contar cuántas personas tiene cada grupo antes de abrir.

Una regla que no vale para una lista tiene un código, el primero que le quepa: `bad-places`, `bad-rooms` o `bad-reserves` si está mal sola, y después `more-places-than-people`, `bad-group-on-the-list`, `person-in-two-groups` y `group-not-on-the-list`.

**Las palabras son siempre las mismas.** Con `N` los lugares:

| Regla | En español | En inglés |
|---|---|---|
| `pick` con 1 | Sale el primero del orden. Si no puede, entra el que sigue. | The first in the order is selected. If they cannot, the next one steps in. |
| `pick` | Salen los primeros N del orden. Si alguien no puede, entra el que sigue. | The first N in the order are selected. If someone cannot, the next one steps in. |
| `split` | Todos se reparten por turno, siguiendo el orden, entre: SALAS. Quien tiene más participaciones suele salir antes en el orden, y por eso la chance de cada lugar puede no ser igual para todos. Si alguien no puede, nadie cambia de lugar. | Everyone is shared out in turn, following the order, among: SALAS. Someone with more entries usually comes up earlier in the order, so the chance of each place may not be the same for everyone. If someone cannot, nobody changes place. |
| `seats` | Lugares: N. Primero se llenan los reservados, siguiendo el orden: RESERVAS. El resto es para los que siguen, tengan grupo o no. Un lugar reservado que sobra pasa al resto. Si alguien no puede, se lo saca y se lee el orden de nuevo. Un lugar reservado pasa al que sigue de su grupo, aunque ya tenga uno del resto. Un lugar del resto que queda libre pasa al que sigue del orden, tenga grupo o no. | Places: N. The reserved ones are filled first, following the order: RESERVAS. The rest go to whoever comes next, with or without a group. A reserved place left over joins the rest. If someone cannot, they are taken out and the order is read again. A reserved place passes to the next one of that group, even if they already have one of the rest. One of the rest that becomes free passes to the next one in the order, with or without a group. |
| `one-per-person` | Una persona sale una sola vez. Si vuelve a salir con otra de sus participaciones, se saltea y se sigue. | A person is selected only once. If another of their entries comes up, it is skipped and the draw goes on. |
| `whole-order` | El comprobante muestra el orden completo de la lista, y ese orden todavía no es el resultado. El resultado sale de leerlo con la regla. | The receipt shows the full order of the list, and that order is not the result yet. The result comes from reading it with the rule. |
| `void` | Si el número público no sale en 7 días, este número del libro se anula con una nota en otro que se abra después. Con esa nota sigue anulado aunque el número público aparezca más tarde. | If the public number does not come out within 7 days, this number of the book is voided with a note in another one opened later. With that note it stays void even if the public number appears afterwards. |

`SALAS` son los nombres unidos por una coma y un espacio. `RESERVAS`, lo mismo con `2 para hermanos` en español y `2 for hermanos` en inglés.

**El comprobante no conoce la regla ni trae las bases.** `verificar.html` comprueba el orden y lo muestra tal como salió, renglón por renglón. Quien tiene varias participaciones aparece una vez por cada una, no hay salas ni reservas, y el puesto que le dice a cada persona es el de ese orden y no un lugar ganado. Escribe los primeros 300, y el puesto de los demás sale al buscarlos. En el resumen cuenta un premio, que es el orden entero. **Y todavía lo presenta como un resultado:** el título dice «Quién ganó», el mensaje para mandarlo dice «Mirá quién ganó», y en «Ver los pasos» figura como que salió solo la primera persona del orden. Con un número del libro nada de eso vale. **Quién salió se lee con la regla de las bases,** con este apartado o con `recount` (§9), y se publica al lado del comprobante. Las bases lo dicen con las palabras de `whole-order`.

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
| `not_before` | 0: se puede sellar desde que se abre |
| `ends_at` | El mismo que `valid_until`, a 5 minutos (300 segundos) o menos. Con más, alguien podría abrir números ahora y sellarlos cuando le convenga |
| `tail_days` | 30, que es lo más que admite el contrato. Con menos se aparta de la receta (`short-tail`): una anulación que lleve ese número se podría dejar vencer (§8) |
| `meta` | La serie, un espacio, `#` y el número. Si las bases traen notas, además a cuáles anula y corrige (§7) |
| `first` | La tanda 1, sellada en la misma llamada: toda la lista, sin suplentes y sin retiros. Un solo lugar, con la etiqueta `Orden completo`. Con margen de 60 segundos |

**Siempre un solo lugar, también con pocos renglones** (§7.3 del protocolo). El orden no depende de cuántos lugares se graben, y el contrato graba el primero. Con un lugar por renglón, el comprobante le diría a quien quedó en espera que ganó el suyo.

Si `open` da `EventExists`, ese número ya se abrió. **No quiere decir que se sorteó.** No se abre otro: se mira qué pasó con ese (§8).

**El cierre es parte de la receta.** El comprobante de un evento sin cerrar nunca es verde, tampoco con una sola tanda (§13.2 del protocolo). Hay tres maneras:

- **(a) En la misma llamada que abre.** Un contrato chico llama a `open` y a `close`, y figura como el único aparato. Quien organiza firma una sola vez. Es la única excepción a no tener aparatos. Como la llamada viene por dentro de otro contrato, los bytes de su resultado se guardan ese mismo día: sin ellos el comprobante no se puede completar.
- **(b) Con una segunda firma** de quien organiza, cuando quiera, desde que se abrió.
- **(c) Solo.** Lo puede cerrar cualquier cuenta cuando pasó `ends_at` y media hora desde que nació el número. Por eso `ends_at` va corto.

El cierre va sin ausencias. En el libro no cambian nada: quien no puede se reemplaza con la regla (§5), y no con los suplentes del contrato. **Cerrar no graba.** Si se cierra antes del número público, después alguien tiene que grabarlo.

## 7. Corregir y anular

Un número no se borra ni se vuelve a abrir. Lo que se puede hacer es decir algo de él en las bases de un número **que se abre después**. Así queda sellado, con su fecha, y quien organiza no lo puede sacar. La red lo muestra mientras guarda ese número (§8).

**La nota se anuncia en la red.** Las bases las publica quien organiza, y podría guardárselas y mostrar la anulación solo si no le gustó lo que salió. Por eso el `meta` de la apertura dice a qué números anula y a cuáles corrige, de menor a mayor, sin repetir, separados por comas y sin espacios: `Bonos 2027 #7 anula 3,4 corrige 1`. Va siempre con esas palabras, sea cual sea el idioma de las bases, y si no anula o no corrige ninguno esa parte no va. **Un anuncio que no está escrito justo así no cuenta en ninguna de sus partes:** si uno solo de sus números no va, tampoco valen los otros. **Cuenta lo que se anunció,** con las bases a la vista o sin ellas. Una nota que está en las bases y no en el anuncio no cuenta, y ese número queda en amarillo.

**Una nota habla de un número menor que el que la lleva.** No vale una sobre sí mismo ni sobre uno más alto, aunque ese ya esté abierto.

**Una nota no saltea números.** Cuenta solo si, cuando se abrió el número que la lleva, **todos los que hay entre el que nombra y él ya estaban abiertos,** antes o en el mismo bloque. Si uno estaba libre, no cuenta nunca, tampoco si después se abre. Sin esto, quien organiza dejaría la anulación del 1 en el 5.000, donde nadie mira, y la mostraría solo si no le gustó lo que salió. Con esto alcanza con recorrer hasta el primer número libre: de ahí para arriba ninguna nota cuenta para los de abajo. Vale igual para anular y para corregir. Antes de abrir un número con notas se mira que no falte ninguno en el medio, porque el programa que lo abre no lo sabe.

**Una nota leída de un comprobante cuenta solo si alguien de afuera confirma esa apertura y su hora,** y el comprobante no es rojo. Confirma el historial de la red o un aviso suyo, consultado por quien comprueba, y nunca lo que el comprobante dice de sí mismo. Una apertura se puede firmar hoy con cualquier fecha y cualquier anulación: la red la rechaza, y el comprobante la muestra igual. Sin esto, quien organiza anularía un número con el resultado ya visto y le pondría una hora anterior al número público, sin dejar rastro en la red. **Lo mismo vale para la hora de apertura de cada número del medio.** Si falta confirmar una sola de ellas **no se sabe** si la nota cuenta, como en `cannot-tell` (§8): el número que nombra no se da ni por anulado ni por vigente, y no se muestra verde.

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
- `replaced_by`, en una anulación, es el número que lo reemplaza, posterior al anulado y no más nuevo que el que lleva la nota, o `null`. **En una corrección es siempre `null`:** ese número sigue valiendo, y nada lo reemplaza.

Ese texto se publica suelto, escrito como las bases, y su SHA-256 es la huella de la nota. En `notes` de las bases va cada una con `kind`, `number`, `reason`, `replaced_by` y `hash`, en ese orden. No más de 50, no dos del mismo tipo sobre el mismo número, y no más que las que entran en los 160 bytes del `meta`. El motivo ocupa hasta 1.000 bytes.

- **Vale la primera anulación de las que cuentan.** Es la del número más bajo, y también la que se selló antes, porque una nota posterior tuvo que encontrar abierto a ese número. Anular después el número que la llevaba no revive al otro.
- **Hasta que no se abre un número con la nota, no está anulado.** Un aviso en una página no es una anulación del libro.
- **También se puede anular un número que quedó libre,** y es la manera de explicar un hueco. Si alguien lo abre más tarde, ya nació anulado. De dos huecos seguidos, uno posterior anula solo el más alto. El otro se anula abriendo el más alto, con la nota adentro. Esa explicación dura en la red lo que dice §8, y después hacen falta los comprobantes.
- **Anular con el resultado a la vista es posible, y se ve.** La auditoría dice si la nota se selló cuando el número público ya había nacido. Si no pudo mirar el número anulado, dice que no se sabe. Con comprobantes es igual: se comparan la hora confirmada de la apertura que lleva la nota y la del número público del anulado, que sale de su sello. Si una de las dos no está confirmada, no se sabe.

## 8. La auditoría

Recibe la cuenta, la serie, desde qué número y hasta cuál, cómo mirar la red y, si se tienen, las bases y las listas publicadas. Si no se dice desde cuál, empieza en el 1. Los libres del final no son huecos. Recorre 1.000 por vez como mucho.

**Un libro más largo se mira por tramos.** Cada tramo habla solo de los suyos: una nota sobre un número anterior no la muestra, ni una lista repetida de otro tramo. Para saber si un número está anulado, por alto que sea, el tramo empieza en ese o antes y sigue hasta uno libre.

**Hasta dónde recorrer: hasta que el último dé libre.** Por la regla de §7, ninguna nota de más arriba cuenta para los que están antes de uno libre. Mientras el último recorrido no esté libre, uno que no se miró puede anular a estos, y el informe dice que falta seguir (`mustLookFurther`). Si un número tiene detrás 1.000 usados seguidos, un tramo que empieza en ese lo dice siempre, y no se termina de saber si está anulado.

**Que no falte seguir no quiere decir que no haya números más arriba,** y eso no se puede saber: siempre puede haber uno abierto más lejos. Ese no cambia a los de abajo, pero convierte en huecos los libres que hay en el medio. Conviene recorrer algo más que los números que publicó quien organiza.

**Con qué hora se miró.** El informe trae la de la red (`lookedAt`), la más vieja de todas las que usó. Si no es la de ahora, quien contestó está atrasado y puede faltar lo último. De cada número, todas las respuestas tienen que ser de ese bloque o de uno posterior: con un nodo atrasado se pregunta de nuevo, y si sigue así ese número queda sin saber.

| Estado | Qué pasó | Color |
|---|---|---|
| `free` | Nunca se abrió | Gris. Si seguía libre cuando ya se había usado otro más alto es un hueco, y pide una explicación |
| `opened-not-sealed` | Se gastó el número sin sellar ninguna lista. No hay resultado | Amarillo |
| `sealed-waiting` | Sellado, y el número público todavía no nació | Gris |
| `sealed-not-recorded` | El número público ya nació y nadie lo grabó. **El resultado existe,** y se calcula con la firma de esa ronda | Amarillo, con quiénes salieron |
| `drawn-not-closed` | Sorteado, falta cerrar | Amarillo, con desde cuándo lo puede cerrar cualquiera. Si selló más de una tanda no da la hora: depende de la última |
| `drawn-once` | Sorteado y cerrado | Verde |
| `could-draw-more` | Se abrió con más de una tanda permitida | Rojo, aunque se haya cerrado con una sola |
| `unknown` | No se pudo mirar | Ninguno. Se dice, con el motivo |

Un número anulado baja de color mientras la red guarde la nota, y lo dice «Lo que cambia el color», más abajo.

**La marca de la clave no alcanza.** `durable_key_used` contesta que sí con un número abierto y nunca sorteado, y con uno que admite 64 tandas. Se miran el evento y su tanda, y si la red ya los borró, sus avisos. Si los avisos no contestan, queda `unknown`, y se dice que se usó. Los avisos tienen que llegar hasta el bloque en que la marca dijo que sí. Si ese bloque es posterior al de la lectura del evento, el evento se lee otra vez: se pudo abrir en el medio, y no está borrado.

**Lo que nadie grabó tiene resultado.** Decir que no hay le sirve justo a quien no le gustó lo que salió. Si no se consigue la firma de la ronda, el estado es el mismo y se dice que falta la firma, no que falta el resultado. Con una lista de más de 100.000 renglones la firma ni se pide: el informe lleva `too-many-lines`, y lo que se dice es que la cuenta no se hizo.

**`unknown` nunca se convierte en otro estado.** Pasa si la red no contesta (`could-not-look`), si el número se usó y ya no hay ni estado ni avisos (`already-gone`), o si lo que contestó no cuadra consigo mismo (`does-not-add-up`). De uno así vale solo lo que dijo su apertura, si se la leyó: a qué hora fue, qué notas anunció, y la huella de las bases y de la lista, que se comparan con las publicadas como en cualquier otro. Si no se la leyó, los papeles van como `not-compared`. Lo demás no se dice, tampoco que no selló.

**Un servidor lleno no es la red caída.** Cada pregunta que no contesta, o que contesta un nodo atrasado, se repite después de esperar 1, 2, 4, 8, 16 y 32 segundos. Son 63, y alcanzan para llegar al minuto que sigue si el servidor atiende tantos pedidos por minuto. Si ni así, las que siguen no esperan hasta que alguna conteste, para terminar: con la red caída se tarda cerca de un minuto en saberlo. Los que no contestaron se miran otra vez al final, también si se supo que el número se usó y falló lo demás, y si varios seguidos fallan de nuevo no se insiste con el resto. La segunda mirada reemplaza a la primera solo si no sabe menos: un resultado que ya se vio no pasa a `unknown`, y si las dos saben lo mismo vale la de la hora más nueva. **Lo que ya contestaron no se vuelve a preguntar:** los papeles de un número y la firma de una ronda, una vez que llegaron, valen para las dos miradas. Así un rojo no pasa a verde porque la segunda vez la lista no llegó. Un número libre seguido solo de números que no se pudieron mirar es un hueco posible, y va aparte (`maybeHoles`).

**Cuántos pedidos hace.** Un número libre cuesta 3, así que 1.000 son 3.000. Van 4 a la vez, que es lo que [Stellar aconseja](https://developers.stellar.org/docs/data/apis/rpc/admin-guide/prerequisites#network-access) admitirle a cada uno, y con un tope por minuto se avanza a ese paso: con 300 por minuto, 1.000 números llevan unos diez minutos. **Los avisos se leen una sola vez para todos los números,** de a una página: unas 12 por los 7 días, y una más por cada 1.000 avisos del contrato, que son también los de otras cuentas. Cada página que llegó queda leída. Si una no llega se espera y se pide esa, nunca otra vez desde la primera, y si se acaba la espera, el número que sigue la pide desde ahí. Está probado con una red de mentira: 1.000 números libres con 300 por minuto y 200 con 60 por minuto y con 10 por segundo, y series cortas de números sorteados, con sus avisos vivos y con todo lo demás borrado, con 10 y 20 por minuto y con 2 y 10 por segundo. Ningún número quedó sin mirar. Con un servidor que corta por más de un minuto los que falten quedan en `unknown`: se los recorre otra vez, por tramos, más tarde o en otro servidor.

**Se puede auditar mientras se abre.** Cada número se mira en un momento distinto, y uno que figuraba libre se pudo abrir después. Por eso un hueco es solo el que estaba libre a una hora igual o posterior a la de la apertura de otro más alto. Si de ese otro se supo que se usó y no a qué hora, no alcanza, salvo que la red ya lo haya borrado: entonces se abrió mucho antes. Los demás libres con uno usado más arriba se miran otra vez, y si no se puede, son huecos posibles.

**Cuánto tiempo se puede mirar.** El evento vive en la red los días de `tail_days`, 30 en la receta, y con los bloques de hoy cerca del doble. Los avisos duran unos 7 días. Después queda la marca, que no se borra nunca y dice que el número se usó, y hace falta el comprobante de ese número. **La auditoría no lee comprobantes:** de un número que la red borró contesta `already-gone`, y los comprobantes se miran aparte, uno por uno, como dice el final de esta sección. **El comprobante de cada número se guarda y se publica el mismo día.**

**Una anulación se ve mientras la red guarda el número que la lleva y todos los del medio.** Con una corrección es igual.

- **Si se borró el que la lleva** (`already-gone`), la auditoría ya no sabe qué anunció. **El anulado vuelve a verse como si no lo estuviera, verde si se sorteó y se cerró,** y solo dice que podría tener una nota que no se leyó (`mayHaveNotes`).
- **Si se borró uno del medio,** ya no se sabe si estaba abierto cuando se selló la nota (§7). La anulación deja de contar y queda a la vista como dudosa (`cannot-tell`). El número que nombra no se muestra verde: baja a amarillo.
- **Un hueco explicado también vuelve a figurar sin explicación,** con la nota dudosa al lado si todavía se la puede leer.

**Quien organiza puede elegir cuál se borra primero.** Cualquiera estira la vida de una entrada, también él ([protocolo-v3.md](protocolo-v3.md) §5.4): estira las del anulado y deja vencer la del que lo anula. Y con un `tail_days` de 1 pasa en unos días. Así podría anular antes de saber qué sale y decidir después si la anulación se sigue viendo. El `tail_days` corto se marca mientras el número vive, y después no queda nada que marcar. **Por eso quien audita guarda el comprobante de todo número con notas el día en que lo ve,** y no da por no anulado a uno que tenga `mayHaveNotes`.

Después hacen falta los comprobantes del que la lleva y de todos los del medio, que dicen qué anunció y a qué hora se abrió cada uno, cada uno comprobado como el de su número y confirmado por la red (§7). Si falta uno o no está confirmado, no se sabe. Las bases publicadas no alcanzan. **Por eso se guardan los de todos los números, y no solo el del que anula.**

**Lo que cambia el color.** Manda el peor. Lo que es `unknown` sigue sin color.

| Qué | Color |
|---|---|
| Las bases o la lista publicadas no son las que se sellaron (`not-the-sealed-ones`, `not-the-sealed-one`) | Rojo |
| Las bases son las selladas, y son las de otra serie o de otro número (`of-another-number`) | Rojo: quien abrió ese número selló otra cosa |
| Las bases son las selladas, y no se leen como dice §4 (`unreadable`) | Amarillo como poco |
| La lista sellada no vale para el libro (§3), con las bases publicadas o sin ellas (`not-a-list-of-the-book`) | Amarillo como poco |
| Las bases no hablan de esa lista, o el sorteo se apartó de la receta de §6, también en los días de guarda (`short-tail`) | Amarillo como poco |
| Se ve que el número está anulado (§7), antes o después de su número público, o hay una anulación que no se sabe si cuenta | Amarillo como poco. Un número libre y anulado sigue gris: es un hueco explicado |
| No se pudo buscar si se declararon ausencias (`could-not-look`) | Amarillo como poco |
| Las bases o la lista no se publicaron (`missing`), no se pudieron traer (`could-not-look`), o no se compararon (`not-compared`) | No cambia, y se dice cuál de las tres. `not-compared` es de una auditoría hecha sin los papeles, de un número libre, de uno del que no se leyó la apertura o de una lista sin nada sellado: no dice si se publicaron |

**Las ausencias** no cambian quién sale en el libro, y declararlas se aparta de la receta: amarillo. El estado del evento no las guarda. Van en el aviso del cierre, que dura unos 7 días. Si ya no está, el informe dice que no se vieron (`not-seen`), y no que no hubo. Si no se lo pudo buscar dice `could-not-look`, y conviene auditar otra vez. Con el mismo cierre, ese número puede dar amarillo la primera semana y verde con `not-seen` después.

**El resultado que muestra es sin sacar a nadie,** porque quién no puede no está en la red. De una lista de más de 100.000 renglones no se rehace la cuenta: si alguien la grabó, muestra lo grabado y dice que no lo comprobó. Rehacer una de 100.000 ocupa unos segundos de cuenta por número: una página lo hace aparte, en un worker, para no quedar trabada. **El informe guarda el orden entero y el resultado de cada número que rehace,** y con cientos de listas así se puede quedar sin memoria y cortarse sin contestar. Una serie de ese tamaño se recorre primero sin los papeles, que alcanza para los estados, los huecos y las anulaciones, y después se rehace de a un número.

**Lo que esta auditoría no ve.** Las etiquetas de los lugares, si la lista se selló en la misma llamada que abrió, y hasta cuándo valía el pedido (`valid_until`): el estado no los guarda. Ninguna de las tres cambia quién salió. Las mira quien rehace el número con sus papeles (§9) y el comprobante.

**Encima del estado,** sin cambiarlo:

- **Anulado** (§7): por cuál número, cuándo, y si el número público ya había nacido, o que no se pudo saber. Por qué y cuál lo reemplaza, si se tienen las bases. Si además hubo resultado se muestran los dos datos, y vale la anulación.
- **Corregido** (§7).
- **Notas que no cuentan** (`looseNotes`), con el número que faltaba en el medio. `skips-a-number` es que todavía no estaba abierto (§7). `cannot-tell` es que de ese número no se supo cuándo se abrió, y entonces no se afirma que la nota valga ni que no.
- **Podría tener una nota que no se leyó** (`mayHaveNotes`), si antes del primer libre que le sigue hay uno del que no se pudo leer su anuncio, o si la recorrida terminó sin llegar a uno libre. El último recorrido lo lleva siempre. **No cambia el color:** uno verde con esta marca se sorteó bien, y no se sabe si después se anuló. Quien muestre el color muestra también la marca.
- **Se abrió después que uno mayor:** un hueco que se llenó más tarde.
- **La misma lista que otro número:** no es una falta, y es donde conviene mirar. Es la huella idéntica: una lista con una letra cambiada no se avisa (§1).

De la red se cree lo mismo que en el resto del proyecto ([amenazas.md](amenazas.md)): que el nodo al que se le pregunta no miente. Lo grabado, además, se compara con lo que da la cuenta.

### El comprobante de un número

**Un comprobante verde puede ser de otro evento.** `verificar.html` y la revisión de §13.2 del protocolo no conocen las series: dicen que ese sorteo está bien, y no que sea el 3 de «Bonos 2027». Puede ser el de otro número, otra serie u otra cuenta, y quien organiza lo puede presentar cuando la red ya borró el de verdad. Antes de creerle se comprueba, en este orden:

1. **Es de ese número.** La red y el contrato son los que se publicaron (§1): el número del evento no los nombra, y el mismo se puede ensayar en la red de prueba hasta que guste. Y el número del evento es el de §2, calculado con **la cuenta y la serie que se publicaron antes de abrir el 1,** nunca con las que diga el comprobante, y con el número que se busca. Si no, es rojo y no se mira más. Y **alguien de afuera confirma que esa apertura entró a la red:** el historial o un aviso. Si nadie la confirma, si vino por dentro de otro contrato y nada ata sus bytes, o si el comprobante no trae con qué leerla, no se sabe si es de ese número. Es amarillo como poco, y no se dice nada más de él.
2. **El comprobante está bien.** Vale su color, y lo que sigue solo lo puede empeorar.
3. **Siguió la receta de §6,** con todos los argumentos de la apertura, sin ausencias, con la etiqueta `Orden completo`, con una lista que valga (§3) y con la tanda sellada en la misma llamada. Uno abierto con 64 tandas y cerrado con una tiene un comprobante verde. Si se apartó, o si no selló nada, amarillo como poco. Con un comprobante rojo, sin cierre, que no se pudo rehacer hasta el final o con alguna transacción que nadie de afuera confirma, se dice lo que se vio y que falta mirar el resto (`recetaEntera` en falso), y no que no hubo sello ni ausencias. De un sello aparte o de un cierre que nadie confirma tampoco se dice en qué se apartó. Un cierre que se firmó y no entró a la red no cuenta nada: al número de tandas que dice no lo comprobó el contrato.
4. **Las bases publicadas son las que selló** (`terms`), y hablan de esa lista. Los colores son los de la tabla de arriba. Sin las bases se sabe que es ese número, y no con qué regla se lee ni si se publicaron (`not-compared`).
5. **Su `meta` es el de ese número.** De ahí sale a cuáles anula y corrige. De un comprobante rojo no se toma ninguna nota ni ninguna hora. Si lo único que no va son las bases publicadas (paso 4), la nota cuenta igual: vale lo que se anunció (§7).

**Quién confirma cada cosa.** Nada de lo que solo dice el comprobante se da por cierto. «Afuera» es el historial de la red o un aviso con la hora de su bloque.

| Lo que contesta | De dónde sale | Quién lo confirma | Si nadie lo confirma |
|---|---|---|---|
| `esEse` | La cuenta, la clave y la apertura | Lo que se publicó antes del número 1, y afuera, que la apertura entró | `null`. Es `false` si el propio comprobante es de otro número |
| `receta`, lo de la apertura | Sus argumentos | Afuera, por el hash de esa transacción | Vacía |
| `receta`, lo del sello: la lista, las etiquetas y si se selló aparte | La huella que se selló | Afuera: la apertura, o la transacción del sello si fue aparte | No se dice |
| `receta`, las ausencias | El cierre | Afuera, la transacción del cierre | No se dice |
| `recetaEntera` | Todas sus transacciones | Afuera, cada una | `false` |
| `bases` | La huella `terms` de la apertura, contra las bases publicadas | Afuera, la apertura | `not-compared` |
| `anuncia` | El `meta` de la apertura | Afuera, la apertura | `null`, también si el comprobante es rojo |
| `abierto` | La hora del bloque de la apertura | Afuera, nunca la que trae el comprobante | `null`, también si el comprobante es rojo |
| `color` | Lo peor de todo lo de arriba | La revisión del protocolo, que sin algo de afuera no da verde | Amarillo como poco |

Lo hace `comprobanteDelNumero`. **No dice si ese número está anulado:** eso lo dicen los comprobantes de los que siguen, hasta el que lleva la nota, comprobados igual. Con el `anuncia` del que la lleva y el `abierto` de él y de cada uno del medio se aplica la regla de §7. **Un `abierto` en `null` es «no se sabe»,** y no que no haya nota. Con la hora puesta, un `anuncia` en `null` es un `meta` que no está escrito como pide §7, y ese no anuncia nada.

## 9. Rehacer sin red

Con la lista, las bases, los argumentos de la apertura, la firma de la ronda, la hora del sello y quiénes no pueden, se rehace todo sin internet. **Lo mejor que se puede contestar es que las cuentas cierran** (`adds-up`), y nunca que el sorteo vale. La hora del sello la trae quien entrega la carpeta. Con una hora de ayer, el número público ya se conocía, y se prueban listas hasta que sale quien uno quiere. Esa carpeta cierra igual que una de verdad.

**Lo que se comprueba, en este orden.** Las bases se leen como dice §4, y si no se leen no se sigue. Después:

1. La clave es la de esa serie y ese número, y `terms`, la huella de esas bases.
2. Los argumentos siguen la receta de §6, también `not_before` y `valid_until`, y `meta` es el que sale de las bases.
3. La lista vale (§3), y su huella y su cantidad son las que se sellaron.
4. Las bases hablan de esa lista: tantos renglones y tantas personas, y una regla que vale para ella (§5).
5. Las etiquetas del sello son la de §6.
6. El contrato habría aceptado esa apertura a la hora que trae la carpeta. De esa hora sale la ronda.
7. La firma es la de esa ronda.
8. Cada persona que no puede está en la lista, escrita igual.

Si algo no da, la respuesta es `does-not-add-up`, con todo lo que se encontró hasta donde se pudo seguir, y sin ningún resultado. El margen de 60 segundos no se exige: es un consejo de la receta, y el contrato admite otros.

**La carpeta no sabe si el número está anulado.** Tampoco si es de ese libro, ni si su lista y sus bases son las que se sellaron en la red. Por eso la respuesta trae siempre las seis cosas que faltan (`needsTheNetwork`), y quien la muestre no puede decir que falta solo la hora.

**La cuenta y la serie las trae la carpeta.** La de un libro paralelo, abierto con otra cuenta o ensayado en la red de prueba, está en la red y coincide en todo lo demás. Por eso lo primero no se compara con la red, sino con lo que se publicó antes del número 1 (§1).

**Lo único que prueba cuándo se selló es la red,** y que el número esté abierto con esa lista y esas bases no alcanza. **La hora elige la ronda, y la ronda, quién sale:** con la lista, las bases y los argumentos de verdad y una hora corrida tres segundos, las cuentas cierran y sale otra persona. Se comprueban seis cosas:

- **Que sea de ese libro** (`published-book`). El `id` de la respuesta es el de §2 calculado con la cuenta y la serie publicadas y con el número que se busca, nunca con los de la carpeta. Y lo que sigue se mira en la red y en el contrato publicados. Si no, no se mira más.
- **La huella de la lista y su cantidad** (`list`).
- **La huella de las bases** (`bases`).
- **La ronda de su tanda** (`round`) con la que dio la cuenta. La auditoría la muestra por la hora en que nace (`numberAt`), que es una sola para cada ronda.
- **El elegido** (`selected`), si ya está grabado, con el primero del orden (`order`).
- **Que no esté anulado** (`not-voided`, §7), recorriendo la serie con la auditoría desde ese número hasta uno libre. Tiene que darlo sin anulación (`void`) y además sin nada que no se haya leído: `mustLookFurther` y `mayHaveNotes` en falso, y ninguna anulación entre las dudosas (`cannot-tell`). Si algo de eso falta, **no se sabe si está anulado,** y lo dicen los comprobantes de los que siguen (§8). Tampoco puede dar rojo ni apartarse de la receta (`recipe` vacío).

**Si no da una de las cinco primeras, la carpeta no es la de ese número.** Si la red dice que no tiene ninguna tanda, tampoco: ahí no se selló nada. **Si no da la última, puede ser la de ese número, y no se la da por vigente:** está anulado, no se sabe si lo está, o se apartó de la receta. Se dice cuál de las tres. Si la red ya lo borró, hace falta su comprobante, con todas sus transacciones confirmadas (`recetaEntera`, §8).

**No sirve comparar la hora en que se abrió.** Se puede abrir sin sellar, esperar a ver qué habría salido y sellar después: la hora de la apertura coincide con la de la carpeta, y la ronda es otra. Con otro margen pasa lo mismo. Por eso se compara siempre la ronda.

**Quiénes no pueden no lo prueba nadie, tampoco la red.** Con un número de verdad, marcando que no pueden todos los que van antes, sale el que uno quiere y las cuentas cierran. Por eso la respuesta trae siempre tres cosas juntas: el resultado, quiénes se sacaron por la palabra de quien entrega la carpeta (`onTheirWord`) y qué daba sin sacar a nadie (`ifEveryoneCould`). Quien muestre una muestra las tres.

## 10. Los casos

[vectors-libro.json](vectors-libro.json) trae claves, órdenes de lista, bases, notas y sorteos de las tres reglas con 2, 10, 300, 301 y 1.000 renglones, con grupos y participaciones, unas bases en el tope de sus textos, y lo que no vale con su código. Los escribe `scripts/vectores-libro.mjs` con el módulo, y los rehace `scripts/rehacer-libro.mjs`, hecho aparte desde este documento y sin importar nada de `src/`.

## 11. En la red de prueba

El 25 de diciembre de 2026, con `node scripts/libro-en-la-red.mjs --media-hora`, el contrato `CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW` y dos cuentas nuevas. Organiza `GDR6WWIC3YYNMKTVY7NCAGNDI2YM7XPGQG7ASW6VJRE2YHWP2756RQ5I`, con la serie «Bonos 2027» y 18 renglones de 13 personas.

| Número | Qué dijo la auditoría |
|---|---|
| 1 | `drawn-once`, verde. Lo cerró quien organiza con una segunda firma, y su comprobante da verde |
| 2 | `free`, y es un hueco |
| 3 | `opened-not-sealed`, amarillo |
| 4 | `sealed-not-recorded`, amarillo, con las trece personas y su sala. Anulado por el 7, después de su número público |
| 5 | `drawn-not-closed`, amarillo. A la media hora lo cerró otra cuenta y pasó a `drawn-once`, verde |
| 6 | `could-draw-more`, rojo |
| 7 | `sealed-waiting`, gris |
| 8 | `free`, y no es un hueco |

Después alguien grabó el 4, y el contrato eligió lo mismo que había calculado la auditoría. Siguió anulado. Con la red cortada a mitad de la recorrida, los que faltaban dieron `unknown`.

Las bases del 4 usan `split`, y después de esta corrida sus palabras sumaron la frase de las participaciones, que se corrigió una vez (§5). La huella que selló el 4 es la de las palabras de antes: con las de hoy da otra.

| Número | Qué | Transacción |
|---|---|---|
| 1 | Abrir | [`4951f902…`](https://stellar.expert/explorer/testnet/tx/4951f902f3237d945eff8f5bbfb3cadcee6b1ed32366ac7b7b3b58b8793f76e8) |
| 3 | Abrir | [`36e7d3a1…`](https://stellar.expert/explorer/testnet/tx/36e7d3a151c989170c06f88f1316a49c986f8382c8c486bcf4c2a64011950357) |
| 4 | Abrir | [`6e193d6a…`](https://stellar.expert/explorer/testnet/tx/6e193d6a548cb0d10d95bd267aec72aeef3e9bb090d6bbd3b4f4736e4150352d) |
| 5 | Abrir | [`0e72f8dc…`](https://stellar.expert/explorer/testnet/tx/0e72f8dcc98224f32b56ddefe719c02a4958621f2f7c52f7f35d122818a8aade) |
| 6 | Abrir | [`96c03e1f…`](https://stellar.expert/explorer/testnet/tx/96c03e1fa6db4624ae87bff7c8cd65bba8e19eff116f412624700f31883701b2) |
| 1 | Abrir otra vez, y da EventExists | [`50fe2dc6…`](https://stellar.expert/explorer/testnet/tx/50fe2dc627b84958090ad73816f1159ca44b19709c4cb56ab113a83ea9d4c43d) |
| 1 | Grabar | [`b8dca846…`](https://stellar.expert/explorer/testnet/tx/b8dca846b805bd9d00f836ae8647fb681bda7e1c12518679d9ac91297efffe68) |
| 1 | Cerrar | [`682fd1ec…`](https://stellar.expert/explorer/testnet/tx/682fd1ec4a3af2dea7d3acc9eec48d245a6ced452e6ea48ed5550d1cc75ceb07) |
| 5 | Grabar | [`1d68f8aa…`](https://stellar.expert/explorer/testnet/tx/1d68f8aac588a1d36d16bb6e55ac37c7321df3a5e28b60fd8fe90cb7d6e29d5d) |
| 7 | Abrir | [`98a13eb9…`](https://stellar.expert/explorer/testnet/tx/98a13eb9f1e11095e15c40f1af12e34dcd02b114de766fab68274191047f497f) |
| 4 | Grabar | [`7741d96f…`](https://stellar.expert/explorer/testnet/tx/7741d96f3cfb1c588e4543ab5b107402684b0f7174cc28cf677af8976d5dcd63) |
| 5 | Otra cuenta la cierra antes de tiempo, y da NotOperator | [`9c66a13a…`](https://stellar.expert/explorer/testnet/tx/9c66a13aca3c16a9351a95ec857e776f6ed110019eb8e92f81ab68ca2766fe35) |
| 5 | La cierra otra cuenta, a la media hora | [`98ecb01a…`](https://stellar.expert/explorer/testnet/tx/98ecb01a471b9275646bb461fcb2b5abb9b0aa834671ea363ef175d0cb38bdb7) |

**Lo que falta comprobar en una red pública:** una serie larga, porque la más larga que se recorrió ahí es esta, de 8 números. Que los avisos de cada número cuenten lo mismo que su estado. El guion lo compara ahora número por número, y eso se sumó después de esta corrida: hasta que se repita, está probado con una red de mentira. Y la manera (a) de cerrar, con un contrato que abre y cierra en la misma llamada, está probada con el contrato en memoria, con las dos cosas en una sola transacción, y con la revisión de los comprobantes. Falta el contrato que haga esa llamada. La red de prueba se borra cada tanto, y con ella estas transacciones.
