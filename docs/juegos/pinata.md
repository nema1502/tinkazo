# Piñata

La de las posadas y los cumpleaños. Una estrella de siete picos cuelga en el patio, con papel picado arriba. Cada nombre es un caramelo adentro. Con cada palo caen algunos, y los que caen quedan afuera. Al final la piñata se rompe, y el último caramelo, el que se quedó adentro hasta el final, baja despacio: ese gana.

**Identificador:** `pinata` · **Probalo:** [tinkazo.app/?demo=pinata](https://tinkazo.app/?demo=pinata) · **Agregado:** 28 de septiembre de 2026

## Por qué una piñata

Porque es la fiesta más reconocible de Latinoamérica y porque tiene suspenso de fábrica: todo el mundo sabe que algo va a caer y nadie sabe cuándo se rompe. Según el INAH de México, llegó en 1586 con los frailes agustinos de Acolman, en las misas de aguinaldo que después se volvieron las posadas. La de siete picos es la clásica.

Y el relato viene solo: "¡Dale, dale, dale! ¡No pierdas el tino!". Desde el 13 de diciembre de 2026 es la palabra de la sala: **¡DALE, DALE, DALE!** sale grande en la escena 0,6 s antes del primer palo, para que la sala la lea sola y ya la grite cuando pega, y otra vez al entrar al último tramo, con el palo que sigue al antepenúltimo golpe (`horasDeLaPalabra`, en `pinata-plan.ts`). No antes de cada palo: al final van a 0,75 s y la palabra taparía los caramelos que caen. No tapa la piñata, al chico, las listas ni el contador ([juegos.md](../juegos.md#la-palabra-de-la-sala)).

## La mecánica

**La piñata cuelga.** Sube colgada de su cuerda, sale de abajo, se pasa y rebota; después es un péndulo que se amortigua: cada palo le da un empujón y se hamaca. La cuerda cruje cada vez que pasa por abajo.

**Los palos.** Entre cinco y nueve, según cuánta gente haya, cada vez más seguidos. Los da un chico con los ojos vendados, como se juega: antes le dan tres vueltas, con el palo de largo fijo, y se arrima hasta donde el palo la alcanza. Cuando la rompe se queda con el palo en alto. Cada palo entra en arco con su estela, y donde pega sale una estrella y se desprenden papelitos; la piñata se aplasta y rebota, se sacude, se raja un poco más y caen caramelos: al principio muchos, al final de a uno. Los caramelos rebotan, ruedan y se apilan en un montón de arena ([`pinata-monton.ts`](../../src/games/pixi/pinata-monton.ts), con sus pruebas): el que se asienta rueda a la columna vecina más baja mientras la suya quede más alta que el talud, sube su columna medio caramelo (el montón tiene fondo) y llega rodando a su lugar en 0,18 s; se asienta cuando casi no se mueve o a 1,2 s de tocar el piso. Hasta el 21 de octubre de 2026 cada uno subía su columna un caramelo entero, y con doscientos quedaban torres de 31 caramelos en la pantalla grande y de 49 en el celular, con algunos que no se asentaban nunca; ahora el montón llega a 3 y a 5,5. Antes de eso quedaban todos en el piso, a una altura al azar, y eran tan chicos que se leían como puntitos. **Los nombres.** Todo caramelo que salió de la piñata y sigue en movimiento lleva su propio chip con el nombre (más grande: escala 1,15 en pantalla grande y la base en celular, sobre la letra legible de todos los chips), que lo sigue y se queda 1,25 s después de que se queda quieto. Si hay más de 8 en el aire, se nombran los 8 que cayeron más recientemente y un chip '+N' cuenta el resto. Los chips nunca se solapan entre sí ni con la lista de adentro, ni con el contador ni con el chico del palo, y quedan siempre dentro de la pantalla: el cálculo vive en `pinata-labels.ts` (puro, con tests). La lista de los caídos se esconde en la coronación. El narrador nombra a todos si un palo tira 2 o 3, y al primero más un conteo si tira más de 3. **Quiénes siguen.** Desde la cuarta vuelta de la prueba del niño (2 de noviembre de 2026) hay dos listas, cada una con su título: «ADENTRO» con los nombres de quienes siguen (a la izquierda, debajo del contador y de su fila de marcas, mientras entren) y «CAYERON» con los de quienes ya cayeron (a la derecha, apagada). Hasta el 13 de diciembre de 2026 decía «AFUERA», y el relator, «¡Afuera Jorge!»: en una sala donde todos se conocen sonaba a expulsado. Ahora cae su caramelo («¡Cayó el caramelo de Ana!»), que es lo que todo el mundo corre a agarrar en una piñata, y el casi pregunta en vez de prometer («¿Se queda Ana?», no «¡Se agarra Ana!»). En el celular no entran las dos y la de adentro ocupa el lugar de la de afuera mientras entre. Con un solo nombre adentro la lista se va, y se va con la rotura: era el ganador escrito antes del cartel. Cuando quedan dos la cámara se acerca a la piñata y al chico, que tiene que entrar junto a ella. El contador dice «QUEDAN 8 DE 18» y lleva debajo una marca por persona.

**La rotura.** El último golpe la rompe con un destello: la olla se parte en ocho pedazos que salen girando, y los siete picos salen volando con una lluvia de papel de china. La rival cae primero, rápido. El caramelo ganador cae último, despacio, con un brillo, y toca el piso un momento antes del cartel; con ese golpe aparece su nombre encima, como el de todos los que cayeron, y los nombres de los caídos se le corren para no taparlo. Hasta el 22 de octubre de 2026 era el único que caía sin nombre, y en la tapada con mucha gente su nombre no se leía antes del cartel (auditor de identificación con 50). Antes del golpe del piso no se nombra: la rotura sigue siendo el momento que decide. Y desde la rotura hasta el cartel no vuela ningún otro nombre: el chip del último que cayó (la rival, o el último eliminado) quedaba pegado al brillo del caramelo que gana y la sala lo leía como ganador (revisión visual, 22 de octubre de 2026). Los que caen en la rotura van a la lista de los caídos, sin el resaltado amarillo. La regla de qué chips vuelan está en `enVuelo` (`pinata-labels.ts`), con sus pruebas. El empujón de cada palo tiene tope: sin él, los últimos la hamacaban más arriba que su gancho.

## Lo que la piñata hace a propósito

**El caramelo ganador nunca cae antes.** El orden en que caen está sembrado con la ronda, y la ganadora va primera en esa lista. El palo no decide nada.

| Arco | Qué pasa |
|---|---|
| Susto | En los últimos palos se asoma por la rajadura ("¡casi se cae fulano!") uno de los dos caramelos que quedan hasta la rotura, y vuelve a entrar: la mitad de las veces el ganador, la otra mitad la rival |
| Remontada | Dos palos al aire antes de los últimos ("¡falló!") |
| Duelo | Quedan dos adentro hasta el golpe final, y cae la rival |
| Tapada | La lista de los que quedan adentro no se muestra, y nadie la nombra hasta que se rompe |

## Cómo escala

| Participantes | Palos | Qué se ve |
|---|---|---|
| 2 | 5 | Pocos caramelos grandes; casi todo es el suspenso de la rotura |
| 18 | 8 | Una lluvia de caramelos al principio y la lista de los últimos seis |
| 200 | 9 | Llueven caramelos chicos y se arma una alfombra en el piso |

Con doscientos, los caramelos que ya quedaron quietos se dibujan una sola vez en una capa fija. Redibujarlos en cada cuadro le costaba a un celular.

## Los tiempos

En segundos de juego, con 18 participantes y sin estirar.

| Tramo | Qué pasa |
|---|---|
| 0,0 – 3,0 s | La piñata sube colgada de su cuerda y rebota. El chico, vendado, da tres vueltas (de 0,75 a 2,15 s). "¡Arriba la piñata!", "¡18 caramelos adentro, uno por nombre!" |
| 3,5 – 14,9 s | Ocho palos, cada vez más seguidos |
| 15,5 s | Se rompe. "¡SE ROMPIÓ!" |
| 16,0 – 17,9 s | Cae el último caramelo, despacio |
| 17,9 s | El cartel, con el caramelo ganador brillando en el piso |

Al principio era más corta y el modo "épico" no llegaba a durar lo elegido: estirado al máximo, que es ×2,2, se quedaba en 32 de 42 segundos. Ahora tiene más palos y más aire entre ellos.

## La cámara

La piñata de cerca en los palos, más cerca cuando se raja y cuando se asoma el caramelo del susto, y cuando se rompe sigue al último caramelo hasta el piso. Con dos adentro encuadra la piñata y al chico juntos, con el zoom que haga falta; con tres premios, la escena baja un poco para que el cartel de la corona no tape la cabeza del chico.

## El sonido

- **Al colgarla:** tres notas que suben. Las tres vueltas del chico, una nota por vuelta, cada una más arriba.
- **Los caramelos adentro:** un traqueteo cuando se anuncia cuántos hay.
- **La cuerda:** un crujido cada vez que la piñata pasa por abajo, cambiando de nota para no repetir el mismo golpe.
- **Cada palo:** un golpe seco, un poco más fuerte cada vez (los dos últimos con un golpe grave), y el repiqueteo de los caramelos que caen.
- **El palo al aire:** una nota suave.
- **La rotura:** un golpe en capas (el golpe, la lluvia de caramelos y el papel) y, mientras baja el último caramelo, un arpegio que sube nota por nota. El golpe del piso suena cuando lo toca.

## Qué cambió en la revisión del 20 de octubre

- **Sin palos vacíos.** El calendario de los palos vive en `pinata-plan.ts`. Cada palo que suelta tiene a alguien para soltar. Con pocos caramelos hay un fallo antes de cada palo que suelta, y con dos personas el palo falla dos veces antes de la rotura. Lo prueba `pinata-plan.test.ts`.
- **La piñata esquiva.** En cada palo al aire, el que tiene la cuerda la sube de un tirón y la deja caer rebotando, como se juega. Con dos personas los dos palos al aire eran casi siete segundos de pantalla quieta; y peor: sin palos que soltaran caramelos, el acercamiento de la cámara se dividía por cero y la escena quedaba vacía, solo el fondo, hasta la rotura (auditor exigente con dos personas, 21 de octubre de 2026).
- **El co-ganador que sale no se nombra.** Dice "¡Sale con premio!" (clave `cPinPrize`, en los dos idiomas). El nombre sigue en la lista de caídos y en el cartel del final.
- **La lista de los caídos.** Cada nombre que cae queda escrito, en vez de la tira de cinco nombres apagados. En escritorio son dos columnas, con unos treinta y seis nombres a la vez: la más nueva arriba y resaltada 1,2 s. En celular, una columna a la derecha. Se oculta con el cartel del ganador. Cada fila lleva el color del caramelo o, si en la lista hay dos que se leerían igual («María G.»), todas llevan la cara ([Los nombres](../juegos.md#los-nombres)). La geometría está en `listaCaidos` (`pinata-labels.ts`) y se prueba en `pinata-lista.test.ts`.
- **Cada caramelo tiene su cara:** el avatar de su dueño encima del caramelo, así se distinguen unos de otros. Con doscientos, la cara es chica (12 px); la lista es la que se lee.
- **El copy no afirma tradiciones.** Lo que se dice de la piñata en Bolivia es que es de cumpleaños; la historia de la tarjeta cita su fuente (INAH, 1586).

Medido el 20 de octubre (commit `8a303fa`): el auditor de juego pasa 20/20; el de identificación ve antes del ganador al 100 % con 8 y con 18 personas, y al 98 % con 50 (49 de 50). El auditor de rigor con 200 personas pasa 1/1 (cierra, fluye y el cartel se lee).

**No verificado:** el confeti sobre el HUD en celular con la piñata (no capturado en el cartel); el auditor de física, que no acepta la piñata (el montón se mide con la misma caída del juego en `pinata-monton.test.ts`).

## Cómo está hecho

Vive en [`src/games/pixi/pinata.ts`](../../src/games/pixi/pinata.ts) y usa el andamiaje del motor nuevo, [`src/games/pixi/stage.ts`](../../src/games/pixi/stage.ts). No tiene versión en el motor anterior: en un equipo sin WebGL el sorteo sale con la carrera de llamas, que cuenta el mismo ganador.

## Cómo auditarlo

```bash
node scripts/audit-rigor.mjs pinata
node scripts/audit-game.mjs pinata
node scripts/audit-emocion.mjs pinata
node scripts/audit-sound.mjs pinata
```

> **Estado de verificación (nombres de caramelos):** cubierto por tests unitarios la lógica pura (`pinata-labels.test.ts`), tipos y build. Se verificó en un navegador a 390×844, 844×390 y 1024×768: la legibilidad de los nombres, el contador y la lista de adentro, el encuadre con dos adentro y la corona con tres premios. Los caramelos apilados en torres y los que no se asentaban se arreglaron el 21 de octubre de 2026 (el montón de arena, arriba). **Pendiente:** el costo por frame con 200 personas no se midió aquí.
