# Ruleta

¿Quién prende las luces? La feria está por empezar y la ciudad sigue a oscuras. De la flecha de una rueda de madera sale una luz que pasa por toda la gente de la lista, y a cada quien le deja encendido su foquito. Donde se queda, esa persona agarra el suyo, le da un tinkazo y se enciende la ciudad entera, de la feria a los cerros.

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
| 14,4 s | "¡Se traba!": desde acá la rueda se sigue arrastrando sin nombres, y la mitad de las veces se queda en el último nombrado. En el susto, **la parada falsa**: se para del todo en un gajo ("¿se queda con fulano?") |
| 14,4 – 16,8 s | Se arrastra hasta trabarse. En el susto, después de un instante quieta, se destraba y avanza uno o dos gajos ("¡uy, sigue!") o tiembla y se queda ("¡se queda!") |
| 16,8 – 17,6 s | Golpe seco y fogonazo, y un respiro en silencio antes del cartel |
| 17,6 s en adelante | La ciudad entera encendida, y los gajos del ganador salen hacia afuera. Tres segundos **reales**, para que la sala alcance a leer y a reaccionar |

Duraba 7,65 segundos y de esos, tres eran tiempo muerto: 1,7 con la rueda completamente quieta, que en una pantalla grande es una foto, y 2,2 de crucero en los que la imagen es un borrón. Lo bueno ·los clics separándose, el puntero arrastrándose, el amague· sumaba segundo y medio.

Ahora dura 17,6 y el reparto está al revés: 1,6 de borrón contra 5,8 de frenado con clics sueltos, 4,4 de arrastre y 2,4 de traba (con el amague, en el susto). Hasta el 21 de octubre de 2026 el arrastre empezaba a los 12,0 s y duraba 2,4. **No es el mismo juego más lento: es el mismo juego con más de lo que vale la pena mirar.**

## Lo que se ve y por qué

