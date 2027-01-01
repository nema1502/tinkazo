# Piñata

Adentro de la piñata hay un dulce para cada quien, menos uno. En su lugar hay una estrella. Con cada palo vuelan dulces a las manos de su gente: cada quien salta, ataja el suyo, y se le prende. Quien ya tiene el suyo no juega más: se queda en el patio, en penumbra y con su farolito encima. Cuando faltan dos personas la piñata se abre: la estrella y el último dulce suben al cielo, bajan bailando juntos, y a quien ataja la estrella todos le echan mistura.

**Identificador:** `pinata` · **Probalo:** [tinkazo.app/?demo=pinata](https://tinkazo.app/?demo=pinata) · **Agregado:** 28 de septiembre de 2026 · **Contada de nuevo:** 22 de diciembre de 2026 (issues 773 y 775)

## Por qué una piñata

Porque es la fiesta más reconocible de Latinoamérica y porque tiene suspenso de fábrica: todo el mundo sabe que algo va a caer y nadie sabe cuándo se abre. La historia de la tarjeta cita su fuente, el INAH de México. La de siete picos es la clásica. La estrella de adentro es nuestra: no la contamos como una costumbre de ningún lado. "Atajar" y "mistura" sí son palabras de acá, y las dos están en el Diccionario de americanismos: [atajar](https://www.asale.org/damer/atajar) y [mistura](https://www.asale.org/damer/mistura), los papelitos que en las fiestas la gente se echa encima.

Y el relato viene solo: "¡Dale, dale, dale! ¡No pierdas el tino!". Es la palabra de la sala: **¡DALE, DALE, DALE!** sale grande en la escena 0,6 s antes del primer palo, para que la sala la lea sola y ya la grite cuando pega, y otra vez al entrar al último tramo, con el palo que sigue al antepenúltimo golpe (`horasDeLaPalabra`, en `pinata-plan.ts`). No antes de cada palo: al final van a 0,75 s y la palabra taparía los dulces ([juegos.md](../juegos.md#la-palabra-de-la-sala)). En un celular, la ficha grande de alguien que se va mientras está la palabra se apaga en su lugar, para no pasarle por detrás.

## La historia, en orden

En segundos de juego, con 12 personas y sin estirar.

| Cuándo | Qué se ve |
|---|---|
| 0,0 | La estrella, gordita y dorada, flota arriba de la piñata que sube. Es la única estrella de la escena. A quien pega, vendado, le dan tres vueltas |
| 1,3 | Entran los dulces en remolino: uno por persona, menos uno. "¡11 dulces y una estrella!" |
| 2,3 | Entra la estrella, y la piñata se prende por adentro |
| 3,5 en adelante | Los palos. Cada dulce sale por el lado de su persona y en 0,55 a 0,7 s está en sus manos. Es de papel crema, igual para todos, y recién ahí toma el color de su dueño y se prende. La piñata pierde flecos, y por las rajaduras sale cada vez más luz |
| 0,7 antes de cada dulce | La luz cae sobre la persona a la que le toca, con su nombre en grande. Los nombres de quienes siguen no se apagan. Cuando lo ataja se le prende encima un farolito, que queda hasta el final, y su persona queda en penumbra: ya no juega. El relator dice "¡Ana ya tiene su dulce!" ([Cómo sale cada persona](../juegos.md#cómo-sale-cada-persona)) |
| A quien pega le cae el suyo | Le queda en la cabeza, que con la venda no lo ve venir. Alguien que todavía no tiene su dulce corre a su lado, el palo va de una mano a la otra y la venda pasa con él. Quien pegaba toma su dulce y corre al lugar que quedó libre. El palo siguiente espera 1,8 s, para que se vea entero |
| Un palo al aire | Quien tiene la cuerda la sube de un tirón: la piñata se escapa |
| Quedan dos | Salen al frente, cada una por su lado y sin cruzar por donde se mece la piñata |
| El susto | Después del último palo y antes de la rotura, cuando ya nadie está atajando, un dulce se asoma y no sale. A esa persona le toca como a las demás, con su luz y su ficha, se agarra la cara (si es quien pega, se sube la venda con la otra mano, sin soltar el palo) y, cuando el dulce vuelve a entrar, la ficha se pone verde. En ese arco la rotura espera hasta 2 s más |
| La rotura | Se abre. La estrella y el último dulce suben por encima del papel picado y las dos personas corren al medio |
| 0,6 a 0,85 después | Las luces se quedan quietas, y todas las caras miran para arriba. El patio baja apenas, al 80 % |
| Hasta 1,9 | Bajan bailando una alrededor de la otra |
| Hasta 2,2 | Silencio, y cada luz va a sus manos |
| El golpe | Quien gana queda de oro, con la estrella en alto. El último dulce se prende en las otras manos. Y la mistura: de todas las manos salen papelitos que le caen encima y quedan en el piso |

## Lo que la piñata hace a propósito

**El palo no decide nada.** El orden en que salen los dulces está sembrado con la ronda (`quienesCaen`, en `pinata-plan.ts`). Quien pega es alguien de la lista y sale de los nombres, nunca del resultado: puede ser quien gana, y entonces suelta el palo y corre al medio como cualquiera. Si le toca un dulce, le queda en la cabeza, porque no lo ve venir. Queda en penumbra como los demás y, cuando ya se abrió y tiene las manos libres, lo toma y se lo queda.

**No se sabe quién gana hasta el golpe.** Hasta 0,3 s antes, las últimas personas y las luces hacen lo mismo. El contador sigue en 2, porque la del último dulce lo ataja con el golpe y no cuando la piñata se abre. El 3D no recibe quién gana: para quién es cada luz le llega cuando ya baja a sus manos.

**Es el único juego con papelitos.** Lo suyo es el dulce que se ataja y se prende en las manos, la estrella que baja bailando y la mistura. El patio nunca se apaga: el apagón y la luz que lo prende todo son de la ruleta.

| Arco | Qué pasa |
|---|---|
| Susto | En los últimos palos se asoma el dulce de una de las últimas personas, que estira las manos, y vuelve a entrar: la mitad de las veces es quien gana |
| Remontada | Dos palos al aire antes de los últimos |
| Duelo | La espera más larga antes de que se abra |
| Tapada | Nadie nombra a las dos que faltan hasta que se abre |

## Con varios premios

Hay tantas estrellas como premios, y el juego no dura más que con una: lo comprueba `pinata-plan.test.ts` con 3 a 200 personas y hasta 60 premios. Quedan las personas que se llevan una estrella y una más, que se queda con el último dulce. Nadie que tiene premio ataja un dulce antes, así que nadie queda a mitad de camino.

Con pocos dulces que soltar (poca gente, o casi tantos premios como personas) hay pocos palos, y ni estirado 2,2 veces (`src/estiramiento.ts`) llega a la duración elegida: entre dos personas dura 29 segundos en Normal y en Épico. El juego no cambia, y el selector dice lo que va a durar de verdad (`pinata-duracion.ts`).

| Premios | Cómo bajan las estrellas |
|---|---|
| 1 | Con el cartel |
| 2 o 3 | La tercera a 0,8 s del cartel, la segunda a 0,4 y la primera con él |
| 4 a 10 | Una ola pareja en el último segundo, con todas en el medio. En una pantalla parada, cada quien en su grada |
| Más de 10, o más de la mitad de la gente | Las tres primeras con su golpe, y el resto junto, a 1,2 s |

Todas quedan de oro con su nombre, y solo la primera lleva resplandor. Si se llevan una todos, no hay último dulce.

## La gente

Cada muñeco es alguien de la lista, el mismo que tiene en la lista y en el resultado (`src/games/tres/gente/`). El lugar sale del puesto en la lista y de nada más (`repartir`, en `pinata-ronda.ts`).

| Pantalla | Dónde se paran | Cuántas se ven |
|---|---|---|
| Ancha | Dos alas y el centro libre: una fila adelante, una en la banca, y el resto detrás de la mesa y en los arcos | 64 en la calidad alta, 48 en la media, 20 en la baja y 12 en la mínima, y quien pega |
| Parada | Unas gradas, tres por fila a la derecha y dos a la izquierda | 18, 18, 14 y 9 |

El dulce de quien no entra en la pantalla vuela hacia la sala. Si es de las últimas personas, entra corriendo.

**En una pantalla parada, quien ya tiene su dulce le deja el lugar a quien espera.** En las gradas entran dieciocho. Quien ataja el suyo lo abraza un momento, baja de un salto por encima de las filas de adelante y se va corriendo con él por su costado. Recién entonces, por ese mismo lado, entra corriendo quien sigue en la lista (`siguienteEspera`) y salta a su lugar. Nadie desaparece ni aparece adentro de la pantalla, y la cantidad de gente no cambia. En una tablet o un celular bajo se ve más a los costados, y las dos puntas van más afuera (`puntasDelRelevo`).

- Se van juntas hasta tres de un mismo costado, y esperan lo que haga falta para no tocarse entre ellas, ni a quien pasa el palo, ni a quien está en su lugar (`relevosDe`).
- Cada relevo se decide a su hora y con lo que se sabía a esa hora. Si baja la calidad, la pantalla gira y vuelve, o se pierde la placa de video y la vista se arma otra vez, están las mismas personas en los mismos lugares. Si la placa no vuelve, el show sigue en el mundo sin WebGL (`src/games/mundo/vista.ts`), que acomoda a la gente a su manera: siguen las mismas en juego, en otros lugares.
- Cerca del final ya no empieza ninguno, así quien entra llega a su lugar antes de que se abra la piñata (`hayTiempoDeRelevo`).
- Quien entra sale de la lista, nunca del resultado. Si le está por caer su dulce se la saltea, así nadie lo ataja antes de haber entrado: se mira solo lo que tarda el relevo, y a quién no le cae nunca no se sabe acá.
- Eso dice algo por un momento: quien entra no ataja en los 2,7 s que siguen a que se decide su relevo, aunque ya haya llegado a su lugar. Contado en seis mil rondas por cantidad, con el calendario de los palos y sin dibujar: al decidirse gana cerca de dos veces lo que el promedio de quienes quedan, con 40 y con 60 personas, y con 200, unas tres, porque las demás incluyen a las que están por atajar. Mientras corre, entre 1,25 y 1,7 veces, y al llegar, entre 1,1 y 1,2. Pasados los 2,7 s gana tan seguido como cualquiera de las que siguen (entre 0,99 y 1,02 veces), y entre las últimas personas da lo mismo haber entrado por relevo o haber estado desde el principio.
- Las que pueden entrar se moldean antes, de a una pieza por cuadro, y con cada bloque que entra se suman las que siguen. Con doscientas personas ninguna se moldea en el cuadro en que aparece.
- Si la compu o el celular se cansa, quien entró por relevo descansa igual que quien le dejó el lugar.
- En las gradas va con el detalle de lejos. Si después corre al medio se ve con todo el detalle, igual que quien estaba desde el principio.

Lo comprueban `pinata-ronda.test.ts`, con todos los lugares, y `pinata-3d-baja.test.ts`, cuadro por cuadro. En una pantalla ancha entran casi todas y no hace falta.

**Cuánta gente entra se decide al empezar.** Si la calidad baja a mitad del juego, siguen las mismas personas, en su lugar y con su ropa, dibujadas con menos detalle. También si se pierde la placa de video y la vista se arma otra vez, que pasa una sola vez por show. Solo al girar la pantalla entra otra cantidad, la de esa forma, y al volver están las del principio. Lo comprueba `pinata-3d-baja.test.ts`.

**Bajar la calidad alivia de verdad, aunque sigan todas.** Con 60 personas, en la calidad baja y en la mínima el patio pide cerca de una vez y media lo que pedía cuando se quedaban 20 o 12, en triángulos y en procesador. En el festejo, que es corto, el procesador hace cerca del doble, y en la mínima, dos veces y media: ahí se ve a todas echar mistura. Sale de lo que no se nota:

- También quien pega y quien entra tarde van con menos detalle.
- Si hay más gente de la que entra en esa calidad, quien solo espera se mueve menos veces por segundo, y menos todavía quien ya abraza su dulce (`RITMO`, en `pinata-3d-ronda.ts`). Quien ataja, corre, pega o tiene una luz se mueve en cada cuadro. En el festejo, también las de adelante, y las de atrás nunca menos de 12 veces por segundo. Si el patio empezó en esa calidad, no descansa nadie.
- En la mínima, los dulces y los focos llevan menos caras.
- La mistura sobre quien gana vuela siempre: si no alcanza un papelito para cada quien, los echan las de adelante.

**Las versiones simples no demoran el arranque.** El primer cuadro arma solo lo que se ve. Lo que haría falta si la calidad baja se moldea después, de a una pieza por cuadro, y cuando baja no queda nada que moldear. Si baja antes, lo que falta se hace en ese momento.

**Los nombres** los lleva quien espera: al pie de la fila de adelante y sobre la cabeza de la de la banca, en zigzag, y entran dieciocho con su apellido en una pantalla de 1366. Con más gente, la banca y los de atrás lo llevan recién cuando atajan. En una pantalla parada, hasta quince van en tres columnas sobre el piso vacío. Con más, el piso queda libre hasta que alguien ataja su dulce. Desde ahí lleva los nombres de quienes esperan y no entran en las gradas, en el orden en que les toca entrar, en los renglones que haya debajo de los pies de la gente y nunca más de cinco: no tapan a nadie ni a la piñata. Dos de esos renglones, o uno si así entran todas las que esperan, quedan para quienes acaban de atajar, se las haya visto en las gradas o no (`paraQuienAtaja`): con hasta sesenta personas a cada una se la nombra, en el piso o con la ficha grande (`pinata-salidas.test.ts`). En un celular muy chico, de dos renglones, a casi todas. Con muchas más caen demasiadas juntas y se nombra a las que entran. Cada uno lleva su apellido si entra con la letra que se lee, y si no la inicial. Si tampoco entra, ocupa dos columnas: nunca se achica hasta que no se lee (`nombresDelPiso`). Los renglones se llenan desde abajo. Cuando un nombre se va, los de arriba bajan deslizándose en un cuarto de segundo, o se corren al costado para poder bajar, sin cruzarse con ninguno. Ninguno se mueve en su primer medio segundo, ni mientras su persona ataja, así que en los palos que sueltan mucho puede quedar algún hueco, hasta un segundo y medio seguido ([`pinata-piso.ts`](../../src/games/pixi/pinata-piso.ts)). Quien llega a las últimas sin haber entrado lo conserva ahí hasta que la piñata se abre. Quien ataja lo conserva 1,25 s desde que su dulce le llega. Si otra persona espera ese lugar, medio segundo, y ahí empieza a desvanecerse. Su ficha pierde el color: un nombre blanco es siempre de alguien que sigue. Con la piñata abierta, quien ya es de oro lleva siempre el suyo, y también las demás del frente si entre todas no pasan de diez (cuatro en una pantalla parada, donde quien está adelante lo lleva a los pies).

**Quien pega** sale de los nombres de la lista. Cada vez que le cae su dulce, sigue otra persona, elegida con la misma cuenta (`quienPega`, en `pinata-plan.ts`), que mira solo quiénes faltan y cómo se llaman, que es lo que todos ven. Por eso antes de cada palo quien pega gana tan seguido como cualquiera de las demás que faltan, y quien da el que abre la piñata todavía sigue en juego. Lo comprueban `pinata-plan.test.ts`, con miles de rondas, y la señal `quien-pega` del auditor de delatores. Hasta el 24 de diciembre de 2026 pegaba siempre la misma persona y su dulce era el último: a la vista de todos, y casi seguro que no ganaba.

**Nada atraviesa nada.** Donde barre la piñata no pisa nadie hasta que se abre, y las últimas corren sin tocar a nadie: `pinata-ronda.test.ts` lo recorre con todas las parejas de lugares. También cuando el palo pasa de manos: quien pega se para detrás de la piñata o delante, según con qué mano lo agarra, y quien viene del otro lado le salta por encima (`cambioDePalo`).

## Los tiempos y la cámara

Entre cinco y nueve palos, según cuánta gente haya, cada vez más seguidos. Con hasta dieciocho personas cada uno suelta dos dulces como mucho, y los dos últimos, de a uno: en un celular parado entran dos nombres grandes a la vez, y así a cada quien se le ve su luz y se le lee su nombre. Con pocos dulces hay un palo al aire antes de cada uno que suelta, y con dos personas dos al aire antes de la rotura. La piñata es un péndulo que se amortigua, y el empujón de cada palo tiene tope.

La cámara muestra el patio entero y sigue a la piñata un cuarto de su vaivén. Con las dos últimas al frente se abre un poco, mira al cielo mientras suben las luces, y baja con ellas hasta las manos que las esperan. Con más de diez estrellas no se acerca: cada quien está en su lugar.

## El lugar

El patio de una casa vieja de Sucre, el día de un cumpleaños: la galería de arcos blancos con su techo de teja, el portón y la buganvilla en el muro, los techos del centro, la torre de una iglesia y los dos cerros, el Sica Sica y el Churuquella. El tema claro es la tarde y el oscuro es el rato en que se prenden los focos: el mismo lugar a dos horas.

- **La piñata** va forrada en flecos de papel crepé, en capas, que se mueven con el aire y se levantan con cada palo. La luz de adentro atraviesa el papel y un borde claro la separa del papel picado, que tiene sus mismos colores y va más apagado.
- **La luz** del patio se calcula una vez, al armarlo, y queda pintada en la malla ([`pinata-3d-molde.ts`](../../src/games/tres/pinata-3d-molde.ts)). El patio entero es un solo dibujo, sin luces que contar en cada píxel. Lo que se mece lo mueve la placa de video con la hora del juego.
- **Los dulces, su resplandor y los charcos de luz del piso** son tres dibujos, sean doce o doscientos. La mistura es otro, armado desde el principio. En la calidad baja y en la mínima no hay charcos ni rayos.

## El sonido

- **Al colgarla:** tres notas que suben. Las tres vueltas, una nota por vuelta, cada una más arriba.
- **Los dulces adentro:** un traqueteo. **La estrella:** dos notas, que son su tema. Vuelven bajito en el susto, y más agudas cuando llega arriba de todo.
- **La cuerda:** un crujido cada vez que la piñata pasa por abajo, cambiando de nota.
- **Cada palo:** un golpe seco, un poco más fuerte cada vez (los dos últimos con un golpe grave), y una nota por cada dulce que alguien ataja, hasta cinco por palo.
- **La rotura:** un golpe en capas y, mientras bajan las luces, un arpegio de siete notas que calla antes del golpe. Con varias estrellas, cada una suena un escalón más arriba, y la primera es la fanfarria.

## Cómo está hecho

| Qué | Dónde |
|---|---|
| El juego: los palos, la hora de cada cosa, los nombres, la cámara y el relator | [`pixi/pinata.ts`](../../src/games/pixi/pinata.ts) |
| Quién ataja, en qué orden y a qué hora llega cada estrella (puro) | [`pixi/pinata-plan.ts`](../../src/games/pixi/pinata-plan.ts) |
| Dónde se para cada quien, cómo vuela un dulce, cómo bajan las luces y por dónde corren las últimas (puro) | [`pixi/pinata-ronda.ts`](../../src/games/pixi/pinata-ronda.ts) |
| La gente, los dulces y las estrellas en 3D | [`tres/pinata-3d-ronda.ts`](../../src/games/tres/pinata-3d-ronda.ts) |
| La piñata y su rotura | [`tres/pinata-3d-pina.ts`](../../src/games/tres/pinata-3d-pina.ts) |
| El patio | `tres/pinata-3d-patio.ts`, `pinata-3d-casa.ts` y `pinata-3d-lejos.ts` |

Con `?motor=2d`, que solo usan los auditores, la misma historia se dibuja plana, con las mismas horas.

## Cómo auditarlo

```bash
node scripts/audit-rigor.mjs pinata
node scripts/audit-game.mjs pinata
node scripts/audit-emocion.mjs pinata
node scripts/audit-sound.mjs pinata
```

Las pruebas: `pinata-plan`, `pinata-ronda`, `pinata-nino` y `pinata-labels` en `src/games/pixi/`, y `pinata-3d` y `pinata-3d-patio` en `src/games/tres/`.
