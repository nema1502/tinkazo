# Bolillas

Estado: **apagado en el selector**. Abre con `?demo=bolillas` y `?pose=bolillas` ([issue 72](https://github.com/nema1502/tinkazo/issues/72)). Se prende con `node scripts/nuevo-juego.mjs --encender bolillas`, que además suma su botón, su tarjeta en la portada, su ficha en la página de juegos y su fila en los documentos (`scripts/encendidos/bolillas.json`). Se ve en 3D (`src/games/tres/bolillas-3d.ts`) donde el equipo puede y en PixiJS donde no: las dos escenas animan el mismo plan.

Un círculo de tiza en la tierra y una canica de vidrio por persona, con su nombre encima. Por turnos, una canica empuja a otra afuera de la tiza. La última que queda adentro es quien ganó, y eso ya lo decidió el sorteo antes del primer tiro: el plan puro (`src/games/pixi/bolillas-plan.ts`) solo lo cuenta, y la escena 2D y la 3D animan el mismo plan. Las canicas miden 0,085 del radio del círculo desde el 21 de diciembre de 2026 (eran 0,05): en un proyector se veían los nombres y no las canicas.

## De dónde sale el nombre

El [Diccionario de americanismos](https://www.asale.org/damer/bolilla) de la Asociación de Academias de la Lengua Española registra **bolillas**, en plural, en Bolivia y la Argentina, como el "juego de niños que se hace con bolas pequeñas de barro, vidrio u otra materia dura", y **bolilla**, en singular, como la "pequeña esfera, generalmente de vidrio, que se usa en este juego" (copia del 13 de diciembre de 2026 en [archive.org](https://web.archive.org/web/20261213131851/https://www.asale.org/damer/bolilla)). Es la tarjeta de historia del juego (`loreBolillasA`).

Lo que no se dice, porque no tiene fuente: que en Santa Cruz la forma de jugar del círculo se llame **la troya**. El mismo diccionario registra "troya" (el juego de echar y sacar objetos de un redondel en el suelo) en Chile, el norte argentino y Uruguay, no en Bolivia. Por eso ni el relator ni las fichas dicen "troya" desde el 13 de diciembre de 2026.

**Ojo con la lotería.** El primer sentido de "bolilla" en el diccionario es la "bola pequeña numerada que se usa en los sorteos" (en Bolivia, bolilla o bolillo). El juego nunca la muestra así: las canicas son de vidrio con la llama adentro, sin números, en un círculo de tiza y con una mano que tira. Nada de bolilleros, bombos ni números en las canicas.

## El momento que hace gritar a la sala

El último turno. Quedan dos canicas (o la rival y las de los premios). El relator dice "¡Último tiro!" sin decir quién: la mano tira, la canica que gana empuja a la rival, y las dos ruedan a la vez hacia la tiza. Una cruza. La otra llega a la orilla, titila, parece que se va… y se queda. El golpe cae 3,4 s después del choque, cuando la rival ya cruzó: el contador baja recién cuando cruza, así la duda dura hasta el final. Hasta el 13 de diciembre de 2026 el casi esperaba 2,4 s o más después del choque y el contador marcaba 1 entre 5 y 7 s antes del golpe.

## Para cuántas personas

De 2 a 200, ideal de 5 a 12, y hasta 11 premios (`rango` en `src/games/pixi/kit/catalogo.ts`). Con más premios el sorteo se cuenta en la ruleta (`playableGame` en `src/state.ts`), y si igual llegara acá, el show pasa directo al resultado completo: nadie que gana se ve salir (`bolillas-premios.test.ts`). El círculo lleva hasta 12 canicas (`CANICAS_MAX`): con 11 premios queda una sola que sacar. Con más de 12 personas hay tanda previa (`qualifier.ts`, como en el sapo): todos los nombres aparecen en una grilla, se tachan en una a tres oleadas hasta que quedan 12 (siempre con los premios) y esas entran rodando al círculo. Con dos premios o más, las canicas de los premios no salen nunca y el relator dice "¡Se quedan las de premio!" (en una ronda del stand, donde nadie se lleva un premio, "¡Se quedan las últimas canicas!").

## Las reglas de los tiros

- **El orden sale de la ronda**: la misma ronda saca siempre a las mismas canicas, de a una por turno, y la rival de la historia sale en el último.
- **Cada turno es una cadena de tres cuerpos**: la mano de quien tira lanza su canica de mano desde afuera, toca la canica de quien tira (con los dos vidrios pegados, nunca encima), esa rueda y empuja a la del enemigo, que sale por delante hasta cruzar la tiza.
- **Nada atraviesa nada**: el plan mide cada tramo (la mano, el empuje, la salida, la deriva de la canica de mano y el casi) para que no roce a nadie que sigue adentro. La canica de mano llega por detrás de la que tira, sobre la línea del empuje, y después del golpe se corre de costado, y el casi de la que gana nunca se cruza con la rival que sale. `audit-fisica bolillas` lo mide en lo que se dibuja.
- **El último tiro no se anuncia con el anillo**: con dos adentro, el anillo sobre la rival diría quién gana antes de que nadie tire.

## La cámara

- La toma del último turno encuadra a las dos canicas desde un poco antes de que la mano tire, nunca a una sola: mirar a una diría quién gana. Con dos personas el único tiro es el último: el relator dice "¡Último tiro!" apenas termina la presentación y la toma arranca con esa línea (con un solo tiro y las de premio adentro, la toma también arranca con la línea, que ahí va con la mano). Hasta el 13 de diciembre de 2026 esperaba a la mano, y la pantalla quedaba quieta desde que entraba la segunda canica: 4 s del show, con el reloj estirado 2,2 veces (`audit-rigor`). Antes de esa toma la cámara no se puede acercar: el círculo entero es la meta y ya llena la franja libre.
- Con dos a cinco premios, el cierre lleva a todas las canicas que ganan a la parte de abajo de la pantalla antes del golpe, juntas: el cartel de varios premios es alto y les caía encima a las de arriba. Con más, la cámara cuida la del primero.
- El cierre se acerca a la tiza donde titila la que gana. El círculo de tiza va en el mundo de la cámara (`piso`), no en el fondo quieto: hasta el 13 de diciembre de 2026 estaba en el fondo, y con el zoom la canica crecía y el círculo no, así que la que titilaba parecía flotar en el medio.
- El foco que mira el director va en coordenadas de pantalla (`cajaDelFoco`), sobre la canica dibujada.
- El polvo, las chispas, el estallido y las rayitas de la persecución miden contra la canica dibujada y no crecen con el zoom (`achica`). Las rayitas medían `1.6 * e.m.e` de grosor, más que el círculo entero, y tapaban el último tiro con una nube crema.

- En 3D la cámara es la misma del director. Las dos tomas propias que tenía (detrás de la canica y de cerca) mostraban sola a la que gana, llenaban la pantalla con un vidrio y dejaban los nombres lejos de su canica.

## Cómo cada uno lee su nombre antes del ganador

- Con 12 o menos, cada canica entra rodando desde afuera de la tiza a su lugar, una tras otra (de la más adentro a la más afuera, así ninguna cruza a otra), con su nombre encima: "¡Busquen su nombre!".
- Con más de 12, antes del círculo está la grilla de la tanda previa (`bolillas-grilla.ts`): todos los nombres, y cada uno se tacha al salir su oleada. La letra nunca baja de la que se lee desde el fondo. Si no entran todos con su apellido, van con la inicial, y si tampoco entran, la grilla pasa hojas: cada una con los de la oleada del momento y algunos de los que siguen. Con doscientas personas son cuatro hojas en un proyector.
- Toda la troya, cada canica lleva su nombre pegado (las etiquetas del estadio, que no se pisan), y el de la que sale se queda un rato donde cruzó la tiza, tachado: al lado puede haber una canica que sigue, y sin la raya el nombre parecía de ella.
- Las etiquetas son las de todos los juegos: el nombre y el primer apellido (`src/games/nombres.ts`). En 3D se apoyan donde la vista dibujó cada canica.

## La ficha del niño

La regla (26 de octubre de 2026): cualquier cuadro del juego, sin leer el relator, muestra si ya ganó alguien, cuánto falta, qué acaba de pasar, adónde mirar y lo propio de su forma.

- **Forma**: de pie (`catalogo.ts`). Ir adelante es seguir adentro del círculo.
- **Quiénes siguen**: las canicas que quedan adentro, cada una con su nombre.
- **Lo que falta**: las canicas que quedan, y el contador del kit arriba a la izquierda ("QUEDAN 5 DE 8", con su fila de marcas), que baja con cada oleada y con cada canica que cruza.
- **Cada hecho**: `salio` en cada oleada y en cada tiro (la canica sale disparada hacia la tiza a los 0,3 s de su línea), `casi` cuando la que gana llega a la tiza, `gano` con el golpe.
- **Cómo sale quien sale**: la canica cruza la tiza y se apaga, y su nombre se queda donde cruzó, tachado con una raya como en la grilla, y suena `sonido.salida()`.
- **El relator**: seis palabras o menos, ningún nombre, ningún número. Como en todos los juegos de quedar de pie, nadie queda eliminado ni pierde (`DE_PIE` en `scripts/lib/palabras.mjs`).

## Justicia

- El juego no decide nada: recibe a quien gana y su canica es la última adentro (`bolillas-plan.test.ts`).
- El momento decisivo (`plan.decisivo`) es la mano del último turno: antes, nada nombra a quien gana. `decisivo.test.ts` lo comprueba.
- `audit-delatores bolillas` mide hasta "¡Último tiro!" (`bolUltimo` en `scripts/lib/delatores-senales.mjs`): dónde está cada canica, qué nombre queda en el centro de la cámara, de qué lado está cada una en el mano a mano.

## Qué no es

No hay dinero en juego, ni fichas, ni tablero, ni números en las canicas. Son canicas de patio en un círculo de tiza.

## Al prenderlo

Antes, la batería tiene que estar guardada en `docs/capturas/auditorias/` (esa carpeta no viaja en el repositorio: en una copia nueva se corre otra vez). Después, `node scripts/fechas-del-mapa.mjs` pone la fecha nueva de la portada y de `juegos.html` en el mapa del sitio.

El encendedor cambia todo lo que cuenta los juegos menos el texto para sponsors ("siete juegos de Bolivia" en `marca.html`, en `src/i18n.ts` y en `scripts/marca/textos-sponsor.mjs`), que viaja adentro de los ZIP del kit de marca: se cambia en esos tres lugares y se rehace el kit con `node scripts/generar-marca.mjs`. La foto de los juegos del README se rehace aparte.

## Batería

El resultado guardado está en `docs/capturas/auditorias/bolillas.json`. Se corre con:

```bash
node scripts/audit-todo.mjs --juegos bolillas --solo audit-game,audit-rigor,audit-identidad,audit-delatores,audit-emocion,audit-sound,audit-mezcla,audit-fisica --base http://localhost:4173 --json
```
