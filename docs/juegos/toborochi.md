# El Toborochi

Estado: **en el selector** desde el 2 de noviembre de 2026 (`selector: true` en `kit/catalogo.ts`), después de pasar la batería y con la aprobación de quien mantiene el proyecto. También abre con `?demo=toborochi` y `?pose=toborochi`. Está escrito sobre el [kit de juegos](../juegos.md#cómo-nace-un-juego-el-kit): el plan es [`toborochi-plan.ts`](../../src/games/pixi/toborochi-plan.ts) (puro, con sus pruebas), el árbol [`toborochi-arbol.ts`](../../src/games/pixi/toborochi-arbol.ts) (puro) y la escena [`toborochi.ts`](../../src/games/pixi/toborochi.ts).

**El colibrí busca su flor.** Un toborochi en flor, en una mañana de mayo (tema claro) o al atardecer (tema oscuro). Cada persona de la lista está sentada en la suya, con los pies colgando, y el colibrí espera en una ramita seca. El surazo pasa por la copa en ráfagas y suelta las flores que la ronda descartó: cada quien baja colgado de su flor, como en paracaídas, y al aterrizar la flor le queda de sombrero. Cuando quedan dos, el colibrí va de una a la otra y toma de la que ya era la suya. El árbol se enciende por dentro, de la panza a la copa. El protocolo ya había decidido quién gana, y el juego solo lo cuenta.

El paracaídas y el sombrero de flor son del juego, no una costumbre.

## El momento que hace gritar a la sala

Quedan dos. El viento para en seco. Cuando el colibrí se suspende frente a la primera flor, calla la música, y media sala grita su nombre. Retrocede (vuela para atrás) y va a la otra: grita la otra mitad. Calla el zumbido y mete el pico. Baja la luz del atardecer, menos en el tronco, el colibrí y esa flor, y con cada latido la luz sube por el tronco. Llega a la copa: quien ganó se para en su flor, de oro, los frutos sueltan su algodón y todos tiran su sombrero al aire.

## Cómo sale cada persona

En tres tiempos, que se siguen sin leer y sin sonido. Hasta el 23 de diciembre de 2026 nada avisaba a quién le tocaba, en la caída se leía el nombre de otra persona y, ya abajo, su etiqueta era igual a la de quienes seguían.

| Tiempo | Segundos | Qué se ve |
|---|---|---|
| **A quién le toca** | 0,65 antes (`AVISA`) | Su flor se afloja y se inclina, y se agarra con los brazos arriba y la boca redonda. Su nombre aparece a su lado |
| **Qué le pasa** | lo que baja | La flor se suelta con un estallido de pétalos y se vuelve paracaídas. Todos la siguen con la mirada, y su nombre baja con ella |
| **Ya no juega** | hasta el final | Aterriza y la flor le queda de sombrero. Se le cae la cabeza, con los ojos cerrados y la boca para abajo, y después se queda quieta mirando la copa, sin levantar los brazos. Su nombre se apaga, y en la copa queda un aro vacío donde estaba |

- Desde que a alguien se le afloja la flor hasta que ya está lejos de la copa no se lee el nombre de quienes siguen arriba. Mientras baja vuelven (`seLeenLosDeArriba`): por ellos grita la sala.
- Si bajan varias, se leen siempre los tres primeros nombres y los demás donde entren. Con más de 24 personas en un celular parado, siempre uno solo (`seNombran`): cada quien mide pocos píxeles, y tres fichas juntas no eran de nadie.
- Quien se agarra más abajo o cuelga de un pétalo también se lee mientras dura el susto, y sigue con su ficha clara: no se fue.
- Las horas y las personas las dice el plan. La cuenta es pura y está en [`toborochi-salida.ts`](../../src/games/pixi/toborochi-salida.ts), con su prueba.

## La luz del árbol es el reloj

La panza del tronco se llena de luz con cada persona que aterriza (`luzDelArbol`), y la alfombra rosada crece a la par. Quien sale deja el lugar más lindo. En el silencio sube con cada latido del foco, y con el golpe llega a la copa. Con varios premios sube un tramo con cada uno.

## Para cuántas personas

Mínimo 2, ideal de 8 a 40, máximo 200. Con 3, flores enormes y una ráfaga de práctica; con 8 y con 18, el nombre y el primer apellido, o la inicial si no entra; con 30, seis ramas de cinco; con más de 64 no hay tandas de nombres.

| Personas | Ráfagas | Show hasta el golpe (sin estirar) |
|---|---|---|
| 2 | 1 (de práctica) | 12 a 15 s |
| 3 | 2 (una de práctica) | 16 a 19 s |
| 8 | 3 | 21 a 28 s |
| 18 | 3 | 26 a 33 s |
| 30 | 4 | 32 a 40 s |
| 60 | 5 | 44 a 51 s |
| 200 | 6 | 37 a 44 s |

Las ráfagas son 1 con 2, 2 hasta 7, 3 hasta 18, 4 hasta 42, 5 hasta 102 y 6 con más; el duelo suma una. Dejan dos: con 18 se llevan 8, 5 y 3. El reloj estira el show a la duración que se eligió (hasta 2,2 veces), así que «Normal» promete lo de siempre desde tres personas. Más no se estira ni se apura (`src/estiramiento.ts`): Rápido con mucha gente y Épico entre dos no llegan a lo de todos, y el selector dice lo que va a durar de verdad (`toborochi-duracion.ts`).

## Cómo es el show

| Fase | Segundos | Qué se ve |
|---|---|---|
| Florece | 2,5 | Se abre cada flor y ahí está su persona. El colibrí cruza la copa y se posa en su rama |
| Tandas | 1,5 por tanda de ocho (hasta 64) | Una brisa muestra nombres enteros, y a quien nombran, saluda |
| Ráfaga | 2,8 + 0,2 por flor que suelta (hasta 1,2) | Se nubla el sur; una ola de viento dobla la copa entera y, a su paso, suelta a las que la ronda descartó, que bajan colgadas de su flor |
| Calma | 1 | Los nombres de hasta ocho de las que quedan. En la primera, el colibrí da una vuelta frente a la copa, sin parar en nadie, y vuelve |
| Quedan dos | 1,2 | El viento para en seco. Las dos crecen lo mismo, una a cada lado |
| Colibrí | 3,9 a 5,4 | Dos o tres visitas, sembradas. Calla el zumbido y mete el pico |
| Toma | foco + cartel | La luz llega a la copa, los frutos se abren y los sombreros vuelan |

**El viento empuja al grupo, nunca a una.** El plan reparte una permutación sembrada de todos menos las finalistas y los premios de más; el lugar de cada flor también es sembrado; el frente cruza la copa de izquierda a derecha y cada flor se suelta cuando le llega. 

## Con varios premios

Arriba se quedan todos los que ganan, y nadie está marcado mientras corre el viento. El colibrí los visita del último lugar al primero, en el mismo juego:

| Premios | Cómo | Qué suma |
|---|---|---|
| Uno | Las dos últimas, con sus dos o tres visitas: los mismos números de siempre (lo cuida una huella de trescientas rondas) | |
| Dos o tres | Una visita cada quien, a 0,7 s del plan una de otra | Dura menos que con uno |
| De cuatro a diez | Una pasada, flor por flor, de 2,9 s como mucho, y el golpe del primero | Lo mismo que con uno, o menos |
| Más de diez, o más de la mitad de la gente | Los demás se encienden juntos cuando el colibrí levanta vuelo, y después tercero, segundo y primero | Dura menos que con uno |

Apenas toma de una flor, esa persona se para en ella y festeja de oro, la sala lee ¡GANA ANA!, y su nombre le queda puesto arriba. Ese nombre queda escrito más de medio segundo antes de la frase que sigue (`T_SE_LEE`): hasta el 22 de diciembre de 2026, con dos premios lo tapaba «¡Y el primer lugar!» a los tres décimos. Hasta diez premios, los nombres de todas las que quedan se leen desde «quedan» hasta el golpe: no se apagan cuando el colibrí levanta vuelo (`nombradasAlFinal`). Hasta seis, ninguna se queda sin el suyo (`nombresFijos`). Para que entren, las que quedan se acomodan en filas parejas: en una pantalla ancha, hasta cinco en una sola fila a lo ancho de la copa. En un celular parado, donde a lo ancho entran dos nombres, de tres a diez se acomodan en zigzag y cada nombre va pegado a su dueña, sin la carita al lado porque ella está justo debajo. El de quien el colibrí acaba de encontrar se lee siempre: si no entra arriba ni a los pies, va sobre sus propias piernas, nunca sobre otra persona (`fichasDelFinal`). Los demás, si no entran, se van un rato. Con más de seis, o si dos nombres largos no entran lado a lado, todos van con la inicial del apellido a la vez (`conInicialAlFinal`). Medido con nombres de unas doce letras en tres celulares: de tres a seis premios se leen más de nueve de cada diez, con ocho cuatro de cada cinco o más, y con diez cerca de la mitad en el más chico. En el stand, donde nadie gana nada ni hay puestos, la última visita dice ¡Y LA ÚLTIMA FLOR!. El golpe del primero es el último y el más grande. En un celular parado, con el golpe los nombres pasan al cartel y quienes ganaron usan ese lugar: crecen hasta la mitad más (`festejanEn`), y la escena baja hasta donde estaba el relator, que ya calló (`debajoDelCartel`). Hasta cinco, cada figura ocupa más del 12 % del ancho; con diez, el cartel ocupa media pantalla y quedan cerca del 8 %. Hasta el 22 de diciembre de 2026, desde el tercer premio, cada premiado caía en una calma: parecía que perdía y sumaba un segundo.

## El giro de cada arco

| Arco | Qué ve la sala |
|---|---|
| Remontada | En la última ráfaga, antes de que se suelte ninguna, una de las que siguen baja un tramo y se sienta más abajo |
| Susto | En la última ráfaga, antes de que se suelte ninguna, una de las que siguen cuelga de un pétalo y trepa |
| Duelo | Una ráfaga más |
| Tapada | El relator no nombra a las dos últimas ("¿Será esta flor?", "¿O será la otra?"). Cada una lleva igual su nombre puesto |

La nombrada se sortea entre **todas** las que siguen en ese instante, las finalistas y las que esa ráfaga se va a llevar: si es de las que caen, el giro pasa y después cae. En esos dos arcos la ola llega 0,65 s más tarde (`T_GIRO`), así cuando se la nombra no cayó ninguna. Además, en la primera ráfaga de los otros arcos, una flor sorteada igual puede colgar de un pétalo y después caer.

## Los delatores

- La ola dobla **la copa entera**, igual para todas; nunca una flor sola.
- Tiemblan fuerte de tres a cinco flores en cada ráfaga, sorteadas **entre todas** las que siguen (también las que van a caer).
- **A quién nombra el relator en una ráfaga no dice nada** (issue 782). Hasta el 22 de diciembre de 2026 se elegía entre las que aguantaban esa ráfaga: la del hilo de la primera llegaba a la final 1,3 veces lo que le toca y, con 8 personas, en más de la mitad de las remontadas se nombraba a una cuando ya quedaban solo las dos finalistas. Ahora, con 5 a 200 personas y 4.000 rondas por cantidad, la nombrada llega a la final y gana lo mismo que cualquiera de las que siguen, y siempre queda alguien más en el árbol. Lo cuida una prueba del plan, y `audit-delatores toborochi` lo mide en la página (`hilo-finalista`, `engancha-finalista`).
- Ninguna rama se vacía antes de la última ráfaga.
- El colibrí visita a las dos, alternando; la primera visitada gana la mitad de las veces (con 400 semillas, entre el 40 y el 60 %).
- Desde «quedan dos», si las dos finalistas están a menos de tres flores de distancia, se separan una a cada lado en medio segundo, las dos lo mismo (`apartadoEn`). Va a la izquierda la que ya estaba más a la izquierda en el árbol y, si están casi en la misma vertical, la que dice la ronda: el lado nunca sale de quién gana. Con pocas personas quedaban una encima de la otra y el colibrí visitaba sin que se viera a cuál (13 de diciembre de 2026). La cámara las encuadra donde quedan ya separadas, y el colibrí se suspende del lado de afuera de cada una. En un celular parado al costado no entra, y del otro lado está la otra persona: ahí se pone más chico a los pies de la flor que visita, debajo de quien está sentado en ella, en todas las visitas igual (`poseColibri`, `toborochi-colibri.ts`).
- La cámara encuadra **el árbol entero**, nunca a la visitada sola, y el desenfoque se apaga.
- La rama del colibrí está siempre en el mismo lugar, a la derecha del tronco. La gente mira al viento, a la copa o al colibrí, y nunca a alguien. Las dos últimas hacen lo mismo. El oro es solo de quien el colibrí ya encontró.
- Todos los muñecos van con el mismo detalle. Si a las últimas hay que armarlas de cerca, se arman todas las que quedan a la vez, cuando ya se ve cuáles son.
- El cielo se nubla de a poco y nunca sobre las flores.

## Cómo cada uno lee su nombre antes del ganador

1. Tandas de ocho con el nombre y el primer apellido (`S.batch`), hasta 64 personas.
2. En cada calma, hasta ocho de las que quedan (cinco en un celular), y hasta seis durante cada ráfaga (tres en un celular).
3. Cada flor que cae lleva su nombre desde que se afloja hasta el suelo (hasta diez por ráfaga).
4. En la ronda, al pie del árbol, cada quien conserva el suyo pegado, arriba de la cabeza o a los pies: primero quien acaba de aterrizar, hasta donde entran sin taparse.
5. En «quedan dos» y con el colibrí, los nombres de las dos, siempre.

La meta de `audit-identidad` es 8 de 8, 17 de 18 y 27 de 30.

## La ficha del niño

- **Ir adelante es:** seguir en el árbol. El contador baja de a una cada vez que una flor se desprende; cuando llega el colibrí, con dos en el árbol, se apaga (`marcadorApagado`) y ya no vuelve: con el golpe, el cartel dice quién gana.
- **Hacia dónde:** arriba. Hay que mirar el árbol: las que siguen están en la copa, y las que se van bajan a la ronda. La primera versión decía «abajo» y un describidor a ciegas contestó «arriba» las 27 veces que vio el árbol.
- **Lo que falta se ve con:** las flores que quedan en la copa y la alfombra que se llena.
- **El contador:** el del kit, arriba a la izquierda, «QUEDAN n DE N», con una fila de marcas debajo (una por persona: encendidas las que siguen).
- **Cada hecho, con su tipo y su pose:** «se va» (`salio`: baja colgado de su flor), «cuelga de un pétalo» o «se agarra más abajo» (`casi`), «visita» (`casi`: el colibrí suspendido frente a la flor) y «gana» (`gano`: se para en su flor, de oro).
- **Cómo sale quien sale:** baja riéndose, queda en la ronda con la flor de sombrero, se le cae la cabeza un momento y después mira quieto la copa. Sin X roja y con el tono suave de siempre.
- **El relator:** seis palabras o menos, un nombre y ningún número («¡Ana cuelga de un pétalo!»).
- **La palabra de la sala:** en cada visita del colibrí, **¿SERÁ ANA?** sale grande en la escena, entre la copa y la ronda, y no en la caja del relator ([juegos.md](../juegos.md#la-palabra-de-la-sala)). Es igual para las dos finalistas y no tapa a ninguna, ni el lugar donde se suspende el colibrí.
- **El golpe:** la coronación de la carrera. El cartel entra con el golpe (`cartelConGolpe`) y el relator no repite el nombre encima (`sinAnuncio`), tampoco con varios premios, que el cartel los escribe a todos juntos; los lectores de pantalla lo oyen igual. El silencio sin latidos espera la sesión de escucha.

## Cámara, sonido y letra

- **Cámara:** el árbol entero respirando un 1 % (en celular, la copa arriba y la alfombra abajo); en las ráfagas, un sacudón chico en el pico y una inclinación leve de toda la escena; desde «quedan dos», otra vez el árbol entero con la ronda. En el silencio se aleja lo justo para que el cartel no lo tape. Las dos últimas crecen para compensar: su flor mide unos 90 px en un celular parado, 117 en una pantalla de 1366 por 768 y 186 en un televisor, con 12 personas o con 200. Con la toma de antes, que se acercaba a las dos, con 200 medía 41, 59 y 93 como mucho. El nombre es una ficha de tamaño fijo y no cambia.
- **Sonido:** viento de ruido filtrado de 350 a 1.500 Hz (de 0,04 a 0,05, más fuerte en cada ráfaga), punteo de `note(16)` a `note(10)` en las que se sueltan, un toque suave (`note(4)`) al aterrizar, una nota larga que sube al final de cada ráfaga con la luz de la panza (5, 7, 8, 10 y 12), una escalera a los 0,7 s del golpe cuando se abren los frutos, zumbido de `note(12)` con trémolo que crece al acercarse y calla 0,4 s antes de posarse, «tsip» de `note(18)` en cada visita; la música se corta cuando el colibrí se suspende frente a la primera flor (con ella, la mezcla pierde menos en un parlante chico); golpe y fanfarria del kit. El viento no son osciladores: lo mide `audit-mezcla`, no `audit-sound`.
- **Letra:** la del kit (al menos el 2,6 % del alto en un proyector y 16 px en un celular). Los nombres van en chip o con contorno, nunca sobre el rosado.
- **Tema:** claro, mañana de mayo; oscuro, atardecer.

## En 3D

Desde el pedido 629 (diciembre de 2026) el 3D es lo de siempre: se ve en todo aparato con WebGL, sin pedir nada, con la calidad que cada uno aguanta ([motores.md](../motores.md)). Para probar, `?motor=2d` muestra su 2D. `?motor=clasico` es el motor anterior, que no tiene este juego: ahí sale la carrera de llamas.

El 2D sigue decidiendo todo (el plan, el viento, la caída, el colibrí, quién gana) y, con el 3D, el lienzo de PixiJS queda transparente encima y three.js dibuja debajo lo que el 2D ya puso, cuadro a cuadro: [`tres/toborochi-3d.ts`](../../src/games/tres/toborochi-3d.ts) (la escena) y [`tres/toborochi-3d-mapa.ts`](../../src/games/tres/toborochi-3d-mapa.ts) (la cuenta pura, que se prueba en Node). Si three.js no baja o el equipo no puede, sigue el 2D.

- **El mundo.** Un toborochi solo en un campo, con cerros bajos detrás y el cielo del tema (mañana en el claro, atardecer en el oscuro). Lo que se mueve es del 2D: dónde está cada flor, cuánto cuelga, dónde aterriza y por dónde vuela el colibrí.
- **El árbol se reconoce** (`toborochi-3d-copa.ts`, pura). El tronco es una botella: la panza en el tercio de abajo, por lo menos dos veces más alto que ancho, con vetas a lo largo, espinas chicas y el pie en raíces. De la boca salen las ramas, y arriba va una copa ancha de treinta racimos con cientos de flores de adorno. La copa sale del tamaño del árbol y no de la gente: con 2 personas y con 200 está igual de llena. De los racimos de abajo cuelgan nueve frutos cerrados.
- **La gente** (`toborochi-3d-gente.ts`) son los muñecos de [`gente/`](../../src/games/tres/gente/README.md): en su flor (`sentado`), en el aire (`cuelga`), en la ronda (`quieto`) y en la fiesta. La flor pasa de asiento a paracaídas y de paracaídas a sombrero sin dejar de ser la misma: al apoyarse en la cabeza se achica y se echa para atrás (`DE_SOMBRERO`), le enmarca el pelo o la gorra y no llega a la cara. Quien baja sale primero para adelante de la copa y después cae, y llega sobre su lugar antes de tocar el pasto: no atraviesa a nadie. Hasta seis personas en el final pasan a su muñeco de cerca, que se arma con el mundo y espera escondido: en «quedan dos» y en el silencio no se crea nada. Van sesenta y cuatro como mucho y los demás son su flor parada en el pasto, salvo en un equipo con placa de video de verdad (calidad alta), donde van todos. En uno justo cada cuerpo cambia de pose ocho veces por segundo. En uno mediano con más de sesenta y cuatro, por turnos, uno de cada tres por cuadro. Si el equipo baja de calidad en el medio del show, la gente baja con él en ese mismo cuadro: los de cerca llevan guardadas sus versiones livianas, y para los de media distancia hay una sala liviana que espera afuera del mundo.
- **La gente se moldea antes** (`toborochi-3d-moldes.ts`). Moldear a doce personas de cerca lleva casi un segundo, y hacerlo en el primer cuadro trababa el arranque. Con la lista ya sellada y mientras se espera la ronda, se hace de a una persona y con la página quieta (`preparar3D`). Si no hubo tiempo, el mundo lo termina en sus primeros cuadros, tres piezas en cada uno, mientras las flores se abren: ninguna llega a abrirse sin su persona. Se hace lo que se va a ver: con más de sesenta y cuatro personas, los que llevan muñeco. La lista también se viste de a poco (`prepararPersonas`), y mientras la sala mira a quien ganó se prepara a la gente del premio que sigue. En la carta de la vitrina es igual: la gente se hace antes de armar la escena, y al corregir un nombre se hace una sola persona.
- **En una ráfaga cada quien baja por su carril** (`toborochi-bajada.ts`). A quienes se cruzarían en el aire les toca uno distinto, a lo hondo, y al final cada quien vuelve a su lugar de la ronda. Nadie atraviesa a nadie. Rozarse, todavía pasa en alguna ráfaga muy cargada.
- **Lo que se arma se suelta.** Al cambiar el tamaño de la pantalla el mundo se arma otra vez. Todo lo de antes, con su gente, su colibrí y su fiesta, se va de la memoria (`toborochi-3d-armado.test.ts`). Quedan solo los moldes de los muñecos, hasta que se cierra el show: así dar vuelta el celular no los hace otra vez.
- **La ronda** (`rondaDe`, `toborochi-arbol.ts`): un lugar por persona alrededor del árbol, en filas de atrás para adelante, con el tronco a la vista. Cada ráfaga ocupa los lugares que siguen, y a cada quien le toca el más cercano a donde cae. Las filas van intercaladas y cada una baja medio alto de persona respecto de la de atrás. Si así no entran, todos se achican lo mismo.
- **Se ven todas.** Hasta 60 personas, cada una tiene su muñeco desde el primer cuadro y hasta el final, en cualquier equipo. En la ronda, de 3 a 40 personas, a nadie le tapan más de un cuarto de la cara, ni la mitad en la toma más lejana del final: si lo más grande que entran deja a uno detrás de otro, se busca más separación, otra cantidad de filas o un tamaño un poco menor (`caraMasTapada`). Lo mide `toborochi-3d.test.ts` con la cámara de verdad en seis pantallas. Y las marcas del contador se parten en filas al costado de la copa (`ladoDelContador`) para no pasar por delante de nadie: cinco, o las que hagan falta en una pantalla casi cuadrada, donde el costado es angosto. Si ahí tampoco entran, o si el rótulo le tapa la cara a alguien, la copa se angosta y baja lo justo (`conMarcador`), y las flores se achican cerca de un 20 % en el peor caso. Los nombres esquivan el rótulo y la columna de marcas por separado (`cajasDelContador`). Lo cuentan `toborochi-varios.test.ts` y `toborochi-3d-gente.test.ts` con 2, 5, 12, 18, 24, 40 y 60 personas, en compu, tele y celular. Con más gente, un equipo que no sea de calidad alta dibuja sesenta y cuatro muñecos y además los de las últimas, hasta otros sesenta y cuatro. Si hay más premios que eso, primero van las que el colibrí visita (`quedanEnOrden`).
- **La luz del tronco** es un dibujo que se corre a lo alto (`emissiveMap`): cuesta lo mismo prendido que apagado. Lo que se apaga en el silencio y lo que se enciende en el golpe son los colores de los materiales, sin luces nuevas.
- **El colibrí** (`toborochi-3d-ave.ts`) es el picaflor esmeralda: verde brillante, pico rojo con punta negra y cola azul acero. Posado en su rama nunca queda tapado por quien baja en paracaídas: se lo dibuja más cerca de quien mira, en el mismo lugar de la pantalla y del mismo tamaño (`porLaMirada`). Con el golpe retrocede y se queda ahí todo el festejo: si ese lugar es delante de la cara de otra persona, baja a los pies de la suya, o a los de la fila de abajo (`poseColibri`). Dos llamadas de dibujo.
- **La fiesta** (`toborochi-3d-fiesta.ts`, y `fiestaEn` para la hora): los frutos se abren, el algodón vuela y los sombreros suben y vuelven, girando de cara a la sala. No hay papelitos (`sinPapelitos`): lo que vuela es el algodón. Tampoco los dos aros del golpe (`sinOndas`), que cruzaban la cara de los demás. Quien quedó en el árbol y no fue a quien encontró el colibrí también se para en su flor y festeja, sin dorado. Con varios premios, el resplandor va detrás de todos y más suave, para no lavarle la cara a nadie. El juego le presta su mundo a la fiesta de quien ganó (`fiesta.ts`): sube al frente de la ronda, con el árbol encendido atrás y su flor de sombrero.
- **En un celular parado** la copa empieza debajo del contador (`conMarcador`). En las demás pantallas sube un poco sobre la barra, que en el medio está libre.
- **La alfombra.** Lo que el 2D pone en la franja de abajo, el 3D lo apoya en el piso a la profundidad en que la cámara en reposo lo ve en ese mismo lugar de la pantalla (`aMundo`). Crece con cada persona que baja, y más allá hay flores sueltas en el pasto.
- **La cámara** mira el mismo punto que el director del 2D, a la distancia que encuadra lo mismo. Suma solo altura y un giro chico, y de la hora del show: entra 10 grados más arriba y baja en 2,6 s, desde «quedan dos» gira 2,5 grados hacia un lado fijo, y con el golpe baja 4 grados (un contrapicado leve). La inclinación de la escena del 2D no se copia: el horizonte queda quieto.
- **Los nombres** siguen siendo de PixiJS y los reparte el kit: ninguno tapa una cara, el contador ni al colibrí. A quien está en la copa le van a los pies, y a quien baja, arriba. En la ronda, si hay una sola fila, a uno arriba y al otro a los pies, y si hay varias, a los pies solo a la de adelante (`nombresALosPies`). Si debajo de los pies no hay lugar, sube lo justo y tapa las piernas, nunca la cara. Todos estos van pegados a su dueña o no van: corridos, quedaban al lado de otra y no se sabía de quién eran. Los de las tandas se ven siempre, y los del final también, menos en un celular con tres premios o más, donde además no esquivan al colibrí. Uno que se ve siempre se queda en su lugar mientras sirva, así no salta cuando la copa se mece, y vuelve al suyo cuando lleva un rato libre: un tercio de segundo del juego (`ESPERA`), el mismo en una pantalla de 30 cuadros que en una de 60. Busca quedar más cerca de su dueña que de cualquier otra, y si a una no le toca un buen lugar, se reparten de nuevo empezando por ella. Con el colibrí volando el contador está apagado y su lugar queda para los nombres.
- **Lo que no delata.** La profundidad de cada flor sale de su lugar; desde «quedan dos» las que siguen se acercan al plano del árbol y la copa entera baja de tono, igual para las dos; el colibrí vuela igual hacia las dos (misma profundidad, mismos tiempos, salvo el lado); y el 3D recién sabe quién gana con el golpe (`e.ganador` llega en -1 antes).
- **Lo que mide la prueba** (`toborochi-3d.test.ts`): con 5, 18 y 30 personas, cuatro semillas y tres pantallas, en el 25, 50, 70, 88 y 100 % cada flor cae en la pantalla donde el 2D la puso (a menos de 0,6 px, con la cámara real de three.js); la alfombra también; la flor más grande en pantalla mide menos de un 6 % más que la más chica; la cámara no depende de quién gana; sin `Math.random`; y el archivo del 2D no trae three.js. `toborochi-varios.test.ts` mira los varios premios, la luz, la ronda y cómo crecen las del final. `scripts/medir-toborochi-3d.mjs` mira lo mismo en una corrida de verdad: las dos finalistas quedan enteras en cada cuadro entre «quedan dos» y el pico, a 1366 por 768 y a 390 por 844.

## Qué es y qué no es

- **La leyenda** no se cuenta durante el show. Va después del resultado, en la tarjeta plegada «¿De dónde viene este juego?», y nombra a Araverá con su fuente: [El Deber, 24 de mayo de 2025](https://eldeber.com.bo/santa-cruz/el-toborochi-en-flor-un-simbolo-que-pinta-de-rosa-santa-cruz_515706/) (la cuenta también [Cultura Genial](https://www.culturagenial.com/es/leyendas-de-bolivia/)). Cuenta la leyenda, no biología: no afirma ningún dato de la naturaleza como cierto. Se cuenta de muchas maneras (Tarija cuenta otra).
- Ni Araverá ni los espíritus se dibujan; el colibrí es un pájaro, no un dios.
- «Toborochi» en los dos idiomas, como Pasanaku; en pantalla «surazo» y, en inglés, «the south wind». Nunca eliminado, perdió, suerte ni Araverá en el show.
- Sin nombre científico.
- Nada con cara de casino y nada de apuestas.

## Para validar con quien mantiene el proyecto (lo cultural)

1. Que el colibrí visite el toborochi del juego: el picaflor esmeralda va a los parques de Santa Cruz cuando florece ([registro de aves](https://archive.org/details/biostor-145821)), y la leyenda dice que visita la flor. Las flores y los frutos abiertos se cruzan en junio ([estudio](https://zenodo.org/records/10650377)) y el algodón vuela por las calles ([UPSA](https://ojs.upsa.edu.bo/index.php/aportes/article/download/378/365/367)).
2. El surazo en mayo ([nota](https://eju.tv/?p=4971469)). El paracaídas, el sombrero de flor y la ronda son inventos del juego. De la alfombra de pétalos no hay fuente: se dibuja, no se afirma.
3. Que la tarjeta nombre a Araverá (decisión del 1 de noviembre), con la fuente.
4. Que las que caen «se van» (no «pierden»). El rótulo del contador fue «EN EL ÁRBOL» hasta la cuarta vuelta de la prueba del niño; ahora es «QUEDAN», igual en todos los de pie.

## Batería

- [x] `pnpm typecheck` y `pnpm test`
- [ ] `audit-game` 20/20
- [ ] `audit-nino` (tres capturas sin subtítulo contra `respuestas(t)`)
- [ ] `audit-rigor`, `audit-identidad`, `audit-emocion`, `audit-sound`, `audit-mezcla`, `audit-pantalla`, `audit-delatores`
- [ ] Capturas en escritorio y celular, dos temas, con la revisión visual
- [ ] `node scripts/nuevo-juego.mjs --encender toborochi`