- **Los foquitos del aro.** Sesenta y cuatro, como en una rueda de feria, quietos, y con el ganador se prenden todos juntos en amarillo. A toda velocidad se reemplazan por rayas. Hasta el 7 de octubre de 2026 eran los 64 dígitos hexadecimales de la semilla: en el primer plano del final eran lo más grande después de la flecha, y durante el sorteo no va nada técnico en pantalla. La semilla se comprueba en la tarjeta de después y en la página de verificación. En [Navidad](../temporadas.md) son de colores y comparten el aro con una corona de ramas: se dibujan cuarenta y ocho, porque los otros dieciséis lugares los ocupan los adornos.
- **La paleta que se traba.** Es lo que hace mirable una ruleta de premios. Es un resorte amortiguado: el perno que pasa la empuja, y al soltarla vuelve sola, se pasa un poco para el otro lado y tiembla, como la de una ruleta de feria (hasta el 29 de septiembre de 2026 seguía al perno sin física y se enderezaba de golpe). Corre a paso fijo de 1/240 s y nunca vuelve a entrar en el ángulo de la rueda, así que el determinismo queda intacto. Al trabarse, pega un golpe: crece y vuelve.
- **Una sola sacudida de cámara.** Antes la cámara sacudía tres veces en unos 2-3 s (al moverse el falso, al trabarse en el ganador y al coronar), y en el celular el amague y el ganador parecían igual de "elegidos". Ahora la sacudida se reserva al único momento en que el ganador real se confirma (la coronación, 17,6 s). El amague da solo un empujón de zoom sin sacudida, más su sonido y la frase "¿se queda con fulano?"; el trabado da un empujón de zoom con su fogonazo y sonido; y los toques por perno al frenar ya no sacuden la cámara (solo suenan). La agenda vive en `src/games/pixi/wheel-beats.ts` y tiene pruebas. No está verificado en un navegador: lo que se ve en pantalla falta confirmarlo a ojo.
- **Los pernos.** Uno por borde de gajo. Justifican el tic-tac.
- **El perno tricolor.** En la posición cero. Marca la vuelta y suena un tono cada vez que pasa, así que es funcional. De diez metros es un acento de color; de un metro es la bandera.
- **Los nombres en los gajos.** Cada gajo lleva escrito de quién es, hacia afuera: el nombre y el primer apellido o, si el típico de la lista no entra, el nombre y la inicial, todos con la misma forma ([Los nombres](../juegos.md#los-nombres)). En un celular, si a alguno solo le entraría una letra suelta, los gajos llevan la cara de cada uno y los nombres van todos en una lista al lado de la rueda, con su color y su cara (`lista-de-nombres.ts`): debajo en uno parado, a los costados en uno girado. La casilla que la rueda alcanza al moverse la cámara se apaga. En una pantalla grande, al que no le entra el nombre le va la cara a él solo, y a dos que se leerían igual («María G.») les va la cara después del nombre. Hasta el 7 de octubre de 2026 solo con doce participantes o menos, y cortados por la mitad ("María…spe"); con más, lo único que daba nombres era una placa que cambiaba treinta veces por segundo mientras giraba.
- **La columna y la placa (sin el 3D).** Con catorce participantes o menos y pantalla ancha, una placa por persona y la del puntero resaltada, y la rueda a la derecha. Sin columna (más de catorce) la rueda va al medio, lo más grande que entra entre la barra de arriba y la caja del relator; en el celular, al medio a lo ancho (0,4 del ancho) y en el tercio de arriba, como siempre. La placa grande aparece recién cuando la rueda va a paso de hombre, que es cuando se puede leer el nombre que pasa bajo la flecha, y va arriba, donde con la cámara encima de la flecha solo hay cielo: en pantalla ancha a la izquierda de la flecha, y si ahí no entra, centrada encima del poste, con la cámara que baja lo justo para que el poste arranque debajo. Hasta el 18 de octubre de 2026, sin columna la rueda quedaba a la derecha con media pantalla vacía, y la placa, a media altura, tapaba gajos; en el celular, el mismo gajo de la flecha (lo encontró el crítico de juegos, 16 de octubre de 2026). El relator nombra el gajo cuando la flecha cambia de gajo y el gajo va a durar 0,4 s o más (2,5 gajos por segundo): hasta el 20 de octubre de 2026 lo decía cada 0,45 s desde los 4,5 gajos por segundo y la línea nombraba un gajo que la flecha ya había pasado, con la placa mostrando otro.
- **El cartel no tapa al ganador, ni la caja a la rueda.** Con el cartel, la rueda entera queda entre el cartel, que sale arriba al centro, y la caja del relator: el gajo ganador siempre queda arriba, bajo la flecha. Para que entre se aleja lo que haga falta (a 1280x720 con dieciocho personas, a 0,64), y llega en un segundo real, porque el cartel dura tres. Hasta el 21 de octubre de 2026 bajaba un 17 % de la pantalla, se alejaba a 0,84 y tardaba casi los tres segundos en llegar: la caja le tapaba la parte de abajo (revisión visual). Hasta el 13 de diciembre de 2026 volvió a pasar, por la hora: el golpe se sostenía 0,6 s y volvía en 1,1 s de juego, y en la corona, con el ritmo normal, la hora del juego corre a la mitad de la real. El acercamiento duraba casi todo el cartel, la cámara no terminaba de llegar y, con varios premios, la caja tapaba la medalla de alguno (issue 507). Ahora la corona va en segundos reales ([`wheel-corona.ts`](../../src/games/pixi/wheel-corona.ts)). El cuadro en que sale el cartel es el de siempre: el golpe entra igual de fuerte y la guardia del gajo de la flecha usa la misma zona, con la franja del relator abajo. Con el techo de verdad de una frase de dos renglones ese cuadro saltaba más que antes (del 27 al 38 % en 1440x900 con la columna de nombres, y del 7 al 10 % en 1920x1080 con un premio, comprobación del 14 de diciembre de 2026). Después el golpe se sostiene hasta el cuarto de segundo y vuelve en seis décimas, y la cámara se aleja cada vez más seca, pero nunca más de un 2,5 % por cuadro, y llega antes del segundo. Desde ahí la rueda entera, con el aro y las medallas, queda protegida entre el cartel y la caja del relator de verdad: en el celular, con tres nombres, la línea de la corona va en tres renglones y sube casi 30 px sobre la franja, y en 1920x1080 la caja con un solo renglón ya pasa de la franja. Mientras el cartel entra con su rebote, que lo hace bajar más que en reposo (unos 35 px en 1440x900 con tres premios), el gajo ganador queda debajo de su borde de verdad: la cámara, que ya se aleja, lo dejaba hasta 10 px debajo del cartel con cinco premios. Medido cuadro a cuadro con `?pose=wheel&nw=3`, la rueda entera queda sobre la caja desde los 0,89 s en 1440x900 y desde los 0,75 s en 390x844, contra nunca en el escritorio y 2,97 s en el celular antes del arreglo, y con un premio desde los 0,88 s y los 0,55 s. El cuadro del cartel cambia la escala lo mismo que antes (en 1440x900, un 7 % con un premio y un 20 % con tres, y hasta un 49 % en pantallas bajas con la columna de nombres). Pasado ese cuadro, el cambio más brusco es del 2,5 %: antes era del 2,6 % con el ritmo normal, del 2,3 % con el épico y del 5 % con el rápido, y después de Saltar, del 1,4 %.
- **El sol de doce rayos (sin el 3D)** del fondo, contra-rotando. Es lo que hace que la escena nunca esté del todo quieta.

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

La de todos vive en [`src/games/pixi/wheel.ts`](../../src/games/pixi/wheel.ts), en el motor nuevo (PixiJS con el director de cámara, [`docs/motores.md`](../motores.md)), con sus módulos puros al lado: cómo gira ([`wheel-motion.ts`](../../src/games/pixi/wheel-motion.ts)), los tramos y la agenda de la cámara ([`wheel-beats.ts`](../../src/games/pixi/wheel-beats.ts)), el plan de cada giro ([`wheel-lugares.ts`](../../src/games/pixi/wheel-lugares.ts)), las horas de la historia ([`wheel-historia.ts`](../../src/games/pixi/wheel-historia.ts)), a quién ilumina la luz ([`wheel-luz.ts`](../../src/games/pixi/wheel-luz.ts)), cuántas flechas lleva y cuánto dura ([`ruleta-giros.ts`](../../src/games/pixi/ruleta-giros.ts)) y la prueba del niño ([`wheel-nino.ts`](../../src/games/pixi/wheel-nino.ts)). [`src/games/wheel.ts`](../../src/games/wheel.ts) es el respaldo del motor anterior (`?motor=clasico` o sin WebGL) y usa el andamiaje de [`src/games/overlay.ts`](../../src/games/overlay.ts): gira una vez y su cartel lista a todos los ganadores.

## La historia (diciembre de 2026)

La historia es nuestra, no una costumbre. Lo que sí es verdad es que de noche, en los cerros de La Paz, [se encienden paredes de luces](https://www.lostiempos.com/node/539962), y que tincar es [golpear con la uña](https://dle.rae.es/tincar). Nadie sale ni pierde: la luz visitó a todos. No cambia ninguna hora del plan, solo lo que se ve en cada una (`wheel-historia.ts`):

| Hora | Qué se ve |
|---|---|
| 0 | La feria encendida un instante, y se apaga de los cerros a la plaza, con un viento. Quedan los foquitos del aro y el farol de la flecha |
| 1,2 | La primera vuelta: a cada persona que pasa bajo la flecha se le prende su foquito y sus colores |
| 2,8 | A toda velocidad la luz es pareja y todos alientan. Al frenar se va juntando |
| 10,0 | El último tramo: la luz va de una en una. A quien le toca alza el puño, y cuando sigue de largo aplaude a quien viene. Cerca del borde del gajo se asoma a la persona que sigue |
| 16,8 | La traba: se apaga todo menos esa luz y su gajo. Esa persona se sube a su baranda y agarra el foquito |
| 17,1 | ¡Tinc! Se le prende en las manos, y de ahí sale la ola: la gente, los puestos, las guirnaldas y las casas, cerro arriba |
| 17,6 | La ola llega al Illimani: el golpe, con quien ganó de dorado y su foquito en alto |

De noche es la hora azul, con las casas en silueta. De día, la primera hora, con la ciudad en sombra azul y la punta del nevado ya dorada. En todo el show hay dos apagones y un encendido: nada titila y ninguna luz corre por el aro.

**A quién ilumina** (`wheel-luz.ts`) sale solo de por dónde va la rueda y a qué velocidad: no sabe quién gana. Con tres gajos o más por segundo real es pareja para todos, con uno y medio o menos está en una sola persona, y en el medio, la mezcla. Una prueba con 400 semillas, de 2 a 200 personas y los tres ritmos, cuida que nadie tenga más luz que quien está bajo la flecha y que no pase por más de tres personas por segundo.

## En 3D (issue 633, diciembre de 2026)

El 3D (`src/games/tres/wheel-3d.ts`) dibuja lo que el 2D ya decidió, con el 2D transparente encima. Los nombres y las caras van pintados en la textura del disco: giran, se apagan y salen con su gajo sin sumar mallas ni dibujos.

- **El lugar.** Una kermés en una plaza de La Paz: el Illimani, las laderas llenas de casas, el teleférico, el puesto de api con pastel, el de los premios (llamitas de peluche), los focos colgados y los banderines. Se arma una vez para la forma de la pantalla (`wheel-3d-plano.ts`), con dos luces ya calculadas en cada vértice, a oscuras y prendida (`wheel-3d-taller.ts`). La ola (`wheel-3d-ola.ts`) es un solo número que lleva de una a la otra según lo lejos que está cada cosa: no suma ninguna llamada de dibujo. Nada del lugar sabe quién gana.
- **La gente es la lista.** Cada persona es su muñeco de vinilo (`src/games/tres/gente/`), el mismo de la lista, en dos gradas a los costados de la rueda o, en una pantalla parada, adelante y abajo. Siguen el orden de la rueda en zigzag, así la luz pasa a quien está al lado. Hasta sesenta se ve a todas, en cualquier pantalla: con más gente se agregan filas y los muñecos se achican, y nadie se saca. Con más de sesenta, sesenta repartidas parejo entre los gajos. A oscuras a todas se les ve la cara igual, a media luz. Quien gana y no se veía se suma en el hueco de al lado de alguien de su gajo, recién con la rueda trabada, y nadie de las gradas se va para hacerle lugar (`huecosDeLosPremios`). Con varios premios cada uno tiene su lugar (`asientosDeLosPremios`). Con varias participaciones una persona es siempre el mismo muñeco, el de la lista y el del podio (`clavesDeLasLineas`). En un celular bajo la rueda se achica y van más personas por fila (`ruedaParada`): con doce miden 62 píxeles, y antes, 27. Los foquitos van en un palito, a la vista al lado de cada cara. Una prueba cuida que ninguna cara quede tapada ni cortada con la cámara de cada tramo.
- **De día no se quema.** El haz de la rueda trabada, el resplandor del foquito y la luz en la cara de quien ganó se suman a un fondo que ya es claro: de día dan menos (`SUMA_DE_DIA`). Los papelitos del final son los de la ciudad que se prende, y el estadio no suma los suyos (`sinPapelitos`).
- **La luz cae siempre sobre alguien.** Entre dos que están pegadas el haz se corre de una a la otra. Si quien sigue está lejos (la otra grada, u otra fila), un haz se apaga mientras el otro se prende: antes, en el medio, alumbraba un lugar vacío. Un gajo que quedó repartido en dos lugares lleva un haz en cada uno.
- **Sin frenar al arrancar.** La plaza, el disco y la gente se arman mientras la sala lee la tarjeta del juego, de a partes de unos 12 milisegundos (`preparar`), y el reloj corre recién con todo armado. Si la pantalla cambia después, el cuadro siguiente completa lo que falta. Los muñecos nacen con el detalle de lejos y, con dieciséis o menos, se afinan de a uno por cuadro. Con más gente se quedan así: a ese tamaño no se nota. El muñeco propio de quien gana se arma con la rueda ya trabada, también de a uno por cuadro aunque ganen cincuenta, y con más de diez van sin cambiar de detalle y de a ocho por malla. La plaza y las gradas se arman por separado: al sumar a alguien a la lista cambian las gradas y nada más. En la vitrina la gente pasa a la escena medio segundo después de la última letra, y nunca durante el toque de Sellar.
- **Los nombres.** En el 3D no hay columna, ni lista, ni placa: tapaban a la gente. Quien tiene la luz lleva su cartelito (`wheel-cartelitos.ts`), pegado a su cara y sin tapar la de nadie, ni el disco, ni una medalla (`lugarDelCartelito`). Si tiene que correrse, una colita señala de quién es. Nunca queda más cerca de otra cara que de la suya ni con la colita pasando por encima de alguien, y si no hay un lugar así no sale: lo nombra el relator. En un celular parado con veinticuatro o menos cada persona tiene su nombre en la baranda, a la letra de la regla y sin dos iguales (`nombresDeLaGrada`): el de pila, o con lo que la separa de su tocaya. Va entero, o partido entre sílabas en dos renglones, nunca en tres, y solo uno larguísimo se corta con un punto, sin bajar de siete letras. Para que entren, de trece a veinticuatro personas la rueda cede un poco y va menos gente por fila (`ruedaParada`, `PASO_COMODO`). Van en dos renglones si entran sin taparle la boca a su dueña ni los ojos a quien está adelante, y si no en uno (`renglonesDeLaBaranda`). Se resalta el de quien tiene la luz: va más grande y hacia abajo, sin taparle su cara, y mientras tanto los demás van más tenues. Cuando la rueda ya frena y la flecha pasa a dos gajos y medio por segundo o menos, cuando cada uno dura al menos 0,4 s y su nombre se alcanza a leer, se resalta el de quien señala la flecha, aunque la luz todavía no esté en una sola persona. En los últimos segundos es lo mismo de siempre: el nombre resaltado cambia con la flecha hasta que la rueda para. Un nombre ancho, que va angostado para no pisar al de al lado, recupera su ancho al resaltarse, si entra. Al arrancar, que también va lento, no se resalta a nadie. Si a una sola no le entra así, no va ninguno y a quien tiene la luz la nombra el cartelito: pasa en 320 por 568 con dieciocho o más, o con un nombre muy largo. Con más de veinticuatro la gente es chica y un cartelito le tapaba la cara a varios: los nombra la placa del grupo, arriba, del lado de la luz, o en un celular sobre la mitad de abajo de la rueda. Con varios premios y la rueda trabada, la placa nombra a quienes ganan. En cada gajo van las caras de los dos primeros.
- **La luz pasa o se queda.** Quien tiene la luz se levanta un poco de su lugar y, cuando la luz sigue de largo, se vuelve a sentar con su foquito prendido (`ALZA` en `wheel-3d-gente.ts`). Mientras tanto los demás nombres siguen ahí, tenues (`SIN_LUZ`), y el de quien tiene la luz va en su placa por encima: ninguno se borra antes de que la rueda se quede. Cuando la rueda se queda, quien ganó se sube a su baranda desde donde ya estaba alzado, y en dos décimas se apagan todos los nombres menos el suyo, que crece. Con varios premios crecen todos lo mismo y solo lo que entra: ninguno pisa a otro ni le tapa los ojos o la boca a nadie (`nombresEncendidos`). Antes la parada falsa y la de verdad se veían casi iguales, y al final seguían todos los nombres encendidos.
- **La cámara.** La rueda va siempre al medio, y la entrada también muestra a toda la gente. En el último tramo se acerca a 1,2 y mira un poco más arriba, para que se vea la gente. Con el tinkazo se abre, y en el golpe cae hacia la cara de quien ganó, con quienes tiene al lado a la vista. Con mucha gente se acerca más (`zoomALaCara`), así quien ganó ocupa un tercio del alto en una pantalla ancha y un cuarto en un celular.
- **La rueda.** De madera pintada, con vetas en el disco debajo de los nombres. La flecha cuelga de un farol de lata. Con varios premios, los faroles de más van chicos y sobre el aro, para no taparle la cara a quien está al lado (`FAROL_DE_MAS`, con su prueba). La llama del centro no da vueltas: se hamaca apenas y nunca queda cabeza abajo. El horizonte va siempre derecho.
- **Su largada** (`src/games/largadas/ruleta.ts`): la feria encendida y la rueda dando vueltas siempre igual de despacio, con los nombres de todos o las caras de todos. Nunca frena. Se arma de a partes, como en el juego, y si no se pudo armar queda la imagen.
- **La cara en el gajo.** Donde el nombre no entra (un celular parado, o la letra suelta en una pantalla grande), el gajo lleva la cara de la persona. Donde dos se leerían igual («María G.»), la cara va después del nombre. Es la regla del 2D (`pideCara`): el 2D le dice al 3D de quién es la cara y el 3D la pinta. La cara no cuenta como nombre leído en `audit-identidad`, tampoco en el 2D.
- **Si el 3D no alcanza.** Baja la calidad en el mismo show, como en los demás juegos: menos detalle en los muñecos (de a uno por cuadro, y nunca con la rueda ya trabada), menos posturas por segundo y sin las manchas de luz. Si el navegador pierde WebGL y no vuelve sigue el mundo sin WebGL ([motores.md](../motores.md)), con los mismos textos. Si el aparato no tiene WebGL desde el arranque, la tarjeta dice la regla de ese mundo, donde no hay rueda (`reglaSinRueda`).

## Varios premios en un solo show (diciembre de 2026)

**Cuándo.** Cuando todos los premios van en un solo show: la campaña de empresa (el enlace de su QR lleva `c: 1` y el celular de quien mira hace lo mismo que la sala), el ensayo, Ver de nuevo y la escena fija con `?nw=N`. En el sorteo normal la sala ve los premios de a uno, con Siguiente premio.

**Una luz por premio, en una sola vuelta.** La rueda gira una vez, cuadro por cuadro igual que con un premio, con una flecha y su luz por cada uno (`flechasDeLaRuleta` en [`ruleta-giros.ts`](../../src/games/pixi/ruleta-giros.ts)):

| Premios | Flechas | Los tinkazos, del último lugar al primero | Lo que suma |
|---|---|---|---|
| 1, ganan todos, o el stand | 1 | El de siempre | 0 |
| 2 o 3 | Una por premio | Uno cada 0,8 s reales | 0,8 o 1,6 s |
| De 4 a 10 | Una por premio | Una ola de 1,6 s | 1,6 s |
| Más de 10, o más de la mitad de la gente | 3 | Los demás todos juntos, y después el 3.º, el 2.º y el 1.º | 1,6 s |

Cada tinkazo prende un pedazo de ciudad, y el del primer lugar la completa. El golpe, el cartel y la fanfarria salen una sola vez, medio segundo después del último. Hasta diciembre de 2026 la rueda giraba una vez por premio y sumaba 13,8 s con dos y 25,4 con tres.

**Las flechas no delatan.** Empiezan todas juntas arriba y recién en el último tramo, a los 10 s, las de más corren por el borde hasta donde va a parar el gajo de su premio (`flechasDeLosPremios` en [`wheel-lugares.ts`](../../src/games/pixi/wheel-lugares.ts)): antes, lo que las separa diría algo. Quien tiene varios gajos recibe la suya en el que queda más lejos de las otras. El empate se rompe por la distancia a la de arriba, nunca por el número del gajo: rompiéndolo por el número, la separación entre dos flechas decía quién era cada una. Dos premios en el mismo gajo llevan una sola flecha. Con más de una, el relator no nombra a nadie en el último tramo. Si alguien ya ganó antes, ese giro no amaga.

**El relator.** Desde que la rueda se traba no cuenta más vueltas: dice que se queda y espera el tinkazo. Con dos o tres premios, en cada tinkazo dice "¡Premio 2: Beto!". Al final, con todos: "¡TINKAZO! ¡Ana, Beto y Nora prendieron las luces!".

**La medalla.** Un disco amarillo con borde de tinta, el número en tinta y dos cintas cortas, sobre el aro del gajo de cada premio con flecha. Entra con su tinkazo, con un rebote de 0,3 s. Se arman antes de que la sala mire, para no dibujar texto nuevo en el cuadro que mira. El número es el del comprobante (`numeroDelPremio`, `state.ts`): si antes ya salieron dos y ahora salen juntos los que faltaban, las medallas y el cartel dicen 3, 4 y 5. En la corona salen y quedan prendidos los gajos de todos los que ganan (`gajoEnLaCorona`), y quienes nombra el cartel sin haber tenido flecha reciben ahí su medalla.

**Cuánto dura.** Lo que promete el selector, con la cuenta de la sala (`segundosRuleta`, que usan el juego, el selector, el celular y el auditor exigente):

| Premios | Rápido | Normal | Épico |
|---|---|---|---|
| 1, o tantos como personas | 20 | 41 | 48 |
| 2 | 21 | 42 | 49 |
| 3 o más | 22 | 43 | 50 |

**Saltar.** Lleva a la corona con todos, con las medallas puestas sin sonido y la rueda donde para. En el celular no se salta.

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
