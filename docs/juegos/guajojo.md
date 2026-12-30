# Guajojó

Estado: **en el selector** desde el 2 de noviembre de 2026 (`selector: true` en `kit/catalogo.ts`) y **hasta 64 personas** desde el 8 de diciembre de 2026. También abre con `?demo=guajojo` y `?pose=guajojo`. Está escrito sobre el [kit de juegos](../juegos.md#cómo-nace-un-juego-el-kit): el plan es [`guajojo-plan.ts`](../../src/games/pixi/guajojo-plan.ts) (puro), lo que el plan le cuenta al 3D es [`guajojo-entrada.ts`](../../src/games/pixi/guajojo-entrada.ts) y la escena es [`guajojo-3d.ts`](../../src/games/tres/guajojo-3d.ts).

## La noche en vela

> En Tinkazo, quien se queda en vela toda la noche ve volar al Guajojó.

Cada quien llega al curichi, la laguna quieta en medio del monte, con su **vela**, y se para en una hoja de victoria. El Guajojó canta desde su tronco, y su canto da sueño. Cuando calla, abre las alas y mira: a quien le clava los ojos le sopla la vela, y se desploma en su hoja, ronca, y las luciérnagas se le posan encima como una manta. La última persona **en vela** ve amanecer: el ave, que toda la noche pareció una rama, abre las alas, pasa al ras del agua de punta a punta y le deja caer una pluma de oro en las manos.

"En vela" es estar despierto y es tener una vela: en español la historia se cuenta sola. En inglés se dice *stay awake*.

**La regla de la escena: quien sale deja el lugar más lindo.** Nadie pierde, nadie desaparece y a nadie se lo castiga. Al final de la noche el agua está llena de gente dormida bajo mantas de luz, y con el sol las luciérnagas suben todas juntas, las velas se prenden otra vez y todos festejan.

La historia es de Tinkazo y no se presenta como tradición: ninguna línea dice "dicen que". La leyenda de verdad, la de la joven convertida en ave, va después del resultado, con su fuente.

Hasta el 22 de diciembre de 2026 el juego era un sendero de noche: con el canto se caminaba, cuando el ave callaba había que quedarse quieto, y quien pisaba una ramita se sentaba. Se cambió porque era un castigo, no se entendía sin explicación y cada salida dejaba la pantalla más vacía. **Lo que decide el plan no cambió**: las mismas salidas, a la misma hora y con el mismo final. Lo cuida `guajojo-misma-noche.test.ts`, que compara el plan número por número con el de antes.

## El momento que hace gritar a la sala

Quedan dos, uno a cada lado del ave (o todas las que ganan y una más). El canto se corta antes de la nota grave, la música se apaga y se abren los ojos: dos luces amarillas pasan por las caras. La sala les grita **¡DESPIERTOS!**. La luz va a una, que cabecea y aguanta. Va a la otra, y su vela se apaga. Un respiro, y amanece.

## Cómo sale cada persona

En tres tiempos, que se siguen sin leer y sin sonido. Hasta el 23 de diciembre de 2026 la luz barría el agua, terminaba en cualquier parte y la vela se le apagaba a otra persona: la sala no entendía qué había pasado.

| Tiempo | Segundos | Qué se ve |
|---|---|---|
| **A quién le toca** | 0,7 antes | El ave abre las alas de golpe y su mirada deja de pasear: se clava en esa persona, que queda en un charco de luz. Primero se asusta, con los ojos redondos y la boca abierta, y enseguida, con la luz encima, se le van cerrando los ojos. Su nombre sale en grande, con una punta que va a su cabeza, y el borde de la ficha es del mismo color que el aro de su hoja. Los demás se dan vuelta a mirarla, en cualquier equipo y con cualquier cantidad de gente. El relator dice que se le cierran los ojos y se lee por lo menos un segundo, sin nombrarla: solo nombra a quien ya se durmió, porque si no se sabría que esa persona no gana |
| **Qué le pasa** | 0,25 | Una ráfaga baja por el rayo, del ave a la vela, y la vela se apaga: chispas, humo y la hoja que salpica |
| **Ya no juega** | el resto de la noche | Se desploma y rebota, queda en la sombra, acostada, bajo su manta de luciérnagas y con una Z grande que sube. Su nombre se apaga con la vela |

- Si se duermen varias, la mirada se abre en varios rayos, uno por persona (hasta seis a la vez). Los nombres (tres en un celular, cinco en una pantalla ancha) son siempre de quienes tienen su rayo, y las puntas nunca se cruzan ni pasan por atrás de otra ficha.
- **La luz nunca salta:** las dos luces anchas con las que pasea se apagan a medida que se clava. Después de que alguien se durmió se queda ahí hasta que el ave cierra los ojos.
- **El susto:** si se detiene en alguien que aguanta, se queda lo que dice el plan (0,75 s), y lo que se apura es la ida y la vuelta. Para cruzar la laguna tiene por lo menos ocho décimas: con poca gente sale antes, apenas abre los ojos. Cuando la mirada la suelta, suspira: bajan los hombros y sonríe con los ojos cerrados. El relator lo cuenta en ese momento, con la luz encima, y si no se alcanza a leer antes de que la mirada cambie de persona, no lo dice.
- **El video del sorteo** saltea el susto, que es siempre de quien gana, a la hora en que se ve y no a la del plan (`finalDelGuajojo`).
- **El nombre queda donde la persona estaba de pie**, y solo la punta baja con ella: si la seguía al desplomarse, terminaba encima de otra. Ninguna ficha es dorada, que ese color es de la pluma y de quien gana.
- **Quien sigue en vela se nota en toda la pantalla:** de pie, con su vela prendida y los ojos bien abiertos. En el silencio nadie que siga bosteza.
- Con hasta seis personas, el nombre de quien se durmió se queda a su lado, apagado y con su z, hasta que amanece. Lleva su punta, y siempre está más cerca de su persona que de cualquier otra que duerma. Nunca encima de alguien que sigue ni pegado a otra: si no hay dónde, queda solo la z. Asoma y se va de a poco.
- Mientras alguien se duerme no se lee el nombre de nadie que siga, salvo en el último silencio: ahí también está el de quien sigue en vela. Con más de 24 personas vuelven apenas se apaga la última vela, y cada turno dura 0,75 s: así a tantas como antes les toca ver el suyo. Los dos se quedan quietos sobre su persona aunque salte del susto.
- **En el último silencio** las dos reciben lo mismo, a la misma hora y con la misma luz, hasta la ráfaga: el susto, los ojos que se cierran y el rayo son iguales, y nada dice cuál de las dos. Con muchos premios hay como mucho cuatro o cinco rayos a la vez, repartidos por la fila, y a las demás se les ilumina la hoja. El nombre de la última que se duerme se sigue leyendo mientras empieza a amanecer.
- Las horas y las personas las dice el plan. La cuenta de todo esto es pura y está en [`guajojo-salida.ts`](../../src/games/pixi/guajojo-salida.ts), y dónde va cada nombre en [`guajojo-fichas.ts`](../../src/games/pixi/guajojo-fichas.ts), con sus pruebas.

## Para cuántas personas

Mínimo 2, ideal de 8 a 30, máximo 64. El código sigue contando hasta 200, para `?demo=` y los auditores: con esa cantidad la gente es chica y se lee el conjunto, el agua llena de luces.

| Personas | Silencios | Show hasta el golpe (el duelo suma un silencio) | "Normal" promete (con la tarjeta de cómo se juega adentro) |
|---|---|---|---|
| 2 | 2 (uno de práctica) | 17 s | 27 s |
| 3 | 3 (uno de práctica) | 23 s | 32 s |
| 8 | 4 | 28 s | 38 s |
| 18 | 4 | 31 s | 40 s |
| 30 | 5 | 38 s | 48 s |
| 60 | 6 | 49 s | 59 s |

Sale de `guajojo-duracion.ts`, que el selector lee sin cargar el juego. "Rápido" es el 90 % de "Normal" y el techo es 60 s.

## Cómo es un verso

| Fase | Segundos | Qué se ve |
|---|---|---|
| Llamada | 2 | La cámara entra a ras del agua y las velas se prenden una por una |
| Lista | 1,3 por grupo de ocho (hasta 64) | Cada quien con su nombre |
| Canto | 2,3 (1,7 en la tapada) | El ave abre el pico a la luna. Quienes siguen en vela saltan a una hoja más cerca de ella, la hoja se hunde un poco y hace ondas |
| Silencio | 2,2 y 0,2 más por verso | El ave abre los ojos y las alas. Su luz pasa por las caras y se clava en quien sale |
| Se duermen | 0,8 | La ráfaga apaga la vela, se desploman en su hoja, llegan las luciérnagas |
| Último silencio | 3,6 | Quedan dos. La luz va a una y después a la otra. Si ganan varias, pasa por todas |
| Amanecer | 1,8 y el cartel | El ave abre las alas y vuela, la flor grande del medio se abre y levanta a quien ganó, y cae la pluma |

**La noche es el reloj del juego.** La luna baja y en la segunda mitad el cielo ya clarea, del azul al morado y del morado al naranja.

**Quién se duerme** sale de una mezcla sembrada de todos menos quienes ganan, y quién es la última en dormirse lo dice la historia de la ronda. **Quién sigue en vela no se puede adivinar:**

- El cabeceo empieza cuando la luz alcanza a esa persona, igual si aguanta que si no. Quien gana cabecea con la misma chance que cualquiera.
- Los bostezos salen de la persona y de la hora (`gestoDeSueno`), nunca de lo que va a pasar.
- Todas las velas arden igual, y toda la gente tiene el mismo detalle.
- En qué hoja está cada quien se decide canto por canto, con lo que la sala ya vio (`Noche`, en `guajojo-3d-mapa.ts`). Al final, de qué lado del ave queda cada una y a quién mira primero lo sortea la ronda.
- Con la tapada, el plan pone a quien gana en el medio del grupo. En las hojas ese lugar se notaría, así que la ronda se corre unos lugares (`corridaDe`). Una prueba mide, en los cuatro arcos, que estar más cerca del ave, más al medio o a la izquierda sea cara o cruz.
- El 3D no recibe quién gana hasta que se durmió la última persona. Con varios premios, la noche entera es la misma aunque los premios se repartan al revés: lo cuida una prueba. El orden lo cuentan las plumas, del último lugar al primero, y el primero se confirma con el golpe.

## Varios ganadores

Con varios premios la noche termina cuando quedan en vela quienes ganan, en los mismos segundos que con uno (`enVela` y `plumaDe`, en el plan):

- **Dos o tres:** una pluma para cada quien en el amanecer, que la suelta el ave mientras vuela, del último lugar al primero, con tres cuartos de segundo entre una y otra. La del primer premio es la más grande y es el golpe.
- **De cuatro a diez:** les llueven plumas en una ola, del último lugar al segundo, y la del primero cierra con el golpe. El cartel los nombra a todos. Desde que amanece cada nombre tiene su lugar, arriba de las plumas o abajo de la gente, con su punta (`nombresDelAmanecer`): ninguno tapa una pluma de oro ni, hasta el golpe, los ojos del ave. Están los de todas las personas que ganan: van con el apellido, y solo si así alguien se quedaría sin lugar van todos con la inicial ("María G."), que en un celular parado pasa casi siempre desde ocho premios y a veces con menos. Casi ninguna punta se cruza con otra. Con seis o siete premios en un celular, una de cada cinco pasa por atrás de otro nombre, y se la sigue por su color. Ninguna termina sobre otra persona que ganó y está más adelante (`terminaSobre`), porque el nombre parecería de ella, y casi nunca terminan dos en el mismo lugar (`terminanJuntas`). Si a alguien ni así le queda un lugar limpio, su nombre va donde menos tape, sin irse tan lejos que su punta parezca un poste (`PUNTA_LARGA`), aunque roce una pluma: nunca sobre la cara de otra persona que gana si hay otro lugar, y tampoco sobre el contador. En una pantalla tan baja que no queda ninguno, va sobre su cabeza. Mientras se lee el nombre de la última persona que se durmió, que es la salida que decide todo, los que lo taparían esperan: salen apenas se va, más de un segundo antes del golpe (`tapaAQuienSale`). Con la muesca del celular a un costado, ningún nombre va debajo de ella (`lados`), y el que no tiene un renglón libre tampoco tapa la cara de su propio dueño. Dónde está cada persona se mira de a doscientas por paso (`amanecerPorPartes`), así con miles tampoco se traba un cuadro. Si los lugares no están listos al empezar a amanecer, por un equipo muy flojo, los nombres van sobre su cabeza como con menos premios y ahí se quedan: ninguno se muda cuando ya se lo está leyendo. El nombre del primer premio tiene guardado su lugar en la hoja del medio, sobre la cabeza de quien salta ahí con el golpe (`sitioDelMedio`). El hueco es del tamaño del nombre más grande, así antes del golpe no dice de quién es. Los demás también buscan quedar fuera de donde entra el cartel, que ya está armado desde antes de empezar: se sabe cuánto mide de verdad. Los que no pueden, que con el celular acostado o con ocho premios o más son varios, se van enteros con el golpe: ninguno queda a medias debajo, y el cartel los nombra a todos.
- **Más de diez, o más de la mitad de la gente:** primero caen juntas las de todos los demás, y después la tercera, la segunda y la primera. Se leen hasta diez nombres, en el orden de la lista para que ninguno diga su premio antes de tiempo. Desde el golpe están siempre los de los tres primeros premios, en su lugar o en el cartel, que con tantos premios nombra solo a esos tres. Del cuarto al décimo se suman los que tengan un lugar limpio cerca de su dueño, sin mover a los que ya se leían. El que quedaría debajo del cartel va a otro lugar en vez de irse (`mudan`), nunca sobre otra persona que gana. Si alrededor de su dueño no hay ninguno, el nombre va sobre su cabeza (`enSuCabeza`), aunque ahí tape una pluma, siempre que se lea y no parezca de otra persona que gana. Si tampoco entra ahí, que de los que quedarían debajo del cartel pasa en una compu con cuatro de cada diez y en un celular parado con seis o siete, ese nombre se va y se lee en la pantalla de quienes ganaron.
- **Un orden de turnos, o premio para todos:** se cuenta hasta la última persona en vela.

Mientras dura la noche no se marca a nadie: siempre queda en vela alguien que no gana. En el último silencio la luz pasa por todas las personas que quedan, de una punta a la otra, se detiene lo mismo en cada una y todas cabecean igual (`repasarATodas`).

## El giro de cada arco

| Arco | Qué ve la sala |
|---|---|
| Remontada | La cámara y el foco del golpe van más rápido |
| Susto | En el penúltimo silencio la luz se detiene en quien va a ganar (o en una de las personas que ganan, a sorteo), que cabecea y aguanta |
| Duelo | Un verso más |
| Tapada | El primer canto es corto y se duermen muchos de una vez |

## Cómo cada quien lee su nombre antes del final

1. **Al llegar**, de a ocho. Con hasta 24 personas ninguno tapa la cara de otra: va sobre la cabeza, a los pies o, si ahí hay alguien, sobre el agua de atrás, con una punta hasta su dueño (`nombresDeLaTanda`). El borde del nombre, la punta y el aro de la hoja son del mismo color. En un celular parado la gente se reparte en más ratos, de hasta seis nombres, y cada nombre se lee un segundo o más. De cuatro maneras de repartirla queda la que deja los nombres más cerca de su dueño y menos puntas enredadas (`REPARTOS`). La primera ya sirve, y las demás se prueban si sobra tiempo antes de que empiece. Ahí van con el nombre y la inicial: con el apellido entero cada ficha ocupaba media pantalla, y las puntas pasaban por atrás de otros nombres. Para eso la lista empieza 1,1 segundos antes, dentro de la llamada, y termina a la misma hora. Con hasta ocho personas va en dos ratos solo si con todos juntos no se ve de quién es alguno. Cada ficha se acomoda con lo que mide de verdad, también la que va en dos o tres renglones, y se queda quieta mientras la cámara llega. Los lugares se calculan de a poco desde antes de empezar, unos milisegundos por cuadro (`listaDeLaNoche`). Si a un equipo flojo no le alcanza, los nombres van sobre su cabeza, de a ocho, y el juego no se traba. Si se gira la pantalla en el medio, cada quien sigue en el rato que le tocaba, con su lugar en la pantalla nueva. Con más, sobre la cabeza.
2. **En cada canto y cada silencio**, los de hasta ocho de quienes siguen en vela, turnándose cada 0,9 s (0,75 con más de 24). Con más de 24 va primero quien hace más que no ve el suyo, por turnos que no dependen de su lugar en la fila (`turnosDeMuchos`). Con hasta 24 personas salen los que no le tapan la cara a nadie, primero quien hace más que no ve el suyo, y mientras a alguien le falte, uno de esos sale igual donde menos tapa: antes del último canto se leyeron todos (`guajojo-nombres.ts`). Cuáles salen depende del plan y de la forma de la pantalla, no de cuándo se dibujó. En el último, todos los que quedan.
3. **Cuando le toca**, su nombre en grande arriba de su cabeza o a sus pies, donde menos gente tape, desde que la mirada se le clava. Al dormirse se apaga con la vela.

Ningún nombre tapa la cara del ave ni el contador: el 3D dice dónde está su cabeza (`ID_AVE`).

## Todos se ven

Cada persona que juega está en el cuadro con su muñeco desde que llega hasta que amanece, también quien ya se durmió, y arriba de lo que dice el relator. Con hasta 24, con la cara a la vista. Con más, son más chicos y están todos igual.

- Los planos de la cámara miran un poco desde arriba, así las filas de atrás asoman.
- Al saltar, nadie elige una hoja que le tape la cara a alguien que duerme más atrás. Si donde está ya la tapa, se corre (`Noche`).
- En un equipo justo el muñeco se simplifica, y a la persona no se la saca nunca. Si la calidad baja en el medio del juego, bajan todos a la vez, con el muñeco liviano que ya estaba armado.
- La hoja de cada quien sale de dónde llegó (`llegada`). Al girar el celular se arma el agua de nuevo y cada quien queda en su orden, y un cambio chico de la ventana no mueve nada.

Lo mide `guajojo-3d-todos.test.ts` con 2, 5, 12, 18, 24, 40 y 60 personas en cuatro pantallas.

## La ficha del niño

- **Ir adelante es** seguir en vela. El contador baja a medida que se duermen, se apaga cuando calla el ave por última vez y ya no vuelve: con el golpe, el cartel dice quiénes ganaron.
- **Lo que falta se ve con** la luna que baja, las velas que quedan y las mantas de luz que se suman.
- **Cada hecho, con su tipo y su pose:** se duerme (`salio`: el rayo, la ráfaga, la vela apagada y el cuerpo que se desploma), aguanta (`casi`: la cabeza que se va para adelante y vuelve) y gana (`gano`: los brazos arriba, con la pluma).
- **El relator:** seis palabras o menos, un nombre y ningún número: "Shhh... ¡Ana se durmió!". Nunca eliminado, perdió ni fuera, y nunca dormido ni dormida: no se supone si alguien es él o ella.
- **La palabra de la sala:** **¡DESPIERTOS!** (*STAY AWAKE!*), cada vez que calla el ave, también en el último silencio. No tapa la cara del ave ni a nadie de quienes siguen en vela. Lo que haga la sala no cambia nada.

## Cámara, sonido y luz

- **Cámara:** la decide el momento y nunca quién gana (`camaraDe`): a ras del agua al llegar, un poco más cerca del ave en cada canto y más alta en el silencio, para que se vean las caras. Cuando quedan los últimos no se acerca: ellos crecen, y todos los demás siguen a la vista. Con el golpe, en una pantalla acostada el ave pasa por debajo del cartel y queda planeando a un costado y por arriba del agua, con la cara y las alas a la vista (`vueloDe`). En una parada, con pocas personas la cámara apunta más arriba hasta que la gente llega cerca del borde de abajo (`frenteDe`).
- **Sonido:** el silbo y las notas que bajan, como siempre. La música se corta en el silencio y vuelve después. Cuando una vela se apaga suena un soplo: un aire corto y una nota baja. El amanecer lleva su escalerita y la fanfarria del kit. Con varios premios, cada pluma que llega suena, una nota más arriba que la anterior.
- **El reflejo no dibuja la escena dos veces.** El agua calcula en su sombreador adónde rebota la mirada y ahí pregunta qué hay: el cielo, la luna, las copas y la silueta del ave con sus ojos. Cada vela deja su mancha de luz estirada, y todas juntas son una sola llamada.
- **La gente** son los muñecos de [`gente/`](../../src/games/tres/gente/README.md): el mismo personaje que cada quien tiene en la lista. La vela no es una luz de verdad: le alumbra la cara desde el material.
- **Tema:** en el oscuro, noche con luna llena. En el claro, el rato antes del sol, con el agua rosada y la luna todavía a la vista.
- **Calidad:** en los equipos justos el agua usa menos texturas, el monte menos hojas y las plumas del ave son más grandes y menos. Con más de 64 personas, además, solo unas noventa velas tienen su resplandor y su reflejo, y a quien está quieto se lo mece cada tantos cuadros. Los hechos y sus tiempos son los mismos.
- **La escena se arma de a un pedazo por cuadro.** En la vitrina la portada queda puesta hasta que está entera (`falta`), y si cambia un nombre se arma la gente nueva mientras se ve la de antes. Adónde salta cada quien se va contando mientras suena el canto anterior, un rato por cuadro, y el primero mientras llegan: para eso el 3D sabe un poco antes quién se duerme en el silencio que viene, nunca en el último. Para el video se arma todo antes del primer cuadro.
- **Si el equipo se queda sin 3D**, el show sigue con lo que tenga y las mismas líneas. También ahí quien se duerme queda en su lugar: con más gente de la que entra, lo deja recién cuando hace falta para alguien en vela, y sin caerse.

| Archivo | Qué tiene |
|---|---|
| `guajojo-salida.ts` | A quién le toca, a qué hora se le clava la mirada, la ráfaga y las alas |
| `guajojo-3d-mapa.ts` | La cuenta pura: las hojas, los saltos, la cámara y el vuelo |
| `guajojo-3d-ave.ts` | El ave, pluma por pluma, sus alas y la pluma de oro |
| `guajojo-3d-agua.ts` | El agua, las hojas de victoria, las flores, las ondas y los reflejos |
| `guajojo-3d-monte.ts` | El cielo, la luna, la orilla y el monte |
| `guajojo-3d-gente.ts` | La gente con su vela, sus bostezos y cómo se acurruca |
| `guajojo-3d-sueno.ts` | El humo, las luciérnagas que tapan y la z |
| `guajojo-3d-velas.ts`, `guajojo-3d-luz.ts` | Las llamas, los resplandores y la luz de todo |

## Qué es de verdad

- **El ave** es un nictibio (*Nyctibius griseus* y *grandis*), no un búho: cabeza ancha y chata, sin cejas ni orejas de plumas, los ojos enormes hacia los costados, el pico chico y la boca que le llega hasta atrás de los ojos. De día se queda erguido en la punta de un palo y parece parte de él. Fuentes: [Wikipedia, Common potoo](https://en.wikipedia.org/wiki/Common_potoo), [eBird, Common Potoo](https://ebird.org/species/compot1) y [Animal Diversity Web, Nyctibius grandis](https://animaldiversity.org/accounts/Nyctibius_grandis).
- **Las hojas** son de victoria, el nenúfar gigante de los Llanos de Moxos y de Santa Cruz, con el borde levantado y rojizo. Fuentes: [Wikipedia, Victoria boliviana](https://en.wikipedia.org/wiki/Victoria_boliviana) y [Guinness World Records, la hoja más grande, en Santa Cruz de la Sierra](https://www.guinnessworldrecords.com/world-records/largest-water-lily).
- **La leyenda** se cuenta en el oriente boliviano (Beni, Pando y Santa Cruz): una joven enamorada corrió por el monte y quedó convertida en ave. Va después del resultado, **sin muerte y sin hechiceros, y sin atribuirla a un pueblo**. Fuente: [Los Tiempos, 6 de agosto de 2019](https://www.lostiempos.com/doble-click/cultura/20190806/guajojo-historia-amor-que-se-hizo-ave-mal-aguero).
- El nombre del juego es Guajojó en los dos idiomas. Nunca "Potoo".
- Nada con cara de casino y nada de apuestas.
