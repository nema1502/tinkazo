# Ruleta

La de siempre, pero que se ve girar. Gajos con nombre que pasan, pernos que suenan, una paleta que se traba, y un aro de foquitos que se prende con el ganador.

**Identificador:** `wheel` · **Probalo:** [tinkazo.app/?demo=wheel](https://tinkazo.app/?demo=wheel) · **Rehecha:** 20 de septiembre de 2026

## El problema que tenía

Con dos o tres participantes no se entendía nada, y **no era un problema de estilo: era geometría.**

Una rueda de `n` gajos se ve exactamente igual cada vez que gira `360/n` grados. Con dos participantes, girarla media vuelta deja una imagen idéntica; con tres, cada 120 grados. El ojo no tiene de dónde agarrarse, así que no percibe velocidad ni desaceleración. Y sin velocidad percibida no hay tensión: parecía un gráfico de torta quieto.

Todo lo demás (colores, tipografía, duración) era secundario a eso.

## Cómo se arregla

**Cada persona se lleva varios gajos, intercalados**, de modo que la rueda siempre tenga cerca de veinticuatro. Es lo que hacen las ruletas de feria de verdad.

| Participantes | Gajos por persona | Gajos en total |
|---|---|---|
| 2 | 12 | 24 |
| 3 | 8 | 24 |
| 4 | 6 | 24 |
| 6 | 4 | 24 |
| 8 | 3 | 24 |
| 12 | 2 | 24 |
| 13 a 24 | 1 | 13 a 24 |

Con dos nombres se ven doce y doce alternados, que es justamente lo que hace que una rueda se vea girar: dos colores que se turnan. Y de paso la probabilidad se lee de un vistazo.

Como el gajo `k` es de la persona `k % n`, dos gajos vecinos son siempre de personas distintas, así que nunca hay dos del mismo color pegados.

Esto no toca el resultado. El ganador llega dado por el protocolo; lo único sembrado con la ronda es dónde arranca la rueda y cuál de los gajos del ganador queda bajo el puntero.

## Cómo frena

La versión anterior interpolaba el **ángulo** con una curva cúbica. Eso da "rápido, rápido, rápido, se paró": la curva llega a velocidad cero, pero su último tramo todavía es veloz, así que los clics se cortan de golpe en vez de separarse.

Ahora se define la **velocidad** y el ángulo sale de integrarla, que es como frena una rueda de verdad. El presupuesto de giro está escrito en gajos y no en radianes, así que **el ritmo de los clics es idéntico con dos participantes que con veinticuatro**, y lo único que cambia es cuántas vueltas da.

Los tramos van en **segundos de juego**: el selector de duración los estira todos por igual, y en "normal" el show entero dura treinta y ocho segundos reales, con la tarjeta.

| Tramo | Qué pasa |
|---|---|
| 0,0 – 1,2 s | Los gajos entran, cada uno con su nombre, y se prenden los foquitos del aro |
| 1,2 – 2,6 s | **Carga.** La rueda toma velocidad a la vista, con el trinquete |
| 2,6 – 4,2 s | Velocidad de crucero, con desenfoque de movimiento. Un tono por vuelta |
| 4,2 – 10,0 s | Frena. A mitad del frenado empiezan los clics individuales. El relator no nombra a nadie |
| 10,0 – 14,4 s | **El último tramo.** "¡Ya casi para!", y la rueda se arrastra: los gajos pasan uno por uno bajo la paleta y el relator canta el que entra, cuando ya se puede leer |
| 14,4 s | "¡Se traba!": desde acá la rueda se sigue arrastrando sin nombres, y la mitad de las veces se queda en el último nombrado. En el susto, **la parada falsa**: se para del todo en un gajo ("¿se queda en fulano?") |
| 14,4 – 16,8 s | Se arrastra hasta trabarse. En el susto, después de un instante quieta, se destraba y avanza uno o dos gajos ("¡no! ¡se movió!") o tiembla y se queda ("¡se queda!") |
| 16,8 – 17,6 s | Golpe seco y fogonazo, y un respiro en silencio antes del cartel |
| 17,6 s en adelante | Todo se apaga menos los gajos del ganador, que salen hacia afuera y se encienden. Tres segundos **reales**, para que la sala alcance a leer y a reaccionar |

Duraba 7,65 segundos y de esos, tres eran tiempo muerto: 1,7 con la rueda completamente quieta, que en una pantalla grande es una foto, y 2,2 de crucero en los que la imagen es un borrón. Lo bueno ·los clics separándose, el puntero arrastrándose, el amague· sumaba segundo y medio.

Ahora dura 17,6 y el reparto está al revés: 1,6 de borrón contra 5,8 de frenado con clics sueltos, 4,4 de arrastre y 2,4 de traba (con el amague, en el susto). Hasta el 21 de octubre de 2026 el arrastre empezaba a los 12,0 s y duraba 2,4. **No es el mismo juego más lento: es el mismo juego con más de lo que vale la pena mirar.**

## Lo que se ve y por qué

- **Los foquitos del aro.** Sesenta y cuatro, como en una rueda de feria, y con el ganador se prenden en amarillo de a uno sí y uno no. A toda velocidad se reemplazan por rayas. Hasta el 7 de octubre de 2026 eran los 64 dígitos hexadecimales de la semilla: en el primer plano del final eran lo más grande después de la flecha, y durante el sorteo no va nada técnico en pantalla. La semilla se comprueba en la tarjeta de después y en la página de verificación. En [Navidad](../temporadas.md) son de colores y comparten el aro con una corona de ramas: se dibujan cuarenta y ocho, porque los otros dieciséis lugares los ocupan los adornos.
- **La paleta que se traba.** Es lo que hace mirable una ruleta de premios. Es un resorte amortiguado: el perno que pasa la empuja, y al soltarla vuelve sola, se pasa un poco para el otro lado y tiembla, como la de una ruleta de feria (hasta el 29 de septiembre de 2026 seguía al perno sin física y se enderezaba de golpe). Corre a paso fijo de 1/240 s y nunca vuelve a entrar en el ángulo de la rueda, así que el determinismo queda intacto. Al trabarse, pega un golpe: crece y vuelve.
- **Una sola sacudida de cámara.** Antes la cámara sacudía tres veces en unos 2-3 s (al moverse el falso, al trabarse en el ganador y al coronar), y en el celular el amague y el ganador parecían igual de "elegidos". Ahora la sacudida se reserva al único momento en que el ganador real se confirma (la coronación, 17,6 s). El amague da solo un empujón de zoom sin sacudida, más su sonido y la frase "¿se queda en fulano?"; el trabado da un empujón de zoom con su fogonazo y sonido; y los toques por perno al frenar ya no sacuden la cámara (solo suenan). La agenda vive en `src/games/pixi/wheel-beats.ts` y tiene pruebas. No está verificado en un navegador: lo que se ve en pantalla falta confirmarlo a ojo.
- **Los pernos.** Uno por borde de gajo. Justifican el tic-tac.
- **El perno tricolor.** En la posición cero. Marca la vuelta y suena un tono cada vez que pasa, así que es funcional. De diez metros es un acento de color; de un metro es la bandera.
- **Los nombres en los gajos.** Cada gajo lleva escrito de quién es, hacia afuera: el nombre y el primer apellido o, si el típico de la lista no entra, el nombre y la inicial, todos con la misma forma ([Los nombres](../juegos.md#los-nombres)). En un celular, si a alguno solo le entraría una letra suelta, los gajos llevan la cara de cada uno y los nombres van todos en una lista al lado de la rueda, con su color y su cara (`lista-de-nombres.ts`): debajo en uno parado, a los costados en uno girado. La casilla que la rueda alcanza al moverse la cámara se apaga. En una pantalla grande, al que no le entra el nombre le va la cara a él solo, y a dos que se leerían igual («María G.») les va la cara después del nombre. Hasta el 7 de octubre de 2026 solo con doce participantes o menos, y cortados por la mitad ("María…spe"); con más, lo único que daba nombres era una placa que cambiaba treinta veces por segundo mientras giraba.
- **La columna y la placa.** Con catorce participantes o menos y pantalla ancha, una placa por persona y la del puntero resaltada, y la rueda a la derecha. Sin columna (más de catorce) la rueda va al medio, lo más grande que entra entre la barra de arriba y la caja del relator; en el celular, al medio a lo ancho (0,4 del ancho) y en el tercio de arriba, como siempre. La placa grande aparece recién cuando la rueda va a paso de hombre, que es cuando se puede leer el nombre que pasa bajo la flecha, y va arriba, donde con la cámara encima de la flecha solo hay cielo: en pantalla ancha a la izquierda de la flecha, y si ahí no entra, centrada encima del poste, con la cámara que baja lo justo para que el poste arranque debajo. Hasta el 18 de octubre de 2026, sin columna la rueda quedaba a la derecha con media pantalla vacía, y la placa, a media altura, tapaba gajos; en el celular, el mismo gajo de la flecha (lo encontró el crítico de juegos, 16 de octubre de 2026). El relator nombra el gajo cuando la flecha cambia de gajo y el gajo va a durar 0,4 s o más (2,5 gajos por segundo): hasta el 20 de octubre de 2026 lo decía cada 0,45 s desde los 4,5 gajos por segundo y la línea nombraba un gajo que la flecha ya había pasado, con la placa mostrando otro.
- **El cartel no tapa al ganador, ni la caja a la rueda.** Con el cartel, la rueda entera queda entre el cartel, que sale arriba al centro, y la caja del relator: el gajo ganador siempre queda arriba, bajo la flecha. Para que entre se aleja lo que haga falta (a 1280x720 con dieciocho personas, a 0,64), y llega en un segundo real, porque el cartel dura tres. Hasta el 21 de octubre de 2026 bajaba un 17 % de la pantalla, se alejaba a 0,84 y tardaba casi los tres segundos en llegar: la caja le tapaba la parte de abajo (revisión visual). Hasta el 13 de diciembre de 2026 volvió a pasar, por la hora: el golpe se sostenía 0,6 s y volvía en 1,1 s de juego, y en la corona, con el ritmo normal, la hora del juego corre a la mitad de la real. El acercamiento duraba casi todo el cartel, la cámara no terminaba de llegar y, con varios premios, la caja tapaba la medalla de alguno (issue 507). Ahora la corona va en segundos reales ([`wheel-corona.ts`](../../src/games/pixi/wheel-corona.ts)). El cuadro en que sale el cartel es el de siempre: el golpe entra igual de fuerte y la guardia del gajo de la flecha usa la misma zona, con la franja del relator abajo. Con el techo de verdad de una frase de dos renglones ese cuadro saltaba más que antes (del 27 al 38 % en 1440x900 con la columna de nombres, y del 7 al 10 % en 1920x1080 con un premio, comprobación del 14 de diciembre de 2026). Después el golpe se sostiene hasta el cuarto de segundo y vuelve en seis décimas, y la cámara se aleja cada vez más seca, pero nunca más de un 2,5 % por cuadro, y llega antes del segundo. Desde ahí la rueda entera, con el aro y las medallas, queda protegida entre el cartel y la caja del relator de verdad: en el celular, con tres nombres, la línea de la corona va en tres renglones y sube casi 30 px sobre la franja, y en 1920x1080 la caja con un solo renglón ya pasa de la franja. Mientras el cartel entra con su rebote, que lo hace bajar más que en reposo (unos 35 px en 1440x900 con tres premios), el gajo ganador queda debajo de su borde de verdad: la cámara, que ya se aleja, lo dejaba hasta 10 px debajo del cartel con cinco premios. Medido cuadro a cuadro con `?pose=wheel&nw=3`, la rueda entera queda sobre la caja desde los 0,89 s en 1440x900 y desde los 0,75 s en 390x844, contra nunca en el escritorio y 2,97 s en el celular antes del arreglo, y con un premio desde los 0,88 s y los 0,55 s. El cuadro del cartel cambia la escala lo mismo que antes (en 1440x900, un 7 % con un premio y un 20 % con tres, y hasta un 49 % en pantallas bajas con la columna de nombres). Pasado ese cuadro, el cambio más brusco es del 2,5 %: antes era del 2,6 % con el ritmo normal, del 2,3 % con el épico y del 5 % con el rápido, y después de Saltar, del 1,4 %.
- **El sol de doce rayos** del fondo, contra-rotando. Es lo que hace que la escena nunca esté del todo quieta.

## El sonido

Nunca más de catorce pitidos por segundo: cada uno crea un oscilador, y cuarenta por segundo es basura y latencia.

Durante el crucero hay un motor y un tono por vuelta, que se pueden contar de oído. **El motor baja de tono con la rueda**, así que el oído y el ojo cuentan lo mismo. Antes eran 90 Hz fijos, que ningún parlante de proyector reproduce, y además callaban al empezar la frenada: quedaban 1,7 segundos mudos justo en lo único que la sala estaba mirando.

Los clics individuales toman el relevo cuando el motor se apaga: tic y tac, dos notas que se alternan, y cada vez más fuertes a medida que frena, porque los últimos son los que deciden. La frenada la cuenta el ritmo, que se va espaciando solo. Antes el tono subía de 420 a 980 Hz mientras la rueda frenaba: es un truco viejo, pero acá decía lo contrario de lo que se veía.

**La parada falsa suena a parada.** Un clac como el de la traba, más chico, y un latido mientras la rueda está quieta en el señuelo; los últimos 0,15 s van en silencio, para que la sala crea que paró. Hasta el 7 de octubre de 2026 eran 2,7 s sin ningún efecto.

Entre la traba y el cartel hay 0,8 s de juego: con 0,4 la traba sonaba en el medio segundo de antes del ganador y el cartel no se oía como golpe.

La traba suena **una sola vez por giro**. Durante un tiempo se redisparó catorce veces, al volumen más alto del juego, encima de la fanfarria, porque la condición miraba el destello y el destello decae a los 0,12 s. El puntero parpadeaba en blanco las catorce.

**Con cuatro participantes o menos, cada persona tiene su nota.** Con dos se oye de quién es cada gajo sin mirar la pantalla. Esa es la respuesta sonora al problema que tenía la ruleta.

## Qué cambió en la revisión del 20 de octubre

- **El final no se aprende.** La flecha para en cualquier punto del gajo ganador, entre el 20 % y el 80 % de su ancho, y no siempre en el medio. Todo sale de la semilla de la ronda. El gajo ganador lo sigue fijando el número público: cambia cómo llega la flecha, no quién gana. Desde el 21 de octubre de 2026 (ver "Lo que no delata", abajo) también sale de la semilla cuánto le falta al empezar el último tramo, cuánto avanza después de trabarse y qué hace la parada falsa; hasta entonces lo que variaba era la velocidad del tramo lento, entre el 90 % y el 115 %.
- **Los últimos clics mueven la flecha.** Cuando la rueda va por debajo de tres gajos por segundo, cada gajo que pasa le da un golpecito a la flecha, además del clic.
- **La caja del relator no tapa la rueda.** En el modo centrado, la rueda queda encima de la caja (antes podía taparle hasta 40 px). A 1280x720 con dieciocho personas, la rueda entera se ve en reposo y girando. En la pantalla ancha, el acercamiento final se corta a propósito, para mirar la flecha y su gajo. En el celular parado no, desde el 21 de octubre de 2026: acercada a 1,9 sobre la flecha, la rueda se cortaba por los costados y por abajo, y la caja le tapaba la parte de abajo (revisión visual). Ahora, cuando frena, la cámara la encuadra entera entre la placa del nombre y la caja del relator (a 390x844, a 1,17, lo que da el ancho). Con más de veinticuatro, la placa de los grupos va pegada a la caja, y la rueda entera encima de ella.
- **Hasta cuántos.** Llega a 200 (`WHEEL_MAX`) desde el 21 de octubre de 2026; antes llegaba a 24. Hasta 24, un gajo por persona, con su nombre escrito en el gajo, como antes. Desde 25, la rueda sigue con 24 gajos y cada uno reúne a un grupo seguido de la lista: `repartir`, en [`wheel-layout.ts`](../../src/games/wheel-layout.ts), módulo puro con pruebas. Con 25, el primero lleva a dos; con 50, dos de tres y veintidós de dos; con 200, ocho de nueve y dieciséis de ocho. Los nombres no van escritos en el gajo: al pasar la flecha, una placa lista a las personas del gajo, una por renglón y del color del gajo. Al frenar se enciende el renglón del ganador. Con más de 200, `playableGame` pasa el sorteo a la carrera, o a la piñata con más de ocho premios (hasta el pedido 773 era la tómbola, que se dibuja en dos dimensiones).

  Medido con `node scripts/audit-identidad.mjs wheel --gente 8,18,50,100,200` (21 de octubre de 2026): con 8 y con 18 se ven todos antes del ganador; con 50, 100 y 200 se leen el 24 %, el 21 % y el 21 % antes del cartel. El nombre del ganador sí se lee antes del cartel en los cinco tamaños, unos 4 s antes en el reloj del auditor. Que se lean todos con 50 o más todavía no se logra: es lo pendiente de la ruleta. El motor anterior (`?motor=clasico`) no reparte en gajos: con 200 dibuja 200.
- **La semilla en el borde.** Hasta el 7 de octubre el aro llevaba los 64 caracteres de la semilla de la ronda. Ahora son 64 foquitos, sin texto. Se deja así: nada técnico en pantalla.
- **`placeChip` y `aim()`.** Son de la chovena (`chovena.ts`), no de la ruleta: aquí no aplican.
- **La etiqueta con la tómbola.** Al congelar con más de 200 nombres, `freeze.ts` cambiaba el juego a tómbola (desde el pedido 773, a la carrera o a la piñata), y la etiqueta sale de `pintarJuego`. No se reprodujo en esta base.
- **El confeti sobre el HUD en celular.** No se reprodujo: al coronar, el HUD de la ruleta queda vacío en celular (la barra de arriba es HTML).

## Cómo está hecho

La de todos vive en [`src/games/pixi/wheel.ts`](../../src/games/pixi/wheel.ts), en el motor nuevo (PixiJS con el director de cámara, [`docs/motores.md`](../motores.md)), con sus módulos puros al lado: cómo gira ([`wheel-motion.ts`](../../src/games/pixi/wheel-motion.ts)), los tramos y la agenda de la cámara ([`wheel-beats.ts`](../../src/games/pixi/wheel-beats.ts)), el plan de cada giro ([`wheel-lugares.ts`](../../src/games/pixi/wheel-lugares.ts)), cuántas veces gira y cuánto dura ([`ruleta-giros.ts`](../../src/games/pixi/ruleta-giros.ts)) y la prueba del niño ([`wheel-nino.ts`](../../src/games/pixi/wheel-nino.ts)). [`src/games/wheel.ts`](../../src/games/wheel.ts) es el respaldo del motor anterior (`?motor=clasico` o sin WebGL) y usa el andamiaje de [`src/games/overlay.ts`](../../src/games/overlay.ts): gira una vez y su cartel lista a todos los ganadores.

## En 3D (issue 633, diciembre de 2026)

El 3D (`src/games/tres/wheel-3d.ts`) dibuja lo que el 2D ya decidió, con el 2D transparente encima. Los nombres y las caras van pintados en la textura del disco: giran, se apagan y salen con su gajo sin sumar mallas ni dibujos.

- **La cara en el gajo.** Donde el nombre no entra (un celular parado, o la letra suelta en una pantalla grande), el gajo lleva la cara de la persona, la misma de la lista de al lado. Donde dos se leerían igual («María G.»), la cara va después del nombre. Es la regla del 2D (`pideCara`): el 2D le dice al 3D de quién es la cara y el 3D la pinta. La cara no cuenta como nombre leído en `audit-identidad`, tampoco en el 2D.
- **El final en la pantalla baja apaisada.** El encuadre y el despeje del cartel se miden con la caja del gajo ganador y la flecha que va a dibujar el 3D (`cajaDelGanador`), antes de dibujar el cuadro. Con varios giros se despeja sin la ficha del nombre, que es la del primer premio.
- **Si el 3D no alcanza.** Baja la calidad en el mismo show, como en los demás juegos, y si el navegador pierde WebGL y no vuelve sigue el mundo sin WebGL ([motores.md](../motores.md)). Sin contexto de WebGL la medida de nombres no cuenta ninguno del disco.

## Varios premios en un solo show (issue 424, diciembre de 2026)

**Cuándo.** Cuando todos los premios van en un solo show: la campaña de empresa (el enlace de su QR lleva `c: 1` y el celular de quien mira hace lo mismo que la sala), el ensayo, Ver de nuevo y la escena fija con `?nw=N`. Ahí la ruleta gira una vez por premio, del 1.º al 3.º, en la misma rueda (`girosDeLaRuleta`). No encadena con un premio, en el stand (rondas rápidas que arrancan solas), cuando ganan todos (`premios >= personas`, que incluye todo orden de turnos) ni con el motor anterior. Con el 3D (el de siempre desde el issue 633) la cadena de giros, las medallas y los gajos apagados de quienes ya ganaron también se dibujan en 3D, con el 2D transparente debajo. Si el 3D no arranca, el 2D vuelve a opaco y la rueda sigue en 2D. En el sorteo normal la sala ve los premios de a uno, con Siguiente premio: cada show es de un premio, y el celular de quien mira con el QR de ese sorteo (el enlace no lleva `c`) juega solo el primer show, a la par del primero de la sala, y gira una vez. Cada lugar que sigue aparece en su Lo que salió recién cuando la sala lo marca en su enlace (`l`), sin show propio: nunca uno antes que la sala ([D-25](../architecture.md)). La tarjeta dice lo mismo que la rueda: la regla de un giro en esos shows y la de varios giros donde encadena.

**El orden.** Del 1.º al último. El primer giro es el de un premio cuadro por cuadro (el mismo azar del estadio, el mismo largo y el mismo momento decisivo, a los 9,7 s de juego), así la sala del sorteo normal (un giro por show) y su celular van a la par, y en una campaña o un ensayo el celular y la sala encadenan igual. Es el orden de Siguiente premio, de las tarjetas, del cartel y del comprobante. Lo grande (la corona, la fanfarria, la sacudida, el respiro de la música, los foquitos y el papel picado) sale **una sola vez, al final, con todos**.

**Los tramos.** El primer giro, como siempre, en segundos de juego; en su hora de corona (17,6 s) sale la marca del 1.º, que dura 1,8 s reales. Los que siguen van en **segundos reales**, iguales en los tres ritmos, y arrancan donde paró el anterior, sin armado:

| Giro de lugar (el 2.º, y el 3.º si no es el último) | Último giro |
|---|---|
| De 0 a 0,8 s, el anuncio del premio, con la campanita | igual |
| 0,8 carga, 1,4 a fondo, 2,5 frena con clics | igual |
| 3,6 último tramo, con los nombres | igual |
| 7,3 se traba o amaga (1,2 s quieta en el amague) | 7,95 se traba o amaga (1,55 s) |
| 8,5 se destraba (con quien ya ganó, si lo que se ve desde el señuelo lo pide, desde las 8,05), 9,3 traba | 9,5 se destraba (desde las 8,7), 10,3 traba |
| 9,8 marca, 11,6 termina | 10,8 marca, 11,6 respiro de la música, 12,0 corona con todos, que se sostiene 3 s reales |

El diseño los ponía con el último tramo a los 4,9 s, la traba a los 7,9 y un amague de 0,6. La prueba de movimiento ([`wheel-motion.test.ts`](../../src/games/pixi/wheel-motion.test.ts)) los midió: con veinticuatro gajos por recorrer, el amague dejaba 0,72 s para nombrar y la velocidad quebraba al empezar el último tramo en 8 de cada 400 giros. Y la de delatores a nivel del plan ([`wheel-lugares.test.ts`](../../src/games/pixi/wheel-lugares.test.ts)) encontró que trabándose tan tarde lo que se arrastra después era poco: la rueda pasaba menos al gajo siguiente y el trabado ganaba más que en el primer giro. Ahora el último tramo empieza antes (se acortaron la carga, el giro a fondo y el frenado, que con la rueda borrosa no se leen), la rueda se traba al 65 % del último tramo como en el primer giro, el amague dura lo que dura el del primero en Normal, y el arrastre hasta el amague frena antes (`formaFalsa`). Con eso quedan 1,27 s o más a paso de hombre (menos de 2,5 gajos por segundo) en cada giro, de 2 a 200 personas, sin quiebres. Con pocos nombres, el último tramo arranca con al menos dieciséis gajos por delante (`arrastreMinimo`), para que la rueda pueda pasar por encima de quien ya ganó.

**El tope de tres.** `GIROS_MAX = 3`, el tope del cartel y del relator, que nombran a tres y dicen "y N más": lo que giró es exactamente lo que nombra el final. Del 4.º en adelante, como con un premio: salen en el cartel y en el resultado. Subirlo pide que el cartel nombre a más, y eso es `stage.ts`.

**Cuánto dura.** Lo que promete el selector, con la cuenta de la sala (`segundosRuleta`, que usan el juego, el selector, el celular y el auditor exigente):

| Premios | Rápido | Normal | Épico |
|---|---|---|---|
| 1, o tantos como personas | 20 | 41 | 48 |
| 2 | 34 | 55 | 62 |
| 3 o más | 45 | 66 | 73 |

La cadena suma 13,8 s reales con dos premios y 25,4 con tres. En la escena fija, sin tarjeta ni cuenta, con tres premios dura 45,4, 63,4 y 67,1 s contra 45, 63 y 70 prometidos (en Épico el primer giro topa con el estiramiento máximo).

**La marca.** El relator dice "¡El premio 2 es para Beto!" o "¡Beto se lleva el premio 2!" (en inglés "Prize 2 goes to Beto!" o "Beto takes prize 2!"), con tensión 0,86. Suena el par de notas con que el cartel hace entrar un renglón, un escalón más grave por premio. Sus gajos salen y se prenden, aparece su medalla en el gajo donde paró la flecha, y la placa grande muestra su cara, su nombre y "Premio 2 de 3"; con grupos, su renglón se enciende con el número. Sin corona, golpe, sacudida ni respiro. La cámara se queda encima de la flecha y se acerca un 6 % más, dentro del margen que deja la placa; en el celular encuadra la rueda entera. Al empezar el giro siguiente, "¡Va el premio 3!" con la campanita del sapo, sus gajos vuelven en 0,4 s y quedan apagados con la medalla, y la cámara vuelve al reposo.

**La medalla.** Un disco amarillo con borde de tinta, el número en tinta y dos cintas cortas (roja y verde, las del perno que marca la vuelta), sobre el aro del gajo donde paró la flecha: el nombre escrito en el gajo termina antes, así que no lo tapa. Entra con un rebote de 0,3 s. Las medallas y las insignias de la placa se arman antes de que la sala mire, para no dibujar texto nuevo en el cuadro que mira.

**Quien ya ganó.** Queda en la rueda (sacarlo cambiaría el reparto de gajos, y con grupos no se puede), con su medalla y sus gajos apagados a 0,45; en la columna de nombres, su renglón a media luz con la medalla. Pasa bajo la flecha pero no cuenta: el relator no lo nombra, su placa sale a media luz con su número, nunca es el señuelo del amague y la rueda nunca se traba en su gajo. Si se queda o avanza se decide como sin nadie tomado, y lo que avanza se cuenta en gajos libres de otros: pasa por encima de los tomados, y si hace falta el último tramo suma vueltas enteras, sin quedarse nunca por falta de lugar ([`wheel-motion.ts`](../../src/games/pixi/wheel-motion.ts)). Después del amague pasa lo mismo: con quien ya ganó, la rueda se destraba de golpe y frena como el último tramo, y si lo que se ve desde el señuelo lo pide se destraba antes, se quede o avance, sin mover la hora en que termina el giro: la parada más corta deja la línea de que se movió junto con el movimiento, por lo menos 0,35 s después de la de la parada (0,545 s de juego en el giro de siempre, que con cualquier ritmo son 0,3 s reales o más). Si desde algún gajo encendido ni así entraría, ese giro no amaga, gane quien gane, y se traba como siempre: un amague que después corre quince gajos o más no se lee como susto. Todo se decide con lo que ve la sala, para que ni el señuelo ni que no haya amague digan quién gana. Bajar siempre hasta cero, como decía el diseño, hacía que con cinco personas el gajo trabado ganara casi tres de cada cuatro veces en el tercer premio, contra la mitad en el primero.

**Cuándo no amaga.** Con quien ya ganó, el susto amaga solo si el avance después del amague entraría en el frenado de un giro normal desde todos los gajos encendidos de la rueda, que son todos los señuelos posibles de todos los ganadores posibles (`vistaMasLarga` en [`wheel-motion.ts`](../../src/games/pixi/wheel-motion.ts)). Si desde alguno no entraría, ese giro no amaga, gane quien gane. Lo decide solo lo que ve la sala, qué gajos están apagados y de quién es cada uno, así que con la misma lista de ganadores anteriores amagan todos los ganadores posibles o ninguno, y que no haya amague no dice nada de quién gana. Desde cada gajo encendido se mira hasta el segundo gajo encendido de otra persona. Con 12 personas o más eso es una racha de gajos apagados seguidos, o dos rachas con un solo gajo encendido en el medio que sumen lo mismo, y no amaga con:

- 9 o más en el Siguiente premio (con 8, amaga),
- 4 o más en un giro de lugar, y 6 o más en el último giro. En la cadena hay como mucho dos tomados, así que amaga siempre: ninguno de 2.449 sustos deja de amagar.

Con menos personas cada una tiene varios gajos, y lo que se ve puede ser largo sin rachas largas. Se midió el 10 de diciembre de 2026, igual con 12, 18, 24, 40 y 200 personas (con más de 24, un gajo se apaga cuando ya ganaron todos los de su grupo). Con 24 personas, una sola racha y 40.000 giros por candidato, en el Siguiente premio: con rachas de 3, 6 y 8 todos los candidatos amagan en todos sus sustos, y el giro pasa sin amague entre el 74,5 y el 75,5 % de las veces, las tres de cada cuatro en que no sale el arco del susto. Con 9, 10, 12 y 16, ninguno amaga nunca. Hasta la vuelta 7 de la revisión del issue 424 se decidía desde el señuelo de cada ganador: con nueve tomados pegados o más, el giro no amagaba nunca con el señuelo justo antes de la racha, y un giro sin amague hacía hasta 1,27 veces más probable al de justo antes de la racha (95,5 % contra 75 %). El precio de no delatar es que en un sorteo en el que gana casi todo el mundo el amague se ve menos: con los ganadores del protocolo, de 8 a 40 personas, dejan de amagar 1.005 de 4.998 sustos del Siguiente premio (eran 524), y en los últimos diez premios, 233 de 517 (eran 111). Con 24 personas, una racha de 9 aparece en el Siguiente premio del 18.º lugar en una ronda de cada cinco, y desde el 20.º, en más de la mitad.

**Una excepción de contraste.** Los gajos de quien ya ganó se apagan con su nombre, como los de quienes no ganan en la corona: su nombre queda por debajo de 4,5 a 1 a propósito, porque ya no está en juego. Lo que se tiene que leer de esa persona es su medalla y, si pasa bajo la flecha, su placa.

**Con más de veinticuatro.** La rueda sigue con veinticuatro gajos de grupos. Cada giro para en el gajo del grupo de su ganador, y en la traba la placa de los renglones enciende a quien gana ese giro. El gajo de quien ya ganó no se apaga mientras tenga gente en juego: lleva su medalla en el aro, y su renglón sale a media luz con su número. El relator nombra el gajo por las dos primeras personas que todavía no ganaron. Un gajo donde ya ganaron todos nunca es señuelo ni se traba ahí. Dos premios pueden caer en el mismo gajo: lleva dos medallas.

**El sonido.** Solo lo que ya sonaba, en otro orden: los 24 pitidos del armado una vez; en cada giro el tono por vuelta, el motor que baja con la rueda y los clics (en los giros de lugar, que van en reales, el motor suena por encima de doce gajos por segundo y los clics por debajo, para no pasar de catorce pitidos por segundo), la nota por persona con cuatro o menos, los cuatro pernos después de trabarse (siete en el primero) o el clac y los latidos del amague, y la traba de tres notas, una vez por giro. Las marcas van con tensión 0,86 y los anuncios con 0,6 y 0,7: nunca 0,99 o más, que deja la música en el remate. Los sonidos que salen un poco después se cancelan al cerrar el estadio.

**La corona.** Sale una sola vez, con todos, y la cámara llega a la rueda entera en un segundo real: desde ahí el aro y todas las medallas quedan entre el cartel y la caja del relator, también en Siguiente premio, con las medallas de quienes ganaron antes (ver "El cartel no tapa al ganador, ni la caja a la rueda", arriba). Hasta el 13 de diciembre de 2026 el golpe de la cámara duraba casi todo el cartel y la caja tapaba la medalla de algún premio unos 2,5 de los 3 s (issue 507).

**Saltar.** Lleva a la corona con todos, con las marcas hechas sin sonido (las medallas puestas, los gajos apagados) y la rueda donde para el último giro. Cierra en 6 s o menos. En el celular no se salta.

## Cada Siguiente premio

En el sorteo normal con varios lugares, cada Siguiente premio es un show de un premio. Hasta el issue 424 era un calco del primero: el estadio siembra su azar con el número del sorteo, así que se repetían el arranque, el arco y el final del amague, y quien ya había ganado seguía en la rueda como uno más (el relator lo nombraba y podía ser el señuelo). Ahora `playGame` le dice al juego el lugar y quiénes ganaron antes (`lugarDelShow`), solo desde Siguiente premio. La ruleta gira con el azar de su lugar (`azarDelLugar`, que sale del número y del lugar, no del estadio); quienes ya ganaron se ven desde el arranque con su medalla y su número y apagados, no se nombran, y la rueda no amaga ni se traba en su gajo. Al cargar, el relator dice "¡Va el premio 2!". La corona, el cartel y el sonido son los de siempre. Los otros juegos siguen con el calco: arreglarlo para todos es `stage.ts`.

## Lo que no delata (21 de octubre de 2026)

El auditor de delatores (`scripts/audit-delatores.mjs`) corrió 200 semillas y encontró que el show adivinaba al ganador: la rueda frenaba siempre igual, el relator nombraba los gajos que pasaban y después avanzaba uno o dos más, así que ganaba el gajo siguiente al último nombrado en 166 de 200 semillas con ocho personas (azar 12,5 %) y en 159 de 200 con dieciocho (azar 5,6 %), 7,7 s antes del cartel. Nadie que el relator nombrara ganaba nunca. En la parada falsa, "¿se queda en X?", la rueda avanzaba justo un gajo: X no ganaba nunca.

Cómo gira la rueda está en `src/games/pixi/wheel-motion.ts`, un módulo puro con pruebas, y sale de la semilla:

- **Lo que le falta al empezar el último tramo** (a los 10 s, con "¡Ya casi para!") es cualquier número de gajos dentro de una vuelta entera de nombres (con dos o tres personas, varias vueltas, para que no sean menos de ocho gajos). El gajo bajo la flecha en ese momento no dice nada: con la cámara encima de la flecha, el último nombre en el centro antes de ese momento gana 25 de 200 con ocho personas, el azar justo. La rueda llega a ese tramo más rápido o más despacio según cuánto le falta, como una rueda que un día roza más que otro.
- **Antes de eso el relator no nombra a nadie.** En el último tramo nombra los gajos que pasan, hasta que se traba. "¡Ya casi para!" es el momento que decide para el auditor: de ahí en adelante se ve cómo se decide.
- **Después de trabarse**, la mitad de las veces se queda en el último nombrado y si no pasa al siguiente (con dieciocho personas, a veces al otro). En las 200 semillas, contando las paradas falsas: gana el último nombrado 100 veces con ocho personas y 93 con dieciocho, y el siguiente 90 y 88.
- **La parada falsa** se queda en el nombrado ("¡se queda!") un tercio de las veces, y si no se destraba y avanza uno o, más raro, dos. En las 200 semillas, el nombrado gana 14 de 56 paradas falsas con ocho personas y 13 de 52 con dieciocho.
- **Lo que hace falta para caer justo en el gajo del ganador** se agrega o se quita mientras gira a fondo, que es cuando no se nota (la velocidad de crucero varía entre 23 y 53 gajos por segundo). Antes la curva entera se estiraba o se encogía. Y la rueda se arrastra sin cortes hasta trabarse del todo: antes, al trabarse, casi paraba y volvía a acelerar para el empujón de la paleta.

## Qué mira el auditor

```bash
node scripts/audit-game.mjs wheel
```
