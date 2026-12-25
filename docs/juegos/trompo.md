# Trompo

El juego de patio. **Que tu trompo no deje de bailar.** Cada persona de la lista tira su trompo a un ruedo de tiza y se queda con la piola en la mano. Después empiezan los choques. A quien le sacan el suyo, o se le acaba la cuerda, lo pesca con la piola, se lo guarda contra el pecho y hace girar la piola arriba de su cabeza, como una cinta. Quedan dos en un mano a mano, y el último que baila sube girando a la palma de su dueño.

Lo que un chico ve sin leer: en el ruedo giran los trompos y, alrededor, las cintas de quienes ya guardaron el suyo. Siempre están todos. Gana el trompo que sigue girando.

**Identificador:** `trompo` · **Probalo:** [tinkazo.app/?demo=trompo](https://tinkazo.app/?demo=trompo) · **Agregado:** 28 de septiembre de 2026 · **Para cuántas personas en el selector:** de 2 a 14, ideal de 5 a 14 (`RANGOS` en `src/ui/recomendar.ts`; el código manda: este documento decía 200)

## Por qué un trompo

Porque lo jugó media Latinoamérica y nadie necesita que se lo expliquen. El *Diccionario de americanismos* lo registra en Bolivia como el juego de niños que se practica con peonzas: el juego y el juguete se llaman igual. Y es un juego de eliminación por naturaleza, que es lo que necesita un sorteo con mucha gente.

También es el primero que nació directamente en el motor nuevo, con la cámara pensada desde el principio: un choque se ve mejor de cerca, y un mano a mano se ve mejor pegado.

## La mecánica

**El tiro.** Cada trompo sale de la mano de su dueño, de a uno y en un orden sembrado, con la piola atrás, y cae al ruedo girando. El contador de arriba a la izquierda dice cuántos siguen («QUEDAN 12 DE 18», con una marca por persona debajo). Aparece cuando cayeron todos: antes, contando mientras caían, parecía que ya había salido gente.

**El baile.** La sala grita «¡QUE BAILEN!» y cada quien sigue al suyo con la mirada. Cada trompo deambula con su propio vaivén y se empuja con los vecinos. Cuando dos se rozan fuerte suena un toque. La tiza los contiene: nadie sale sin que lo saquen.

**Los choques.** Los que salen lo hacen en un orden sembrado. Cada golpe tiene un trompo que lo da, el más cercano que esté libre:
1. Lo acecha y se acomoda del lado de adentro del ruedo.
2. Se echa atrás para tomar impulso.
3. Embiste.

El golpe pasa cuando los dos se tocan de verdad, nunca antes ni a distancia. Hay tres maneras de salir:
- **Sacado**, la mitad: sale volando de la tiza.
- **De refilón**, tres de cada diez: el golpe entra torcido, el trompo no sale pero queda cabeceando.
- **Sin cuerda**, el resto: cabecea cada vez más fuerte.

Los dos últimos antes del mano a mano salen siempre sacados. A todos los trae la piola de su dueño, por arriba de la gente, en menos de 1,1 segundos de juego: ninguno queda tirado y nadie se va. El camino es una cuenta de dónde y con qué velocidad salió (`trompo-historia.ts`): la física no se entera. Pescarlo con la piola y recibirlo en la mano es de verdad. Pelear de a muchos, las cintas y el remolino del final son nuestros.

**Quién sale.** A quien le van a sacar el suyo le cae la luz 0,7 segundos antes, con su nombre en grande y un aro en su trompo. Cuando lo pesca se le prende encima un farolito, y queda ahí hasta el final, con su persona en penumbra ([Cómo sale cada persona](../juegos.md#cómo-sale-cada-persona)). En la pelea de a muchos llevan nombre grande dos o tres a la vez como mucho. Las últimas ocho salidas van parejas, casi medio segundo una de la otra (`horaDeSalir`, en `trompo-historia.ts`), y ahí a todas se les lee el suyo, también en un celular. A quien casi sacan le toca igual, y se queda sin farolito. Con más premios que lugar en el final, alguien con premio sale antes: en esa ronda todas las salidas se ven iguales. Se ve que el trompo ya volvió a su mano: una luz del contador vuela hasta su persona y le queda un farolito blanco. Pero nadie pierde el color ni pone cara de perder, y el relator no nombra a nadie. Con el cartel el farolito toma el color de quienes no ganaron, y a quienes ganaron se les va. Sin el 3D llevan farolito las mismas personas que se ven con él, hasta sesenta. El mano a mano final no lleva nada de esto: se ve igual para los dos.

**La física.** El contacto es el de dos masas con rebote: el que embiste pesa más, así que el otro sale disparado y él sigue un poco, frenado. El giro desvía el golpe de costado, como pasa con dos trompos de verdad. Los roces que no están en el guion también rebotan y se desvían, y los fuertes sacan chispas. Nadie atraviesa a nadie: tres pasadas de separación por paso de física, cinco con más de cuarenta personas.

**El mano a mano.** Quedan dos y se miden: dan vueltas uno alrededor del otro. Antes de cada choque se echan atrás y embisten a la vez, y chocan tres veces. Después del último choque cabecean los dos igual, y recién a los 0,45 segundos se sabe: uno vuelve a la mano de su dueño y el otro se endereza y baila **sedita**, tan parejo que las rayas se le hacen anillos. Hasta ahí, el relator, la cámara, los rótulos, el contador y los gestos de sus dueños son los mismos para los dos.

**La duda del mano a mano.** En cada choque menos el último, cabecea uno de los dos, al azar y sembrado: se inclina fuerte un instante, la sala oye "¡Cabecea el de X!" y después "¡Y sigue bailando!". Así que el que más cabecea no siempre es el que pierde, y nadie sabe quién va a caer hasta el último choque. En la tapada la línea no nombra a nadie y la cámara no va a ninguno de los dos: si fuera solo a la rival, el que mira la cámara sería el que pierde. Y los dos se cansan igual: a medida que pasa el mano a mano los dos cabecean un poco más, no solo la rival.

**Lo que hace que un golpe se sienta.** Lo que se aprendió del animé y de los juegos de pelea:
- **La parada.** El juego se congela entre 55 y 110 milésimas en los golpes grandes. En la gresca del principio no hay parada, porque sería tartamudear: solo cuando quedan doce o menos y con medio segundo entre una y otra.
- **El destello.** Los dos trompos se prenden en blanco un instante, y en el mano a mano toda la pantalla también, uno por segundo como mucho.
- **La estrella de cómic** en el punto de contacto, **la onda** que corre por el piso en perspectiva y **las chispas**, que salen sobre todo de costado, como del roce de dos giros, y caen.
- **El aplastón.** El trompo se aplasta y rebota como goma.
- **La estela** de imágenes del que embiste o sale volando.
- **La inclinación** del que toma impulso y embiste.
- **El último choque del mano a mano:** cámara lenta al 30% durante 0,6 s, con líneas de velocidad en los bordes.

**El final.** Quien ganó salta al medio del ruedo, adelante de todos, y la piola le sube el trompo a las dos palmas juntas, arriba de su cabeza, donde se apoya sin dejar de girar. La cámara baja hasta su pecho, y de ahí nacen seis cintas que suben en remolino hasta el cielo. Después, el silencio, y con el cartel, dueño y trompo son de oro.

**Con varios premios** (dos o más) el juego termina con todos los que ganan bailando, en lo mismo que dura con uno. Llegan al final ellos y una persona más. En cada choque van todos al centro y se tocan con sus vecinos, como una flor que se cierra y se abre. Después cabecean todos, uno vuelve a la mano, y los demás suben: con dos o tres, de a uno, del último premio al primero. Hasta diez, en una ola que termina en el primero. Con más, o si gana más de la mitad, los demás juntos y después los tres primeros. Si ganan todas las personas que juegan, llegan al final solo ellas: cabecean, nadie se cae y suben todos. Si los premios no entran alrededor del ruedo (`losQueLlegan`: diez con más de sesenta en la lista), llegan bailando los primeros. Los otros guardan el suyo antes, sin que el relator los nombre, y se ponen de oro con el cartel. Con más de sesenta en la lista no todos están en las gradas: con el cartel, quienes faltan suben atrás de todos con su propia grada (`filasDeMas`), más chicos si son muchos, y hasta ciento cincuenta premios no falta nadie. Con más, a los que siguen los nombra el resultado. Cuando el primero salta al frente, los demás del final le hacen lugar a los costados (`leAbrenPaso`): él no le tapa la cara a nadie, y en un celular se arriman para entrar todos en la toma, hasta con diez premios. Cada quien lleva su nombre desde que su trompo está en la palma, hasta diez premios, si entra en la toma sin tapar una cara. El del primero es el cartel.

## Lo que el ruedo hace a propósito

**La ganadora nunca sale.** El orden de salida está sembrado con la ronda y ella va primera en esa lista; la rival que elige el director de emoción va segunda, así que es la que llega al mano a mano. La física de los choques es de verdad, pero no decide nada: solo muestra lo que el protocolo ya fijó.

Los arcos del director de emoción se ven así:

| Arco | Qué pasa |
|---|---|
| Susto | En el mano a mano uno de los dos cabecea fuerte, casi se cae ("¡cabecea el de fulano!") y se endereza. Cuál, sorteado: la mitad de las veces el que gana |
| Remontada | A mitad de los choques a uno le pegan y lo mandan contra la tiza: la roza y vuelve ("¡fulano casi se sale!"). Se sortea entre los que siguen bailando un buen rato: el que gana, la rival y los que salen más tarde |
| Duelo | El mano a mano dura cuatro choques en vez de tres |
| Tapada | Baila callado contra el borde, en un lugar que cambia de un sorteo a otro, y la cámara nunca lo busca |

## Cómo escala

El tamaño de cada trompo sale del lugar que hay en el ruedo, con topes.

| Participantes | Qué se ve |
|---|---|
| 2 | Sin baile ni amagues: el mano a mano arranca cuando los dos ya están en el ruedo, con más aire entre choques para que cada casi se lea |
| 14 | Todos llevan su nombre mientras bailan, y los choques se van dando de a uno |
| 18 | Un ruedo lleno que se va vaciando de a pocos |
| 200 | Trompos chicos, con muchos choques al principio; los nombres aparecen cuando quedan ocho. El juego los aguanta (`?demo=` y los auditores lo miran con 200), pero el selector solo lo ofrece de 2 a 14 personas |

## Los tiempos

En segundos de juego, con 18 participantes y sin estirar.

| Tramo | Qué pasa |
|---|---|
| 0,0 – 2,2 s | El tiro. "¡Tiren los trompos!" |
| 2,2 – 4,6 s | El baile. «¡QUE BAILEN!» |
| 4,6 – 12,3 s | Los choques |
| 12,3 – 16,9 s | El mano a mano: tres choques. A los 16,0 cabecean los dos, a los 16,45 se sabe y a los 16,6 el trompo sube a la palma |
| 16,9 s | El cartel, con quien ganó y su trompo, los dos de oro. La caja de abajo lo cuenta con el trompo ("¡X sigue bailando!", "¡Baila en la palma de X!"): hasta el 21 de octubre de 2026 decía "¡GANA X!" debajo del "GANA" del cartel |

A eso se suman las paradas de los golpes y la cámara lenta del último choque, un segundo en total. El juego las declara en `setGameLength`, así que el show sigue durando lo que eligió el organizador.

Más de 2,2 veces no se estira (`src/estiramiento.ts`), y entre pocas personas hay pocos choques: entre dos o tres no llega a Normal, y a Épico recién con unas dieciséis. El juego no cambia, y el selector dice lo que va a durar de verdad (`trompo-duracion.ts`).

## El lugar

Desde el 22 de diciembre de 2026 se juega en la cancha de tierra de un barrio de La Paz y El Alto (`src/games/tres/trompo-3d*.ts`):

- **Atrás:** el Illimani con sus tres picos (el Sur es el más alto), la ladera llena de casas de ladrillo visto y calamina, un cholet, el muro pintado con rayas de aguayo, el arco, los postes con sus cables, dos volantines y el teleférico que cruza despacio.
- **La luz** acompaña al juego (`trompo-3d-hora.ts`): en el tema oscuro va de la hora de oro a la primera hora azul, y en el claro, de la tarde a la hora de oro. Es el mismo lugar, y el sol viene del mismo lado. Las ventanas quedan como empiezan.
- **Los trompos:** de madera torneada, con la punta de metal y los surcos de la piola a la vista. Van pintados con el color de cada persona, rayas de aguayo (cuatro pintas) y un remolino en la tapa, que al girar da vueltas de verdad. La púa levanta polvo, y el que se cae queda apoyado en la púa y el hombro.
- **La gente:** hasta 14, el tope del selector, están todos los de la lista y nadie más, con el muñeco que tienen en la lista. La ropa, la piola, el trompo y el rótulo de cada quien son del mismo color. Todos se ven desde el primer cuadro y hasta el final, con la cara a la vista: con más de 14 se paran más chicos en unas gradas de barro (`trompo-3d-gradas.ts`), y una prueba cuenta, con 2, 5, 12, 18, 24, 40 y 60 personas y en cuatro pantallas, que nadie quede tapado ni cortado. Con más de 60 se paran los primeros de la lista, llegue quien llegue al final, y los trompos de quienes no entran vuelven al filo del muro del fondo. Quien llega al final sin estar ahí entra de un salto, por encima de las gradas, recién cuando empieza el mano a mano: antes, nada dice quién es. Y quien gana sin llegar bailando, recién con el cartel. El botón de los trompos es de madera, porque el dorado es solo de quien gana.
- **Las piolas:** una sola cinta por persona, con la curva hecha en la placa de video: tendida, girando o en remolino. Todas son un solo dibujo (`trompo-3d-piola.ts`).
- **Quién sabe qué:** `trompo-3d-gente.ts` no sabe quién gana. El final vive en `trompo-3d-golpe.ts`, y el juego le dice quién es recién cuando ya se vio.
- **La fiesta** de quien ganó sigue en la misma cancha, en el medio del ruedo, con las cintas girando.

Todo sale de cuentas: no baja ninguna imagen ni ningún modelo. En un equipo justo va lo mismo con menos casas y sin texturas en el piso.

## La cámara

Sobre el ruedo al tirar. En los golpes grandes **llega antes que el golpe**: encuadra a los dos mientras el que pega toma impulso, y el golpe cae en el cuadro. Llegar después era mostrar un trompo que ya se iba. Después sigue al que sacan hasta la tiza. En el mano a mano queda pegada, se cierra un poco antes de cada choque, se mete más en la cámara lenta y se acerca al que cabecea. En un celular, el zoom se achica hasta que los dos trompos entren enteros.

En 3D mira de abajo, a la altura de quien está parado al lado del ruedo (`trompo-3d-mira.ts`). La imagen va corrida para abajo sin inclinar nada: el horizonte queda derecho y en el mismo lugar de la pantalla con cualquier acercamiento, y siempre se ve el cielo. En los golpes no se acerca más de 1,3 veces (1,15 en una pantalla parada), así entran el golpe y la ronda de gente, y encuadra a todos los que siguen bailando enteros. Para el final baja hasta el pecho de quien ganó.

## El sonido

- **El tiro:** una nota por trompo que cae, con tope.
- **Los roces:** un toque corto cuando dos se rozan, como mucho uno cada tercio de segundo.
- **Los golpes:** en capas, el chasquido de la madera y el cuerpo. En los grandes se suma un retumbe. En la gresca, como mucho uno cada décima de segundo.
- **La piola:** un silbido corto cuando engancha a un trompo. Y cuando le llega a la mano a su dueño, una nota: cada una más alta que la de antes, así la ronda arma una melodía que sube.
- **El final:** cinco notas que bajan mientras cabecean todos, una nota finita cuando el que sigue se endereza, y silencio hasta el cartel.
- **El mano a mano:** un golpe grande en cada choque.
- **El cabeceo del susto:** una alarma corta.

## Cómo está hecho

Vive en [`src/games/pixi/trompo.ts`](../../src/games/pixi/trompo.ts) y usa el andamiaje del motor nuevo, [`src/games/pixi/stage.ts`](../../src/games/pixi/stage.ts). No tiene versión en el motor anterior: en un equipo sin WebGL el sorteo sale con la carrera de llamas, que cuenta el mismo ganador.

Las posiciones viven en el disco del ruedo, que mide uno, y el suelo se ve en perspectiva: el ruedo es una elipse. Por eso girar el celular no mueve ningún trompo. La física corre a paso fijo de 1/120 de segundo y el giro de cada trompo sale de la hora del juego, así que la misma ronda se ve igual en cualquier máquina.

## Cómo auditarlo

```bash
node scripts/audit-choques.mjs
node scripts/audit-rigor.mjs trompo
node scripts/audit-game.mjs trompo
node scripts/audit-emocion.mjs trompo
node scripts/audit-sound.mjs trompo
```

El auditor de choques es de este juego. Con `?auditar=choques` el trompo anota cada golpe, y el auditor lo comprueba en ocho semillas y con 2, 3, 60 y 200 personas:
- que cada golpe y cada choque del mano a mano pase con los dos tocándose, y ninguno forzado;
- que el golpeado salga hacia donde lo empujan y el que pega retroceda;
- que ningún par quede encimado más de un 12% del diámetro;
- que el sacado termine afuera de la tiza;
- que haya paradas y cámara lenta donde van, sin amontonarse;
- que la ganadora nunca salga, que la rival salga última y que cada uno salga en su ventana;
- que la misma semilla anote los mismos golpes.

Con varios premios se corre aparte: `node scripts/audit-choques.mjs --gente 14 --premios 2,3,5,13`. Al final tienen que quedar bailando todos los que ganan y nadie más.

La primera vez que corrió encontró que los golpes de refilón nunca tocaban: apuntaban a un punto a 2,1 radios del otro. También encontró que las embestidas llegaban lentas y que en un ruedo lleno quedaban trompos encimados hasta la mitad del diámetro.
