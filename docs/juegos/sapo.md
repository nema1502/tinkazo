# El sapo

El juego de las ferias y los patios de Perú, Bolivia y Colombia: un cajón de madera pintado, con una rana verde encima y agujeros en la tapa. Desde lejos se tiran argollas: unas pegan en la madera y se van, otras bailan en el borde de un agujero y salen, y la última de cada ganador cae en su agujero. Cada agujero lleva el nombre de alguien.

**Identificador:** `sapo` · **Probarlo:** `/?demo=sapo` (sorteo real), `/?pose=sapo` (escena fija, sin red), `/?pose=sapo&n=50`.

Lo propuso Guido Salazar ([@GuidoSV7](https://github.com/GuidoSV7)) el 1 de octubre de 2026. El 2 de octubre se rediseñó después de que la revisión visual lo mirara con capturas: se leía como una mesa de póker (un óvalo de paño verde y una moneda dorada), no había un solo nombre en la mesa y los primeros ocho segundos la pantalla casi no se movía.

## La regla: el juego no decide nada

El ganador sale del [protocolo](../protocolo.md) antes de que empiece el juego. El sapo recibe `(names, winners, beacon, done)` y solo lo cuenta:

1. **La clasificatoria** ([`qualifier.ts`](../../src/games/pixi/qualifier.ts)). En la mesa entran doce agujeros. Con más nombres aparecen todos en una grilla y se tachan en una a tres oleadas hasta que quedan doce finalistas, que siempre incluyen a los ganadores. Quiénes los acompañan se elige con el `rng` sembrado de la ronda. Con doce o menos no hay oleadas: los nombres vuelan directo a sus agujeros. Así la pantalla se mueve desde el primer cuadro.
2. **Los agujeros** ([`slots.ts`](../../src/games/pixi/slots.ts)). Los finalistas se reparten sobre los agujeros con el mismo `rng`. Es una permutación: dos ganadores nunca comparten agujero.
3. **Los tiros** ([`sapo-plan.ts`](../../src/games/pixi/sapo-plan.ts), de Guido). Para cada ganador, unos tiros que pegan en la madera, unos que bailan en el borde de un agujero libre, y uno que cae en el suyo. Ningún tiro que no sea el del ganador cae adentro de un agujero: está probado geométricamente. Con varios premios se tiran del último al primero, como en una premiación ("¡Va el premio 3!", medalla 3, "Premio 3 de 3" en el contador): el turno largo, con la remontada, los "casi" y el acercamiento, es el del primer premio. Hasta el 7 de octubre de 2026 el primero se decidía a los seis segundos y todo el suspenso era para el tercero. El cartel y el relator del final siguen en el orden de los premios.
4. Todo sale de la hora del juego. Sin `Math.random()`: la misma ronda dibuja los mismos cuadros.

## Lo que se ve

- **El cajón**, visto desde arriba y adelante: tapa de madera con vetas y una guarda de colores, y al frente los cajoncitos numerados del sapo de verdad. Abajo, el piso de un patio.
- **La rana verde**, sentada en el medio: respira, parpadea, le palpita la garganta y abre la boca cuando cae una argolla. Desde la etapa de noviembre de 2026 tiene cachetes, iris verde y manchas en el lomo, y la tapa del cajón es de madera rústica con una faja de aguayo.
- **La boca**: una vez por show, en cualquier arco, uno de los tiros a la madera entra a la boca de la rana. La rana la traga, croa, y la escupe contra el aro de un agujero que todavía no ganó nadie, a veces el del ganador. Ahí queda montada un momento y rueda afuera. No cae adentro de ningún agujero, y el relator no nombra a nadie: dice "¡La rana se la tragó y la escupió!". La boca se planea en `sapo-plan.ts` (un fallo convertido al final, con el mismo azar, así que el resto del guion no cambia) y se prueba en `sapo-boca.test.ts`.
- **Los nombres**: cada agujero lleva el suyo afuera, pegado al aro y anclado por el borde de adentro, para que un nombre largo nunca vuelva sobre su propio agujero. En un celular la mesa se achica lo justo para que el nombre más largo de los costados entre afuera, y el que igual no entra se achica él. El del ganador, al coronar, va debajo de su agujero en una pantalla ancha, y en un celular va centrado sobre el aro de su propio agujero: debajo tapaba los aros de los dos vecinos (revisión visual del 20 de octubre de 2026). Va el nombre y el primer apellido ([Los nombres](../juegos.md#los-nombres)); en un celular, todos con la inicial si el nombre típico de la mesa no entra, con la cara al lado en dos que se leerían igual, y el de arriba y el de abajo se apartan un renglón si pisan a sus vecinos. La cara es la del nombre entero, y el aro del agujero es del color de esa cara, salvo el amarillo, que es de la argolla y del ganador: esas caras llevan el aro crema.
- **La mano** que tira: en una pantalla ancha sobre la esquina del cajón, en un celular debajo, para que la mesa use todo el ancho. Es una mano de piel con dedos y muñeca que se curvan al tomar impulso, agarran la argolla, se abren de golpe al soltar y se relajan. Los casi aciertos ruedan por el borde del aro antes de salir. En 3D la cámara sigue cada tiro y llega a la argolla ganadora.
- **La argolla**: un disco amarillo con borde de tinta y agujero, grande, que contrasta con los dos tonos de madera y no se lee como moneda. La del último tiro lleva un aro amarillo nítido. Hasta el 4 de octubre de 2026 era un halo transparente que sobre la madera se leía como una mancha borrosa, justo en el tiro que todos miran.
- **El "casi"**: la argolla queda montada sobre el aro de cualquier agujero libre, también el del ganador, del lado que mira a la rana (afuera quedaría debajo del nombre), baila y sale. Un "¡Casi!" amarillo aparece entre la argolla y la rana, y el relator nombra a quien estaba ahí. Hasta el 4 de octubre de 2026 caía siempre en un vecino del agujero ganador, y con dos "casi" el ganador quedaba en el medio ocho segundos antes. Ahora dónde baila no dice nada de quién gana.
- **Los tiros a la madera**: el relator nombra a quien tenía el agujero más cerca ("¡Pasó cerca de Ana Vargas!"), salvo en la tapada, y el golpe en la madera cambia de nota y rebota. Eran doce segundos de "¡Afuera!" sin nombrar a nadie y cuatro golpes iguales. Desde el 13 de diciembre de 2026 ya no dice "¡Se le escapó a X!": contaba el tiro como una pérdida de esa persona.
- **El casi con nombre, una vez por premio**: el primer casi de cada premio nombra a quien tenía el agujero; el segundo dice lo que pasa sin nombrar a nadie ("¡Otra vez en el borde!"). Antes, en tres de cada cuatro shows salían dos casi con nombre por premio, y el amague tiene que pasar una sola vez.
- **El agujero ganador**: el aro se vuelve amarillo y grueso, estalla en rayos, y el nombre crece con un resaltado amarillo que sigue a la vista cuando aparece el cartel. Cuando cae el de un co-ganador, el relator dice el número de su premio ("¡Cayó el premio 2!") y no su nombre: el premio se ve en la medalla de su agujero, y el nombre se lee recién en el cartel. La música se corta 0,4 s antes de que caiga la argolla y "¡ADENTRO!" la vuelve a abrir con el remate; la caída suena en el registro de un proyector (el clonc de la argolla, cuerpo en dos notas y el trago de la rana). El cartel sigue llegando 2 s de juego después de la caída: se probó acortarlo a 1,3 y a 1,6, y el cartel caía encima del rasgueo del remate y el golpe del ganador sonaba más bajo que lo de antes.
- **El contador de la casa**, arriba a la izquierda: «QUEDAN 14 DE 18», los que siguen en juego durante la clasificatoria (baja cuando la oleada ya cayó, no antes) y después los de la mesa (baja con cada medalla), con una marca por persona debajo; con varios ganadores, el ganador de turno. Si un nombre le queda debajo (la cámara cerca, o mientras va al último agujero), el contador se aparta: el nombre importa más que la cuenta.

## Arcos y cámara

El arco sale de [`drama.ts`](../../src/games/drama.ts) y decide cuántos tiros de tensión tiene el último ganador.

| Arco | Antes del tiro que entra |
|---|---|
| Susto | 2 que pegan en la madera y 2 que bailan en un borde; el último pega en el labio de la rana y rebota adentro |
| Duelo | 2 que pegan en la madera y 2 que bailan en un borde |
| Remontada | 3 en la madera y 2 en un borde; la cámara sigue de cerca desde el principio |
| Tapada | 1 en la madera y 1 en un borde; nadie se nombra hasta que entra |

La cámara sigue a la argolla mientras está en la mesa y vuelve a la mesa entera cuando se va. Se acerca en el "casi" y en el último vuelo, y termina en el agujero del ganador, a un 62% del alto de la pantalla, y ahí se queda con el cartel arriba, aunque el agujero sea de la fila de arriba. Es el único juego sin el desenfoque de los acercamientos: el último vuelo es un acercamiento lento sobre la argolla, y con desenfoque la mesa entera se veía borrosa justo ahí.

En un celular (vertical) la mesa ocupa el ancho con los nombres de los costados pegados al borde, así que la cámara no se acerca más de lo que dejan entrar la mesa y todos sus nombres: desde que los nombres llegan a la mesa hasta la corona, el acercamiento, los golpes, el sacudón y el empuje de emoción llegan hasta ahí (`cam.proteger`), y en el último vuelo la cámara sigue a la argolla de arriba abajo. Hasta el 22 de octubre de 2026, en el último tiro quedaban a la vista 4 de 8 nombres, o 4 de 12 (evaluación de la subida 2, hallazgo 5); con 12 agujeros y nombres largos, además, dos se apagaban todo el juego. Ahora se ven todos, con 8, 18 y 50 personas, en 390 × 844 y 360 × 800. Con la corona los demás nombres se apagan y el golpe sobre el ganador sigue igual. En la pantalla ancha no cambió nada.

## La coronación

Con el foco (docs/motores.md, "El foco del ganador"), apenas corona la escena se oscurece, un cono de luz baja sobre el agujero ganador y la música ya viene cortada: no suena nada hasta el golpe. El golpe llega según el arco del director (0,5 s en la remontada, 0,55 en el duelo, 0,85 en la tapada y 0,95 en el susto): sale una onda blanca y otra del color de quien gana, giran los rayos, suena la fanfarria, el relator dice el nombre y, una décima después, sube el cartel. La luz queda encendida mientras se sostiene el cartel, que sigue siendo de tres segundos reales. La rana se ríe con la boca abierta desde el golpe y el golpe de cámara del zoom de emoción cae ahí (`S.mark("golpe")`), no en el silencio. Saltar el show va directo al golpe.

## Cuánta gente

El juego aguanta cualquier cantidad (`?demo=` y los auditores lo miran con 200): con más de doce juega la clasificatoria. El selector lo ofrece de 2 a 40 personas, ideal de 6 a 12 (`RANGOS` en `src/ui/recomendar.ts`). Solo con más de doce **ganadores** el sorteo pasa a la ruleta, y con más de 200 personas a la piñata (`playableGame` en `src/state.ts`). Sin WebGL o con `?motor=clasico` no hay versión del motor anterior y cuenta la carrera.

## En 3D

Desde el pedido 629 (diciembre de 2026) el 3D es lo de siempre: se ve en todo aparato con WebGL, sin pedir nada, con la calidad que cada uno aguanta ([motores.md](../motores.md)). Para probar, `?motor=2d` muestra su 2D. `?motor=clasico` es el motor anterior, que no tiene este juego: ahí sale la carrera de llamas. Con eso, el cajón, la rana, la mano y las argollas se dibujan en 3D debajo del mismo juego (`src/games/tres/sapo-3d.ts`, sobre el kit común de `src/games/tres/`); el 2D sigue decidiendo todo y le pasa al 3D, cuadro a cuadro, dónde está cada cosa. Las fichas de nombre, las medallas, el contador, el relator, el foco y el cartel siguen siendo de PixiJS, encima, y se anclan al aro que ve la cámara 3D. Lo que gana el 3D es la altura de verdad: la argolla vuela con su sombra sobre la tapa, se inclina y baila apoyada en el aro del vecino sin bajar nunca de la madera, y el último tiro baja por el agujero. Con `?motor=2d`, solo para los auditores, es el de antes. La prueba de igualdad de posiciones y la de que ninguna argolla ajena se mete bajo la tapa están en `src/games/tres/sapo-3d.test.ts`.

## Auditoría

```bash
node scripts/audit-rigor.mjs sapo --base http://localhost:4173
node scripts/audit-emocion.mjs sapo --base http://localhost:4173
node scripts/audit-sound.mjs sapo --base http://localhost:4173
```
