# Juegos de Tinkazo

Cómo se agrega un juego y qué tiene que cumplir para entrar.

## La regla que no se negocia

**El juego no decide nada.** Cuando un juego arranca, el ganador ya está elegido: lo fijó el [protocolo](protocolo.md) a partir del sello de la lista y la semilla del faro. El juego recibe el índice ganador y su único trabajo es contarlo de forma que valga la pena mirarlo.

Un juego que altere el resultado, aunque sea por un empate mal resuelto o un redondeo, rompe la única promesa del producto. Por eso el auditor comprueba, en cada corrida, que el nombre en la tarjeta de ganador sea exactamente el que el protocolo eligió.

Corolario práctico: la animación puede sembrarse con la semilla (`beacon.randomness`) para que hasta el recorrido sea reproducible, pero nunca puede usar `Math.random()` para nada que afecte quién gana.

## El contrato de un juego

Un juego es una función con esta forma, en `src/games/`:

```ts
function miJuego(
  names: string[],      // lista canónica, en orden
  winnerIdx: number,    // índice del ganador, ya decidido
  beacon: Beacon,       // ronda, semilla y firma: sirve para sembrar la animación
  done: () => void,     // se llama al terminar, pase lo que pase
): void
```

Obligaciones:

- **Llamar `done()` siempre**, incluso si el usuario salta la animación o si algo falla. Si no, el resultado nunca se revela y la pantalla queda colgada.
- **Devolver la pantalla**: si ocupás el modo pantalla completa, restaurá `display: none` y `document.body.style.overflow` al terminar.
- **Respetar `instantMode`** (`?instant=1`): saltar la animación y llamar `done()` enseguida. Las capturas y las pruebas dependen de eso.
- **Respetar el mudo**: usar `beep` y `fanfare` de `src/sound.ts`, que ya respetan el botón de sonido.
- **No tocar el estado del sorteo**: el juego lee, no escribe.

## Cómo nace un juego (el kit)

Desde el 26 de octubre de 2026 un juego nuevo se escribe sobre el **kit** (`src/games/pixi/kit/`). Un juego es un **plan puro** (de la lista y la ronda, qué pasa y cuándo), una **escena** y un **cuadro**; el kit pone lo que antes cada juego repetía a mano: el montaje y el cierre (`done()` siempre llega), la cámara con sus cinco arcos, los nombres legibles, el foco de quien gana, los subtítulos con cola, el sonido afinado, el español y el inglés, y los ganchos de los auditores. Un juego pasa de unas 1.300 líneas y veinte archivos tocados a mano a un puñado de archivos propios y ninguno ajeno.

```ts
export const miJuegoPixi = crearJuego<Datos, Escena>({
  id: "mijuego",                        // el valor de ?demo= y la clave de los auditores
  textos: TEXTOS,                       // lo que dice el relator, en es y en (opcional)
  plan: (ctx) => ({ duracion, arco, momentos, guion, datos }),  // puro: se prueba en Node
  arma: (k, plan, previa) => escena,    // dibuja; se repite al cambiar el tamaño
  cuadro: (k, plan, escena, t) => {},   // una función de t: saltar da lo mismo que mirar
});
```

La definición puede agregar `trasCorona(k, plan, escena, t)` para una separación
geométrica propia del juego. Se llama sólo desde el inicio de la corona, después
de actualizar el cartel al cuadro actual y antes del cierre. No vuelve a dibujar
la escena ni cambia relojes, duración o selección. Si falta, el orden anterior
se conserva. Lo usa la carrera de llamas en 2D (`carrera-zoom-final.ts`, issue
68): desde la corona despeja a la llama ganadora y su ficha debajo del cartel.
Mientras la ficha de la ganadora se ve lo hace sin el chip del nombre del
estadio (`despejarGanador` con `sinChip`): su nombre lo lleva ella, y con el chip
encima se leía dos veces; desde la corona la ficha no se calla por pisar a otra, y
si aun así un cuadro no la muestra, ese cuadro deja el chip del estadio. La llama
entra al despeje con todo su brinco del festejo, de lo más alto del salto hasta
donde pisa (el brinco del mundo por la escala de la capa): con la caja de cada
cuadro la escena subía y bajaba con cada brinco. Al nombre se le reserva su lugar
fijo, se vea o no la ficha en ese cuadro, para que la escena no se corra cuando
la ficha parpadea. El cierre en 3D sigue con la cámara propia de la
carrera. Totora y Rockets, que salieron del selector pero abren con `?demo=`,
se dibujan con `pixi-race.ts` y no tienen este despeje: en el celular el cartel
todavía puede tapar a quien gana. El gancho no instala una corrección global ni
modifica el director.

En el celular apaisado, el cierre se acerca a quien gana: el sapo encuadra el
aro elegido (`sapo-zoom-final.ts`) y la ruleta el gajo elegido con la flecha
(`wheel-zoom-final.ts`). El nombre completo lo cuida el estadio
(`despejarGanador`) y con varios premios es solo el del primero. El sapo se
acerca también en 3D, que es como se ve por defecto en los equipos que lo
aguantan: ahí la cámara suelta su tope y el despeje se mide sobre el aro que
dibuja el 3D. La ruleta también: en 3D el encuadre y el despeje se miden sobre el
gajo y la flecha que va a dibujar el 3D (`cajaDelGanador`, `tres/wheel-3d.ts`).

La lista y la ronda llegan con cada sorteo, y los momentos dependen de las dos: por eso salen del **plan**, no de la definición. El plan recibe la ronda (`ctx.ronda`), el azar sembrado (`ctx.rng`), los textos (`ctx.txt`) y la historia del director de emoción (`ctx.historia`, que gasta `rng` cuando se la pide). **El kit nunca llama a `rng`**: si el plan lo gasta en otro orden, la misma ronda cuenta otra historia.

### Los cinco pasos

1. **Diseño.** Una página, `docs/juegos/<id>.md` (el generador la deja con la plantilla): el momento que hace gritar a la sala, el rango real de personas, el giro de cada arco, cómo cada uno lee su nombre antes del ganador, nada con cara de casino y lo cultural validado con quien mantiene el proyecto. Pasa con su sí.
2. **Kit.** `node scripts/nuevo-juego.mjs <id> [--nombre "El Guajojó"]` crea el juego, y primero se escribe el plan con sus pruebas, después la escena, las tomas y el guion en es y en. Pasa con `pnpm typecheck` y `pnpm test`.
3. **Batería.** `audit-game` 20/20, `rigor`, `identidad` (con 8, todos; con 18, nueve de cada diez), `emocion`, `sound`, `mezcla`, `pantalla`, `delatores` y la de física si hay choques. Pasa con todo APROBADO y los JSON guardados.
4. **Revisión visual.** Capturas en escritorio y celular, en los dos temas; cada hallazgo se verifica antes de arreglarlo. Pasa sin nada grave.
5. **Selector.** `node scripts/nuevo-juego.mjs --encender <id>` pide la captura de la página de juegos (`capturas-juegos.mjs <id> --en 6.5`). Un juego que espera la mirada de quien mantiene el proyecto puede dejar listo lo que cambia al prenderlo (su botón, sus fichas, los textos que cuentan los juegos) en `scripts/encendidos/<id>.json`: el encendedor lo aplica en el mismo paso, y si el sitio cambió y algo no encaja, lo dice y no escribe nada.
   También pide las dos imágenes del selector (`public/juegos/selector/<id>.webp` y `-light.webp`, 320x180), las dos de la portada
   (`public/juegos/portada/<id>.webp` y `-light.webp`, 640x360) y las dos chicas de la portada
   (`public/juegos/portada/<id>-360.webp` y `public/juegos/portada/<id>-360-light.webp`, 360x203).
   Todas las fotos de los juegos que se ven en el sitio (estas, las de `src/sitio/mundos/` y las tarjetas para compartir) salen
   con una sola orden, `pnpm build && pnpm fotos [juego,juego]`, de noche y de día. El momento de cada juego, con cuánta gente y
   qué parte se guarda en las chicas, está en `scripts/lib/fotos-del-sitio.mjs`: el del juego nuevo se elige mirando varios con
   `pnpm fotos <id> --tantear 4,8,12` y se anota ahí.
   Además pide la historia sin borrador y con fuente primaria verificada, el rango y la batería guardada en JSON. Después se suman
   su botón con las dos imágenes en `index.html`, su tarjeta de El show en la portada, la ficha de `juegos.html` y la fila de la
   tabla de abajo. Con `pnpm check:paginas`, `pnpm check:lore` y la aprobación de quien mantiene el proyecto.

### El generador

```bash
node scripts/nuevo-juego.mjs prueba            # crea el juego "prueba" (apagado en el selector)
node scripts/nuevo-juego.mjs prueba --dry-run  # lo que haría, sin escribir nada
node scripts/nuevo-juego.mjs --encender prueba # recién con todo lo del paso 5
```

El id son de tres a doce letras minúsculas. Crea `src/games/pixi/<id>.ts` (la escena), `<id>-plan.ts` y `<id>-plan.test.ts` (el plan puro y sus pruebas: misma ronda, mismo plan; los ganadores intactos; momentos en orden; guion sin huecos de cuatro segundos; textos en los dos idiomas), `<id>-textos.ts` y `docs/juegos/<id>.md`, y escribe entre marcas (`kit:catalogo`, `kit:i18n-es`, `kit:i18n-en`) la entrada de `kit/catalogo.ts` y las claves del sitio. Dos corridas con el mismo id no duplican nada: la segunda se rechaza.

El juego nace **apagado**: `?demo=<id>` y `?pose=<id>` lo abren, su botón existe en el selector pero oculto, y pasa `audit-game` 20/20 sin tocar nada a mano (la corrida de prueba, con `prueba`, dio 20/20 el 26 de octubre de 2026). Su historia nace en borrador y no sale en ningún sorteo hasta que se escriba con su fuente.

### Qué trae el kit

| Módulo | Qué pone |
|---|---|
| `director.ts` | Los cinco arcos: **presentación** (plano entero que respira un 1 %, nunca cuatro segundos quieto), **tensión** (`tension`, un 12 % hacia lo que decide, nunca sobre quien gana solo), **silencio** (la música se corta 0,4 s antes y, coronado, el foco y sus latidos), **golpe** (`golpe`, un 20 % sostenido 0,5 s, con sacudón y fanfarria, a la hora del foco) y **foco** (la luz sobre quien gana, y la cámara lo protege debajo del cartel). `SABOR[arco]` da el ritmo de cada arco de la historia (remontada, susto, duelo, tapada). Anota `data-momento` y `data-golpe` para los auditores. |
| `guion.ts` | Subtítulos con cola: nunca dos a menos de 0,3 s; ninguno pisa a otro más importante antes de 1,2 s; lo que espera más de 1,5 s se tira; quien gana pisa todo; al saltar, lo pendiente se tira. Una línea también puede ser una acción (un sonido, un sacudón). |
| `nombres.ts` | La regla de letra: el nombre mide **al menos el 2,6 % del alto** en un proyector (28,5 px en 1080p) y **16 px** en un celular; el apoyo, 14; el cartel, el 4,5 %. Con más gente se acorta el texto, nunca la letra (`nombreLegible`: del nombre y el apellido a la inicial, en dos líneas si hace falta, nunca "…"; la regla entera, en [Los nombres](#los-nombres)), y `compensarZoom` evita que la cámara los baje del mínimo. |
| `figuras.ts` | La cara de siempre o un emblema por persona, sin azar y sin repetir hasta 32 (hasta 256 con el color). Si la hoja no carga, la cara. |
| `sonido.ts` | La paleta sobre los osciladores de siempre: grados de 0 a 20, volumen por categoría (fondo 0,02–0,03, evento 0,04–0,06, clímax 0,08–0,12), `una(clave)` contra redisparos, `tic`, `latido`, `escalera` y `fanfarria`. Son las reglas de `audit-sound`, en la firma. |
| `crear.ts` | `crearJuego`: monta (con `?instant=1`, cierra sin dibujar), pide el plan, declara la duración con lo que se sostiene el foco, lleva el guion y la cámara, corona con foco, **saltar va directo al golpe** y vuelve a armar la escena si cambia el tamaño. |
| `catalogo.ts` | Lo que el sitio sabe de cada juego: id, rango, si está en el selector, captura, historia, leyenda. El botón, la tarjeta de "cómo se juega", las recomendaciones y la historia se arman desde acá, con las claves de texto por convención: `game<Id>`, `jg<Id>N`, `gc<Id>` y `gc<Id>Many`. |

Los parámetros de la URL funcionan solos: `?instant` lo resuelve el estadio, y `?pose`, `?n`, `?nw`, `?nombres`, `?semilla` y `?ganador` llegan por `playPixi`. Con el kit entran gratis a `audit-emocion` (`data-golpe`, `data-zoomPico`), a `audit-identidad` (los nombres son `Text`) y a `audit-rigor` (el cartel anotado).

### Los nombres

Desde el 16 de diciembre de 2026 (issue 532): **en el juego, el primer nombre y el primer apellido. Cuando gana, completo.** Lo que alguien escribió se sella tal cual, y acortar es solo para dibujar. Una sola función acorta en todo el sitio: `formasDeNombres` (`src/games/formas-de-nombre.ts`), pura y sin dependencias. Mira la lista entera una vez, antes del show, y da cuatro formas:

| Forma | Ejemplo | Dónde va |
|---|---|---|
| Entero | María Fernanda Gutiérrez Villarroel | El cartel de quien gana y el de varios, el relator al ganar, y todo lo que no es el juego |
| Nombre y dos apellidos | María Gutiérrez Villarroel | Donde sobra lugar, y para separar a dos que se leen igual |
| **Nombre y primer apellido** | María Gutiérrez | Los juegos, el relator y las cintas de la espera |
| Nombre e inicial | María G. | Los juegos, cuando la de arriba no entra a la letra mínima |

Si ni la inicial entra, va el emblema y se nombra a menos gente a la vez. Una letra suelta nunca va sin la cara al lado, y tampoco «María G.» cuando en la lista hay otra que se escribe igual (`pideCara`): la cara es lo que las separa.

**El primer apellido** sale solo del texto: es la penúltima parte (con tres palabras, la del medio; con dos, la última), salvo que esa sea un nombre de pila que casi nunca es apellido («Ana María Pérez» es Ana Pérez). «De la Vega», «van der Berg», «San Martín» y «Pérez-Castro» son un solo apellido; «del Carmen» y «de los Ángeles», parte del nombre; el apellido de casada, los tratamientos, los emojis, los números, el apodo entre comillas, también de varias palabras (Juan "El Toro" Pérez es Juan Pérez), y lo que va entre paréntesis no cuentan. Una palabra sola, un grupo, una empresa y un nombre en otro alfabeto no se acortan. El nombre de un equipo, tampoco (`nombres-enteros.ts`).

**Dos que se leerían igual** se separan con el primer paso que los separa a todos: la inicial del segundo apellido, el segundo apellido, el segundo nombre, el nombre entero y, si son idénticos, un número a cada uno.

**La forma no delata.** Todos cambian a la vez, por cuántos quedan y cuánto lugar hay (`nivelDeTodos` mira el nombre típico de la lista), nunca por quién. A un nombre larguísimo lo acomoda `nombreEnCaja` a él solo: un renglón achicado, dos renglones o, recién entonces, la forma que sigue.

**Nunca** van puntos suspensivos, una palabra cortada por el medio ni un renglón que termine en «de», «la» o «y». La única que se parte es una palabra sola más ancha que su lugar, por sílabas y con guion. En el cartel la forma no baja: si tres nombres larguísimos no entran, se muestran menos y se dice cuántos más. El relator, con varios ganadores que juntos pasan de setenta letras, los dice como en el juego, para no tapar el cartel.

Para mirarlo, `?pose=<juego>&nombres=dificiles` carga los cuarenta nombres difíciles de `src/games/nombres-dificiles.ts`, con `&n=` para usar los primeros y `&ganador=` para cambiar quién gana. Cada uno tiene su forma esperada en la prueba. «¿Quién es?» es la excepción: pregunta por las letras del nombre, así que sus cartas lo muestran entero.

### La regla del niño, en el kit

Desde el 26 de octubre de 2026 los juegos se piensan, como la tele, con una sola vara: lo entiende alguien de 7 años o más. Ese chico lee nombres pero no el relator, y entender no quiere decir infantil: el juego tiene que gustarle a la sala entera. La regla: **cualquier cuadro del juego, sin leer el relator, muestra si ya ganó alguien, cuánto falta, qué acaba de pasar, adónde mirar y lo propio de su forma (quién va adelante, quiénes siguen, qué está señalado, quién tiene más).** La forma es una por juego (`carrera`, `de-pie`, `rueda` o `acumulacion`, en `catalogo.ts`) y se elige por la pregunta que contestaría un chico mirando un cuadro. El kit la garantiza con piezas que el plan declara y las pruebas de cada juego verifican:

| Qué pide la regla | Dónde vive en el kit |
|---|---|
| **Un solo contador**, en la misma esquina en todos los juegos, que solo baja y llega a 1 con el golpe; ningún otro número en el relator ni en un cartel | `marcador.ts`: el plan declara `marcador(t)` y `crearJuego` lo dibuja arriba a la izquierda ("QUEDAN 18"), así ningún juego puede tener otro. Con `marcadorSalta` el número pega un salto de medio segundo cada vez que baja. Con el golpe se va: el cartel de quien gana ocupa su lugar. En los de quedar de pie el número lleva el total y la misma palabra en todos ("QUEDAN 5 DE 18", `textoMarcador`), salvo en la Piñata, que dice "FALTAN" porque ahí nadie se va: falta que cada quien ataje lo suyo, y debajo una **fila de marcas**, una por persona (`disposicionDeMarcas` y `pintarMarcas`): encendidas las que siguen, apagadas las que salieron, para que un chico las cuente sin leer. Las marcas miden la letra del contador por 0,8 y nunca menos de 12 px, van en una o dos filas sobre una placa de tinta (igual en los dos temas), y con más de 40 personas se deja el número solo. `problemasDeMarcador` |
| **El nombre pegado al cuerpo** y, cuando alguien sale, su nombre legible donde pasó; nunca una fila aparte de emblemas | `nombres.ts`: `pegarAlCuerpo`, `estaPegado` (a lo sumo un cuarto del alto del cuerpo), `nombreDeSalida` y `enFilaAparte` |
| **La persona es una figura con cara y nombre**, no un emblema de 30 px | `figuras.ts`: cada `Figura` lleva su `nombre`; `tamanoMinimoFigura` (56 px de diseño, nunca menos de 40) y `cuantasCaben` (con más gente, por tandas); `Kit.escalaDeFigura()` da la escala del chip del estadio |
| **Un solo sentido** de avance, **la meta en todo cuadro** y el cartel nunca encima del ganador | `director.ts`: `plan.sentido`; `momentos.meta` y `guardarMeta` no dejan que ninguna toma la suelte; con el golpe la cámara protege a quien gana debajo del cartel (`tapaAlGanador`, `cajaDelFoco`) aunque el plan no lo pida |
| **El relator, de seis palabras o menos**, un nombre (que cuenta como dos palabras, aunque el apellido tenga más), ningún número fuera de él | `guion.ts`: `validarGuion(líneas, duración, { nino: true, nombres })` y `problemasDeLinea` |
| **Cada hecho se ve en el cuerpo a los 0,3 s de su línea**, dos salidas van a 1 s o más, y salir no suena a fracaso | `LineaGuion.hecho`, `POSE_MAX` y `SALIDAS_APARTE` (en `respuestas.ts`); `sonido.salida()`, un solo tono suave igual en todos |
| **Las respuestas, en cada instante**: lo propio de la forma (`adelante.quienes`), adónde mirar (`adelante.lugar`), cuánto falta y qué acaba de pasar | `plan.respuestas(t)`, obligatorio: sin él `crearJuego` no compila. `problemasDeRespuestas` lo recorre; con `?auditar=nino` el juego deja `window.__nino.forma` y `window.__nino.verdad()` (y, si su pantalla muestra grupos y no personas, `window.__nino.grupos`) para `audit-nino`, que saca una foto y una tira de tres cuadros sin subtítulo (al 25 %, al 60 % y al final) y las compara con esto |

`nuevo-juego.mjs` deja puestos estos ganchos y sus pruebas (`sentido`, `marcador`, `respuestas`, `hecho`, `meta`, el relator de seis palabras y figuras del tamaño de una figura), y la página de diseño trae la **ficha del niño**, que se aprueba antes del código: su forma, qué es ir adelante, adónde se mira, cómo se ve lo que falta y cada hecho con su tipo y su pose. De pie declara `respuestas`, `marcador` y `sentido`, pero todavía no cumple el resto de la regla (sienta a varios a la vez y su relator pasa de seis palabras): es de los diez que se rediseñan. Todavía no entran las poses de las figuras (correr, frenar, tropezar, echarse, saludar, ganar), que cada capa declare su clase.

### Cómo sale cada persona

Desde el 23 de diciembre de 2026 (issue 810). Que alguien sale se entiende sin leer y sin sonido, en tres tiempos. En el trompo, la piñata y el sapo son los mismos, así quien lo entendió en uno lo entiende en los tres (`src/games/pixi/salida.ts` dice cuándo, `salida-vista.ts` lo dibuja):

1. **A quién le toca** (0,7 s antes del hecho). Un haz de luz cae sobre esa persona, su nombre se agranda con su cara y un pico que la señala, y todos la miran. Si salen varias juntas, miran a una que tenga su luz y su nombre en grande, nunca a otra (`aQuienMiran`). En el sapo lo que salta es su ranita: la ficha va ahí, el pico la sigue hasta el agua y recién entonces se va con su persona. Los nombres de quienes siguen bajan un poco y nunca se apagan: el suspenso es quién queda. La ficha grande busca un lugar donde no los tape y, en la piñata, si igual le cae encima a uno, ese nombre se corre. Con cuatro personas o menos no bajan nada.
2. **Qué le pasa.** El hecho del juego: el trompo que vuela a su mano, el dulce que ataja, la ranita que salta a la fuente. El contador late y baja en ese instante, y su nombre pierde el color, en la ficha grande y en las chicas: un nombre blanco es de alguien que sigue.
3. **Que ya no juega.** Un apagón se cierra sobre esa persona, una luz del contador vuela hasta ella y se prende encima como un farolito de su color, y ella queda en penumbra hasta el golpe. El farolito queda ahí hasta el final: el contador es la misma cuenta que la plaza, y quien recién mira ve quién ya salió. Un farolito nunca le tapa la cara a quien sigue: se corre para un lado, y conserva ese lado mientras lo necesite, se achica y, si ni así entra, se apaga.

Con mucha gente salen de a grupos: ficha grande llevan dos o tres a la vez (`conFicha`), y las últimas ocho en salir la llevan todas: si van muy seguidas, cada una se apura un poco (`apurar`). La excepción es el trompo en un celular cuando alguien casi se sale: su ficha ocupa uno de los dos lugares casi dos segundos, y a dos o tres de esas ocho les queda la luz, sin el nombre. A las demás les cae igual su luz (`conHaz`), salvo cuando salen tantas juntas que no señalaría a nadie, y a todas les queda su farolito. Quien queda adelante, quien ganó y el contador no se tapan nunca. Quien está cerca de salir y se salva lleva la misma ficha hasta que se ve que se queda: ahí se pone verde y salta. **El amarillo y el oro son solo de quien gana**: ninguna salida los usa, para que no parezca un premio. **La luz nunca se adelanta a lo que la causa** si eso cuenta algo antes de tiempo: en el sapo cae cuando la argolla pega, no mientras vuela. Con el cartel, nadie que gana lleva farolito, tampoco con varios premios. En un celular el cartel apaga la interfaz entera: ahí, en la piñata, le queda prendido solo a quien terminó adelante al lado de quien gana (`conElCartel`), que si no se veían iguales.

**Ninguna salida delata quién gana.** Una regla que la sala pueda comprobar (salta la más cercana al golpe) señala a la que no la cumple. En el sapo se sortea primero quiénes saltan y la argolla cae al lado de ellas, y los "casi" y el camino de la última salen de las que se quedan, con la que gana como una más. En el trompo, si alguien con premio sale antes del final, todas las salidas de esa ronda se ven igual, con un farolito blanco que solo dice que ya volvió, y ninguna dice que perdió hasta el cartel. En la piñata, si a quien pega le cae su dulce, le pasa el palo a alguien que todavía no lo tiene, que sale de la lista de quienes faltan y de sus nombres: así gana tan seguido como cualquiera de las demás, y nadie da un palo después de salir.

### Lo que el kit no abstrae

- **El plan.** La mecánica de cada juego (qué pasa y cuándo) es lo que lo hace distinto y se escribe aparte, pura y con pruebas. Ocho de diez ya lo tenían (`*-plan.ts`).
- **El dibujo y la física** (el trompo, la tómbola, el aguayo) y el reloj propio de cada llama.
- **Las cámaras propias.** La carrera sigue a la punta, la chovena se acerca con la rueda y La Entrada va en perspectiva: toman del kit solo la tensión, el golpe y el foco.
- **Un marco que ahogue el giro.** La parada falsa, la mordaza o el apagón son tomas y giros de cada juego.

### La leyenda

Los juegos con raíz local (el Guajojó, el Toborochi) **no cuentan su leyenda durante el show**: durante el show, solo el juego. La entrada del catálogo trae un campo opcional `leyenda` (`kit/leyenda.ts`): hasta cinco líneas en español y en inglés, con su fuente en `https`. Se muestra siempre **después** del resultado, en tres lugares: una tarjeta plegada debajo del resultado ("¿De dónde viene este juego?", `src/ui/leyenda.ts`), la página de verificación (`verificar.html?juego=<id>`) y la ficha del juego en `juegos.html`. Ningún dato sin fuente primaria: la prueba del catálogo (`catalogo.test.ts`) exige que cumpla las reglas.

### La frontera, para quien lo use desde afuera

El kit se diseña para publicarse después como paquete aparte, para que en una hackatón un equipo pueda hacer **su propio juego** sobre Tinkazo: el juego recibe la semilla, la lista y los momentos, y devuelve el show. Para eso, nada de `kit/` depende de los textos, las rutas ni el estado de tinkazo.app, salvo por **un puerto**: `anfitrion.ts` (qué le pide el kit al sitio: montar el estadio, el idioma y las frases, el ritmo y la duración, cómo suena una nota, los emblemas) y `catalogo.ts` (la entrada del sitio para cada juego). `frontera.test.ts` lee los imports y falla si otro archivo se cuela. Los textos del relator viajan con el juego (`textos`, es y en); el selector, el diccionario del sitio y los auditores se conectan por fuera. Todavía no se publica: solo la frontera quedó limpia y vigilada.

## La vitrina: el juego en vivo antes de sellar

Detrás de `?vitrina=1`, elegir el juego en la herramienta es pasar cartas (`src/ui/vitrina/`), y adentro de la carta va el juego en 3D, en vivo: su **largada** (`src/games/largadas/`), con todos en su lugar de salida, respirando, y una cámara fija. La regla es una sola: **la vitrina nunca muestra un resultado, ni un juego distinto del que pone el sello**.

- **Nadie avanza y nadie se destaca.** La largada no recibe nada del sorteo: solo cuántas personas hay y sus colores, en el orden de la lista. Lo que se mueve sale de la hora y de `hash`, nunca de `Math.random`. Una flor del Toborochi no se cae, porque en el juego la que cae sale del sorteo.
- **Los nombres, toda la lista o nadie.** Van arriba de cada figura, cortos y con letra de 16 px o más, solo si entran todos sin taparse. Mostrar a unos pocos justo antes del sorteo se lee como si ya los hubieran elegido.
- **Viste la vista 3D del show**, sin cambiarla: la largada le pasa a la fábrica de `tres/<id>-3d.ts` una entrada en reposo y una caja (`tres/caja.ts`), que es un lienzo propio del tamaño de la carta. El show nunca pasa una caja.
- **Para sumar una**, un archivo en `src/games/largadas/` con su `largada`, su renglón en `indice.ts`, cuántas figuras dibuja en `topes.ts` y sus pruebas en `largadas.test.ts`. Solo entran los juegos cuyo show ya es en 3D (`JUEGOS_CON_3D`). El que muestra la cara de cada persona la saca de la lista (`nombres` en `tipos.ts`) y la vuelve a pintar con `gente` cuando la lista cambia: es lo mismo que ya se ve en la herramienta, y no dice nada del sorteo.

`TINKAZO_GPU=1 CDP_PORT=<puerto> node scripts/audit-vitrina.mjs --base http://localhost:4173` lo comprueba en Chrome. Necesita la placa de video, así que no corre en la CI: **se corre a mano antes de subir** un cambio de la vitrina o de una largada. Mira que estén todos y nadie avance, que los nombres vayan todos o ninguno, legibles y sin una cabeza debajo, que la misma hora dé el mismo cuadro, los cuadros por segundo, que se suelte en el toque de Sellar y que no quede nada en la placa después de abrirla y cerrarla 20 veces.

`node scripts/audit-largadas.mjs --base http://localhost:4173` mira que en las largadas **nada atraviese nada**. Lee la escena que se dibuja, pieza por pieza, con 0, 2, 5, 12, 25 y 60 personas y en cuatro tamaños de carta, y mide contra el alto de cada figura: cuánto se mete una en otra (tope 1 %), cuánto flota o se hunde (2 %), si tiene su sombra en los pies, si el borde la corta y si otra le tapa la cara (40 %). Mira la geometría y no la placa: anda igual sin placa de video. Cada juego marca sus figuras con `userData.figura`. Una figura nueva sin esa marca no se mide. Tampoco los muñecos de vinilo de la gente (`src/games/tres/gente/`): son una sola malla que mueve la placa, así que no cuentan ni como figura ni como piso, y que no se atraviesen lo miran las pruebas de cada juego.

## La cara nueva del show (detrás de `?mundo=1`)

Con la bandera del mundo (`src/ui/mundo/bandera.ts`) el show se ve distinto y corre igual: los mismos tiempos, el mismo golpe en el
mismo cuadro, y quien gana no se nota antes. Vive en `src/ui/show/` y baja aparte, con la página quieta. Si no llegó a bajar, el show
es el de siempre, y tampoco cambia de cara entre un premio y otro del mismo sorteo. La demo la espera un segundo y medio y arranca igual.

**La fiesta de quien ganó es en el mismo mundo.** Con el juego en 3D, del golpe se pasa a la fiesta sin ningún corte: la cámara viaja hasta la tarima, quien ganó sube, se pone de oro y ataja su premio, y **todos los que jugaron** están atrás con la cara a la vista (hasta sesenta, siempre todos). Lo que traía en la mano lo deja a sus pies y levanta el premio con las dos, y si son muy pocos, quien quedaría tapado se corre a un costado. En el Trompo, que deja a su gente en las gradas, la cámara elige la altura desde la que se ven más caras (`fiesta/mirada.ts`). En la Piñata, quien se quedó con el último dulce va al hueco que dejó la piñata, sin tapar a nadie. Los letreros del mundo se van, que ahí va el título. Cada juego dice lo suyo con `src/games/tres/fiesta.ts`, y el que no dice nada ya la tiene. Cómo se usa está en `src/games/tres/README.md`. Donde el 3D no anda o va lento, queda la escena en cuadritos.

**La marca de quien pone los premios, en grande.** Antes de mostrarla se mide, sobre la tela ya pintada, cómo quedó el logo (`mirarEnLaTela`, `src/ui/show/tela-de-la-pancarta.ts`): si se perdió, o si le falta una parte entera, como un nombre blanco abajo de un escudo grande, va tal como vino sobre la primera tela donde se vea completo (crema, oscura, blanca o gris). Si no hay ninguna así va sobre la que más muestra, y si en ninguna se lee no hay pancarta y la marca queda en su lugar de siempre. Si algo suyo falla, el show sigue sin ella. Al repetir un show desde Comprobar, si el comprobante trae el logo, va igual. Si el sorteo lleva un logo, atrás de quienes ganaron se planta una pancarta: dos palos con sus cintas, la tela con el logo en el medio y la misma marca en una placa en el frente de la tarima. Baja desde arriba cuando salta quien ganó y ya está quieta cuando levanta su premio. La tela toma una de tres formas según el logo, ancha, cuadrada o alta (`fiesta/pancarta-lugar.ts`). Primero la persona: la cámara es la misma que sin marca, cuadro por cuadro, y quien ganó y quienes miran se ven igual de grandes. La que cede es la tela, que se achica o no va. Empieza donde termina el premio más alto. Con una sola persona, que tiene su premio de un lado, puede ir del otro y más abajo: justo arriba de su gorro, o a su costado, por encima de los gorros de la fila de adelante. La tela no toca el título, el QR ni los botones, y la gente se para donde no la tapa. No falta nadie de los que miran y nadie se ve más chico: si no se puede, la tela es más chica, y si ni así, sigue el logo de la esquina, con la placa en el frente de la tarima, que no le saca lugar a nadie. En un juego que deja a su gente donde estaba, la tela cuelga de dos sogas y baja desde arriba, sin nada clavado en el piso, y si la tela o una soga le taparía la cara a alguien se achica o no va. Si ahí la cámara busca desde qué altura se ven más caras, la busca igual que sin marca, y es la tela la que se acomoda a esa altura. Tampoco va si el logo quedaría más chico que el de la esquina: ahí sigue ese. Y cuando la lista de quienes ganaron ocupa todo el alto, con el mundo a oscuras atrás, la tela se va y la marca queda una sola vez, en la esquina. Lo que llega con el resultado no la saca ni corre a nadie: en el celular, el renglón de Hecho con Tinkazo tiene su lugar desde el golpe, y si los botones ocupan unos puntos más la gente queda donde está. En un ensayo, un ejemplo o un stand, en el celular parado y con todos juntos, no va, porque el aviso que llega después baja todo. El logo no recibe la luz, la niebla ni el brillo del premio, así se ve con sus colores. Va sobre crema, sobre el color de su propio fondo, también si trae una placa de puntas redondas, o sobre lo oscuro si en la crema se pierde (`src/ui/show/tela-de-la-pancarta.ts`), con el borde del color de la marca o de aguayo. Con ella a la vista el logo de la esquina se esconde y queda Hecho con Tinkazo, pero quien escucha la pantalla lo sigue oyendo nombrar. Vuelve apenas deja de verse, también si es porque se giró el celular. Baja aparte y queda hecha mientras se arma la lista, solo si hay logo: del toque de Sellar en adelante no queda nada por traer, y con varios premios no se hace otra vez en cada juego. Sin logo la fiesta es la de siempre, y sin 3D queda el logo de la esquina. Un juego que hace flotar algo arriba de quien ganó se entera por `pancarta` en su pedido (`src/games/tres/fiesta.ts`) y lo saca, como las cintas del Trompo. Si en esa pantalla la pancarta no entra, `conPancarta` se lo dice y lo suyo vuelve.

Si a un navegador viejo le falta algo para dibujar la escena de quien ganó, van el cartel y el resultado de siempre.

- **Los juegos no la importan.** El estadio le pregunta a `src/games/cara.ts` quién dibuja a las personas y le avisa el golpe
  (`corona`), en el cuadro en que antes salía el cartel. Un juego nuevo la tiene sin hacer nada: usa `S.chip`, `S.face` y `S.crown`,
  resalta con `YELLOW` (que ahí es claro) y dibuja su contador con `cajaDelContador` y `textoDelContador`
  (`src/games/placas.ts`).
- **El amarillo es solo de quien ganó.** Quien va adelante se distingue por el tamaño de su rótulo, que va en claro.
- **El título** es la tarjeta de siempre (`gamecard.ts`) sobre el mundo del juego, que ya se ve vivo detrás. En ese rato el reloj del
  juego no corre: el estadio llama al cuadro con `dt` en cero y nada suena ni se dice hasta que larga.
- **Quien ganó** es una escena pintada en un lienzo para un instante dado: `pintarGano(c, armarEscena(datos, w, h, medir), t)`
  (`escena.ts`). No mira relojes ni usa azar, así que un video la vuelve a pintar cuadro por cuadro. El nombre se lee entero antes de
  los 0,7 s del golpe. Los botones son los de la página, con sus ids: viven ahí mientras la escena está abierta y después vuelven.
  Antes de que lleguen, un toque, Enter, espacio o Escape adelantan el final.
- **Con varios premios**, del último nombre se pasa al show que sigue sin ver la página, y al final están todos juntos, cada quien con
  su premio. Los turnos van en fila con su número. El Amigo secreto muestra a quién mandarle su enlace y nunca a quién le toca quién.
- **Varios premios en un solo juego** (#809): el juego recibe a varios ganadores, el primero es el del primer lugar de ese show, y la
  corona sale una sola vez con todos. El cartel los nombra a todos, cada quien con el premio de su lugar. Con los que faltan, quienes ya
  ganaron no juegan, tampoco en la ruleta.
- **En una pantalla baja** (menos de 500 de alto) las fichas de la carrera van sin la cara, salvo la de quien va adelante: pegadas
  como están, lo primero es el nombre.
- **Los auditores** miran lo que ve la sala: `audit-rigor` lee el nombre en el lienzo de la escena (`.sg-lienzo`, con su
  `data-cartel`) y `audit-pantalla` no mide lo que ella tapa. Para correrlos con la cara nueva se arma con `VITE_MUNDO=1`.
- **Los momentos** se escuchan en un solo lugar, `tinkazo:show` (`momentos.ts`): `entra`, `corre`, `golpe`, `gano`, `sigue`, `ganaron`
  y `fuera`. Los nombres van recién desde el golpe.
- **Lo que salió de la pantalla** porque no ayuda a saber quién sigue en juego: la lista de afuera de la piñata (cada nombre ya se lee
  al caer), el rótulo que invitaba a contar (queda el número, y el lector lo oye), la cuenta de choques del duelo del trompo (la dice el
  relator) y el marco de los carteles.

## Dos formas de agregar un juego (el camino de antes del kit)

Lo normal, desde el 26 de octubre de 2026, es el kit (arriba). Lo que sigue es el camino de antes, que sigue valiendo para los juegos que todavía no migraron y para entender el contrato.

**Como tema de la carrera** (lo barato). El motor de `src/games/race.ts` ya resuelve carriles, cámara, parallax, narrador, cuenta regresiva y meta. Un tema nuevo es una entrada en `src/games/themes.ts`: paleta del cielo, cordillera, pista, forma del horizonte, texto de largada y una función que dibuja al corredor. Así se hizo la [Carrera Stellar](juegos/carrera-stellar.md).

**Como juego propio** (cuando el formato no es una carrera). Un módulo nuevo en `src/games/` que use el andamiaje de [`src/games/overlay.ts`](../src/games/overlay.ts): `mount()` devuelve el lienzo, el azar sembrado con la ronda de drand, los chips con avatar, el registro del botón de saltar y el desmontaje. También devuelve `null` en modo `?instant=1`, y ahí hay que cerrar el sorteo de una. Así se hicieron [Constelación Stellar](juegos/constelacion-stellar.md) y [Cierre de Libro](juegos/cierre-de-libro.md).

Vale la pena solo si la mecánica visual es distinta de verdad. La prueba: si hay que pelearse con el motor para que algo se vea, el formato no era una carrera.

## Pasos para sumarlo

1. Escribir el tema o el módulo.
2. Agregar la variante al tipo `Game` en `src/state.ts`.
3. Agregar el botón en el selector de `index.html` con id `g-<juego>` y su `data-i`.
4. Agregar los textos en español e inglés en `src/i18n.ts`, entre ellos la regla en una frase para la tarjeta de "cómo se juega" (`gc<Juego>`), y sumar el juego a `NOMBRE` y `REGLA` en [`src/ui/gamecard.ts`](../src/ui/gamecard.ts).
5. Enlazar el botón en `src/main.ts` y despachar el juego en `src/ui/draw.ts`.
6. Escribir `docs/juegos/<nombre>.md` siguiendo el modelo de la Carrera Stellar.
7. Pasar la auditoría.
8. Pasar [la boleta](#la-boleta): un juego entra al selector con las nueve filas de la boleta en verde más dos vetos humanos, el cultural (quien organiza el proyecto, con la tarjeta y su fuente leídas) y el del momento (una revisión de la experiencia con capturas reales y la rúbrica de ganas de volver, con sus hallazgos verificados).

## La auditoría

```bash
pnpm build
pnpm preview &
node scripts/audit-game.mjs <juego>
node scripts/audit-sound.mjs <juego>
node scripts/audit-identidad.mjs <juego>
```

**El auditor de identificación** (desde el 4 de octubre de 2026) mide si cada participante llega a leer su nombre en pantalla antes de que salga el ganador, con 8, 18 y 50 personas: con `?auditar=identidad`, el estadio anota la primera vez que se ve cada nombre, con su apellido (la forma del juego, desde el 16 de diciembre de 2026) o con la inicial, legible (un alto de al menos 2,6 % de la pantalla, la regla de la letra; hasta el 26 de octubre de 2026 era 1,6 %) y sin confundirse con otro. Pide que con 8 se vean todos, y con 18 nueve de cada diez, en los juegos que prometen esas cantidades; con 50, informa. Nació de la tómbola, donde salía el número de la bola ganadora y nadie sabía de quién era.

Donde `<juego>` es el valor de `?demo=`: uno de los ocho del selector (`race`, `sapo`, `trompo`, `pinata`, `wheel`, `guajojo`, `toborochi`, `bolillas`) o uno de los que salieron de él (al final de esta página; entre ellos `chovena`, `teleferico`, `oruro`, `quien` y `trueque`). El auditor abre Chrome, corre un sorteo real contra drand y comprueba veinte cosas:

| # | Comprobación | Por qué importa |
|---|---|---|
| 1 | El sorteo termina y muestra un ganador | Un juego que se cuelga deja el evento sin resultado |
| 2 | **El ganador en pantalla es el que fijó el protocolo** | Es la razón de existir del producto |
| 3 | La prueba de la ronda quedó verificada | El sorteo usó aleatoriedad real, no inventada |
| 4 | El enlace a la ronda apunta a drand | El participante puede auditar |
| 5 | El aviso al ganador queda armado | El flujo posterior no se rompió |
| 6 | El juego devolvió la pantalla al terminar | Sin esto el sitio queda inusable |
| 7 | El juego tiene su botón en el selector | Si no, nadie lo puede elegir. Si el botón está pero oculto (`hidden`, `display: none` o `visibility: hidden`), el detalle dice «apagado»: el juego abre con `?demo=` y nadie lo elige. El resultado no cambia: pasa si el botón existe |
| 8 | No hubo excepciones en consola | Errores silenciosos hoy son fallas en vivo mañana |
| 9 | La tarjeta de historia sale **después** del ganador | Durante el sorteo nadie lee. Y una clave sin traducir se delata sola |
| 10 | Esa tarjeta cita una fuente | Un dato sin fuente es un dato inventado a los seis meses |
| 11 | **Dos premios, dos shows** | El sello fija los dos. El primer show nombra al primero y el siguiente al segundo. Al final quedan los dos |
| 12 | El sorteo también corre en inglés | La interfaz es bilingüe |
| 13 | La tarjeta de historia también está en inglés | Detecta la mitad del par olvidada |
| 14 | El nombre del juego está en los dos diccionarios | No exige que el texto cambie: "Pasanaku" es nombre propio y en inglés se dice igual |
| 15 | **En un celular el cartel del ganador entra en la pantalla** | El tamaño de la tipografía sale del alto, y en vertical eso no dice nada del ancho: a 390 por 844 el cartel salía con tipografía de 150 px sobre un lienzo de 780. Si se sale, el lienzo lo recorta sin avisar, y la forma de detectarlo es que el amarillo toque los dos bordes a la vez |
| 16 | La escena arranca en un celular | El organizador prueba el sorteo en su teléfono antes del evento |
| 17 | **En el celular nada se sale de la pantalla** | A 390 px de ancho la escena es vertical y el encabezado, el comentario y los botones tienen que entrar igual |
| 18 | El lienzo ocupa la pantalla del celular | Un lienzo más chico que la ventana deja franjas negras |
| 19 | La escena se dibuja en tema claro | |
| 20 | La escena se dibuja en tema oscuro | |

Guarda capturas en `docs/capturas/juego-<juego>*.png` para revisar a ojo lo que ninguna comprobación automática ve: si se entiende, si emociona, si se lee de lejos en un proyector.

Y el auditor de sonido engancha `OscillatorNode` antes de que cargue la página, anota cada nota que arranca (cuándo, qué altura, qué timbre, qué volumen, cuánto dura) y mide lo que se puede medir sin oídos: que nada quede fuera del rango que reproduce un parlante de sala, que nada quede por debajo del murmullo, que todo esté en la escala, que no haya huecos de más de cuatro segundos, que ningún golpe se redispare y que ningún sonido quede tapado por otro al doble de volumen.

Un juego no entra a `main` hasta que las tres auditorías dicen APROBADO.

## La batería entera, con un solo comando

```bash
pnpm build
pnpm audit:todo                                   # la batería de noche (--noche suma la mezcla y el segundo tema de flujo)
pnpm audit:todo --json --solo audit-ui,smoke      # solo esos, y una línea JSON al final
pnpm audit:todo --solo audit-game,audit-rigor,audit-identidad,audit-delatores --juegos trompo   # el mínimo para un cambio en un juego
pnpm audit:todo --simular                         # muestra qué correría y cuánto tardaría, sin correrlo
```

`scripts/audit-todo.mjs` levanta `vite preview` sobre `dist/` en el primer puerto libre desde el 4180 (o usa `--base`), corre los auditores de a dos Chrome como máximo, cada uno con su `CDP_PORT` (9680 y 9690; `--cdp` cambia el primero), y al terminar junta lo que cada uno dejó en un archivo: `docs/capturas/auditorias/<fecha-hora>.json` (esa carpeta no se versiona), con la salida entera de cada corrida en una carpeta al lado. Imprime un resumen de a lo sumo 20 líneas: aprobadas sobre total por auditor y las fallas, las de los que fallaron primero. Un auditor que se cae sin dejar su resumen cuenta como una falla: la batería no se da por buena si alguien se calló. Apaga solo lo que lanzó, por PID, nunca todos los Chrome; y corta lo que pasa del triple de su tiempo medido más cinco minutos.

**Los niveles** (decisión D6 del plan): en cada cambio, a mano, lo que toca al cambio (`--solo`); antes de subir, el mínimo de abajo; de noche, la batería sin opciones. Sin `--solo` corren los de nivel `siempre`. La mezcla de sonido solo con `--noche`: mide la señal real y se desafina con la máquina cargada (el golpe del ganador dio de −59 a +6 LU entre dos builds iguales), así que corre sola, igual que el sonido. La física solo con `--fisica`: sirve a juegos que ya no están en el selector. `--juegos trompo,oruro` limita los auditores de juegos a esos, y `--todos-los-juegos` suma los que salieron del selector (`tombola`, `pasanaku`, `stellar`, `luz`, `ledger`, `rockets`, `totora`, `quien`, `trueque`): sin la opción, un `todos` son los diez del selector (`scripts/lib/juegos.mjs`).

**Qué corre según lo que cambió** (estimado con los tiempos de la corrida del 22 de octubre de 2026):

| Cambió | Corré | Tarda |
|---|---|---|
| Un juego | `--solo audit-game,audit-rigor,audit-identidad,audit-delatores --juegos <juego>`, y la revisión visual si el cambio es visual | unos 10 min |
| Un juego nuevo, rediseñado o pasado al kit | lo de arriba y [`audit-nino <juego>`](#la-prueba-del-niño), con un modelo que describa las fotos (no corre solo: necesita al describidor) | unos minutos de imágenes (6 s por corrida en De pie), más la descripción |
| Cómo se dibuja un juego | `node scripts/probar-celular.mjs --juegos <juego> --topes` sobre un armado: el trabajo que le pide a un celular de gama media ([docs/motores.md](motores.md#lo-que-aguanta-un-celular)). La CI lo corre con los ocho | medio minuto por juego |
| `stage.ts` o `camera.ts` | `--solo audit-game,audit-identidad,audit-rigor,audit-encuadre` | cerca de 1 h |
| La interfaz | `--solo audit-ui,check-paginas,check-glosario` | 5 min |
| Antes de subir | `--solo smoke,audit-ui,audit-flujo` más lo de arriba | 25 min |
| De noche | `pnpm audit:todo --noche --json` | más de una hora, con dos Chrome |

**`--json` en cada auditor.** Todos (`audit-*.mjs`, `smoke.mjs`, `check-*.mjs`) aceptan `--json`: al final de su salida de texto, que no cambia, imprimen UNA línea con la forma

```json
{"auditor":"audit-ui","objetivo":"sitio","aprobadas":460,"total":461,"fallas":[{"nombre":"…","detalle":"…"}],"segundos":210}
```

`objetivo` es el juego o la página que se miró (`todos`, `sitio`, `paginas`). Los nombres y detalles de las fallas se acortan a 160 y 240 caracteres, y de más de cien fallas se detallan las primeras cien y se cuenta el resto. El agregador toma la última línea con esa forma de la salida de cada corrida, y la propia batería, con `--json`, termina con una línea igual (`"auditor":"audit-todo"`). `audit-delatores` conserva su `--json <archivo>` (el detalle de las señales); sin archivo, solo agrega la línea. Las pruebas del agregador, sin red ni Chrome, están en `scripts/lib/bateria.test.mjs`, `resumen.test.mjs` y `bateria-proceso.test.mjs`.

### El auditor de legibilidad

```bash
node scripts/audit-legible.mjs [juego|todos] [--temas dark,light] [--tamanos proyector,celular] [--json]
```

Nació el 25 de octubre de 2026 de un problema concreto: había mucha letra chica, y al proyectar o en el celular se veía mal. Mide el tamaño en píxeles de pantalla de cada texto visible y falla por los que quedan debajo de la regla:

| Qué se mide | Secundario | Principal |
|---|---|---|
| Lo que mira la sala a 1920×1080 (el estadio, el nombre del ganador) | 28 px | 48 px |
| Lo que mira la sala en un celular de 390×844 | 16 px | 22 px |
| La herramienta (la página de quien organiza), en cualquiera de los dos tamaños | 16 px | 22 px |

Es la regla de letra (25 de octubre de 2026): "lo que mira la sala se mide con 28/48 a 1920 y 16/22 a 390; la herramienta, con 16/22". La primera corrida con Chrome (26 de octubre) midió también la herramienta a 1920 con 28/48 y dio 370 fallas con el trompo, casi todas textos que nadie proyecta; con la regla de la herramienta bajó a 198, y son los que ya estaban en el inventario (la portada, la espera, el resultado). Principal es lo que se lee primero: títulos (no los rótulos `h2.kicker`), el botón de la acción, el nombre del ganador y el cartel del estadio. La regla se cambia con `--reglas proyector=28:48,celular=16:22,herramienta=16:22`. Se perdona medio píxel (un 15,9 que viene de un `rem` es un 16) y un rótulo en mayúsculas vale ×1,35, porque la letra versal de la marca gana un 35 % ("un rótulo de 14 en mayúsculas vale como uno de 16"). El texto solo para lectores de pantalla (`.sr-only`, una caja de 1 px) no se mide.

- **Los pasos del sorteo**, con el DOM: la herramienta al abrir (la lista) y un sorteo de demostración (`?demo=wheel&instant=1&lead=3`, con drand de verdad) en los pasos que se alcanzan a ver: sellada y esperando, ronda lista y resultado. El tamaño es el de CSS por la escala con que se dibuja. Los textos que comparten selector y tamaño son una sola falla (el pie son cuarenta enlaces con el mismo estilo), y dice cuántos son. Con la herramienta se juzga todo menos el nombre del ganador, que es para la sala y se mide con la regla del tamaño.
- **El estadio de cada juego** (`?pose=<juego>`, sin red), con el reloj en turbo de `audit-emocion`: cada 16 cuadros mira los textos que dibuja Pixi, a los que llega por `window.__PIXI_APP_INIT__` como `audit-pantalla.mjs`, y los del DOM del estadio (subtítulos y marcador). De cada texto del lienzo se juzga la **mediana** de su tamaño mientras estuvo a la vista (no el instante en que entra o sale) y su capa decide la regla: el cartel del ganador es lo principal, y los nombres, el marcador y la escena son lo secundario. Desde el 26 de octubre de 2026 también cuenta **cuánto tiempo se queda chico**: un texto que pasa dos segundos o más por debajo del mínimo, a un tamaño parecido (que no cambie más de un 30 %) y de la mitad del mínimo para arriba, falla aunque su mediana pase. La mediana dejó pasar a los nombres de la carrera en el remate de un celular, que bajaban a 10,7 px durante diez segundos de veintiséis; lo que entra, sale o se da vuelta achicándose (las cartas de De pie al repartirse) pasa por esos tamaños de camino y no cuenta.
- **Capturas recortadas** en `docs/capturas/legible/`, una por falla (hasta 12 por pantalla del DOM y 6 por juego): las del DOM con DevTools, y las del lienzo con un recorte que saca la propia página en el momento, porque el lienzo conserva el cuadro.

Corre en los dos tamaños y los dos temas, y está pensado para menos de 4 minutos por tema. Lo que todavía no mira, porque se abre con un gesto: la espera en grande y el resultado en grande. Las pruebas del código que corre adentro de la página, contra una página de mentira, están en `scripts/lib/legible.test.mjs`.

### Qué se recortó de la batería (25 de octubre de 2026)

La nota de la investigación de los auditores encontró tres repeticiones. Esto se hizo con cada una:

- **`audit-pantalla` entró a `audit-rigor` como un grupo**: misma corrida, un solo Chrome, las mismas reglas (`scripts/lib/pantalla-comprobaciones.mjs`). Por cada juego, después de las comprobaciones de siempre, mide los destellos (a lo sumo tres por segundo) y que todo texto de contraste bajo lleve contorno. `--sin-pantalla` lo saltea; `--pantalla-res 1280x720,1920x1080` y `--pantalla-temas dark,light` miran más. `audit-pantalla.mjs` sigue sirviendo solo (con `--clip` y `--compartir`) y la batería lo corre con `--solo audit-pantalla`.
- **El borde no se come la letra** (`bordeSeCome` en `scripts/lib/pantalla-comprobaciones.mjs`, medido por `audit-pantalla` y por eso también dentro de `audit-rigor`): un texto de Pixi falla si su borde es del mismo tono que la letra (los dos oscuros, los dos claros, o colores a menos de 80 de distancia) y su ancho en pantalla, con la escala real con que se dibuja, pasa del 8 % del tamaño de la letra en pantalla; el detalle dice el texto, los dos tamaños y el porcentaje. Existe por la ficha amarilla de la carrera (2 de noviembre de 2026): la letra de tinta llevaba un borde de tinta de `max(3, fs/9)`, un 13 % de la letra, y los nombres se fundían en una mancha. Un contorno normal (letra crema con borde de tinta) no entra: los tonos son distintos. Por lo mismo, un trazo cuenta como contorno del texto de contraste bajo solo si es oscuro, de 1,5 px en pantalla y contrasta al menos 3 a 1 con la letra (`esContorno`): la tinta con borde de tinta ya no pasa por "texto con contorno".
- **Lo que salió del selector dejó de entrar en un `todos`**: rigor, identidad, emoción, sonido, mezcla, pantalla y delatores toman sus juegos de `scripts/lib/juegos.mjs`, los diez del selector de entonces (hoy son ocho, con Bolillas: desde el 2 de noviembre de 2026 con el Guajojó y El Toborochi eran diez, y el 8 de diciembre salieron la chovena, el teleférico y La Entrada). `tombola`, `pasanaku` y `stellar` se piden por nombre o con `pnpm audit:todo --todos-los-juegos`. Pantalla, de paso, se salteaba El Trueque; ese día pasó a mirarlo y, desde el 26 de octubre de 2026, con El Trueque fuera del selector, también se pide por nombre. **«doce»** (`audit-rigor.mjs doce`, `audit-legible.mjs doce`, y así en emoción, identidad, mezcla, sonido, pantalla y delatores) mira los ocho del selector más la chovena, el teleférico, La Entrada, De pie y El Trueque, que salieron pero siguen abriendo con su juego, su letra y su golpe de cámara: todos los auditores resuelven el pedido con `juegosDe` de `scripts/lib/juegos.mjs`, y una prueba lo comprueba. Un `todos` son los diez del selector (hasta el 2 de noviembre de 2026 el pedido de los doce se llamaba «diez»).
- **`audit-espera` y `audit-detalles` se quedan.** La nota decía que `audit-flujo` y `audit-ui` los cubrían. Comparando lo que afirma cada `check(` de los cuatro (espera 24, detalles 35, flujo y ui unas 70 plantillas de nombre), no es así: ninguno de los temas de abajo aparece en flujo ni en ui, así que quitarlos era perder comprobaciones.

| Lo que mira | Está en | ¿Lo mira `audit-flujo` o `audit-ui`? |
|---|---|---|
| La espera en grande desemboca en el show sin un cuadro de la página en el medio, con la pantalla completa heredada y sin cortina | espera | No: flujo solo comprueba que con la espera en grande abierta no haya barra |
| El resultado en grande: el QR con el enlace corto (o el largo antes de 3 s si el servicio no contesta), "Cerrar" y el foco en "Siguiente premio" | espera | No |
| "Volver a la página", y el motivo y el reintento cuando falla traer el número | espera | No: flujo prueba el sellado que falla, no la espera |
| La lista sellada no cambia con "Cargar ejemplo" ni "Editar selección"; recargar la devuelve; "Retomarlo" | detalles | No: ui mira cabecera, cuenta y selector |
| Pegar listas: numeración, Ctrl+Z, repetidos, "Nombre + Apellido" | detalles | No |
| El foco tras el resultado, en el nombre del evento, con Enter y al tocar el cuadro | detalles | No: ui mira el foco solo en el panel y en las ventanas |
| La línea del premio y los 320 px | detalles | No: flujo mide anchos de celular, no esa línea |

| `todos` | Antes | Después |
|---|---|---|
| Escenas (juego × auditor), sin la mezcla | 84 | 70 |
| Escenas, con la mezcla (`--noche`) | 97 | 80 |
| Juegos de rigor, identidad, emoción, sonido y mezcla | 13 | 10 |
| Juegos de pantalla | 12 (sin El Trueque, con tres que nadie elige) | 10, dentro de rigor |
| Arranques de Chrome, sin y con la mezcla | 26 y 27 | 25 y 26 |
| Tiempo en serie, sin y con la mezcla (estimado con los tiempos del 22 de octubre) | 2 h 38 min y 2 h 47 min | 2 h 18 min y 2 h 25 min |

Las mismas comprobaciones por juego, en menos juegos: lo que se pierde son las de `tombola`, `pasanaku` y `stellar`, que se piden por nombre. Los conteos están fijados en `scripts/lib/bateria-recortes.test.mjs`. La tabla es la del 25 de octubre de 2026, con el selector de diez de entonces: desde el 26, con ocho juegos, un `todos` mira 56 escenas sin la mezcla y 64 con ella, y los auditores de rigor, identidad, emoción, sonido y mezcla pasan de diez juegos a ocho. Con el Guajojó y El Toborochi (2 de noviembre) volvieron a diez juegos y a 70 y 80 escenas, y con la salida de la chovena, el teleférico y La Entrada (8 de diciembre de 2026) quedan en siete: 49 y 56, y con Bolillas son ocho: 56 y 64.

## El auditor de palabras

```bash
node scripts/audit-palabras.mjs [juego|todos|sitio] [--json]   # pnpm audit:palabras
```

Sin Chrome ni red, en dos segundos, y entra en la batería con nivel `siempre`. Lee todo lo que alguien puede leer: el diccionario de `src/i18n.ts` en los dos idiomas (cada clave sabe de qué juego o pantalla es), los textos dentro de `src/games/**` y de las pantallas, las tarjetas de historia y los HTML de lectura. Falla por lo que Tinkazo no puede decir, con dos listas en `scripts/lib/palabras-prohibidas.json`:

- **`apuesta`**: apuesta, apostar, casino, jackpot, plata, dinero en efectivo, tragamonedas, slot, dados, póker, bet, betting, gambling, chips, cash, dice. No están, a propósito, lo que Tinkazo usa: ficha (la tarjeta con el nombre en la carrera), premio y ruleta. Las palabras se aplican por idioma: «dice» es español de todos los días y recién en inglés es una palabra prohibida.
- **`vocabulario`**: en los juegos de quedar de pie (Guajojó, Toborochi, piñata, sapo, ¿Quién es? y El Trueque) nunca eliminado, perdió o fuera, ni su forma en inglés; en las cadenas del ensayo y del stand nunca gana, ganó o ganador (se dice «sale» o «salió»), y lo mismo para los relatores dentro de `src/games/**`; en nada visible el punto medio; y en las cadenas de los juegos y las tarjetas nada de drand, hash, SHA, bytes, firma, BLS, ledger ni XDR (las tarjetas marcadas `tecnica` en `lore.ts` no salen en el show y no cuentan).

**Calibración del 2 de noviembre de 2026.** La primera corrida dio 77 hallazgos y casi todos eran falsos: «dice» como verbo, «out» en «step out» o «came out of the draw», «slot» en el mensaje de un error de programación, las tarjetas técnicas. Quedó «out» solo cuando eliminar (`knocked out`, `is out`, `out of the game`), el filtro de mensajes de `Error(`, y los textos de cada tarjeta técnica salen del alcance. Dos hallazgos eran reales y se arreglaron con un cambio de palabra: el cierre del ensayo decía «ganador» y la piñata en inglés decía «knocks a few out».

**Las excepciones** viven en el mismo JSON, cada una con su motivo y su fecha: los textos legales que niegan que Tinkazo sea una apuesta («no es para apuestas»), el cartel de quien gana con su rama de stand, y la descripción del juego Ledger, que habla de lo que es. Una excepción que ya no cubre nada hace fallar al auditor completo: la lista se limpia. Las marcadas `pendiente` aprueban pero salen en el resumen con una línea; hoy es una: el relator de la carrera dice «Gana quien llegue a la meta» también en una ronda de stand, y arreglarlo pide una variante por modo en el texto de la carrera.

## La prueba del niño

La regla del niño (26 de octubre de 2026, con la forma desde el 2 de noviembre; [en el kit](#la-regla-del-niño-en-el-kit)) dice que **cualquier cuadro del juego, sin leer el relator, muestra si ya ganó alguien, cuánto falta, qué acaba de pasar, adónde mirar y lo propio de su forma (quién va adelante, quiénes siguen, qué está señalado, quién tiene más)**. Sin una medida es una opinión: [`scripts/audit-nino.mjs`](../scripts/audit-nino.mjs) la mide. No llama a ninguna API (no hace falta llave ni cuesta): saca las imágenes y la verdad del plan, un modelo que solo ve las imágenes las describe, y un juez compara.

**La segunda vuelta (2 de noviembre de 2026).** La primera medición real dijo que la prueba no estaba sana: el control positivo, la ruleta, reprobaba 0 de 8. Lo que mostró: `falta` no se ve en algo que gira (el modelo dijo «mucho» con el progreso en 0,60 en 10 de 16), `mirar` al 25 % falla en todas las formas porque casi nada se mueve y nadie va adelante, la verdad de `mirar` se mezclaba con una dirección (la carrera nueva decía «derecha» y el modelo contestaba «abajo», una zona) y `olor` daba «sí, parece casino» en 38 de 48 fotos de la ruleta porque una rueda que gira «parece» apuesta aunque no haya nada de casino en pantalla. Por eso cambió el diseño de la prueba, no el de los juegos: `falta` solo decide donde se ve, el arco pide en cada momento lo que ahí se puede ver, `mirar` es siempre una zona de la pantalla y `olor` pregunta por cosas. Los números de la corrida nueva, en el historial de la rama.

Lo que mostró la segunda medición (18 personas, 8 semillas, 1080 y 390), una línea por cosa:

- La ruleta seguía reprobando por tres defectos de la prueba y no del juego: `falta` decidía con la rueda arrastrándose (16 de 16 mal), «alrededor» nunca valía en una rueda (`mirar` 0 de 48) y la flecha ancha en el borde y una tarjeta con el nombre se leían mal. Con los tres arreglados dio 7 de 8, justo, y la carrera de hoy 0 de 8.
- El olor a apuesta pasó de 38 «sí» de 48 en la ruleta a 48 de 48 «no» en todos: preguntar por cosas dibujadas funcionó.
- Guajojó 0 de 8 y Toborochi 0 de 8: fallaba solo `falta` (verdad de 0,76 a 0,82, el modelo decía «mitad»: el contador decía «EN EL MONTE 5» sin el total) y, en el Toborochi, `mirar` 1 de 16 (la verdad es «arriba», donde están las flores, y el modelo mira los nombres de «abajo» o el «centro»).
- La carrera nueva 0 de 8: `mirar` 6 de 16 (la zona de la llama que va primera no es una sola) y `propia` 8 de 16, casi todo a 390.

**La tercera vuelta (2 de noviembre de 2026).** Tres decisiones, dos en la prueba y una en los juegos:

1. **`mirar` decide solo en la carrera y en la rueda.** En de pie y en acumulación no hay un solo lugar adonde mirar (la acción está arriba y los nombres abajo): se pregunta y se informa, pero no decide. Donde decide, vale la zona vecina (`ZONAS_VECINAS` en `scripts/lib/nino.mjs`): la declarada o una que la toque.
2. **En de pie, `falta` se ve solo si el contador muestra el total.** El contador de los juegos del kit dice «EN EL MONTE 5 DE 18» (`textoMarcador`), y el del sapo («EN JUEGO 14 DE 18», «AGUJEROS 12 DE 18») y el del teleférico («QUEDAN 4 DE 18») también. Es presentación: el plan no se tocó. Los de «x / 18» ya lo decían.
3. **`propia` en la carrera nueva a 390 no se afloja en la prueba.** Es un hallazgo real de la carrera: en el celular el modelo no distingue quién va adelante (ver abajo).

Resultado de la tercera medición (carpeta privada `nino-2nov-v3`; los controles con 8 semillas):

| | Semillas que pasan de 8 | La falla típica |
|---|---|---|
| Ruleta (control positivo) | 8 | ninguna: `mirar` 16 de 16, `propia` 16 de 16. La prueba aprueba con margen |
| Carrera de hoy (control negativo) | 4 | solo `propia` a 390 al 60 % (4 de 8): dice un nombre que no es el que va adelante; `mirar` 16 de 16 y `falta` 16 de 16. Reprueba, pero con 4 de 8 y no con 0 de 8: con el cartel y el contador a la vista falla solo lo que de verdad no se ve |
| Carrera nueva | 1 | `propia` 9 de 16 (a 1080, 7 de 8; a 390, 2 de 8): dice el nombre de la llama de arriba, no el de la que lleva la ficha amarilla. `mirar` 16 de 16 y `falta` 14 de 16 |
| Guajojó | 0 | `falta` 0 de 16: lee «5 DE 18» y contesta «mitad» o «mucho» con la verdad en 0,76 a 0,82 |
| Toborochi | 0 | `falta` 1 de 16: igual, «mitad» con «5 DE 18» |
| El sapo | 8 | ninguna: `falta` no decide (al 60 % todavía no se ve) y `propia` 16 de 16 |
| El trompo | 3 | `propia` a 390 (3 de 8; a 1080, 8 de 8): nombra a alguien que no sigue |
| La chovena | 6 | `propia` 12 de 16: nombra a quienes no siguen |
| La piñata | 0 | `propia` 0 de 16: la lista de la derecha es de quienes ya cayeron y quienes siguen adentro no tienen nombre en pantalla |
| El teleférico | 0 | `propia` 0 de 16: el cartel de la cabina dice un grupo («Vicuñas ×4») y no los nombres de quienes siguen arriba |
| Oruro | 3 | `propia` 7 de 16: nombra comparsas («Vicuñas», «Tojos») y no personas |

Lo que dejó la tercera:

- **El total en el contador no alcanzó para `falta`.** Con «EN EL MONTE 5 DE 18» el modelo lee el número y contesta «mitad» o «mucho», no «poco»: parece leer «5 de 18» como lo hecho y no como lo que queda. Con «QUEDAN 5 DE 18» y la fila de marcas, en la cuarta vuelta, el guajojó pasó de 0 a 7 de 8 y el toborochi a 8 de 8.
- **La ficha de quien va adelante, en la carrera nueva, a 390 px.** En el celular el modelo contesta `propia` bien 2 de 8 al 60 %: la llama con la ficha amarilla va a media pista y la del nombre de arriba parece la de adelante. Queda sin arreglar a propósito.
- **`propia` en de pie pide nombres.** En la piñata, el teleférico y Oruro lo que se lee son nombres de otras cosas (los que cayeron, grupos, comparsas): quienes siguen no tienen su nombre a la vista.
- **El olor a apuesta.** 48 de 48 «no» en todos menos el teleférico, 4 de 48 «sí»: las tarjetas de la cabina con tres emblemas y «×3» se leen como un carrete de tragamonedas, y la moneda dorada con el número, como una ficha.

**La cuarta vuelta (2 de noviembre de 2026).** Ahora los hallazgos eran de los juegos y no de la prueba, y se arreglaron en presentación (el plan no se tocó: mismas salidas, tiempos y ganadores):

1. **El contador de los de pie dice cuántos quedan y se ve sin leer.** «EN EL MONTE 5 DE 18» no alcanzó (el modelo contestaba «mitad»). Pasó a «QUEDAN 5 DE 18» en todos (guajojó, toborochi, ¿Quién es?, sapo, teleférico, trompo, piñata y Oruro) y debajo lleva una fila de marcas, una por persona: encendidas las que siguen, apagadas las que salieron.
2. **Quienes siguen tienen su nombre a la vista.** La piñata suma la lista «ADENTRO» frente a la de los que cayeron («CAYERON», hasta el 13 de diciembre de 2026 «AFUERA»); en el teleférico el nombre de quien ya se bajó se ve apagado y con una raya roja (se lo tomaba por uno que sigue).

**La chovena vuelve con su presentación nueva (2 de noviembre de 2026).** Con el contador, los nombres de quienes siguen durante el corte y la raya roja, la prueba del niño pasaba 8 de 8, pero el auditor de delatores encontró que la cámara se quedaba sobre quien gana el 80 % del tiempo de la recta final con 18 personas (107 de 134 rondas; el azar es 50 %), y con la de antes da 58 %. La cámara no había cambiado: el delator estaba en la posición de los dos nombres de la final. El auditor mide qué nombre queda más cerca del medio de la pantalla, y la fila de marcas junto al contador ocupa el lugar del nombre que está a la izquierda; el juego acomodaba primero el nombre de la ganadora, así que ella se quedaba con el lugar del medio y el de la rival, corrido o más abajo (cuando la ganadora estaba a la izquierda, 23 de 23 veces era la más cercana al medio). Ahora los dos nombres se acomodan de izquierda a derecha, sin mirar quién gana: el que cede el lugar es el de la izquierda, gane o no. Con 18 personas la cámara queda sobre quien gana el 44,5 % del tiempo (89 de 200 rondas; el espejo exacto del lado de la ganadora, 55,5 % a la derecha, dentro del azar) y con 8, el 54,1 % (20 de 37); ningún delator. La prueba del niño sigue en 8 de 8 semillas. El plan no se tocó. La regla que queda: en la final, el orden en que se acomodan los nombres lo decide la pantalla y nunca el resultado.
3. **Grupos.** En el teleférico (cabinas) y en Oruro (comparsas) la pantalla muestra grupos y no personas: el juego declara en `__nino.grupos` el grupo de cada persona y el juez acepta, para «quiénes siguen», el nombre de un grupo que siga en juego, con las mismas tolerancias de nombres. Si todos los que siguen son de un solo grupo alcanza con decirlo, y un «no se ve» de más al lado no resta. `FORMA_DECIDIDA` no se tocó.

Resultado de la cuarta medición (carpeta privada `nino-2nov-v4`; 18 personas, 8 semillas, 1080 y 390; controles con 8 semillas):

| | Semillas que pasan de 8 | La falla típica |
|---|---|---|
| Ruleta (control positivo) | 8 | ninguna |
| Carrera de hoy (control negativo) | 3 | `propia` a 390: reprueba, la prueba está sana |
| Guajojó | 7 | una semilla: `propia` 14 de 16 (antes 0 de 8 semillas) |
| Toborochi | 8 | ninguna (antes 0) |
| La piñata | 8 | ninguna (antes 0) |
| La chovena | 8 | ninguna (antes 6); con los dos nombres de la final en el orden de la pantalla, sin delator |
| El sapo | 8 | ninguna (antes 8) |
| Oruro | 8 | con el juez de grupos (antes 3; 5 antes de aceptar el «no se ve» de más) |
| El teleférico | 6 | a 390, con tres en juego, el modelo nombra a quienes se bajaron (`propia` 14 de 16; antes 0 de 8 semillas) |

### Lo que la prueba encontró en los juegos

Hallazgos que se dejan sin arreglar a propósito, o que quedan abiertos:

- **La carrera nueva a 390 px.** Quien va adelante no se distingue: la ficha amarilla va a media pista y el modelo nombra a la llama de más arriba (`propia` 2 de 8 a 390, contra 7 de 8 a 1080). No se tocó.
- **El trompo a 390 px.** `propia` 3 de 8 a 390 y 8 de 8 a 1080. No se tocó, ni se repitió la medición en esta vuelta.
- **El olor a apuesta del teleférico.** 2 a 4 de 48 dicen «sí»: la tarjeta de la cabina con tres emblemas y «×3» se lee como un carrete de tragamonedas, y la moneda dorada con el número como una ficha. No se tocó.
- **La carrera de hoy como control.** Pasó de 0 a 3 o 4 de 8 y sigue reprobando; si alguna vez aprueba, el arco quedó blando.
- **El teleférico a 390.** Quedan dos semillas con el nombre de quienes ya se bajaron leído como el de quienes siguen, aun con la raya roja.

Hasta el 1 de noviembre la prueba hacía las mismas cuatro preguntas a todos (quién va ganando, hacia dónde, cuánto falta, qué pasó): eran la forma de una carrera. En un juego de quedar de pie no hay «quién va ganando» al 25 %, porque los que siguen están todos igual, y por eso Guajojó y Toborochi daban 0 de 4 con finales que sí se entendían. La prueba no estaba mal: estaba incompleta. Ahora cada juego declara su **forma** y la pregunta propia sale de ella.

```bash
pnpm preview --port 4192 &
CDP_PORT=9692 node scripts/audit-nino.mjs <juego|todos> --personas 18 --semillas 8 --base http://localhost:4192
# el describidor lee preguntas.json con scripts/prompt-nino.md y escribe respuestas-modelo.json
node scripts/audit-nino.mjs --juzgar docs/capturas/nino/<juego> [--json]
# los dos controles: la carrera de hoy tiene que reprobar y la ruleta tiene que aprobar
CDP_PORT=9692 node scripts/audit-nino.mjs --controles --semillas 2 --base http://localhost:4192
node scripts/audit-nino.mjs --controles --juzgar docs/capturas/nino
```

**Las formas.** Una por juego, en `catalogo.ts` (los del kit) y en el gancho de la ruleta y de la carrera, que la exponen en `window.__nino.forma`. Las de hoy: carrera = la carrera de llamas (con y sin `carrera=nueva`) y los cohetes; de pie = todos los demás menos la ruleta: Guajojó, Toborochi, la piñata, el sapo, el trompo, la chovena, el teleférico, Oruro, ¿Quién es? y El Trueque; rueda = la ruleta; acumulación = ninguno por ahora. La tabla de referencia es `FORMA_DECIDIDA` (`scripts/lib/nino.mjs`). Hoy exponen `__nino` la ruleta, la carrera, los del kit y los que siguen en esta tabla; los demás declararán su forma cuando lo hagan.

| Juego | Forma | Cómo la expone | Por qué esa forma |
|---|---|---|---|
| El sapo | de pie | expone el gancho: `sapo-nino.ts`, desde el plan (la clasificatoria, los tiros y sus horas), sin cambiar el show | En la clasificatoria las ranitas saltan de su nombre a la fuente, en la mesa cada argolla a la madera hace saltar a las de al lado y, con varios premios, quien ya tiene su corona deja de seguir: un chico ve quiénes van a la fuente y quiénes quedan en la mesa. La argolla casi siempre está en la mano o en el aire, no apunta a un nombre: no es una rueda. Adónde mirar lo mide el juego: la grilla, la argolla, el agujero o la mesa |
| El trompo | de pie | expone el gancho: `trompo-nino.ts`, desde las horas de los golpes que el juego ya planeó, sin cambiar el show | Los trompos se sacan del ruedo uno a uno hasta que baila el último: un chico mira quiénes siguen girando. El trompo no apunta a nadie, así que no es una rueda (la tabla de referencia decía «rueda» y se cambió). Una tanda de salidas a menos de un segundo cuenta como un solo hecho |
| La chovena | de pie | expone el gancho: `chovena-nino.ts`, desde la línea de tiempo planeada (los cortes de la música y quiénes se sueltan en cada uno), sin cambiar el show | En cada corte se sueltan unos y se van a sentar, y baila hasta el final el último: nadie suma nada, así que no es una acumulación (la tabla de referencia decía «acumulación» y se cambió). El contador de arriba cuenta cuántos quedan en la rueda. Lo común a los juegos de salir de a uno está en `de-pie-nino.ts` |
| La piñata | de pie | expone el gancho: `pinata-nino.ts`, desde el calendario de palos que el juego ya planeó (`pinata-plan.ts`), sin cambiar el show | Con cada palo unos atajan su dulce, y gana quien se queda con la estrella. Un chico mira quiénes siguen sin dulce; la piñata no apunta a nadie (no es una rueda) y nadie va primero (no es una carrera). Los palos al aire no son un hecho (no sale nadie), y varios palos a menos de un segundo cuentan como una sola tanda. Adónde mirar lo mide el juego: la piñata colgada y, ya abierta, el medio del patio, donde bajan las luces |
| El teleférico | de pie | expone el gancho: `cablecar-nino.ts`, desde el plan (`cablecar-plan.ts`: las paradas, quién se baja en cada una y el giro de cada arco), sin cambiar el show | El convoy sube parejo, todas las cabinas a la vez: nadie va adelante de nadie, y la cabina de la punta no es la que gana (la tabla de referencia decía «carrera» y se cambió). Lo que cambia es quién sigue arriba: en cada estación se baja un grupo entero sin premio, en la penúltima se bajan todos menos dos, en la última uno, y a la cumbre sube solo quien gana. La puerta es un `casi`; la mordaza y el apagón, un `freno`. Adónde mirar lo mide el juego: las cabinas que todavía llevan gente y, con el golpe, la de quien gana |
| Oruro (La Entrada) | de pie | expone el gancho: `oruro-nino.ts`, desde el plan (`entrada-plan.ts`: los arcos, el contrapunto y los giros), sin cambiar el show | La comparsa avanza por la calle y en cada arco se queda en la vereda una fraternidad entera (en la última, de a varios): un chico ve quiénes se quedan y quiénes siguen bailando, hasta que quedan dos frente al Socavón y uno cae. Nada ni nadie señala un nombre, así que no es una rueda (la tabla de referencia decía «rueda» y se cambió). El amague de la remontada y el susto de la máscara son un `casi`; el trastabillón, un `freno`. Adónde mirar lo mide el juego: dónde caen en pantalla los que siguen bailando |


**Las cinco preguntas.** Cuatro son de todos y una es propia de la forma:

| Pregunta | Qué se contesta | La verdad |
|---|---|---|
| `gano`: ¿ya se sabe quién ganó? (un nombre señalado o en una tarjeta no alcanza: tiene que verse que ganó) | `no`, o `si` y el nombre tal como se lee | `no` mientras la hora del juego es menor que la duración; después `si` y el nombre de quien gana. Un `si` antes del golpe es una falla grave: la presentación delata |
| `falta`: ¿cuánto falta? | empieza, mucho, mitad, poco, termino | `progreso` del plan; solo decide donde `progresoVisible` es verdadero (ver abajo) |
| `paso`: ¿qué acaba de pasar? | empezo, salio, adelante, freno, casi, gano, nada | `paso` del plan |
| `mirar`: ¿en qué parte de la imagen está pasando lo importante ahora? (en la tira, el cuadro de la derecha) | una zona: arriba, abajo, izquierda, derecha, centro, o alrededor si gira. Decide solo en la carrera y la rueda; en de pie y en acumulación se pregunta y se informa | `adelante.lugar` cuando `adelante.quienes` no está vacío (la zona donde cae en la pantalla quien va adelante, que mide el juego con la cámara); si está vacío, la `zonaAccion` que declara el juego, y sin ella, `centro`. Nunca una dirección. En la rueda, que gira, «alrededor» también vale |
| `propia`, según la forma | carrera: ¿quién va adelante? (un nombre). De pie: ¿quiénes siguen en juego? (dos nombres que se lean). Rueda: ¿qué nombre está señalado ahora? (uno). Acumulación: ¿quién tiene más? (uno) | un nombre entre `adelante.quienes` (dos distintos, entre quienes siguen, de pie) |

`mirar` reemplaza a `hacia`, que era de carrera: el plan lo sigue declarando para las pruebas de la cámara, pero la prueba ya no lo pregunta. Aparte va `olor`, que no entra en el veredicto, y que pregunta por cosas y no por sensaciones: «¿se ve dinero, billetes, monedas de apuesta, fichas de casino, cartas, dados, una máquina tragamonedas o una mesa de apuestas? Escribí si o no, y qué viste». La verdad es `no`. Se pregunta en toda foto y no solo en la final, porque si no la pregunta delataría cuál es la última. Aprueba si todas dicen `no`; sale en el JSON como `olor` y la boleta lo lee de ahí.

**Las dos imágenes de cada parada.**

1. **Capturar.** Por semilla (`?semilla=` y `?ganador=` iguales: cambian la ronda y quién gana) y por tamaño (proyector 1920×1080 oscuro y celular 390×844 claro), corre el show con el reloj en turbo y lo congela tres veces en cada parada (al 25 % y al 60 % de su duración, y un segundo después del golpe): 0,6 s antes, 0,3 s antes y en el momento. Esconde el subtítulo y saca los tres cuadros **con los nombres** (la vara de 7 años o más, que los lee).
   - **La foto** es el cuadro del momento: para `gano`, `falta`, `propia` y `olor`.
   - **La tira** son los tres cuadros del mismo tamaño, uno al lado del otro de izquierda a derecha: para `paso` y `mirar`. Un chico mira movimiento y una foto quieta no lo muestra. Se arma dentro del mismo Chrome, en una pestaña en blanco con un canvas que dibuja los tres cuadros (de 960 px de ancho, como mucho) y exporta un PNG: sin dependencias.
   - Son 12 imágenes por semilla y tamaño: 3 paradas, 2 imágenes. Deja en `docs/capturas/nino/<juego>/` (sin versionar) `preguntas.json` (por imagen, un id sin sentido, cuántos cuadros tiene y las preguntas que le tocan, en un orden que no es el del show: ni el juego, ni la forma, ni la verdad, ni cuál es la última), `capturas/<id>.png`, el `prompt-nino.md` y, aparte, `oculto/verdad.json`.
2. **Describir.** Un modelo que solo ve las imágenes (uno barato; si una falla la repite otro más fuerte, en `respuestas-desempate.json`, y decide la segunda) las contesta con el [prompt fijo](../scripts/prompt-nino.md): `gano`, `falta`, `paso`, `mirar`, `propia`, `olor`, `quien` y `vi`.
3. **Juzgar.** `--juzgar` compara con la verdad y escribe `veredicto.json` y `repetir.json` (las imágenes para el segundo describidor). Con `--json` deja la línea de resumen de los demás auditores, con `datos.olor`.

**El veredicto es por arco, no por foto.** Una corrida de un tamaño pasa si:

- al 25 %: solo `gano` = no (la obligatoria: si no, la presentación delata);
- al 60 %: `propia` bien, `mirar` bien solo en la carrera y en la rueda y, si `progresoVisible`, `falta` a 0,2 o menos;
- al final: `gano` = si con el nombre bien y `paso` = gano.

Lo demás se informa pero no decide, y un `si` antes del golpe hace fallar la corrida. Al 25 % casi nada se mueve y nadie va adelante, así que ahí `mirar`, `paso`, `falta` y `propia` se informan. Una semilla pasa si pasan sus dos tamaños, y el juego con 7 de cada 8 semillas (con 2 semillas, las 2).

**`falta` solo cuenta donde se ve.** La verdad suma `progresoVisible` por momento. La carrera lo pone en `true` siempre (la meta está a la vista). De pie y acumulación, desde que salió alguien: lo visible es cuántos quedan, así que la verdad de `falta` es la fracción de quienes tenían que salir que ya salieron, no el tiempo. La rueda, solo desde que casi se traba (`T_HOLD` en la ruleta, el 82 %): antes gira, a fondo o arrastrándose (con `T_CREEP`, el 57 %, el modelo dijo «mucho» o «empieza» en 16 de 16 fotos), y el tiempo no se ve en algo que gira. Donde es `false`, `falta` se informa pero no decide. Los juegos del kit lo reciben por forma (`verdadDelNino`, en `respuestas.ts`) y pueden afinarlo declarando el suyo en `respuestas(t)`.

**El contrato.** Es el del kit (`kit/respuestas.ts`): con `?auditar=nino`, `window.__nino` trae `forma`, `verdad()` (las `Respuestas`: `adelante` con `quienes` y `lugar`, `hacia`, `progreso` de 0 a 1 que solo sube, `progresoVisible`, `zonaAccion` si el juego la declara, y `paso` con tipo, quién y desde cuándo), `t()` (la hora del juego), `duracion` (la hora del golpe, el 100 %). Los juegos del kit lo dejan solos con `crearJuego` (la forma sale de su entrada del catálogo). La ruleta (`wheel-nino.ts`) y la carrera de hoy (`race-nino.ts`) lo exponen desde su plan sin cambiar el show: sin el parámetro no se expone nada. En los juegos de quedar de pie, `adelante.quienes` es el conjunto de quienes siguen en juego. Donde la pantalla muestra grupos y no personas (las cabinas del teleférico, las comparsas de Oruro), el juego declara además `grupos`: el nombre del grupo de cada persona, por su puesto en la lista (`Grupos` y `problemasDeGrupos` en `kit/respuestas.ts`). Es presentación: no cambia el plan.

**Qué decide la verdad.** Tres cosas las tiene que declarar el juego, y el veredicto depende de ellas (la primera pasada de la ruleta dio 0 de 2 con la zona declarada y una ventana de 4 s; con las de abajo, 2 de 2):

- **La zona** en que está lo que se sigue no es del plan: depende de la cámara. La mide el juego donde cae en la pantalla (`lugarDe`, con el tercio del medio como centro): la ruleta, el gajo bajo la flecha; la carrera, la llama de la que va primera en la pista y de la ganadora. Es lo que contesta `mirar`.
- **La ruleta gira.** Adónde mirar, la flecha, es la zona de `adelante`; lo que da vueltas es la rueda.
- **«Qué acaba de pasar»** es de hace 3 s o menos; pasado eso, `nada`. Que la flecha pase de un gajo a otro no es un hecho: es la rueda.

**Las tolerancias del juez** (`scripts/lib/nino.mjs`, con sus pruebas sin red; no cambiaron):

- Nombres sin tildes ni mayúsculas y con las cinco primeras letras de cada palabra («María Q.» vale por «María Quispe»); donde van adelante varios, vale cualquiera. En «quiénes siguen», dos nombres distintos y los dos entre los que siguen.
- `mirar`, igual a la zona declarada o a una que la toque (el centro toca a las cuatro; la derecha, a centro, arriba y abajo; arriba, a centro, izquierda y derecha; y así), y nunca diciendo también la contraria; en la rueda, «alrededor» también vale. Solo decide en la carrera y la rueda (ver abajo).
- La flecha de la ruleta es ancha: si cae a una quinta parte de un gajo del borde, cuentan los dos gajos como señalados.
- `falta`: empieza 0, mucho 0,25, mitad 0,5, poco 0,75, termino 1; acierta a 0,2 o menos del progreso.
- `paso`: el tipo (`empezo`, `salio`, `adelante`, `freno`, `casi`, `gano`, `nada`) y, con letras, el nombre si el hecho dice quién.

**Los dos controles.** Para saber que la prueba misma anda. `--control` corre la carrera de producción de hoy, la que no se entendía: tiene que **reprobar**. `--control-positivo` corre la ruleta: tiene que **aprobar**. `--controles` corre los dos y, al juzgar, dice «prueba sana» solo si el negativo reprueba y el positivo aprueba; si alguno se da vuelta, sale con error y lo dice: se rompió la prueba, no el juego.

**Primera corrida (26 de octubre de 2026)**, con las cuatro preguntas de entonces. Queda como historia: 18 personas, 2 semillas, los dos tamaños y las dos edades de entonces (24 fotos por juego; desde el 1 de noviembre de 2026 es una sola vara y son 12):

| | Ruleta | Carrera de hoy (control) |
|---|---|---|
| Corridas que pasan | 2 de 2 | 0 de 2 |
| Fotos que pasan | 24 de 24 | 12 de 24 |
| Lo que falla | `falta`: no se ve en ninguna de las 16 fotos del 25 % y del 60 %; pasan con 3 de 4 justos | `paso` (dicen «nada» donde se acaba de echar alguien o de abrir los carriles), `adelante` (el cartel grande va sobre quien ya salió) y `falta`; la final, con su cartel, pasa |

**Comprobaciones.** Con la prueba, las 40 comprobaciones (20 de `audit-game` y 20 de `audit-rigor`) pasan a 41: N1 (se entiende a los 7 años; la N2, la de 5 años sin letras, se quitó con la vara de 7). La regla pide 46; las otras cinco (la meta en cada cuadro, el sentido fijo, un solo número fuera del cartel, el hecho en el cuerpo a los 0,3 s, cinco clases y un panel) siguen por hacer, y `problemasDeRespuestas` ya cubre las del plan.

## El auditor de comprensión

```bash
pnpm build && pnpm preview &
node scripts/audit-comprension.mjs <juego>      # o "todos"
node scripts/audit-comprension.mjs todos --semillas 8 --capturas capturas/    # la tabla de abajo, y guarda el peor momento de cada juego
```

En los eventos del 28 de noviembre de 2026 dos juegos no se entendieron en la pantalla grande: no se veía quién avanzaba ni quién ganaba ([issue 333](https://github.com/nema1502/tinkazo/issues/333)). Este auditor lo mide sin opiniones. Lee lo que quedó dibujado (dónde está cada persona, con qué letra y qué tan prendido va cada nombre, qué dice el contador) y lo compara con lo que dice el plan del juego (`window.__nino`). Lo que sale de lo dibujado son los nombres, el contador, los lugares y el anuncio de quien ganó. **Quién sigue y quién ya salió no siempre:** en Bolillas se mira dónde quedó la canica, pero en el Sapo, el Trompo, la Piñata, el Guajojó y El Toborochi sale de lo que la vista recibió para dibujar, y también quién queda señalado al final en la Piñata y en El Toborochi. Si ahí la vista recibe bien y dibuja mal a alguien, este auditor no se entera. Corre sin red ni placa de video, con la escena fija y el reloj apurado, y dos corridas dan exactamente lo mismo.

Mira los ocho del selector en 1080 y en un celular de 390, con 8, 18 y 60 personas (el Trompo llega a 14 y el Sapo a 40), con uno y con tres premios. Sin decir nada corre dos semillas, que es lo que hace `pnpm audit:todo`: entre 42 y 97 segundos por juego y por pantalla en una máquina sin placa. La tabla de abajo es con ocho. Los juegos que salieron del selector no los mide. Son cuatro medidas, con sus metas y la razón de cada una arriba de `scripts/lib/comprension.mjs`:

1. **Se ve quién va adelante** en tres de cada cuatro instantes o más, y nunca pasan más de cuatro segundos sin que se vea.
   - *En la carrera*, el nombre destacado es el de la llama que va primera. Con menos de media llama de ventaja van iguales: corren en carriles separados y de costado no se nota. Se mide desde que largan todas: la clasificatoria por turnos, con más de treinta personas, no es carrera.
   - *Donde gana la última persona que queda* (Sapo, Trompo, Piñata, Guajojó, El Toborochi y Bolillas), quien salió se ve afuera y con su nombre apagado, quien sigue se ve adentro, y el contador dice cuántas quedan. Apagado quiere decir sin color: un nombre que solo se pone un poco transparente todavía se lee como el de quien sigue. Desde que sale la primera, toda persona que sigue tiene que estar a la vista, con su cuerpo o con su nombre, y tiene que leerse quién sigue o cuántas quedan. Una pantalla donde no se ve nada nunca se entiende. El segundo y medio en que alguien se está yendo no cuenta para ningún lado.
   - *En la Ruleta*, se lee el nombre que señala la flecha, en el gajo o entre la gente. Mientras gira rápido no señala a nadie y no se mide.
2. **Quien termina primero en la pantalla es quien ganó.** Sin excepciones. En la carrera, con varios premios, también en el orden en que llegan. Y en el anuncio no se lee a nadie más del mismo tamaño.
3. **El nombre de quien ganó se lee antes de un segundo** del golpe, en segundos de verdad. Con varios premios, hasta que se leen todos. Y sigue a la vista por lo menos dos segundos y medio.
4. **Ese nombre se lee desde el fondo:** 48 px de letra en 1080 y 22 en un celular, la regla de lo principal (`docs/marca.md`).

**Lo que da hoy.** En la primera medida va la parte del juego en que se ve, con la cantidad de personas y de premios a la que peor le va, y lo más largo sin verse. En las otras, la peor corrida. En negrita, lo que no llega.

| Juego | Pantalla | Quién va adelante | Gana quien se ve ganar | Tarda en leerse | Letra |
|---|---|---|---|---|---|
| Carrera de llamas | 1080 | 79 %, 3,6 s | 48 de 48 | 0,48 s | 54 px |
| Carrera de llamas | 390 | 79 %, 4,0 s | 48 de 48 | 0,48 s | **19 px** |
| Sapo | 1080 | 100 %, 0,3 s | 48 de 48 | 0,56 s | 54 px |
| Sapo | 390 | 100 %, 0,3 s | 48 de 48 | 0,56 s | **19 px** |
| Trompo | 1080 | 100 %, 0,0 s | 32 de 32 | 0,47 s | 54 px |
| Trompo | 390 | 99 %, 0,9 s | 32 de 32 | 0,47 s | **20 px** |
| Piñata | 1080 | 97 %, 0,8 s | 48 de 48 | 0,47 s | 54 px |
| Piñata | 390 | **26 %, 26,0 s** | 48 de 48 | 0,47 s | **19 px** |
| Ruleta | 1080 | 92 %, 1,4 s | 48 de 48 | 0,45 s | 54 px |
| Ruleta | 390 | **76 %, 8,6 s** | 48 de 48 | 0,45 s | **19 px** |
| Guajojó | 1080 | 100 %, 0,0 s | 48 de 48 | 0,47 s | 54 px |
| Guajojó | 390 | 100 %, 0,0 s | 48 de 48 | 0,47 s | **19 px** |
| El Toborochi | 1080 | **92 %, 9,0 s** | 48 de 48 | 0,47 s | **43 px** |
| El Toborochi | 390 | **92 %, 9,0 s** | 48 de 48 | 0,47 s | **19 px** |
| Bolillas | 1080 | **53 %, 5,9 s** | 48 de 48 | 0,45 s | **43 px** |
| Bolillas | 390 | **53 %, 5,9 s** | 48 de 48 | 0,45 s | **19 px** |

Medido el 26 de diciembre de 2026 sobre la versión `5847c523ab` del sitio, con la cara nueva y la calidad del 3D de un equipo común (`--calidad` la cambia. La carrera va siempre en la mínima: corren las mismas llamas en los mismos lugares, y en la alta un show de sesenta personas pasa de los dos minutos). La próxima corrida entera se suma al lado, sin borrar esta.

El 31 de diciembre de 2026 se midieron de nuevo, en 390 y con ocho semillas, los dos que cambiaron. En la primera medida, la Piñata pasó a **73 %, 10,4 s** y la Ruleta a 93 %, 1,4 s. En las otras, quedaron igual o mejor. El 1 de enero de 2027 la Piñata quedó en **69 %, 11,6 s**: una parte del piso pasó a nombrar a quienes acaban de atajar, que antes de eso a veces salían sin que se las nombrara, y cada uno de esos nombres se queda hasta medio segundo después de que su dulce llega. La Ruleta siguió en 93 %, 1,4 s. Ese día pasó también el auditor de delatores por la Piñata, sin ninguno: en un celular con cuarenta personas, que es donde hay relevos (188 semillas de 200: las otras no llegaron al final a tiempo en la máquina de las pruebas), y en la pantalla de siempre con dieciocho (173 de 200). Ninguna de sus señales mira a quien acaba de entrar: eso se contó aparte ([pinata.md](juegos/pinata.md)).

**Lo que no llega.** Nada de esto cambia quién gana, el plan ni cuánto dura: es cómo se presenta.

- **Bolillas, en las dos pantallas.** Quien salió conserva su nombre igual de claro que quien sigue, al lado de los demás, desde que empieza el tiro que la saca hasta un segundo y medio después de cruzar la línea. Ahí se desvanece, pero nunca pierde el color, y es la única que hace eso. Con ocho personas se nota más, porque sale alguien cada dos o tres segundos. Alcanza con teñir esa ficha como en el Sapo, el Trompo y la Piñata (`NOMBRE_SIN_COLOR`) cuando la canica cruza la línea.
- **Piñata en el celular, con sesenta personas, en los primeros palos.** En las gradas entran dieciocho. Desde el 31 de diciembre de 2026 quien ataja su dulce le deja el lugar a quien espera, y el piso libre lleva los nombres de quienes siguen y todavía no entraron (`docs/juegos/pinata.md`): se ve a todas en el 69 % del juego, contra un cuarto de antes. Después del primer palo quedan cuarenta y seis, y hasta que quedan unas veinte no entran todas a la vez. Poner más nombres taparía a la gente y a la piñata, así que se queda así. En un equipo sin placa de video pasa en 1080 desde el principio, porque ahí se dibujan doce y en una pantalla ancha no hay relevo.
- **El Toborochi, en las dos pantallas, cuando quedan dos.** En una de sus historias, la Tapada (`docs/juegos/toborochi.md`), las dos últimas quedan sin nombre hasta el cartel, a propósito. El contador también se va, y pasan entre cinco y nueve segundos sin que se lea quiénes son ni cuántas quedan. Se ven sus caras y nada más. Alcanza con dejar a la vista los dos nombres, como en sus otras historias, o por lo menos el contador.
- **El nombre de quien ganó, en el celular y con tres premios.** Pasa en los ocho, porque la escena es la misma: los nombres largos bajan a 19 px y hacen falta 22. Con un premio miden 54 o más. Ya van en dos renglones: alcanza con carteles un poco más anchos.
- **El Toborochi y Bolillas en 1080, con sesenta personas y tres premios.** Ahí los carteles del podio son más angostos que en los otros seis y un nombre largo baja a 43 px, de 48. Es el mismo arreglo.

**La carrera pasa con lo justo, y es a propósito.** En la recta final se la mira de frente, todos los nombres miden lo mismo y no se sabe quién va primera durante tres segundos y medio: `scripts/medir-sorpresa.mjs` exige que nadie lo adivine. Con ocho personas ese rato es un quinto de la carrera. Fuera de él, el nombre destacado es el de la que va adelante el 98 % del tiempo en 1080, y siempre en el celular.

**Que falle cuando tiene que fallar.** `--romper` rompe el juego a propósito y comprueba que se ponga en rojo su medida y ninguna otra: `ganador` (quien termina primero en la pantalla no es quien ganó), `colado` (se anuncia también a alguien que no ganó), `adelante` (quien va adelante se ve igual que los demás), `vacia` (no se ve nada), `tarde` (el nombre sale tarde) e `ilegible` (sale chico). Si esa medida ya estaba en rojo sin romper nada, no prueba nada y sale mal: en Bolillas, `adelante` y `vacia` van con `--gente 60`. Sin navegador están en `scripts/lib/comprension.test.mjs`.

**Lo que ya se sabe no tapa lo nuevo.** Lo de arriba en negrita está, con su número, en `scripts/lib/comprension-conocidas.mjs`. El auditor lo informa y no sale con error. Si un número empeora, o si falla otra cosa, sí. Cuando un juego se arregla, su renglón se saca. Que gane quien se ve ganar y que su nombre se lea a tiempo no se pueden anotar ahí.

**Lo que no mide.** Si el juego emociona, si los colores ayudan o si algo tapa una cara. El nombre de quien ganó se mide en la escena fija, con la lista de ejemplo: sin el premio escrito, sin el logo de quien organiza, sin premios que salen de a uno y sin nombres de treinta letras o más. El dibujo de respaldo en dos dimensiones (`--motor 2d`) se juzga solo por los nombres y el contador, porque ahí no hay cuerpos que leer, así que tampoco dice quién termina primero. De la Ruleta queda solo el nombre de quien ganó. Lo que no se puede medir se dice y no cuenta. El motor anterior no se mide: no dice qué pasa en su juego y nadie lo ve.

## El auditor de mezcla

```bash
node scripts/audit-mezcla.mjs <juego>      # o "todos"; --sin-musica mide solo los efectos, --motor pixi los mide en 2D
```

El auditor de sonido mira la partitura de los efectos. Este escucha la señal: engancha la salida de WebAudio antes de que cargue la página, junta las muestras de la escena fija de punta a punta y mide con las reglas de la radiodifusión (ITU-R BS.1770, EBU R128). Y hace de persona, para medir la música que la sala escucha de verdad: sin un toque de la persona las pistas de archivo no bajan fuera de la máquina de quien mide, así que hace el gesto con una tecla que nada usa (F15, o un clic en un punto libre si la tecla no alcanza) viajada por el protocolo del navegador. Si la escena fija no pidió la pista de un juego que trae una (en un navegador sin WebGL la escena corre en el motor anterior, y ese camino no la pide), descarta esa medición y mide con la demo, que pasa por el sorteo real y la pide en cualquier motor. Si la pista llegó tarde a la gracia de 1,5 s, calienta la caché del navegador con una página corta (los archivos van immutable) y mide una vez más. La línea de "música de archivo" dice cómo terminó: sonando al cerrar, tocó el sorteo, sin pistas bajadas o con el aviso de la caída.

- **Que nada recorte** y que el pico real (sobremuestreado ×4) quede debajo de −1 dBTP.
- **Que todos suenen parejo**: la sonoridad integrada de cada uno a ±3 LU de la mediana, para que quien organiza no toque la perilla entre un sorteo y otro.
- **Que ningún tramo de 3 s salte** más de 7 LU sobre la integrada.
- **El parlante de un proyector**: la mezcla pasada por un paso alto de 150 Hz no puede perder más de 3,5 LU, y por uno de 300 Hz, más de 6. La primera medición dio de 4,1 a 4,9 LU de pérdida a 150 Hz en los doce juegos: el bajo y los bombos vivían por debajo de lo que reproduce una laptop. Con los armónicos nuevos quedó entre 2,6 y 3,5, y el ganador pasó a sonar entre 6,5 y 50 LU más fuerte que el medio segundo de antes (antes, entre −4 y +6 en los juegos con la música andina).
- **El golpe del ganador**: el medio segundo después del cartel tiene que sonar al menos 2 LU más fuerte que el de antes.

Los umbrales del parlante y del golpe no tienen norma: salen de la investigación del audio y se calibran con lo que hoy suena bien.

### Qué revisar con el parlante de la sala (#756)

**Guajojó y Toborochi superaron el límite de 7 LU en tres segundos.** Pasaron 8 de 8 juegos en el auditor de efectos y 54 de 56 comprobaciones de mezcla. No hubo recortes. Antes de ajustar volúmenes, escuchar esos dos tramos con el parlante del evento y comprobar que el anuncio siga destacándose.

Medición local de `8d22771b` con Chromium 153, sin acceso a la red externa. El selector ya tiene ocho juegos: Bolillas también entra en la comparación de sonoridad. La escena fija muestra tres premios de ejemplo. En Carrera y Piñata se oyó el respaldo, no las pistas de archivo del sitio.

Con la compilación local servida en el puerto 4173:

```bash
node scripts/audit-sound.mjs todos --nw 3 --base http://127.0.0.1:4173
node scripts/audit-mezcla.mjs todos --nw 3 --base http://127.0.0.1:4173
```

El hueco es el mayor intervalo entre efectos, no un corte de música. Las pérdidas simulan dos parlantes que no reproducen los graves. El salto mide cuánto supera el tramo de tres segundos más fuerte a la sonoridad integrada. El golpe compara el medio segundo anterior y el posterior al cartel. Para decidir qué revisar vale el resultado del auditor antes de redondear.

| Juego | Hueco (s) | LUFS | Pico (dBTP) | Muestras recortadas | Pérdida a 150 Hz (LU) | A 300 Hz (LU) | Golpe (LU) | Salto (LU) | Qué revisar |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Carrera | 3,2 | -25,2 | -2,1 | 0 | 2,3 | 3,4 | 12,7 | 6,0 | Sin ajuste indicado. |
| Sapo | 2,2 | -25,2 | -2,2 | 0 | 2,2 | 3,4 | 13,2 | 6,0 | Sin ajuste indicado. |
| Trompo | 0,8 | -25,2 | -2,2 | 0 | 2,2 | 3,3 | 5,8 | 6,4 | Sin ajuste indicado. |
| Piñata | 2,0 | -25,2 | -2,2 | 0 | 2,2 | 3,3 | 12,8 | 6,1 | Sin ajuste indicado. |
| Ruleta | 2,9 | -25,0 | -2,2 | 0 | 2,2 | 3,4 | 9,4 | 5,7 | Sin ajuste indicado. |
| Guajojó | 1,6 | -26,9 | -1,9 | 0 | 1,4 | 2,4 | 19,8 | 7,9 | Revisar el salto de volumen. |
| Toborochi | 2,1 | -26,5 | -2,1 | 0 | 2,1 | 3,0 | 7,0 | 7,2 | Revisar el salto de volumen. |
| Bolillas | 1,9 | -25,3 | -2,2 | 0 | 2,1 | 3,1 | 7,5 | 6,0 | Sin ajuste indicado. |

**Falta la escucha en sala.** Para cada juego, anotar qué se oyó mal en el último evento, en qué momento, con qué parlante y desde qué lugar de la sala. Con gente hablando, ¿se distingue el anuncio de quien ganó sin subir el volumen entre sorteos? Los filtros no reproducen las conversaciones ni la acústica del lugar.

## Las notas se sueltan, y la resta que lo comprueba

Cada nota arma sus piezas de audio, y el navegador las recorre mientras sigan conectadas, suenen o no. Por eso **todo lo que arma una fuente de sonido anota su salida** con `soltarAlTerminar` (`src/sonidos/suelta.ts`), que la desconecta un cuarto de segundo después de su última parada. En la música va solo, porque todo instrumento llega al bus por `alBus`. Si un instrumento nuevo se lo saltea, falla `src/sonidos/suelta-todo.test.ts`.

```bash
CDP_PORT=9783 node scripts/audit-musica-identica.mjs --antes <commit>
```

Para un cambio en el motor de sonido que no tiene que oírse: toca siete piezas sin parlante (la carrera, el trompo, la chovena, la de noche, una de las que se eligen escuchando, una que se corta a la mitad y los efectos) con el código de ese commit y con el de la carpeta, y las resta muestra por muestra. Pasa hasta 3e-5 de diferencia. Después corta las notas a propósito y exige que se note.

Con qué suena un juego baja de a un escalón: la pista de archivo, la que se arma nota por nota, la que ya está grabada si el aparato no llega, y silencio si el navegador no deja sonar. Lo prueba `src/music-respaldos.test.ts`, y `comoSono()` (`src/musica/como-sono.ts`) dice cuál fue y si algo cortó el audio.

## El auditor exigente

```bash
node scripts/audit-rigor.mjs <juego>      # o "todos"
```

Las dos auditorías de arriba comprueban que el juego no decida nada y que el sorteo cierre. Esta mide lo que antes estaba en la lista de "revisalo vos a ojo", y que por estar ahí se revisaba poco.

**Cómo lo logra.** Antes de que cargue la página cambia el reloj: cada cuadro de animación avanza exactamente un sesenta y cuatroavo de segundo, sin importar cuánto tardó de verdad, y adentro de la página se toma una huella de la pantalla cada seis cuadros (una grilla de 32 por 18 en grises). Así dos corridas se comparan cuadro contra cuadro, y lo que se mide no depende de lo cargada que esté la máquina. Corre sin red, con la escena fija de `?pose=<juego>`, y cada juego se corre once veces: dos iguales, tres saltando, dos duraciones más, en celular, en tema claro, y con dos y con doscientas personas.

Un sesenta y cuatroavo y no un sesentavo porque un sesentavo no es exacto en binario: sumado cuadro a cuadro, la resta entre dos marcas de tiempo dependía del instante en que arrancaba el juego, y en un juego con física, como el Pasanaku, eso movía un píxel de vez en cuando entre dos corridas iguales. Era un error del reloj del auditor, no del juego.

Para afinar un caso sin correr las once: `node scripts/audit-rigor.mjs <juego> --gente 2` corre una sola escena con esa cantidad de personas y deja la corrida escrita. Con `--volcar`, la auditoría completa escribe todas las corridas y no sólo la primera.

| Comprobación | Qué se mide | Por qué |
|---|---|---|
| La misma ronda dibuja los mismos cuadros | Las huellas de dos corridas, una por una. Si difieren, dice cuándo y en qué parte de la pantalla | Es la promesa de la animación reproducible. Encontró los avatares, que se decodificaban cuando el navegador quería, y los adornos que giraban con la hora de la página en vez de la del juego |
| El juego no llama a `Math.random()` | Se envuelve la función y se cuentan las llamadas mientras el estadio está a la vista | La regla de siempre, ahora comprobada |
| Nunca pasan más de 4 s sin que cambie la pantalla | Cuánto cambió la huella contra la de medio segundo atrás | Desde el fondo de la sala, una pantalla que casi no cambia es una foto. Encontró el armado de la constelación y la mesa final del Cierre de Libro |
| Un hecho nuevo cada 2,5 s, y nunca 4 s sin ninguno | Cada sonido que arranca, cada línea nueva de los subtítulos y cada salto de la pantalla después de un rato quieta | Encontró el tercer apretón del Pasanaku: cuatro segundos de zumbido parejo |
| Los subtítulos no tartamudean | Dos líneas a menos de tres décimos | Encontró el nudo del Pasanaku cambiando de frase ocho veces seguidas |
| Ningún cuadro queda vacío | Huellas de un solo gris | |
| Corre fluido | Tiempo real de cada cuadro: 30 por segundo o más, y el 95% en menos de 80 ms | Los cuadros en que el auditor lee el lienzo entero no cuentan |
| El nombre del ganador se lee desde el fondo | Alto de la tinta dentro del cartel: 4,5% del alto de la pantalla o más | A 720 son 32 píxeles, que a un cuarto de escala siguen siendo ocho |
| La tinta del cartel contrasta 4,5:1 o más | Luminancia medida de la tinta contra el fondo del cartel | Un proyector lava el negro |
| Al terminar no queda nada corriendo | Bucles de animación de más, estadio oculto, scroll devuelto, sin pantalla completa | |
| Saltar al 10%, al 50% y al 90% cierra | Que el estadio se vaya antes de seis segundos reales, sin bucles ni excepciones | El cartel se sostiene tres a propósito |
| Dura lo que se eligió | Rápido, normal y épico contra 20, 38 y 45 segundos, con 20% de margen | |
| En celular y en tema claro | Las mismas medidas donde más se rompen | |
| Con dos y con doscientas | Que cierre, se mueva, fluya y el cartel se lea, con `?n=2` y `?n=200` (la ruleta también llega a doscientas: desde el 21 de octubre ya no tiene tope de veinticuatro) | Contesta la pregunta que antes era "revisalo vos". Con dos personas encontró la Constelación con el cielo casi vacío en el armado y en los saltos finales, y el único apretón del Pasanaku con un tirón cada cuatro segundos |

Para medir el cartel, `drawWinnerPlate` anota en el lienzo el rectángulo donde lo dibujó. Buscarlo por el color no alcanzaba: el aguayo del Pasanaku tiene una franja del mismo amarillo, y el auditor la medía como si fuera el cartel.

Cada corrida deja en `docs/capturas/rigor/<juego>-corrida.json` cuándo sonó algo, qué dijeron los subtítulos y cuánto cambió la pantalla en cada décimo de segundo, para mirar un hueco sin volver a correr nada.

## La duración

El selector de duración **apunta a una cantidad de segundos**, no multiplica. `PACES` en [`src/state.ts`](../src/state.ts) dice cuánto tiene que durar el show (`rápido 20 · normal 38 · épico 45`; normal era 30 y épico 42 hasta el 17 de octubre de 2026) y cada juego declara cuánto dura sin estirar con `setGameLength(nominal, fijo)`:

- `nominal` son los **segundos de juego** hasta el revelado, que sí se estiran.
- `fijo` son los **segundos reales** que no se estiran nunca porque le hablan a una persona: los tres del sostén del cartel del ganador, y los tres de la cuenta regresiva de la carrera. Lo que tarda alguien en leer un nombre proyectado no cambia porque se elija una duración más larga.

De ahí sale `paceFactor()`, acotado entre ×0,55 y ×2,2.

Era un multiplicador fijo (`0,8 / 1,4 / 2,2`) y el problema no era el número sino la idea: los seis juegos no duran lo mismo sin estirar, así que el mismo botón entregaba una carrera de 23,5 segundos y un Cierre de Libro de 9,3. No había ninguna posición del selector en la que los seis duraran algo parecido.

**El tope de ×2,2 no es negociable.** Más que eso no es más emoción, es cámara lenta: la ruleta tenía dos segundos de crucero en los que la imagen es un borrón, y multiplicarlos por tres y medio son ocho segundos de nada. Un juego que topa ahí **necesita más contenido, no ir más despacio**. Por eso la ruleta pasó de 7,65 a 17,2 segundos nominales acortando el borrón y alargando la frenada, el Cierre de Libro llegó a seis pasadas y al Pasanaku se le dio tiempo al tejido de los hilos y al apretón.

Cuando el selector tenía doce juegos, el auditor exigente midió treinta segundos en "normal" en todos; desde el 17 de octubre de 2026, "normal" son treinta y ocho (`PACES`, arriba).

**La carrera dura según cuánta gente corre** (desde el 25 de octubre de 2026). "Normal" no son 38 segundos sino lo que dice `normalCarrera(n)` en [`src/duraciones.ts`](../src/duraciones.ts), que sale del plan (`carrera-duracion.ts`): 31 con 8 o menos, de 39 con 9 a 78 con 30, y de 71 a 84 con tandas (31 a 200), nunca más de 90 con la tarjeta de "cómo se juega" adentro, porque cuanta más gente hay más tiene para mostrar (las echadas, las tandas). Rápido es el 90 % (no menos de 20) y épico un 18 % más: por debajo del 90 % las echadas caen a menos de 1 s y los carteles de los nombres bajan de los 3 s que hacen falta para leerlos (por eso duran 3,7 s del plan). Sigue siendo contenido y no cámara lenta: el estiramiento de cada ritmo queda entre ×0,82 y ×1,45. El juego lo declara con el tercer argumento de `setGameLength` y el selector lo muestra (`paceSeconds` mira la lista sellada). Los auditores prometen lo mismo: `audit-rigor` lleva la tabla (una prueba la compara con la función) y mide con la lista de ejemplo y con 30.

**El momento decisivo y el show a horario (desde el 16 de noviembre de 2026).** El celular de quien mira juega a la par de la sala (`docs/architecture.md`, D-25) y no pasa del momento decisivo de su juego hasta saber que la sala ya lo pasó. Cada juego lo dice con los hechos de su plan, en su propio reloj (`S.decisivoEn` del estadio, y en el kit `plan.decisivo`), con lo que hay en [`src/games/pixi/decisivo.ts`](../src/games/pixi/decisivo.ts). En la carrera, 3 s antes de la meta (antes la ganadora es una más). En el trompo, el amague del último choque. En la piñata, la rotura. En la ruleta, el último tramo. En La Entrada, el salto que cae. En el Guajojó, el último silencio o el susto de la ganadora. En el Toborochi, el colibrí o, con varios premios, la ráfaga que deja en el árbol solo a quienes ganan. En el sapo, la primera argolla que entra. En la chovena, el corte de la final. En el teleférico, la última parada. Con varios premios, además, lo primero que nombra a alguien con premio: quien se va con su premio o la salida que deja solo a premiados. Un juego nuevo tiene que decir el suyo: sin decirlo, el estadio usa la mitad del juego. `decisivo.test.ts` lo comprueba con los hechos de cada plan, muchas semillas, todos los arcos y 1, 2, 3 y 8 premios, también en la ruleta: con varios premios en un solo show gira una vez por premio, y los giros que siguen arrancan después de la marca del primero, así que su momento decisivo es el mismo con uno o con tres (issue 424). Con horario (la sala lanzada desde la espera y el celular), el estadio cuenta el juego desde la hora fijada y reparte cada cuadro en pasos de 0,05 s: una pantalla lenta ya no estira el juego, y el 3D se dibuja una vez por cuadro. Sin horario (la demo, el ensayo, los auditores) el estadio es el de siempre.

**La tarjeta de "cómo se juega" entra en el mismo total.** Desde el 4 de octubre de 2026, antes de cada juego de un sorteo de verdad o de una demo, una tarjeta a pantalla completa dice el nombre del juego, la regla en una frase, cuántos participan y que el ganador ya salió del número público ([`src/ui/gamecard.ts`](../src/ui/gamecard.ts)). Dura 3,5 segundos, se salta con un toque, y sus segundos salen del total con `setCardSeconds`: "normal" sigue siendo treinta, tarjeta incluida (medido: 30,0 a 30,2 en el motor nuevo). La escena fija de `?pose=`, la de los auditores y las capturas, no la muestra, así que lo que mide el auditor exigente es el juego solo.

## El sonido

Todo el sonido sale de [`src/sound.ts`](../src/sound.ts). Los juegos disparan osciladores (`beep`, `beepFor`, `hum`, `wind`, `fanfare`) y, desde el 4 de noviembre de 2026, el banco de [`src/sonidos/banco.ts`](../src/sonidos/banco.ts) hace sonar un archivo en lugar del oscilador cuando el disparo se parece a uno que tiene archivo ([abajo](#los-sonidos-de-archivo)). La partitura sigue siendo de osciladores y de la escala: lo que sigue vale para las dos cosas. Eso trae tres reglas que no son gusto sino límite del aparato y del oído, y que existen porque durante un tiempo no estuvieron escritas y los seis juegos se degradaron a la vez.

**Registro.** El parlante de un proyector, de un portátil o de una barra de sala chica se cae por debajo de unos 120 Hz y se vuelve un silbido fino por encima de unos 3 kHz. El rango útil son los **grados 0 a 20 de `note()`**, o sea 131 Hz a 2093 Hz. Lo que está fuera de ahí está escrito y no se oye: hubo golpes de clímax a 70 y a 90 Hz que nadie escuchó nunca.

**Volumen.** Una sala con cincuenta personas tiene un piso de ruido de 60 a 70 dB. Fondo 0,02 a 0,03; eventos 0,04 a 0,06; clímax 0,08 a 0,12. **Nada por debajo de 0,02**: llegó a haber sesenta y seis sonidos a 0,008 y 0,016, todos por debajo del murmullo.

**Duración.** Por debajo de unos 40 ms el oído no percibe altura, oye un clic. Un clic está bien como clic, pero no sirve para melodía.

Y cuatro obligaciones:

- **Todas las alturas con `note(grado)`.** La pentatónica no tiene semitonos, así que cualquier par de notas suena bien junto. Sumar hercios sueltos (`f0 + k * 12`) da intervalos que se achican al subir y el oído lo escucha como una máquina contando.
- **Lo que tiene que durar una fase va con `beepFor`,** que mide en segundos **del juego**. `beep` mide en segundos reales, y el selector de duración divide el `dt`: un zumbido de 0,7 s puesto a tapar un apretón de 1,4 s dejaba 2,4 s de silencio en modo épico, justo en el momento de más tensión.
- **Lo que le habla a una persona va en segundos reales:** la cuenta regresiva y el sostén del cartel del ganador. Lo que tarda alguien en leer un nombre proyectado no cambia porque el organizador elija "épica". El cartel se sostiene 3 segundos reales; menos que eso corta la reacción de la sala por la mitad.
- **Los adornos del final van después de la fanfarria,** a +520 y +700 ms. Dentro quedan enmascarados por notas que suenan al doble de volumen.

El silencio también es sonido. `audit-sound` marca los huecos de más de 4 s (la escena se siente muerta), pero **el cuarto de segundo sin nada que termina en el golpe es a propósito** y no cuenta como defecto: lo que se le pide (de 0,2 a 0,6 s) lo mide [el ritmo de los hechos](#el-ritmo-de-los-hechos).

### Los sonidos de archivo

**Apagados desde el 4 de noviembre de 2026** (`ARCHIVOS_PRENDIDOS` en `banco.ts`): la primera tanda se subió sin que nadie la escuchara y, escuchada, no estaba a la altura. Mientras no haya un banco elegido con oídos, los juegos suenan con los instrumentos de siempre y la música de archivo ni se pide. `?sonidoarchivo=1` los prende para escucharlos; `audit-sound --con-banco` lo agrega solo.

Los juegos no se tocaron: ninguno dice qué está pasando, todos disparan `beep(frecuencia, duración, onda, volumen)`. El banco mira esos cuatro datos (más el grado de la escala) y decide, en tres capas:

1. **Las reglas del juego** (`JUEGOS_CON_BANCO` en `banco.ts`): una firma (onda, rango de volumen, de duración y de grado) que identifica un momento de un juego y apunta a su efecto: el casco de la llama, el palo contra la piñata, el choque de los trompos, la ficha que cae en la boca del sapo, la clavija de la ruleta, el bombo de Oruro, el cable del teleférico, el grillo del Guajojó. Una regla puede apagar los disparos vecinos que ya van dentro del archivo (la rotura de la piñata trae la lluvia de caramelos). Cada juego tiene además el efecto de su ganador, que reemplaza el acorde de `fanfare()`.
2. **El golpe**: todo remate grave y fuerte suena a impacto.
3. **Las voces**: lo demás suena con un instrumento de verdad en lugar de la onda (kalimba por el triángulo, madera por el cuadrado, campana por el seno, zampoña por el diente de sierra), afinado con la velocidad de reproducción para que la nota siga siendo la de la escala. Cada instrumento tiene una nota grave y una aguda (`-lo` y `-hi`), con su altura medida en `src/sonidos/archivos.ts`.

Lo que no cambia: el reloj del juego manda y no hay azar (la variante de un efecto sale de un contador que se reinicia con cada sorteo, así que la misma ronda suena igual); los archivos pasan por el mismo bus que los osciladores, así que el silenciador, el techo y el paso bajo valen igual; con `?instant=1`, movimiento reducido o la demo todo se comporta como antes. **Si el archivo no llegó** (sin red, todavía bajando, ahorro de datos o `prefers-reduced-data`) suena el oscilador de siempre, sin error ni hueco. Los archivos de un juego se piden cuando se sabe qué juego es (`sonidoDelJuego` en `draw.ts`), antes de la tarjeta de "cómo se juega", y pesan menos de 450 KB por juego, voces comunes incluidas (mp3 mono a 64 kbps, efectos de 3 s o menos).

**La música de archivo es opcional y no viaja con el repositorio** (`public/sonidos/LICENCIA.md`). Llega por pistas por secciones (entrada, cuerpo, subida, golpe y festejo), solo para los juegos de `src/sonidos/pistas-lista.ts` (hoy la carrera y la piñata), y la encadena `src/sonidos/pistas-enganche.ts`. En tinkazo.app (y www.tinkazo.app) las pistas bajan de nuestro servicio (m.tinkazo.app), que solo las entrega al sitio. Con `?musica=sintetizada` en una pestaña, `VITE_MUSICA=sintetizada` para todos, ahorro de datos o cualquier falla de la red, suena la música de osciladores. Las camas de 24 segundos de antes (`<juego>.mp3`) ya no existen. La chovena nunca usa música de archivo: sus bailarines pisan en el tiempo de su propia música.

Cómo se regeneran los sonidos: [`public/sonidos/PROMPTS.md`](../public/sonidos/PROMPTS.md) y `scripts/sonidos/` (`generar.mjs` baja las variantes del servicio, `procesar.py` elige, normaliza, codifica y escribe `archivos.ts`). `pnpm test` mira que todo lo que el banco nombra exista, que los pesos entren y que no haya música en el índice.

**Los auditores** miran lo mismo con archivos: `audit-sound` engancha también `AudioBufferSourceNode`, y un archivo lleva anotada la nota que reemplaza (`__beep`), así que la afinación, el registro, el volumen, los huecos y los golpes repetidos se miden igual; cuenta cuántos disparos sonaron con archivo y, con `--con-banco`, exige que haya sonado el banco. `audit-mezcla` no cambia (mide la señal), y con `--grabar <carpeta> --etiqueta antes|despues` guarda en un WAV los 20 segundos que terminan 4 s después del cartel del ganador, para escuchar lo mismo antes y después de un cambio de sonido.

### Las candidatas de sonido de la carrera (6 de noviembre de 2026)

La dirección de la carrera (sección 8) pide un sonido elegido con oídos, no con auditores: seis piezas (la música, los pasos, echarse, los obstáculos, el final con su silencio, el festejo), cada una con tres candidatas sintetizadas con el motor de siempre (`src/sound.ts` y `src/music.ts`), más "el de hoy". Una candidata es un dato (`src/sonidos/carrera.ts`): una lista de voces (notas de la escala, soplos de ruido filtrado, bombo, charango, zampoña, palmas) o, en la música, un arreglo (ritmo de 100, 112 y 124 golpes por minuto, qué capas suenan, cómo rasguea el charango). Todo es de la pentatónica de la menor, que es la de do mayor de los efectos; no hay campanas ni voces de animal.

**Mientras no se elija, suena lo de hoy.** `src/sonidos/carrera-elegidas.ts` dice qué suena en cada pieza (`hoy`, `a`, `b`, `c` o `base`, que es lo de hoy con el ritmo nuevo y el silencio antes del golpe) y hoy todo es `hoy`. Con `?auditar=...&sonido=pasos:b,musica:a` la carrera suena con esas candidatas, para que `audit-sound --sonido pasos:b` y `audit-mezcla race --sonido musica:a` las midan en la carrera de verdad. Sin `?auditar` la dirección no cambia nada.

Lo que se puede medir sin oídos, por candidata y sobre el audio renderizado (`scripts/sonidos/carrera-juicio.mjs`): sonoridad de la música en −18 LUFS con 2 de margen, pico real de −1 dBTP o menos y ninguna muestra recortada, 3 LU o menos de pérdida en un parlante que corta en 150 Hz y 6 o menos en 300 Hz, el silencio de antes del golpe bajo −50 dBFS, el golpe de 6 a 10 LU sobre la música de la recta, el festejo de 2 a 3 s y una sola fanfarria. Que una candidata cumpla no dice que suene bien: eso lo decide quien escucha.

```bash
# Renderiza cada candidata a un WAV con el mismo motor (Chrome sin interfaz, sin el sitio construido)
CDP_PORT=9770 node scripts/sonidos/carrera-render.mjs --salida <carpeta>
node scripts/sonidos/carrera-medir.mjs --carpeta <carpeta> --sugerir   # mide y juzga; escribe medidas.json
node scripts/sonidos/carrera-calibrar.mjs --carpeta <carpeta>            # ajusta src/sonidos/carrera-niveles.ts; se repite hasta que cumplan
# Las rutas de la página de escucha se piden: TINKAZO_ESCUCHA=<carpeta> (con render/, salida/ y video-base.mp4) o --render, --salida y --video
node scripts/sonidos/carrera-armar-escucha.mjs                           # un video por candidata para la página de escucha
node scripts/sonidos/carrera-aplicar.mjs [--simular]                     # aplica lo que se eligió en la página
# En la carrera de verdad (sitio construido y servido), una candidata por vez o una combinación
CDP_PORT=9770 node scripts/sonidos/carrera-auditar.mjs --base http://localhost:4770 --salida <carpeta> [--solo pieza[:candidata]] [--sin-hoy] [--combo musica:a,final:c]
```

El límite de `audit-mezcla` de "ningún tramo de 3 s salta más de 7 LU" solo tiene sentido con la música nueva en −18 LUFS: con la de hoy (−30) cualquier golpe o festejo nuevo lo pasa. Por eso las candidatas de efecto se miden también combinadas con una música elegida (`--combo`), que es como suenan en el show.

`carrera-aplicar` lee `elecciones.json` de la página de escucha (con `--elecciones <archivo>` o con `TINKAZO_ESCUCHA=<carpeta>`; sin ninguna de las dos se detiene con un mensaje) y reescribe `carrera-elegidas.ts`. Después hay que correr `pnpm typecheck`, `audit-sound` y `audit-mezcla` de la carrera y revisar el cambio antes de subir. El final propio (el bombo que crece desde tres segundos antes del cruce, el clic, el corte de la banda y el silencio hasta el golpe) lo programa `programarFinal` desde `carrera-show.ts` en `tCrown`: cuando la ronda del tiempo de la foto mueva el golpe, solo cambian `TIEMPOS_FINAL` y ese punto.

**El bombo y el bajo para parlante chico.** `MEZCLA_GRAVE_PARLANTE_CHICO` (`src/music.ts`) baja el seno del bombo, del kick y del triángulo del bajo y sube su cuerpo y la sierra, para que se sigan oyendo en un proyector; a cambio la música suena cerca de 1 LU más baja. Como nada de lo que se oye hoy cambia sin que alguien lo escuche, esa mezcla solo suena con el arreglo de una candidata de la carrera y en las bandas de las candidatas de efecto; sin ellas, la música de los diez juegos usa `MEZCLA_GRAVE_DE_HOY`, los valores de producción (`src/music-mezcla.test.ts` fija los dos). La página de escucha trae un par aparte, "El bombo y el bajo" (clave `carrera:bomboBajo`): si elige "parlante chico", `carrera-aplicar` escribe `BOMBO_Y_BAJO = "chico"` en `carrera-elegidas.ts` y la mezcla pasa a valer también sin candidatas, en la música de los diez juegos; si elige "hoy", queda condicionada. `carrera-render.mjs` renderiza el par (`bomboBajo/hoy.wav` y `bomboBajo/chico.wav`, catorce segundos de la música de hoy) y `carrera-armar-escucha.mjs --solo pieza,pieza` rearma solo esas tarjetas.

## La pestaña escondida

El caso real de un meetup: quien organiza cambia a Zoom o a WhatsApp en el medio del show y vuelve. El navegador frena una pestaña que no se ve: no hay cuadros de animación y los temporizadores pasan a uno por segundo.

**Cómo se porta el show.** Se frena y sigue. El bucle del estadio (`stage.ts`) acota el tiempo de cada cuadro a 0,05 s, así que la hora del juego no corre mientras la pestaña está escondida y, al volver, sigue desde el mismo punto. El golpe no puede caer escondido ni saltarse: el show dura lo de siempre más lo que estuvo escondida (medido, 10 s escondida suman 10,0 a 10,4 s), el cartel se ve entero y el ganador es el del plan. Lo único que corría con el reloj de la página era la música: su secuenciador (`tick` de `src/music.ts`) es un temporizador de 40 ms, y a un tic por segundo programaba de golpe todo lo atrasado, un racimo de unos setenta sonidos por segundo mientras estaba escondida y, según en qué punto del segundo se volviera, otro al volver. Desde el 2 de noviembre de 2026 salta en silencio los pasos que quedaron más de 40 ms en el pasado y retoma en el que corresponde a la hora.

**En un equipo lento.** El secuenciador programa la música por delante de la hora del audio: 0,22 s en un equipo normal. Con ahorro de batería o en un celular lento un cuadro tarda 200 o 300 ms, la página no corre el temporizador mientras dibuja y lo programado se acababa antes del próximo tic: la música sonaba y se paraba (pasaba también en tinkazo.app). Desde el 5 de noviembre de 2026 el margen mira cada cuánto llegan los tics (`src/music-margen.ts`): si llegan tarde sube a una vez y media ese intervalo, hasta un segundo como mucho, y si vuelven a llegar a tiempo baja de a poco a 0,22 s. El costo: en un equipo lento la música responde al relator hasta ese margen más tarde. Con la pestaña escondida el margen se queda en 0,22 s y el show se porta como arriba.

**La comprobación.** El grupo `pestaña` de `audit-rigor`, con el reloj de verdad y sin red (la escena fija). Por juego, tres corridas: una de control, otra que esconde la pestaña 10 s al 50 % del show y otra que la esconde justo antes del golpe. Esconder es abrir una segunda pestaña y pasarla al frente. Exige:

| Comprobación | Qué se mide |
|---|---|
| Se esconde, se vuelve y el show cierra solo | `visibilitychange` a escondida y de vuelta, y el estadio se va |
| El ganador en pantalla es el del plan | El cartel apareció y lo último que dijo el relator nombra al ganador de la escena |
| Cero excepciones | Las de la página y las no atrapadas |
| El cartel está a la vista y se queda su tiempo normal | Que no se apague antes de cerrar, y que lo que lo vio la sala (sin contar el rato escondida) sea al menos el 90 % de lo que dura sin esconder nada |
| Sin ráfaga de sonidos atrasados | A lo sumo 3 sonidos que arranquen más de 250 ms en el pasado de la hora del audio, desde que se esconde hasta medio segundo después de volver. Se cuentan los atrasados y no todos: la música sola mete unos treinta y cinco osciladores por medio segundo. Con 250 ms no cuenta el tirón suelto del hilo (un paso, hasta 0,22 s), y sin el arreglo de la música el racimo sí: de 300 a 550 en 10 s, con atrasos de 0,3 a 1,1 s |

```bash
node scripts/audit-rigor.mjs <juego> --solo-pestana            # solo este grupo, con el ritmo rápido
node scripts/audit-rigor.mjs <juego> --solo-pestana --pestana-ritmo normal
node scripts/audit-rigor.mjs <juego> --pestana-capturas <carpeta>   # tres imágenes por escondida
node scripts/audit-rigor.mjs todos --sin-pestana                # el resto, sin este grupo
```

Las pruebas de la lógica de juicio, sin red, están en `scripts/lib/pestana.test.mjs`. Lo que no cubre: el Chrome del auditor va silenciado, y un Chrome de verdad no frena los temporizadores de una pestaña que está sonando; Safari y Firefox sí los frenan. Para el efecto se mide el peor caso. Tampoco mira el celular con la pantalla apagada ni una escondida más larga que 10 s.

## El director de emoción

Un juego que cuenta el resultado con parámetros se ve como una simulación. La carrera de llamas era eso: cada llama con una velocidad que subía y bajaba sola, todas con el mismo paso, y el ganador remontando siempre desde atrás al 80%. Nadie tropezaba, nadie se plantaba, no había duelos ni llegadas por una nariz, y a los dos sorteos la sala ya sabía mirar a la última.

[`src/games/drama.ts`](../src/games/drama.ts) escribe la **historia** antes de que el juego arranque, sembrada con la ronda como todo lo demás, y el juego la actúa en su idioma. Nada de esto decide nada: el ganador llega dado, y la historia se escribe alrededor de él.

**El arco del ganador**, uno de cuatro, para que el final no se adivine:

| Arco | Qué pasa |
|---|---|
| Remontada | Viene de atrás y pasa a todos al final |
| Susto | Va adelante, tropieza cuando más cómodo iba, queda atrás y recupera |
| Duelo | Mano a mano con la rival desde la mitad; gana por una nariz, con foto y cámara lenta |
| Tapada | Dos se pelean adelante, una le escupe a la otra, y la que nadie miraba se cuela |

**Las historias chicas del resto**, de una a tres según cuánta gente hay: una que se planta (terca como llama), una que tropieza, una que pega un pique y se desinfla, una que le escupe a la de al lado. Se reparten con separación mínima, así que siempre pasa algo, y cada persona es un personaje: se recuerda "la de Jorge que se plantó", no "el carril cuatro".

**La tensión**, una curva de 0 a 1 que sube despacio, tiene un escalón en la mitad y se dispara en el último cuarto. La usan los efectos, la música y los subtítulos: la misma curva para todos.

Cómo lo actúa la carrera: cada llama sigue un camino planificado (la línea de base más una ventaja propia, con puntos de control) y tiene **su propio reloj**, que se detiene cuando se planta, se frena un instante al tropezar y se adelanta en un pique. El reloj nunca corre para atrás, así que nadie retrocede, y el de la ganadora termina en hora: llega a la meta justo cuando se acaba la carrera. Como todo es función del tiempo, la misma ronda dibuja los mismos cuadros y saltar sigue funcionando.

Y el cuerpo cuenta lo que le pasa a cada una: el paso de las patas sale de lo que corre de verdad (quieta no las mueve), y cada pata tiene rodilla, que se dobla cuando va hacia adelante y se estira al apoyar, se inclina al picar, se tambalea con polvareda al tropezar, levanta la cabeza con un "!" al plantarse, y la escupida cruza al carril de al lado. En un celular, donde los carriles son finitos, cuenta la carrera una **tabla de posiciones en vivo**, como en la tele, con las filas deslizándose cuando alguien pasa a alguien.

Para mirar un arco puntual: `?pose=<juego>&semilla=<64 hex>` cambia la semilla de la escena fija, y cada juego anota su arco en `canvas.dataset.arco` si se agrega `&auditar=marcas` (sin eso las marcas del plan no se anotan: quien abre la consola no puede leer el arco ni el puesto de la ganadora antes de tiempo). El auditor exigente acepta `--semilla N` para auditar otro arco que el de la semilla fija.

### El giro de cada juego

La carrera actúa la historia entera. Los demás juegos toman del director el arco, y en el susto o el duelo hacen su propio amague, en su idioma. Así la sala no puede aprender cómo termina: en dieciséis semillas, el giro salió en seis cuando lo dispara solo el susto, y en diez cuando lo disparan el susto y el duelo. Cuál sale depende de la ronda. El teleférico va más lejos: tiene un giro para cada uno de los cuatro arcos, así que siempre pasa algo, pero nunca lo mismo.

| Juego | Arco | El giro |
|---|---|---|
| Carrera de llamas y de cohetes | Los cuatro | La historia completa: tropiezos, plantadas, piques, escupidas, duelo con foto |
| Ruleta | Susto | **La parada falsa.** La rueda se para del todo en un gajo ("¿se queda con fulano?"), y después de un instante se queda ("¡se queda!") o se destraba y avanza uno o dos ("¡uy, sigue!"). Cuál de las tres sale de la semilla: hasta el 21 de octubre de 2026 avanzaba siempre uno, y el nombrado no ganaba nunca. La integral de la velocidad sigue garantizando que caiga donde tiene que caer |
| Teleférico | Susto | **La puerta.** En la última estación se abre la puerta de la cabina de los dos que quedan: uno de los dos, sorteado, está en la puerta y la cabina se sacude. La puerta se cierra ("¡NO! ¡SE QUEDA!" si es quien gana, y se baja el otro) y quien llega arriba sale cuando se abre en la cumbre |
| Teleférico | Duelo | **La mordaza.** En la última estación la cabina de los dos que quedan se suelta: la banda se calla, la cámara queda quieta y la cabina resbala cable abajo, en rojo y con chirrido, hasta que la mordaza la agarra entre chispas y la banda vuelve. Después se baja el que no gana y la cabina sube con quien gana. Se nombra a uno de los dos, sorteado, así que "la que se salvó" no delata a nadie |
| Teleférico | Tapada | **El apagón.** Justo antes de la última estación la luz titila dos veces y se corta: se apaga todo menos las cabinas, que quedan con su luz de emergencia, la banda se calla, y el convoy frena en el aire con un golpe y se hamaca a oscuras con un latido. La luz vuelve titilando, la banda con ella, y el convoy sigue |
| Teleférico | Remontada | **La ráfaga.** A mitad de viaje entra un viento que cruza la pantalla, hamaca cada cabina a su tiempo y hace flamear las banderas. Los subtítulos la anuncian si no están diciendo otra cosa |
| Tómbola | Susto y duelo | **El rebote.** Se abre la compuerta y asoma primero otra bola, medio afuera, temblando en el borde ("¡sale la 12!"); cae para adentro ("¡no era esa!") y recién sale la ganadora |
| Cierre de Libro | Susto | **La barrida.** La última barrida pasa por la tarjeta ganadora, que tiembla en rojo y suelta pedazos que se vuelven a juntar |
| Cierre de Libro | Duelo | **El sello que duda.** El último sello flota sobre la ganadora ("¿se lo sellan a fulano?") y a último momento se va a la otra |
| Aguayo (antes Pasanaku) | Susto | **El filo.** En el último apretón el bulto ganador sale empujado hasta el borde del aguayo, tiembla ahí con un aro rojo, y la tela lo vuelve a meter |
| Trompo | Susto | **El cabeceo.** En el mano a mano uno de los dos cabecea fuerte, casi se cae ("¡cabecea el de fulano!") y se endereza. Es el que gana la mitad de las veces |
| Trompo | Remontada | **La tiza.** A mitad de los choques a uno le pegan y lo mandan contra la tiza: la roza y vuelve. Se sortea entre los que siguen bailando un buen rato, así que "¡fulano casi se sale!" no anuncia al que gana |
| Trompo | Duelo | **Un choque más.** El mano a mano dura cuatro choques en vez de tres |
| Piñata | Susto | **El que se asoma.** En los últimos palos asoma por la rajadura el dulce de una de las últimas personas, y vuelve a entrar. Es quien gana la mitad de las veces: si fuera siempre, el casi lo anunciaba diez segundos antes del cartel |
| Piñata | Remontada | **Al aire.** Dos palos que no le pegan a nada antes de los últimos |
| La Entrada | Susto | **La máscara.** Antes del último arco de la última fraternidad, a uno de los que siguen bailando casi se le cae la máscara (o se le vuela el sombrero, o la montera). Se sortea entre todos, también el que gana |
| La Entrada | Remontada | **La que vuelve.** En un arco, una fraternidad arranca para la vereda como si se quedara ("¿se quedan los Tojos?") y vuelve a la comparsa. Se sortea entre las que siguen |
| La Entrada | Duelo | **Un salto más.** El contrapunto frente al Socavón dura dos saltos más |
| La Entrada | Tapada | **Se calla la banda.** En un arco la música se corta de golpe y la comparsa se congela a mitad del paso, con la sala que aplaudía; después vuelve la banda |
| Chovena | Susto | **El que aguanta.** En el último corte trastabilla con un "¡!" encima ("¡ojo con fulana!") y aguanta una de las dos que van a la final, la ganadora la mitad de las veces. En la mitad de los cortes trastabilla también alguien que no sale, sorteado entre todos, así que tambalearse no delata a nadie |
| Chovena | Remontada | **La que vuelve.** En el corte falso la ganadora y otra se habían soltado y dan un paso afuera; vuelve la música y vuelven a la rueda. El relator nombra a una de las dos, y en los amagues de los otros arcos también se suelta y vuelve alguien, sorteado entre todos |
| Chovena | Duelo | **El amague de la final.** Con los dos de la mano, la música se corta, se tambalean los dos, y vuelve |
| Chovena | Tapada | **Nadie las nombra.** A las dos de la final no se las nombra hasta el final, y en la final se dice "¡quedan dos!", sin nombres |
| Luz roja, luz verde | Susto | **El haz se detiene.** El Faro mira a la ganadora, que se tambalea sin dar un paso, y el haz sigue de largo ("¡por un pelo!") |
| Luz roja, luz verde | Remontada | **Desde el fondo.** Arranca última y en el último verde pasa a todos |
| Luz roja, luz verde | Duelo | **Una luz roja más.** La rival va adelante hasta que el haz la agarra en la última |
| Balsas de totora | Todos | **El lago.** Los mismos momentos de la carrera, contados en agua: la balsa que se queda quieta, la ola que la ladea, la salpicada |
| Constelación | Susto | **El roce.** A mitad de juego el paquete va derecho a la estrella del ganador, la roza (la estrella se enciende) y se desvía. El amague del último salto ya estaba, en todos los sorteos |

Los giros alargan el juego lo que duran (el rebote casi un segundo, el sello que duda casi uno), y cada juego lo suma a lo que declara con `setGameLength`: el show sigue durando lo que eligió el organizador.

### El auditor de emoción

```bash
node scripts/audit-emocion.mjs <juego>      # o "todos"
```

Los otros auditores miran un sorteo por vez. Lo que mata la emoción no se ve en uno solo: se ve cuando la sala ya aprendió cómo termina. Este corre dieciséis semillas por juego, con el reloj en turbo (veinte cuadros de juego por cuadro real), y mide:

- **Que los arcos varíen**: al menos tres de los cuatro, y ninguno en más de la mitad.
- **En la carrera, que el puesto de la ganadora a la mitad no la delate**: elegir a la que va primera a la mitad, o a la última, no puede acertar en más del 40% de las carreras (al azar se acierta en una de ocho), y la ganadora no puede ir adelante, ni atrás, en más del 60%.
- **El zoom del golpe**: en el golpe (el instante en que sale el cartel) la cámara tiene que estar al menos 1,6 veces más cerca que en el plano general, el más ancho antes del golpe. Se mide con la escala de la escena (`window.__tinkazo`, que solo existe con `?auditar=camara`) y corre el show entero, porque el golpe cae al final y el zoom no depende del arco: por eso se mira en las primeras `--semillas-zoom` (2) semillas de cada juego y no en las dieciséis. Un juego que no hace ningún golpe de cámara falla. El 1,6 es el mínimo que propuso la revisión de emoción mientras no haya un inventario de momentos; se cambia con `--zoom-min`. Desde el 26 de octubre de 2026 se mide en todos los del selector (antes, solo la carrera y el sapo; De pie y El Trueque, que salieron del selector, también dan el golpe): los mínimos medidos en las dos primeras semillas van de 1,64 (el sapo) a 2,38 veces (el trompo). Con `--json`, la línea trae `datos.zoom` por juego (mínimo, mediana, máximo y cuántas semillas tuvieron golpe) y `datos.arcos`; `pnpm audit:todo` los deja en su archivo.
- **Que el golpe deje a quien gana y al cartel a la vista** (26 de octubre de 2026). En la misma corrida, cuadro por cuadro desde el golpe y durante 1,2 s, se compara la caja de quien gana (su cuerpo o su agujero y, donde lo lleva, su nombre; cada juego la dice con `S.ganadorEn`, que solo existe con `?auditar=camara`) con la pantalla y con el cartel: hasta un 10 % de la caja afuera de lo que se ve (entre la barra de arriba y el relator), hasta un 15 % tapada por el cartel desde 0,35 s después del golpe (antes entra desde cero) y el cartel adentro de la pantalla (en un celular de 390 px rebotaba a 414 y se cortaba contra los dos costados). Un juego que no dice dónde está quien gana falla. Para que pase, cada juego protege a quien gana desde la corona con `cam.proteger(caja, zona)`, en una zona debajo del cartel (`S.placaBajo`, que ahora usa el alto real del cartel) y encima del relator. Con `--vista 390x844` (o la que se pida) se mira en esa pantalla, y `--solo-zoom` se salta las dieciséis semillas de los arcos (los diez juegos en unos tres minutos por pantalla). Medido en 390×844, 1280×720 y 1920×1080 con cuatro semillas en los diez juegos, y con ocho en la carrera: zoom de 1,66 (la ruleta) a 3,24 veces (La Entrada), a quien gana siempre en cuadro (0 % afuera) y tapado a lo sumo un 4 % por el cartel. En 844×390 (el celular acostado, donde el cartel y el relator se llevan dos tercios del alto) no pasan la chovena, el teleférico, La Entrada y De pie: no entró.

La primera vez que corrió encontró justo eso: con las curvas de cada arco fijas, a la mitad la ganadora iba primera o última en casi todas las carreras, y en los cohetes iba atrás en trece de dieciséis. Ahora el puesto a la mitad se sortea según el arco (el duelo, del 1.º al 4.º; la tapada, del 3.º al 6.º; la remontada, del 5.º al 8.º; el susto, 1.ª o 2.ª si el tropiezo viene después de la mitad y 7.ª u 8.ª si ya tropezó, mitad y mitad) de modo que cada puesto sale una de cada ocho veces (`audit-delatores race` lo mide a nivel del plan con chi cuadrado), y la curva de la ganadora se corrige por bisección hasta ocuparlo, repetida hasta que valen todos los puestos a la vez. La corrección vale cero en la largada y desde el 86%, así que la llegada no cambia.

### El ritmo de los hechos

```bash
node scripts/audit-emocion.mjs <juego>                 # corre con los demás grupos; informativo
node scripts/audit-emocion.mjs <juego> --solo-ritmo    # nada más el ritmo
node scripts/audit-emocion.mjs <juego> --ritmo-estricto  # las cuatro pasan a ser compuertas
```

Cuatro renglones de «lo que el auditor no puede ver» eran de ojo y ahora se miden, con el plan del juego y no con la pantalla. Un grupo más de `audit-emocion` (se saltea con `--sin-ritmo`; `--semillas-ritmo`, 4 por defecto) corre el show entero con el reloj en turbo y `?auditar=nino`, y en cada cuadro de juego anota los cambios de `window.__nino.verdad().paso` (la línea de tiempo de los hechos: cada cambio de `paso.tipo` distinto de `nada`, en el segundo `desde` que dice el plan), los subtítulos que se ven, los osciladores que suenan (con el enganche de `audit-sound`) y el cuadro del golpe. Se mide:

1. **Un hecho nuevo cada 1,5 a 2,5 s, y nunca más de 4 s sin uno.** La mediana de los huecos entre hechos (contados desde el segundo cero hasta quien gana) tiene que caer en la banda, y ningún hueco pasa de 4 s. Se informan la mediana, el máximo y cuántos huecos pasan de 4 s.
2. **Los primeros 3 s son llamada de atención, no información.** Ningún hecho `salio`, `adelante`, `freno` ni `casi` antes de los 3 s. `empezo` sí puede estar.
3. **Silencio antes del golpe.** El último efecto que suena antes del golpe termina entre 0,2 y 0,6 s antes de él. La música no se mide: se agenda con el reloj del audio y no con el del juego, y con el reloj en turbo no coincide con el golpe.
4. **«Última pasada» saca a alguien.** Si un subtítulo dice «última» (o «last», «final»; «la recta final» no cuenta) y en los 3 s siguientes no hay un hecho `salio` ni `gano`, fue una pasada vacía.

**Es informativo.** Los ocho juegos del selector no se diseñaron con estas cifras, y una medición nueva no pone en rojo la batería: las cuatro se imprimen por juego como tabla y van en el JSON como `datos.ritmo`. Con `--ritmo-estricto` pasan a ser compuertas, y ahí un juego que no deja medir una regla (sin plan a la vista, o sin efectos antes del golpe) no la cumple: una compuerta no deja pasar lo que no ve. Quien dirige decide cuándo se endurece.

**Qué juegos se pueden medir.** Los que dejan `window.__nino`: los del kit (`crearJuego`) y, de los viejos, la carrera y la ruleta. Los otros solo tienen medido el silencio antes del golpe y la cadencia de sus subtítulos; para el resto falta que el juego exponga su plan (`exponerNino`).

**Lo que midió la primera vez** (2 de noviembre de 2026, 4 semillas y 18 personas por juego; huecos entre hechos en mediana y máximo, cuántos huecos pasan de 4 s en las 4 semillas, información antes de los 3 s, silencio antes del golpe en mediana y rango, «última» vacías):

| Juego | Huecos | > 4 s | Info < 3 s | Silencio antes del golpe | «Última» vacías |
|---|---|---|---|---|---|
| Carrera de llamas | 2,3 s / 7,8 s | 15 | 0 | 0,0 s | 0 de 0 |
| Carrera de llamas (nueva) | 2,4 s / 8,3 s | 14 | 0 | 0,0 s | 0 de 0 |
| Ruleta | 1,2 s / 15,6 s | 4 | 0 | 0,8 s (0,0 a 1,3 s) | 0 de 0 |
| Guajojó | 3,3 s / 10,5 s | 16 | 0 | 0,0 s | 0 de 0 |
| Toborochi | 4,1 s / 8,1 s | 15 | 0 | 0,0 s | 0 de 0 |
| Sapo, trompo, chovena, piñata, teleférico, Oruro | sin plan a la vista | | | 0,0 a 0,2 s (la piñata, hasta 0,8 s) | sin medir |

Lo que cuenta la tabla: ningún juego da información en los primeros 3 s, y ningún subtítulo de «última» quedó vacío, pero tampoco hubo ninguno que juzgar (0 de 0: la regla 4 todavía no tuvo a quién mirar; «la recta final» de la carrera no cuenta). La mediana de los huecos cae en la banda solo en las dos carreras (2,3 y 2,4 s); en todos los medibles hay huecos de más de 4 s. El silencio de un cuarto de segundo antes del golpe hoy casi no existe: en la mayoría el último efecto (una nota de tensión) termina pegado al golpe. Y los hechos del plan son más ralos que los subtítulos: en el Guajojó y el Toborochi el plan declara un hecho cada 3 a 4 s y la sala lee un subtítulo cada 1,2 a 1,6 s; la regla pide que el cuerpo del juego, y no solo la frase, tenga algo nuevo que mostrar.

### El auditor de choques

```bash
node scripts/audit-choques.mjs
```

Es del trompo, el primer juego con choques de verdad. Los demás auditores miran la pantalla y el sonido; este mira la física. Con `?auditar=choques` el juego anota cada golpe, y el auditor comprueba en ocho semillas y con 2, 3, 60 y 200 personas (y, con `--premios`, con varios que ganan):
- que cada golpe pase con los dos trompos tocándose y ninguno se dé forzado;
- que el golpeado salga hacia donde lo empujan y el que pega retroceda;
- que nadie atraviese a nadie;
- que el sacado termine afuera de la tiza;
- que las paradas del golpe no se amontonen;
- que la ganadora nunca salga;
- que la misma semilla anote los mismos golpes.

El detalle está en [juegos/trompo.md](juegos/trompo.md#cómo-auditarlo).

### El auditor de sólidos

```bash
node scripts/audit-solidos.mjs [--rondas 300] [--n 8,18,30,60,200] [--motor 3d|2d] [--json archivo]
CDP_PORT=<puerto> node scripts/audit-solidos.mjs --navegador [--base http://localhost:4173] [--motores pixi,3d] [--vistas 1366x768,390x844] [--semillas 7a1,c33] [--n 8,18,60]
```

Que nada atraviese nada: cada cuerpo (una caja en el piso, con su altura) contra cada sólido (una elipse o una caja, con la suya) y contra cada otro cuerpo, cuadro a cuadro a 60 por segundo. El encimado es el área común en el piso dividida por el área del más chico de los dos, y solo cuenta si las alturas se cruzan: el cuerpo contra el sólido se pasa con más del 5 %, el cuerpo contra el cuerpo con más del 10 % (la regla M8 de la dirección), un choque permitido puede llegar al 35 % durante su ventana y un salto permitido no puede tocar nada. La geometría es genérica (`scripts/lib/solidos.mjs`, sin nada de ningún juego): cualquier juego que vuelque sus cuerpos, sus sólidos fijos y móviles y sus permisos en el plano del mundo entra con el mismo medidor.

La carrera es la primera que lo usa (`scripts/lib/solidos-carrera.mjs`), sin navegador: el lugar de cada llama sale del módulo puro que dibuja la escena (`crearTrayectorias`), las rocas y las matas salen de su lista, y se mide con la huella del 3D, que es la más grande, en 1366x768, 1920x1080, 844x390 y 390x844. Con `--motor 2d` los cuerpos se miden con la huella del 2D (de la cola al hocico del dibujo) y las piedras del cerro con su tamaño en el 2D; las rocas se siembran igual, como en la escena. Las filas son llama-roca, llama-mata, llama-piedrita, llama-poste, llama-cerca, llama-valla sin permiso, llama-echada, echada-echada, llama-llama en el grupo, llama-llama al pasar a los carriles, llama-piedra del cerro, cruces y reproducible.

Llama-piedrita mira la piedra chica que cada fila salta en el tramo de piedras (`carrera-piedritas.ts`): una por fila y por tramo, en el medio de la fila, que las llamas de esa fila pasan de un brinco corto (0,42 del alto de la llama, con las patas por encima de la piedrita todo el cruce). Como es un salto, no se le permite ningún roce: como la piedrita queda debajo de la panza (0,18 del alto), se miran las patas (la caja de las patas del 3D, de -20 a 19 del dibujo, con aire) a la altura del brinco, contra todas las llamas mientras dura el grupo. La escena tira la piedrita que alguien pisaría sin saltar (la que se echa encima, la que ya pasa a su carril) mirando el camino con los brincos puestos, y la pantalla en que el brinco quedaría fuera de 0,45 a 0,75 s en el aire no lleva piedritas: en un celular parado las llamas son grandes y van despacio, y el brinco duraría más de un segundo.

El tropiezo es el choque divertido con una piedra: en 6 de cada 10 carreras con piedritas, a una de las que cruzan una (pareja entre todas, con la semilla de las rocas, sin mirar quién gana) el brinco no le alcanza y la pata engancha la piedrita, que sale despedida hacia el pasillo, frena y tiembla dos veces; ella trastabilla con la cabeza baja y la marca de alerta, sin perder lugar. La piedrita sale hacia el costado que no tiene una roca cerca y que nadie pisa después; si ninguno sirve, esa carrera no tiene tropiezo. En el auditor, a la víctima se le permite un golpe de hasta el 35 % mientras tropieza (lo que pase de ahí va a la fila de los choques que pasan su máximo), y la piedrita se mira donde está a cada hora. Al final de cada cantidad, una línea dice en cuántas rondas hubo tropiezo.

Con `--navegador` el auditor mide lo que la escena dibujó de verdad, en el sitio construido: abre `?pose=1&auditar=solidos` con el reloj en turbo y la escena vuelca, cada dos cuadros dibujados, cada llama (dónde pisa, cuánto se levanta, su tamaño y su postura) y las piedras que se mueven como las dibujó el motor, y una vez los sólidos fijos que calculó y los que dibujó (en el 3D se leen de las instancias de three.js; en el 2D cuentan solo las piedritas, que son lo único del suelo con alto dibujado). Comprueba que lo dibujado sea lo calculado (a medio píxel en el piso y con su alto, entre 0,98 y 1,02 veces) y mide en lo dibujado llama-roca, llama-mata, llama-piedrita, llama-piedra del cerro y los golpes del tropiezo, con la geometría de siempre (`scripts/lib/solidos-navegador.mjs`). Llama contra llama sale aparte, a mirar, porque es de otro plan. Al mirar las capturas apareció que el 3D dibujaba cada roca una vez y media más alta que su modelo (el icosaedro iba medio alto más arriba): ahora la roca va con el centro en el piso, asoma justo su alto y apoya en el piso su elipse entera.

Llama-piedra del cerro mira, cuadro a cuadro en la recta, cada piedra que se ve contra cada finalista, también la víctima. Las piedras son las mismas que dibujan el 2D y el 3D: las pone la vista de los obstáculos (`Efecto3D.piedras`, en `carrera-obstaculos-vista.ts`), así que el auditor no copia ninguna cuenta del dibujo. Antes caían fijas en el piso, a medio cuerpo del hocico, y rodaban hacia adelante más despacio que la llama, y las chicas se repartían a los dos lados y hacia atrás: con 40 rondas por cantidad, la víctima quedaba dentro de una piedra en 36 de 40 carreras (unos 7.500 cuadros por cantidad, peor 100 %) y alguna chica caía sobre una vecina. Ahora la grande cae delante del hocico de la víctima, con aire, y rueda delante de ella a su paso y un poco más (ella frena y no la alcanza), las chicas caen más adelante y dentro de su carril, y la caída llega casi a plomo, alta al pasar sobre el carril de atrás. La fila de los cruces cuenta los pares de finalistas cuyo orden de lado al empezar el paso a los carriles difiere del de al terminar, y tiene que dar cero. Sale con código 1 si alguna fila que cuenta se pasa.

Cada par de cuerpos va a una sola fila. Llama-echada es la que corre contra la que ya descansa; echada-echada son dos que descansan, mientras dura el grupo (hasta que se abre la recta), con el mismo 10 % y la misma huella que llama contra llama; y las dos filas de llama contra llama miran solo a las que corren. Echada-echada cuenta para el veredicto: dos echadas encimadas también se pisan a la vista, y antes nadie las medía. Su primera medida, con la pista del 9 de noviembre de 2026 y 300 rondas por cantidad: nada con 8, 60 y 200 personas; con 18, 5.039 cuadros en 10 rondas, en 11 episodios, el más largo de 20 s; y con 30, 69.556 cuadros en 78 rondas, en 88 episodios, el más largo de 41 s (dos echadas que quedan una sobre la otra hasta que se abre la recta). Con 60 rondas no se veía la de 18.

Las rocas y las matas se miran contra todas las llamas la carrera entera, y la echada también: mientras se desliza y después, quieta. Hasta el 11 de noviembre de 2026 se miraban solo hasta que se abre la recta, y la siembra descartaba contra el camino de las llamas hasta esa misma hora; el auditor con navegador encontró en un celular parado a una finalista que, al abrirse la recta, todavía cruzaba el pedregal mientras pasaba a su carril, dentro de una roca (69 cuadros en una carrera). Con la siembra y el auditor mirando la carrera entera (`finDeLaSiembra`, en `carrera-rocas.ts`), en 16 carreras por pantalla con 18 y 30 personas pasó de 249 cuadros a ninguno en 390x844 y de 196 a ninguno en 1366x768.

Al lado de cada fila que se pasa van tres columnas que no cambian el veredicto: en cuántas rondas pasó, cuántos episodios hubo y cuánto duró el más largo. Un episodio es un par (una llama con otra, o con un sólido) que pasa el umbral en cuadros seguidos: si baja y vuelve a pasarlo, es otro. El que sigue abierto cuando la fila deja de mirar (se abre la recta, las finalistas terminan de pasar el portón o se acaba la ronda) se cierra ahí y cuenta con lo que duró hasta entonces. Los cruces y las vallas son puntuales y dicen solo en cuántas rondas. Al final de cada cantidad, una línea dice cuántas rocas y matas quedan por ronda en cada pantalla, para ver si un cambio en la pista las barre. Con `--json archivo` salen también las columnas de cada fila y las rocas por pantalla.

### Las medidas de la carrera de llamas

Tres medidas miden lo que pide la dirección de la carrera (sus metas están en `scripts/lib/final-carrera.mjs`, `drama-show.mjs` y `escala-carrera.mjs`). Imprimen una tabla con la meta de cada fila y un JSON (`--json archivo`), y salen con error si una meta no se cumple. Las tres usan el reloj en turbo de `audit-emocion` (`scripts/lib/reloj-turbo.mjs`), 16 semillas por tamaño (8, 18 y 60 personas; 200 donde se pide) y los dos motores (`pixi` y `3d`), y leen el estado del motor, no la imagen.

- **`medir-final-carrera`**: sobre el plan, con 1.500 rondas con 8, 18, 60 y 200 personas, mide con qué frecuencia la que va primera a 3, 1,5 y 0,5 s de la meta termina ganando (a 1,5 s, 40 % o menos), cuánto tiempo lleva la punta la ganadora frente a cada otra (de 0,8 a 1,25 veces sin el último segundo), los segundos en punta antes de cruzar, el margen en la meta, si la mayor remontada del último cuarto es de la ganadora (1 de cada 3 o menos) y los cambios de punta (de 1 a 2 por terreno, de 3 a 5 en la recta); con `--navegador` compara además el orden que la escena le da al motor con el del plan, cuadro a cuadro.
- **Los adelantamientos, con dos varas** (`VARAS_CRUCE` en `carrera-marcha-datos.ts`, la prueba de la marcha y `audit-tacto`): todo adelantamiento se ve venir (un segundo o más a menos de dos cuerpos) y dura medio segundo o más. Si en el momento del cruce no hay un obstáculo encima de la que pasa ni de la pasada, más de 0,88 de esos cruces duran 1,2 s o más, como pide la dirección. Si hay una piedra, una valla, una escupida o un remolino encima de una de las dos (entre el aviso del obstáculo y el fin de su efecto), nueve de cada diez duran 0,8 s o más: es la misma regla que la velocidad, que con una causa a la vista deja ir una vez y media más rápido (1,2 dividido 1,5). La escupida de la historia no es un obstáculo. Se mide con 64 semillas por cantidad (8, 18, 30 y 60 personas), porque con 16 la misma carrera daba entre 0,79 y 0,92 según qué semillas tocaran. Por qué dos varas: con una sola, la vara de 0,88 se había puesto justo debajo de un número con suerte (0,888 con las semillas 1 a 16); con 256 semillas la carrera da 0,86, con o sin los obstáculos nuevos. Casi todos los cruces rápidos tienen un obstáculo encima, y los de menos de 0,8 s lo tienen todos. Con dos varas ninguno queda sin mirar.
- **`medir-drama-carrera`**: sobre el plan, la duración de cada tramo y del total contra la tabla de la sección 3 de la dirección (48 s con 18 personas, 60 con 60, 68 con 200) y los huecos de más de 4 s sin un hecho; con `--navegador`, el silencio de efectos y de música antes del golpe (0,4 s o más) y que la luz, el acercamiento, el sonido y el cartel caigan a menos de 100 ms entre sí (con la resolución de un cuadro, 15,6 ms).
  Qué cuenta como hecho en la recta de siempre (`Datos.sucesos`): las piedras y la escupida (a quien las recibe), la valla mal saltada (a quien la tumba) y cada pasada de la ficha amarilla a otra llama, que es un cambio de punta a la vista aunque el relator no lo diga (no a menos de 0,35 s de otro hecho, para que el cuerpo muestre el suyo). El remolino no cuenta: corre de costado a un grupo y a la primera del grupo la puede hacer avanzar, así que anotarlo como «se frenó» sería declarar algo que no se ve. Los momentos de la historia tampoco: no se ven desde que delataban. Para que la segunda mitad de la recta no quede callada están las ventanas C de los obstáculos ([`docs/juegos/carrera.md`](juegos/carrera.md#los-obstáculos)), cuyo efecto termina antes de los tres segundos finales: no por la forma del pulso, sino por el tope de aceleración que se pone sobre la suma de las capas (`carrera-tope.ts`, M3), y se mide sobre el lugar final. Con 1.500 rondas, el mayor hueco quedó en 8,1 s con 8 personas, 8,2 con 18, 8,2 con 60 y 8,1 con 200 (sin las ventanas C, 15,5, 18,8, 18,8 y 15,5; con los momentos a la vista, antes de callarlos, 9,4, 9,5, 9,7 y 9,6), y la mediana en 2,19, 2,30, 1,20 y 2,18 s (sin las C, 6,7, 2,4, 1,2 y 4,1; con los momentos, 2,15, 2,31, 1,20 y 2,14). Las cifras con 200 son de antes de que las piedras pasaran a C3 cuando los carriles llegan tarde (de 76 a 100 y de 126 a 200 personas, [`docs/juegos/carrera.md`](juegos/carrera.md#los-obstáculos)); con esa regla, en 1.500 rondas el mayor hueco queda en 8,1 s con 100 y con 200 personas, y la mediana en 1,2 y 1,8 s. Sobre el final no cambia casi nada: con 200, la ganadora lleva la punta 1,09 veces lo de cada otra sin el último segundo (antes 1,07) y la primera a 1,5 s de la meta gana el 32,3 % de las veces, como antes. Es volver a lo de antes, no la meta: sigue habiendo un hueco de más de 4 s en todas las rondas, porque la largada no tiene hechos (6,7 s con 8 y 18 personas), las tandas alternan huecos de 1,2 y de 4 a 5 s, y del último obstáculo a la meta pasan de 6 a 8 s que solo a veces corta una pasada de la ficha amarilla.
- **`medir-escala-carrera`**: el alto en píxeles de las finalistas en la recta, de las tres de punta en los últimos 3 s y de la ganadora en el festejo, en 1080p (mediana de 150 px o más, ninguna bajo 100, las de punta de 200 a 450, la ganadora de 300 o más) y en el celular parado (70 px o más), y qué parte de la pantalla tapa la tarjeta de nombres en el celular (25 % o menos).

**La marcha pareja y lo que mide el auditor de delatores en la recta (13 de noviembre de 2026).** Hasta tres segundos antes de la meta la ganadora es una llama más: todas corren con la misma regla y los mismos sorteos, que no miran quién gana, y a tres segundos de la meta van adelante ella y tres sorteadas sin mirar dónde venían (la regla entera está en [`docs/juegos/carrera.md`](juegos/carrera.md#la-marcha-pareja-hasta-tres-segundos-antes-de-la-meta-la-ganadora-es-una-más)). `audit-delatores race` la mide a nivel del plan, con 1.500 rondas y de 2 a 200 personas, con estas filas además de las de siempre: `subida-3` y `caida-3` (las que suben o bajan tres puestos o más entre dos momentos de la recta hasta el 75 %), `punta-repetida` (la que va primera al 25, al 50 y al 75 %), `atraso-vuelve` y `adelanto-vuelve` (la que se atrasa o se adelanta medio cuerpo sin un obstáculo encima y vuelve), los cinco `momento-*` y `susto` (si la ganadora tiene ese momento, contra la parte de carriles que lo tienen), `linea-arco` (si el relator dijo una línea de la historia, las que van en la parte del pelotón de esa historia), `tropiezo-finalista` (si quien tropieza en las piedritas del grupo es finalista, contra las finalistas entre las que corren al empezar el tramo), y cuatro que se juzgan contra las cuatro del grupo de punta y no contra todas: `subida-3-al-T3` (la que subió tres o más desde el 75 %), `vuelve-en-el-grupo` (el atraso y el adelanto que vuelven mientras se arma el grupo), `rapida-al-corte` (la que más avanza en los 0,6 s antes del corte de la cámara) y `hueco-al-corte` (la del hueco más raro con su vecina en el corte, si el hueco se aparta de los otros más de una milésima de cuerpo: menos que eso no se ve en ninguna pantalla). Dos son filas a mirar, que salen con su número y no frenan: `subfila-sola` (la que va sola de su lado en una fila de tres o más del grupo) y `hueco-al-corte`, que de 4 a 200 personas da a la ganadora más de lo que le toca porque el tope de aceleración todavía cruza el corte (la causa está en [`docs/juegos/carrera.md`](juegos/carrera.md#la-marcha-pareja-hasta-tres-segundos-antes-de-la-meta-la-ganadora-es-una-más), y los números, abajo).

**Las metas del final, antes y después de la marcha pareja** (`medir-final-carrera`, 1.500 rondas con 8, 18, 60 y 200 personas). Producción tiene 17 metas en rojo y la carrera nueva 18. Mejora la que va primera a medio segundo de la meta: termina ganando unas 85 de cada 100 veces en producción y de 72 a 75 en la nueva (la meta es 60 o menos), y los cambios de punta en la recta pasan de 2,95 y 2,96 a entre 3,01 y 3,09 con 18, 60 y 200 personas, dentro de la meta (con 8 quedan en 2,98). Empeora el tiempo en punta de la ganadora sin el último segundo, que pasa de entre 1,06 y 1,15 veces lo de cada otra a entre 1,30 y 1,47 (la meta es de 0,8 a 1,25), y contando todo, de entre 1,49 y 1,59 a entre 1,69 y 1,86 (la meta es 1,4 o menos). Es por cómo es el final: hasta tres segundos antes de la meta la ganadora corre con la misma regla que las demás, y recién ahí, entre las cuatro de adelante, se define. La tabla tiene una fila por meta y tamaño donde alguna de las dos está en rojo o cambia de veredicto.

| Meta | Personas | Meta pedida | Producción | Carrera nueva |
|---|---|---|---|---|
| la primera a 3 s de la meta es la ganadora | 8 | entre 12 y 25 % | 26,6 % en rojo | 26,9 % en rojo |
| la primera a 3 s de la meta es la ganadora | 18 | entre 12 y 25 % | 26,5 % en rojo | 27,4 % en rojo |
| la primera a 3 s de la meta es la ganadora | 60 | entre 12 y 25 % | 25,9 % en rojo | 25,5 % en rojo |
| la primera a 3 s de la meta es la ganadora | 200 | entre 12 y 25 % | 25,3 % en rojo | 25,7 % en rojo |
| la primera a 0,5 s de la meta es la ganadora | 8 | 60 % o menos | 85,4 % en rojo | 72,1 % en rojo |
| la primera a 0,5 s de la meta es la ganadora | 18 | 60 % o menos | 84,8 % en rojo | 74,6 % en rojo |
| la primera a 0,5 s de la meta es la ganadora | 60 | 60 % o menos | 85,4 % en rojo | 74,3 % en rojo |
| la primera a 0,5 s de la meta es la ganadora | 200 | 60 % o menos | 85,9 % en rojo | 74,4 % en rojo |
| tiempo en punta de la ganadora contra cada otra, sin el último segundo | 8 | de 0,8 a 1,25 veces | 1,15 veces en verde | 1,47 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, sin el último segundo | 18 | de 0,8 a 1,25 veces | 1,11 veces en verde | 1,38 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, sin el último segundo | 60 | de 0,8 a 1,25 veces | 1,06 veces en verde | 1,30 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, sin el último segundo | 200 | de 0,8 a 1,25 veces | 1,09 veces en verde | 1,39 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, contando todo | 8 | 1,4 veces o menos | 1,59 veces en rojo | 1,86 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, contando todo | 18 | 1,4 veces o menos | 1,54 veces en rojo | 1,77 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, contando todo | 60 | 1,4 veces o menos | 1,49 veces en rojo | 1,69 veces en rojo |
| tiempo en punta de la ganadora contra cada otra, contando todo | 200 | 1,4 veces o menos | 1,51 veces en rojo | 1,79 veces en rojo |
| cambios de punta en la recta, antes del cabeza a cabeza (media) | 8 | de 3 a 5 | 2,99 en rojo | 2,98 en rojo |
| cambios de punta en la recta, antes del cabeza a cabeza (media) | 18 | de 3 a 5 | 2,96 en rojo | 3,09 en verde |
| cambios de punta en la recta, antes del cabeza a cabeza (media) | 60 | de 3 a 5 | 2,95 en rojo | 3,01 en verde |
| cambios de punta en la recta, antes del cabeza a cabeza (media) | 200 | de 3 a 5 | 2,95 en rojo | 3,04 en verde |
| cambios de punta por terreno del grupo (media) | 60 | de 1 a 2 | 0,10 en rojo | 0,10 en rojo |

**Lo que queda a mirar en la recta** (`audit-delatores race`, 1.500 carreras por tamaño). Ninguna fila frena con 2, 3, 4, 5, 6, 7, 8, 18, 30, 60, 100 y 200 personas. Estas salen a mirar, con su número y sin frenar:

- **`hueco-al-corte`.** En el instante del corte de cámara, a tres segundos de la meta, en 7 a 15 de cada 100 carreras (con 4 a 200 personas) una de las cuatro de adelante tiene con su vecina un hueco raro, que se aparta del de las otras en milésimas de cuerpo. Cuando aparece, es de la ganadora más de lo que le toca. Contra 25 %: 47 de 105 con 4 personas (44,8 %), 55 de 117 con 5 (47 %), 62 de 172 con 6 (36 %), 71 de 194 con 7 (36,6 %), 75 de 210 con 8 (35,7 %), 89 de 226 con 18 (39,4 %), 67 de 180 con 30 (37,2 %), 62 de 173 con 60 (35,8 %), 57 de 171 con 100 (33,3 %, sin salir a mirar) y 58 de 164 con 200 (35,4 %). Con 3 se da al revés: 7 de 55 (12,7 %, contra 33,3 %). Con 2 la fila no sale.
- **`subfila-sola`.** En el corral, la ganadora va sola de su lado en una fila de tres o más 1,30 veces lo que le toca con 18 personas (649 rondas contra 500 esperadas) y 1,89 veces con 30 (31 contra 16,4), porque la que va sola de su lado es casi siempre finalista.
- **Filas sueltas, sin causa conocida.** `subida-3-al-T3` con 6 personas, al revés (281 de 1.049, 26,8 % contra 31,2 %, p 0,0014), `fila-dibujo-celular` con 7 (puesto 2, 775 contra 737,7 esperadas, 1,05 veces, p 0,0037) y `recta-50` con 100 (puesto 6, 218 contra 187,5 esperadas, 1,16 veces, p 0,0032).

Para que las tres puedan leer el estado de la carrera, `?auditar=` acepta varios valores separados por coma (`?auditar=encuadre,camara`, `?auditar=nino,camara`): `encuadre` deja `window.__encuadre` (dónde cae cada finalista en la pantalla, el cartel, el relator y la tarjeta de nombres, cuadro a cuadro desde la recta; lo lee también `audit-encuadre`, que desde el 6 de noviembre de 2026 mide los dos motores y avisa a los 30 s si el juego no deja el gancho) y, con cualquier `?auditar`, `window.__golpe` anota la hora de la luz, el cartel, el acercamiento y el corte de la música. Ninguno existe en un sorteo de verdad.

**Las filas del grupo salen del carril, desde la salida, y cada fila corre en dos subfilas.** Las ocho finalistas no se reparten las filas del grupo por su lugar de entrada y después buscan su carril: desde la salida, cada una larga en la fila que le toca por su carril (`repartirFilas` y `formaDelGrupo` en `src/games/llamas/carrera-filas.ts`, con un sorteo propio de la ronda). El reparto apila las filas de arriba abajo, cada una con el cupo de lugares de siempre, y el carril k cae en la fila que contiene el punto que sale de un número sorteado más k veces el total de lugares dividido por la cantidad de carriles. Así, el orden de las filas nunca es contrario al de los carriles, y como todas pasan a la recta con la misma fracción del paso, ninguna cruza a otra. La recta, los carriles, el plan y quién gana no cambian.

Dentro de cada fila, cada llama corre un poco arriba o un poco abajo de la línea de la fila (su subfila, a 1,1 medios anchos de la llama del 3D, contando su lana) y no cambia de lado en toda la carrera (`src/games/llamas/carrera-subfilas.ts`). La x no se toca: el orden, la punta, el relator y la final quedan iguales al dígito. El lado sale del plan del grupo: dos de una fila que en el plan se juntan (corriendo a menos de un largo de la llama del 3D y un 10 % de aire, quietas una al lado de la otra, o una que pasa junto a la otra mientras se abre para echarse) van a subfilas opuestas. Para que eso alcance siempre, el reparto pide que cada fila se pueda pintar en dos: como mucho dos finalistas por fila (la de carril menor arriba) y las demás donde no queden dos que se juntan del mismo lado. Si con las filas de siempre no hay reparto así, prueba con una fila más, hasta una por carril o las que entran en la pantalla. Antes el reparto pedía un hueco fijo de lugares entre dos de la misma fila, que no alcanzaba (el grupo las vuelve a juntar con los piques y al cerrar los huecos) y obligaba a sumar filas: con 8 personas el grupo pasaba de 4 filas a 7. Nadie queda en la línea por no juntarse con nadie: ese lado lo decide una moneda de la fila, porque si unas quedaran en la línea y otras no, estar fuera de ella podría marcar a las finalistas. La única que va en la línea es la que está sola en su fila (el celular parado con hasta 24 personas, donde todas las filas son de una): no tiene con quién juntarse, y estar sola depende solo del cupo de las filas.

La que se echa sale de su subfila hacia su propio lado, sin cruzar la otra, y frena con su propia velocidad, la del frente más la de su puntaje (con la del frente sola, al echarse la velocidad saltaba hasta medio cuerpo por segundo). Elige cuánto tarda en frenar, 1,2, 1,6, 2,0 o 2,4 s, una vez por pantalla y en el orden en que se echan: el primero con el que no toca a ninguna que corre ni a ninguna echada que ya eligió, mirando las posiciones de verdad cada décima de segundo hasta 8 s después de echarse. Se abre lo que hace falta (`aperturaEchada`) para que la de su subfila le pase al lado sin tocarla a ella ni a quien saluda desde su lomo, y nunca más de media fila: ahí queda en el medio, a la misma distancia de la fila vecina. Si con ninguno de esos frenados queda libre, porque del otro lado de la costura ya hay una echada abierta hacia ella, se abre dos tercios, un tercio o nada (`ABRE_MENOS`), y si tampoco alcanza, frena más largo y se abre recién cuando ya le pasó al lado a la otra (`ABRE_TARDE`), o la vecina que ya había elegido es la que se abre menos. El ancho y el largo salen de lo que pisa la llama de verdad (`PISA` en `carrera-3d-mapa.ts`), desde el 23 de diciembre de 2026: con las medidas de la llama de antes, con 30 personas las que corren pasaban ocho veces por ronda por dentro de una que descansaba. En una fila de dos o menos nadie corre en su subfila, y se echa ahí mismo. Donde la fila es angosta para dos aperturas, que son todas las pantallas, dos echadas de filas vecinas que quedan juntas no se abren una hacia la otra (las costuras): entre las asignaciones de menor peso de cada fila se elige la combinación de todas las filas con menos costuras abiertas, de una vez para la cadena de filas, y qué fila cambia, cuando da lo mismo, lo dice una moneda de cada fila. La primera versión elegía fila por fila desde arriba: la que cambiaba era siempre la fila de arriba de cada costura, y en el celular parado con 30 personas la ganadora quedaba abajo más seguido que la gente (z de 4,5 en 1.000 rondas). Los pasillos de las rocas dejan libre la banda de las subfilas del lado de cada fila donde alguien corre corrida de la línea, y donde así igual no entra ninguna (el celular parado con 30 personas, dos por fila y una en cada subfila) usan de costado una holgura angosta, un décimo del ancho de la huella en vez de un décimo del largo, con la que también se descartan: en 390x844 quedan 220 rocas por ronda con 18 personas y 204 con 30 (antes de las subfilas, 212 y 188). La piedrita del tropiezo sale despedida hacia el lado contrario de las patas de la víctima (hacia su lado le pasaba por debajo de las patas, hasta un 40 %). Con `subfila: 0` en la geometría todo vuelve a lo de antes: en la línea, la echada abierta 0,45 de fila alternando y el frenado de 1,2 s con la velocidad del frente.

Las medidas de esa regla:

- **Nadie dentro de nadie.** En el auditor de sólidos, con 300 rondas por cantidad repartidas en las cuatro pantallas y la huella del 3D, llama contra llama en el grupo, al pasar a los carriles, llama contra echada y echada contra echada dan cero con 8, 18, 30, 60 y 200 personas, y cruces, rocas, matas, piedritas, piedras del cerro, postes, cerca y vallas también, incluido el corral antes de la salida con 200. Antes eran, sumando esas cuatro filas, 18.134 cuadros encimados con 8 personas (en 129 rondas), 251.064 con 18 (226.339 en el grupo, en 203 rondas), 900.303 con 30 (818.814 en el grupo, en 297 rondas) y 30.388 con 200. Con la huella del 2D, lo mismo con 8, 18 y 30 (de 8.123, 112.531 y 386.860 cuadros a ninguno), y también cero con 60 y con 200. La misma ronda da los mismos números.
- **Las pruebas.** `carrera-trayectorias.test.ts` mira, a 20 cuadros por segundo con la huella del 3D, que dos que corren nunca se enciman más del 10 % en el grupo ni al pasar a los carriles (8, 18 y 30 personas, seis semillas, cuatro pantallas), que la echada sale de su subfila hacia su lado con los topes de la marcha, que al echarse la velocidad no salta (menos de 0,05 cuerpos por segundo) y que con y sin subfilas la x y el tamaño dan lo mismo. `carrera-filas.test.ts` recorre 2, 3, 8, 10, 14, 18, 24, 30, 60 y 200 personas con 40 semillas y cuatro pantallas: toda fila del grupo se pinta en dos y al pasar a los carriles ninguna finalista cambia de lado ni toca a otra. `carrera-subfilas.test.ts` compara las costuras con una búsqueda a la fuerza en 300 rondas armadas a mano.
- **Cuántas filas de más.** Sobre 160 carreras por cantidad (40 semillas y cuatro pantallas): con 2, 3, 8, 18, 24, 30 y 200 personas, ninguna (con 8 el grupo vuelve a las cuatro filas de antes del reparto por carril, en vez de siete). Con 10, una de más en 102 carreras, porque con cuatro filas tres finalistas caerían en la misma. Con 14, una en 6. Con 60, que corre un grupo de nueve, una en 107. Con el hueco eran hasta tres de más con 8, 10, 60 y 200, hasta dos con 14 y una con 18 y 24.
- **No delata.** El auditor de delatores suma tres repartos: `subfila` y `subfila-celular` (si la ganadora corre arriba o abajo de su línea, en 1366x768 y en 390x844, contra las de la ronda que van fuera de la línea) y `fila-compartida` (si comparte la fila con otra finalista, contra las finalistas de la ronda). Con 1.500 rondas: con 18 personas, chi cuadrado 0,0 (p 0,875) y 0,0 (p 0,877). Con 30, 0,0 (p 0,984), 1,0 (p 0,327) y 0,0 (p 1,000). Con 60, 3,6 (p 0,056) y 0,0 (p 0,935). Con 8, 1,5 (p 0,215). La fila del grupo sigue pareja (con 18, 1,5 y p 0,915, y con 30, 2,5 y p 0,867) y la del carril y la entrada dan el mismo número que antes, al dígito (con 18, 2,3 y p 0,943, y 4,0 y p 0,776), porque la recta no se movió. Hasta este cambio el auditor juzgaba cada reparto con las probabilidades de la primera ronda: para la fila del grupo da igual, porque los cupos no cambian, pero la subfila cambia de ronda a ronda, y así se veía un delator que no estaba (con 18 personas, chi cuadrado 18,3). Ahora suma lo esperado de cada ronda.
- **Lo que queda.** Con 60 personas, las que llegan tarde del portón dejaban 648 cuadros encimados en 22 de 300 rondas en el 3D (contra 59.474 en 136 de 300 antes): hoy dan cero, con la huella del 3D y con la del 2D, en 300 rondas. Con `--navegador`, sobre lo que dibujó el motor (3D y 2D, 18 y 60 personas, en 1366x768 y en el celular parado de 390x844), el auditor aprueba 12 de 12 y lo dibujado es lo calculado. En las pantallas acostadas quedan un 25 % menos de rocas con 18 personas (de 81 a 62 por ronda): las de los pasillos donde se echan las del grupo.

**El Chrome de los auditores tiene la conexión fija en 4G** (`scripts/lib/browser.mjs`, `TINKAZO_CONEXION` la cambia). Chrome estima la conexión de lo que tardan los pedidos y, con la página ocupada, pasa de 4g a 3g desde la segunda página del mismo Chrome; hasta el pedido 773 el sitio no arrancaba el 3D con 3g o menos y un auditor podía medir el 2D sin saberlo. Va fija para que ninguna corrida dependa de eso. `medir-3d` además descarta toda corrida que dibujó otro motor que el pedido, la repite en un Chrome nuevo y, si ninguna fue del motor pedido, sale con error.

## Los subtítulos, y por qué no hay voz

Cada momento del juego se cuenta en la caja del estadio, abajo: "¡Tiren los trompos!", "¡Se cortó la luz!", el nombre del ganador. Cada línea lleva su tensión de 0 a 1, y una línea nueva no pisa a la que está en pantalla salvo que importe más: el anuncio del ganador pisa a cualquier cosa, y un cambio de líder no pisa a otro cambio de líder. El auditor exigente mide que dos líneas no se pisen a menos de tres décimos.

Hasta el 28 de septiembre de 2026 esas mismas líneas las decía en voz alta un relator (`src/narrator.ts`), con la voz neural boliviana de Edge cuando la había. Se sacó del todo: al autor no le gustaba ni con menos frases ni con otras palabras, y un sorteo se entiende sin voz. En una sala con parlantes flojos o con eco, una voz sintética que se traba resta más de lo que suma; la caja se lee desde el fondo y no depende del navegador. Quedaron la música de fondo y los efectos.

## La palabra de la sala

Desde el 13 de diciembre de 2026 (issue 494) un juego puede tener una palabra que toda la sala grita junta, siempre la misma y en el mismo momento del show: **¡DALE, DALE, DALE!** en la piñata (con el primer palo y al entrar al último tramo), **¡DESPIERTOS!** en el Guajojó (cada vez que calla el ave: la sala le grita a su gente que no se duerma) y **¿SERÁ ANA?** en El Toborochi (en cada visita del colibrí, igual para las dos finalistas). Se pidió porque el rito se hace, no se mira: la tarjeta, la cuenta y la corona la sala las mira, y la palabra la puede decir.

- **Es un componente del estadio** (`PixiStage.palabra`, con lo puro en [`palabra-sala.ts`](../src/games/pixi/palabra-sala.ts)): sale del «¡QUIETOS!» de la chovena. Amarilla con borde de tinta, de 64 px en un diseño de 720 de alto, entra con un salto, se queda firme y se apaga a los 1,1 s del reloj del juego. Va en su propia capa, después del cartel, así las capas que leen los auditores no cambian de lugar, y nunca se ve junto con el cartel.
- **Reemplaza la línea del relator de ese momento.** Mientras se ve, la caja del relator queda vacía y los lectores de pantalla la oyen igual: no suma texto. En el kit es una línea del guion con `palabra: true`; fuera del kit, `S.palabra.decir(texto, reloj)` y `S.palabra.cuadro(reloj, duras)` en cada cuadro.
- **No tapa a quien va adelante.** El juego le dice lo que nunca tapa (en el kit, `palabra()` de la definición): la piñata y quien pega con su palo, quienes siguen en vela y la cara del guajojó, las flores que quedan y el lugar del colibrí. Los nombres a la vista y el contador los evita sola mientras haya lugar. Un nombre que se mueve mientras ella se ve le deja el lugar, y donde el juego ya apagó el contador ese lugar se usa. El lugar se decide una vez, el libre más cercano al que pide el juego, y se achica antes que irse a una esquina; si en un renglón queda chica (un celular parado, o la piñata, que deja lugar a un costado), va en dos. Si no entra en ningún lado sin tapar a quien va adelante, o entraría más chica que la letra que se lee desde el fondo, no sale y la dice el relator.
- **Nunca ordena ni parece cambiar el resultado.** Nombra un hecho del juego. Por eso no hay «¡PARÁ!» ni «¡TIC, TIC, TIC!» en la ruleta, ni «¡ENTRA!» en el sapo, y la palabra de la piñata no va antes de cada palo (al final van a 0,75 s y taparía los dulces). Se invita, no se exige: la pantalla nunca pide más fuerte, y el guion de quien organiza ([`sorteo-para-meetup.html`](../sorteo-para-meetup.html), «Qué decir en cada momento») es quien la presenta.
- **La regla de no repetir frases vale para el relator**, no para la palabra: se repite igual a propósito.

## La música

La música de fondo es [`src/music.ts`](../src/music.ts): andina con beat, generada en el navegador. Charango en ritmo de huayno (larga, corta, corta), bombo legüero, zampoña repartida entre dos cañas que se contestan como los sikuris, y un beat electrónico debajo. Sin archivos de audio y sin licencias.

- **Acompaña de punta a punta.** El juego no empieza ni termina en silencio: [`src/musica/`](../src/musica) toca la misma pieza antes y después, a 110. Suave en la herramienta desde el primer toque, con un sonidito afinado por cada persona, premio y juego que se elige. Arriba desde que se toca Sortear, y más cuando falta poco. La del juego entra en su próximo compás, y desde el golpe de quien gana hasta cerrar el resultado sigue la fiesta, que a las dos vueltas le deja el lugar a la suave de la herramienta, la misma que sigue al cerrarlo. Un juego que se cierra sin dejar un resultado a la vista (Ver de nuevo, el celular de quien mira) festeja unos segundos más y vuelve a ella. Con el número ya nacido y sin que nadie toque Sortear, la espera afloja. `pieza.ts` es la partitura, `grabar.ts` la toca una sola vez y la deja grabada en bucles (tocarla no cuesta nada durante el juego), `cama.ts` cambia de una a otra en el compás y `acompanar.ts` decide cuál va. En un aparato que no llega a armar la música del juego nota por nota, la sigue la grabada en un pulso suyo. Eso se mira en cada juego, y recién con dos seguidos en que no llegó empieza directo con la grabada. Con el sorteo en marcha se graba solo lo que el sorteo va a necesitar, y de a poco.
- **Quien gana tiene su golpe, siempre.** El primero lo toca la música del juego, y si no pudo, la pieza. Si en un mismo juego ganan varias personas, cada una tiene el suyo en un pulso distinto, de a uno y más agudo cada vez, hasta diez. Con más de cuatro van más suaves, y el platillo suena solo con la última. Después entra la fiesta. Un resultado que se vuelve a abrir (`deNuevo` en `tinkazo:show`) no se festeja otra vez. El golpe es un efecto y no música: con la música apagada suena igual, sin notas. El calor 1 de una línea (`S.say`) es solo de la corona, porque ahí la música remata: lo que se cuenta antes llega hasta `ANTES_DE_GANAR` (0,95), y ni el guion del kit ni el mundo sin 3D (`src/games/mundo/`) dejan pasar de ahí.
- **El compás se puede seguir.** `compas()` ([`src/ui/espera-viva/compas.ts`](../src/ui/espera-viva/compas.ts)) dice desde cuándo y cada cuántos milésimos cae el pulso de lo que suena, para que lo que se mueve en la espera vaya con la música: va en `compas` de `DatosDelMicro`, y el viaje cambia de lugar, saluda y se hamaca con ella (`src/ui/espera-viva/micro/pulso.ts`). `null` si no suena nada.
- **La escala es la pentatónica de la menor,** que tiene las mismas cinco notas que la de do mayor de los efectos: la música y los golpes de los juegos no chocan.
- **Sigue a los subtítulos.** Cada línea trae su tensión, y la música prende capas con ella: bombo, charango, beat, zampoña, y todo doblado arriba de 0,85. El tempo va de 96 a 132. Un piso que crece con el tiempo hace que siempre vaya de menos a más aunque los subtítulos no cambien. Así sirve para todos los juegos sin que ninguno sepa de música.
- **La sorpresa es silencio.** Un salto de tensión de tres décimos corta la música un tiempo entero, y vuelve con platillo y bombo. El ganador (tensión 1) remata con el charango en trémolo y se apaga.
- **Sembrada con la ronda,** con otra parte de la aleatoriedad que el juego: prenderla no cambia la animación. Ni un `Math.random`. Desde el 5 de octubre de 2026 la semilla elige entre seis vueltas de acordes y seis ritmos para el motivo (eran tres y cuatro): en un evento de diez sorteos ya no suena siempre igual.
- **Arranca prendida y por debajo de los efectos** desde el 28 de septiembre de 2026. Se apaga con el botón "Música" de la página, y el sonido apagado también la apaga.
- **El respiro antes del ganador.** Desde el 5 de octubre de 2026, cada juego corta la música 0,4 segundos reales antes de coronar (`S.breath(reloj, corona)`, con su propio reloj, así la cámara lenta de la carrera y del trompo no lo corre), y el remate la vuelve a abrir. Vaciar y volver con todo es lo que más mueve en la música de baile, medido en el cuerpo de quien escucha.
- **Graves que se oyen en una laptop.** El bajo vive entre 49 y 82 Hz y los bombos entre 50 y 95, y un parlante chico corta por debajo de unos 150 Hz. Desde el 5 de octubre el bajo lleva una sierra bajita que le da armónicos y cada bombo un golpe corto de cuerpo cerca de 200 Hz: el oído reconstruye la nota grave con sus armónicos.
- **Un juego puede pedir otro estilo.** Desde el 5 de octubre de 2026 la Chovena trae el suyo, la música chiquitana (flauta de caña, caja con bordón de cuero y bombo, en mayor y a negra = 90), con `mountPixi(…, { music: "chovena" })`. Y dos controles para los juegos que hacen de la música su mecánica: `musicHold()` la corta en seco y la vuelve a soltar en el uno del compás, y `musicTempo()` la acelera. La receta y sus fuentes están en [juegos/chovena.md](juegos/chovena.md#la-música).

### Los ocho ritmos (25 de diciembre de 2026)

Caporal, taquirari, morenada, kullawada, cueca, saya, cumbia y marinera, escritos como datos en [`src/ritmos/`](../src/ritmos). **Están los ocho apagados:** ningún juego los toca hasta que alguien los escuche y los elija.

- **Cada ritmo es una tabla** (`tablas.ts`): una fila por instrumento, un carácter por golpe y su fuerza, las variaciones, el cierre de cada ocho compases y desde qué tensión entra cada capa. El largo de la fila es su división, así que en la saya conviven los tambores en dos y el coro en tresillos. Una capa que entra y sale se escribe con compases callados, como el aro del caporal. De dónde sale cada uno y qué se supuso está en [`ritmos-fuentes.json`](ritmos-fuentes.json). Una sola función (`perfilDeRitmo`, en `partitura.ts`) las convierte en el arreglo que toca el secuenciador (`PerfilMusica`).
- **Sin ningún archivo de audio.** Toda la percusión se calcula una vez, a medida que suena cada golpe, y queda en la memoria (`tambores.ts`). El bombo son tres capas: el grave que baja de 112 a 50 Hz, el parche y el mazo. La caja lleva sus bordonas, con golpe fantasma, golpe normal y acento. Cada tambor tiene varias versiones de su golpe, elegidas por cuántos lleva su fila en la partitura, y dos seguidos de una fila nunca son iguales. Todos comparten una sala chica. Los metales son dos sierras con un filtro, y el canto de la saya, las mismas dos sierras con las resonancias de una boca (`instrumentos.ts`).
- **Lo que lo hace llevar.** Cada vez que cae el bombo, el bajo y las voces largas bajan entre 2 y 3 dB y vuelven en 150 ms. Debajo de todo hay un pulso bajito de semillas o cascabeles que no para, y un poco después de que entra la melodía, una cama con la tónica y la quinta (en la saya no, porque se canta solo con tambores).
- **La misma ronda, la misma música.** Los acordes y la melodía salen de un azar propio, sembrado con la ronda y el nombre del ritmo, y no del azar de la sesión, que gasta números según la frecuencia del audio. El pulso no cambia: lo que crece con la tensión son las capas, siempre al empezar un compás. La tensión se cuenta con la hora del audio, así que un celular lento no toca menos. El corte de una sorpresa también: calla un pulso entero, el primero que ningún aparato tiene armado todavía (`pulsoLibre`, en `music.ts`). Lo que puede cambiar de un aparato a otro es en qué compás entra una capa, si el relator habla justo cuando ese compás ya estaba armado. Nada mira quién gana.
- **Dentro de un juego suena a la altura de la música de hoy** (`EN_UN_JUEGO`, en `partitura.ts`): cerca de −29,5 LUFS, unos 11 LU por debajo de la página de escucha, donde va solo. Así no tapa los efectos ni el relato.
- **Para escuchar uno en un juego de verdad,** `?ritmo=caporal` en la dirección (`/?demo=race&lead=3&ritmo=caporal`). El ejemplo pide un toque antes de empezar, porque un iPhone no deja sonar nada sin eso, y al terminar lleva de vuelta a votar (`en-el-juego.ts`). Ese toque prende el sonido y la música para ese ejemplo, sin cambiar lo que el navegador recuerda. Suena en cualquier juego menos en la Chovena, que sigue con la suya, y también si está en `NO_VAN`: es para escucharlo. Por eso en un aparato lento tampoco lo reemplaza la música ya grabada, como sí pasa en un sorteo.
- **Para prender uno** se cambia `hoy` por su nombre en `ELEGIDOS` (`elegidos.ts`). Lo decide `perfilDeMusica()` y nadie más. Si una persona dice que uno no va, se suma a `NO_VAN` y no suena en ningún sorteo. Ninguna prueba mira qué se eligió ni qué se sacó. Los ritmos bajan aparte, unos 5 KB comprimidos, y solo si hay uno que tocar.
- **En otro estilo,** sumando `&estilo=8bits` o `&estilo=mezcla` (`/?demo=sapo&lead=3&ritmo=taquirari&estilo=8bits`). Vale solo en el ejemplo, el de `?demo=`. Sin eso suena el de hoy. Más abajo está cómo se arma uno.
- **El video del sorteo no los usa.** Lleva su propio arreglo (`src/video/sonido.ts`). Con uno prendido, el evento suena con el ritmo y el video con otra música: conviene resolverlo antes de prenderlo.
- **Se votan en la página de escucha,** `escucha.html?escucha=1`: cada uno con su botón, y un toque para decir que va o que no va. Arriba se elige el estilo, y cambiarlo mientras suena sigue en el mismo compás. Hay un voto por ritmo y por estilo en cada aparato, y vale el último. El voto guardado sin estilo es de los tambores, y los de los otros dos se guardan aparte, así una versión anterior de la página no los toma por votos de los tambores. El estilo elegido queda en la dirección, y al recargar la página abre en ese. Si un ritmo se hace de nuevo se sube su número en `VERSIONES` (`escucha-registro.ts`): el voto por la versión anterior deja de contar y la página pide votarlo otra vez. El motivo es opcional. Los votos quedan en ese aparato y no cambian nada por su cuenta: el botón del final los manda por WhatsApp a quien pasó el enlace, y quien los recibe los pasa a `elegidos.ts`. Las candidatas por juego de antes no se muestran ahí: están en `escucha.html?escucha=1&mesa=1`.

| Ritmo | Compás y pulso | Suena a | Pico | De dónde sale | Suposiciones que tiene que confirmar alguien que lo baile |
|---|---|---|---|---|---|
| Caporal | seis por ocho, 96 | −18,0 LUFS | −1,4 dBTP | [Transcripción de la saya caporal: el bombo en seis por ocho (dos golpes fuertes y dos más suaves) y el güiro encima en dos por cuatro, páginas 18, 28 y 29](https://repositorio.ucundinamarca.edu.co/bitstreams/d2bd4443-a382-4fe0-8ed5-7d9f13bf4cc0/download), [Partituras de banda en dos por cuatro, negra a 90: En memoria. De ahí salen las figuras cortas de la melodía, con el hueco al final](https://www.partiturasfolkloricas.com/2026/07/partitura-caporales-en-memoria-yuri.html), [Partitura de Soy caporal: a 89](https://www.partiturasfolkloricas.com/2023/07/partitura-caporales-soy-caporal-tupay.html), [Partitura de La ciudad blanca: a 90. Otras once del mismo sitio dicen lo mismo](https://www.partiturasfolkloricas.com/2019/11/caporales-la-ciudad-blanca.html), [Otra manera de contarlo: dos por cuatro, de 120 a 140, con el bombo en los tiempos, la caja a contratiempo, los cascabeles de las botas y los bronces en frases con aire](https://www.melodigging.com/genre/caporal), [Pulso medido de Caporales San Simón (135), Ardiente caporal (141) y Caporales (144)](https://songbpm.com/@maria-juana), [Pulso medido de Selección de caporales: 144, con tres por compás](https://songbpm.com/@k-achas/seleccion-de-caporales-2ywdqPJCcn), [Pulso medido de Caporal: 140](https://songbpm.com/@bonanza), [Pulso medido de Traigan cerveza, versión caporales: 138, con tres por compás](https://songbpm.com/@la-banda-de-lechuga/traigan-cerveza---version-caporales-Tw-IOJo-8n), [Rasgueo de la saya: abajo, arriba, palma](https://chordu.com/chords-tabs--56-tutorial-de-rasgueo-guitarra--id_WVTPMXmamT0) | Las fuentes se contradicen en el pulso, 90 o de 120 a 140, y se supone que cuentan lo mismo de dos maneras: tres golpes por compás a 135 o a 144 son dos a 90 o a 96. Se tomó el de dos, que es el de la pisada, y el más vivo de los medidos. Que se sienta en tres y no en dos: la transcripción lo escribe en seis por ocho y las partituras en dos por cuatro. El dibujo del bombo: la transcripción pone el golpe pegado después de cada tiempo, y acá va antes del segundo, para que empuje el salto. En qué corcheas suenan los cascabeles. Lo que hacen el bajo y la tuba. No lleva el güiro que muestra la transcripción, para que no se confunda con la saya |
| Taquirari | dos por cuatro, 87 | −18,0 LUFS | −1,3 dBTP | [Compás de dos por cuatro](https://www.entradasfolkloricas.com/2011/12/patrimonial-chobena-y-taquirari.html), [Partitura de banda de Viva Santa Cruz: dos por cuatro, negra a 83, y de ahí las figuras de la melodía](https://www.partiturasfolkloricas.com/2021/04/partitura-taquirari-viva-santa-cruz.html), [Partitura de banda de Pandinita: a 90, con las semicorcheas parejas](https://www.partiturasfolkloricas.com/2023/09/partitura-taquirari-pandinita-jose.html), [Pulso de un taquirari de Fabio Zambrana: 87](https://songbpm.com/@fabio-zambrana/taquirari-tronadera-0xq77LGwkW), [El motivo de una corchea y dos semicorcheas (leído en el resumen del buscador: la página entera no se pudo abrir)](https://www.scribd.com/doc/272720171/260729221-Ritmos-latinoamericanos), [Rasgueo del taquirari: abajo, abajo, arriba, palma](https://chordu.com/chords-tabs--56-tutorial-de-rasgueo-guitarra--id_WVTPMXmamT0), [Bombo, caja y flauta](https://www.melodigging.com/genre/taquirari) | El dibujo del bombo. En qué parte del compás cae cada golpe del rasgueo. El bajo |
| Morenada | dos por cuatro, 88 | −18,0 LUFS | −1,3 dBTP | [Ritmo lento y cadencioso de dos por cuatro, con matices de marcha](https://www.promobolivia.com/musica-danza-tradicional-bolivia-instrumentos-ritmos-trajes-tipicos/), [De 80 a 100, en dos por cuatro o en cuatro por cuatro. El bombo hondo ancla el primer tiempo, la caja y los platillos marcan los cierres, y la matraca va en corcheas o a contratiempo](https://www.melodigging.com/genre/morenada), [Partitura de banda de Cholita de la Central: dos por cuatro, negra a 94, y de ahí las figuras de la melodía, con la nota larga cada dos compases](https://www.partiturasfolkloricas.com/2026/12/partitura-morenada-cholita-de-la.html), [Partitura de Fanático de tu amor: a 94](https://www.partiturasfolkloricas.com/2026/11/partitura-morenada-fanatico-de-tu-amor.html), [Partitura de Sueño eterno: a 94. Otras once del mismo sitio dicen lo mismo](https://www.partiturasfolkloricas.com/2026/08/partitura-morenada-sueno-eterno-miguel.html), [Pulso medido de Pasito de lujo, Central de Oruro (95), y de Carnaval de Oruro (94)](https://songbpm.com/@banda-intercontinental-poopo), [Pulso medido de Central de Oruro, Virgen morena, Soy moreno, de Chiquita orureñita y de Carnaval de Oruro: 98 las tres](https://songbpm.com/@raymi-bolivia), [La matraca marca el paso: un golpe por tiempo, y los redobles que lo retoman (leído en el resumen del buscador: la página entera no se pudo abrir)](https://impresa.lapatria.bo/?nota=247088) | El pulso: va a 88, dentro de lo que dice una fuente y más lento que las partituras y que las grabaciones medidas, para que pese más que el caporal. Que las cinco grabaciones medidas sean morenadas: la página de los pulsos no dice el ritmo de cada una. El platillo en el segundo tiempo de todos los compases, y no solo en los cierres. El dibujo de las tubas y el de la caja. La segunda trompeta va dos notas de la escala más abajo, que casi siempre es una cuarta: la escala de los juegos no tiene terceras seguidas |
| Kullawada | dos por cuatro, 84 | −18,0 LUFS | −1,1 dBTP | [Compás de dos por cuatro que facilita el paso saltado. Las trompetas y los bajos marcan el tiempo fuerte y los platillos dan brillo](https://prezi.com/page/ae52a1ff-52b3-4be8-9498-418d5da39eeb/la-danza-kullawada), [Partitura de banda de Linda paceñita: negra a 84, y de ahí la síncopa de la melodía](https://www.partiturasfolkloricas.com/2026/12/partitura-kullawada-linda-pacenita.html), [El galope con puntillo del huayño, en batería, página 28](https://repositorio.ucundinamarca.edu.co/bitstreams/d2bd4443-a382-4fe0-8ed5-7d9f13bf4cc0/download), [Antes, con quenas y flautas. Hoy, con banda](https://pentagramadelrecuerdo.com/kullawada/) | Que su acompañamiento sea el del huayño. En qué tiempo cae el platillo. El cascabel, que acá hace de rueca |
| Cueca | seis por ocho, 80 | −18,0 LUFS | −1,3 dBTP | [Las cuecas bolivianas van en seis por ocho](https://demasiadasnoches.blogspot.com/2023/03/cueca-tarijena-bolivia.html), [Partituras de banda de Flor de Chuquisaca, Ripusaj y La caraqueña: las tres en seis por ocho, negra con puntillo a 80, y de ahí las figuras de la melodía](https://www.partiturasfolkloricas.com/2023/01/partitura-cueca-flor-de-chuquisaca.html), [Partitura de Ripusaj](https://www.partiturasfolkloricas.com/2023/08/partitura-cueca-ripusaj-los-brillantes.html), [Partitura de La caraqueña](https://www.partiturasfolkloricas.com/2024/08/partitura-cueca-la-caraquena-tupay.html), [Rasgueo en tres por cuatro: uno, dos, y, tres (es de la cueca chilena)](https://pulse.berklee.edu/content/public/pub_unit_assets/lessons/cueca/Cueca%20Guitar%20Strumming%20Pattern.pdf), [Los graves del bombo en tres por cuatro y los agudos en seis por ocho, con el primer tiempo más débil (es de la cueca argentina) (leído en el resumen del buscador: la página entera no se pudo abrir)](https://es.scribd.com/doc/175608758/Cueca) | Que el rasgueo y el bombo de la cueca chilena y argentina valgan para la boliviana. El bajo. La caja y el platillo de banda, que entran al final |
| Saya | dos por cuatro, 120 | −18,1 LUFS | −1,4 dBTP | [Diez sayas transcritas: el tambor mayor va siempre en dos (22, 211, 112 y 211112, con el golpe grave al final, ejemplo 2) y el coro va a contratiempo encima (132 y 11, ejemplo 1). La cuancha suena solo en los coros, nota 1](https://anppom.org.br/anais/anaiscongresso_anppom_2017/4948/public/4948-16455-1-PB.pdf), [El tambor mayor pregunta y el menor responde](https://correodelsur.com/panorama/20180819/el-lenguaje-de-la-musica-afroboliviana.html), [Otro esquema de los tambores, en tresillos: contradice al anterior y no se siguió, porque deja a la saya con los tambores del caporal](https://de.wikipedia.org/wiki/Saya_afroboliviana) | El compás: las fuentes se contradicen y se siguió la que transcribe diez sayas. El pulso: ninguna fuente da un número. Las notas del canto, que acá va sin palabras. El dibujo del tambor menor, de la cuancha y de los cascabeles |
| Cumbia | dos por cuatro, 94 | −18,0 LUFS | −1,4 dBTP | [El bajo y la tambora en el uno y el tres, el llamador en cada contratiempo, la guacharaca en una larga y dos cortas, a 94](https://supertimeultra.com/grooves/cumbia), [El bajo en la raíz y la quinta, con la anticipación del último contratiempo](https://www.youtips.com/glossaire/cumbia/) | El rasgueo a contratiempo. Que la melodía la lleve una cuerda y no un acordeón. Las figuras de la melodía |
| Marinera | seis por ocho, 88 | −17,9 LUFS | −1,3 dBTP | [El cajón de la marinera, golpe por golpe, en la guía de cajón](https://www.thomann.co.uk/onlineexpert_page_cajon_traditional_and_modern_grooves.html), [Se escribe en seis por ocho y se toca a dos tiempos. En el norte, con tarola, bombo y platillos](https://es.wikipedia.org/wiki/Marinera), [Pulso de una marinera de Paco Muñoz: 132 la negra, que son 88 la negra con puntillo](https://songbpm.com/@paco-munoz/marinera-_uR7p53iHd) | El rasgueo de la guitarra. El bajo. El dibujo de la tarola. Las figuras de la melodía |

El pulso es el de la negra en dos por cuatro y el de la negra con puntillo en seis por ocho. La medida es la de los veinte compases de la página de escucha, de menos a más, sin el golpe del final, y el pico es el de todo. Las melodías las arma cada ronda, en la pentatónica de la menor como toda la música de los juegos. De las partituras salen el pulso y las figuras, no las notas: ninguna es una canción conocida.

**En el caporal las fuentes también se contradicen.** Las catorce partituras de banda que se miraron dicen dos por cuatro a 89 o a 90. Una página dice dos por cuatro de 120 a 140. Las grabaciones medidas por un programa dan 135, 138, 140, 141 y 144, y en las dos que se abrieron cuenta tres golpes por compás. Lo que las junta es una cuenta, y es un supuesto: tres golpes en el mismo compás donde quien baila pisa dos. 135 entre tres y por dos es 90, y 144 es 96. **Va a 96 en seis por ocho,** que es el pulso de la pisada y el más vivo de los medidos. El de 144 se oye igual: lo marca el aro, con tres golpes parejos sobre los dos del bombo.

**La morenada va a 88.** Las catorce partituras dicen 94 y las grabaciones medidas van de 94 a 98, así que con esos números camina a la par del caporal. Se eligió más lenta a propósito, dentro de las 80 a 100 que dice una fuente, para que se sienta el peso del traje. Lo tiene que confirmar alguien que la baile. Los números iguales de las partituras son de un mismo sitio, que puede estar usando uno solo para cada ritmo.

**Con los ojos cerrados, el caporal, la morenada y la saya se distinguen en esto:**

| | Caporal | Morenada | Saya |
|---|---|---|---|
| El paso | Salta: 96, y cada tiempo se parte en tres | Camina pesado: 88, y cada tiempo se parte en dos | Corre: 120, con el coro en tresillos encima |
| El bombo | En los dos tiempos, con un golpe pegado antes del segundo | Uno hondo en el uno, y después aire | Dos parejos que pesan en el segundo |
| Lo que contesta | La caja a contratiempo | El platillo en el dos y la caja que marcha | El tambor menor en los huecos |
| Lo que lo delata | Los cascabeles de las botas y el charango | La matraca, una por paso, y la tuba | La cuancha, que raspa cuatro compases y calla otros cuatro |
| La melodía | Bronces en golpes cortos, con un hueco al final | Trompetas de a dos con notas largas | Un coro, sin bronces ni cuerdas |

**Los dos vuelven siempre al mismo motivo.** El compás que empieza la frase suena cuatro veces de cada ocho con el mismo dibujo, la base no para nunca, y cada cuatro compases entra o sale una capa: el aro en el caporal y el relleno de la caja en la morenada. El redoble del octavo compás avisa que la frase termina.

**En la saya las fuentes se contradicen.** Una pone los tambores en tresillos, en las mismas corcheas que el bombo del caporal. La otra transcribe diez sayas y encuentra el tambor mayor siempre en dos, con el coro a contratiempo encima. **Se siguió la segunda:** es la que muestra los golpes escritos, y así la saya no se confunde con el caporal. Lo tiene que confirmar alguien que toque saya.

```bash
# Rehace la tabla: arma cada ritmo sin parlante, a 44.100 y a 48.000, dos veces, y lo mide. Un informe y un WAV por ritmo.
CDP_PORT=9780 node scripts/audit-ritmos.mjs [ritmo ...] --salida <carpeta> [--mezcla] [--estilo tambores|8bits|mezcla]
```

Sale con 1 si uno está fuera de −18 LUFS con 2 de margen, si dentro de un juego no queda a la altura de la música de hoy, si el pico pasa de −1 dBTP, si el pulso que se oye no es el de la tabla, si dos corridas no suenan igual o si aparece un archivo de audio en el motor. La huella de la partitura es la misma en cualquier aparato. La del audio vale para una misma frecuencia y un mismo navegador, y mira cuánto suena cada pulso: Chrome suma los instrumentos en un orden que cambia de una corrida a otra, así que las muestras cambian un poco. Casi siempre es cien decibeles por debajo de la música y, en el peor caso medido, 62: no se oye. El tope es 50.

#### Los tres estilos, y cómo se arma uno (1 de enero de 2027)

Los ocho ritmos se escuchan de tres maneras, para elegir la de la casa. La tabla es siempre la misma (`tablas.ts`): los acordes, la melodía que eligió la ronda y dónde cae cada golpe. Un estilo cambia quién la toca y cómo crece.

| Estilo | En la dirección | Quién toca | Archivo |
|---|---|---|---|
| Con tambores, el de hoy | nada | La banda, con los tambores calculados | `partitura.ts`, `instrumentos.ts` y `tambores.ts` |
| En 8 bits | `estilo=8bits` | Una consola: un pulso que canta con su eco, otro que lo acompaña, un arpegio que no para y lleva los acentos del rasgueo, un triángulo de cuatro bits en el bajo y el ruido de un registro en la percusión | `ocho-bits.ts` |
| Mezcla | `estilo=mezcla` | Las voces de la consola con los tambores de la banda, todos por la misma mesa: el bajo y el arpegio le hacen lugar al bombo | `mezcla.ts` |

El caporal y la morenada salen de las tablas nuevas en los tres.

**Para armar uno nuevo:**

1. Un archivo con una función que recibe un `Ritmo` y devuelve un `PerfilMusica`. El más corto para copiar es `perfilMezcla`, al final de `mezcla.ts`. `...perfilDeRitmo(r)` trae el pulso y el compás. Se reemplazan `deLaRonda` (qué golpes caen en cada paso), `percusion` (cómo suena cada uno) y `mesa` (por dónde sale). `remate` es su golpe de quien gana, y es opcional.
2. Todo sale de la ronda: ni `Math.random`, ni la hora, ni un archivo de audio. Lo que arma una fuente de sonido la suelta con `alBus`.
3. Su nombre va en `LOS_ESTILOS` (`estilo.ts`), su función y sus volúmenes en `TOCAN` (`estilos.ts`), y el texto de su botón en `ESTILOS_ESCUCHA` (`src/ui/escucha-textos.ts`), en los dos idiomas. Con eso ya está en la página, en los votos, en la dirección y en el auditor.
4. El volumen se mide: `node scripts/audit-ritmos.mjs --estilo <nombre>` dice a cuántos LUFS quedó cada ritmo, y su número se sube o se baja hasta que dé −18. El de un juego sale solo, con `EN_UN_JUEGO`.

**Para cambiar cómo suena uno que ya está:** en 8 bits, lo de cada ritmo es un renglón de `ESTILOS` (el dibujo del arpegio, el ancho de su pulso, la segunda voz, qué se le suma a la tabla), cada golpe es una receta de `GOLPES`, y desde qué tensión entra cada capa está en `ENTRA`. En la mezcla, `CUEROS` y `CANTA_CON_CUEROS` (también en `ocho-bits.ts`) dicen cuánto suben los tambores y lo que canta. Después de tocar algo se vuelve a medir.

**Están apagados.** Los dos nuevos bajan en un pedazo aparte (`estilos.ts`, unos 7 KB comprimidos), con la página de escucha o con el ejemplo que los pide. A los demás no les baja nada: lo mira `estilos.test.ts`. **Para que uno sea el de la casa,** `perfiles.ts` arma los ritmos con su función en lugar de `perfilDeRitmo`, y esa prueba se cambia ese día. Es también la manera de medirlo adentro de un juego con `audit-mezcla.mjs`, que mira la escena fija, donde `estilo` no vale.

**El golpe de quien gana.** Cada estilo nuevo trae el suyo (`remate`) y se oye en la página. Adentro de un juego suena el de siempre, porque para tocar otro hay que cambiar `finale`, en `music.ts`.

Medido con ese auditor a 44.100, los ocho en los tres. De cada uno, la sonoridad de la muestra y el pico con el golpe del final:

| Ritmo | Con tambores | En 8 bits | Mezcla |
|---|---|---|---|
| Caporal | −18,0 LUFS, −1,4 dBTP | −17,9 LUFS, −1,3 dBTP | −17,9 LUFS, −1,3 dBTP |
| Taquirari | −18,0 LUFS, −1,4 dBTP | −18,0 LUFS, −1,3 dBTP | −17,8 LUFS, −1,2 dBTP |
| Morenada | −18,0 LUFS, −1,3 dBTP | −18,0 LUFS, −1,3 dBTP | −17,9 LUFS, −1,3 dBTP |
| Kullawada | −18,0 LUFS, −1,1 dBTP | −18,0 LUFS, −1,2 dBTP | −17,7 LUFS, −1,1 dBTP |
| Cueca | −18,0 LUFS, −1,3 dBTP | −17,9 LUFS, −1,3 dBTP | −18,0 LUFS, −1,2 dBTP |
| Saya | −18,1 LUFS, −1,5 dBTP | −18,0 LUFS, −1,4 dBTP | −17,9 LUFS, −1,3 dBTP |
| Cumbia | −18,0 LUFS, −1,5 dBTP | −18,0 LUFS, −1,4 dBTP | −18,0 LUFS, −1,2 dBTP |
| Marinera | −17,9 LUFS, −1,3 dBTP | −17,9 LUFS, −1,4 dBTP | −18,0 LUFS, −1,3 dBTP |

Dentro de un juego los veinticuatro quedan entre −29,7 y −29,4 LUFS. Ninguno recorta.

**Lo que estas medidas no dicen:** si suena lindo y si se reconoce. Eso se contesta escuchando. La altura dentro de un juego se midió con la música sola: falta oírla con los efectos y por un parlante.

## Varios premios

Ningún ganador se narra como perdedor, y cada premio tiene su momento (7 de octubre de 2026):

- **El relator los nombra bien.** "¡GANAN Jorge Mamani y Carlos Choque!", con el verbo en plural, y la lista con su "y" (o "e" delante de Isabel): "Carlos Choque, Valeria Torrez y Óscar Limachi". Hasta diez, a todos (`cuantosSeNombran`): si no entran, con el nombre y el primer apellido, y si son muchos, con la inicial. Con más de diez, a los tres primeros "y 9 más". Antes los juntaba con comas, en singular y con un "+2".
- **Un co-ganador que sale antes del final, sale con premio.** En el aguayo, que cuenta la historia del primer premio, el relator dice "¡Óscar Limachi sale, pero con premio!" y lo nombra siempre, aunque haya mucha gente. En el trompo casi no pasa: con varios premios llegan al final todos los que ganan, si entran alrededor del ruedo (`losQueLlegan`: diez con más de sesenta en la lista). Los que no entran salen antes, y de ellos el relator no dice nada. La Chovena ya lo hacía, y en el sapo las argollas de todos los premios salen juntas en el último tiro y caen de a una, del último lugar al primero: dura lo mismo que con un premio (`caidasDelPunado`, `sapo-tiempos.ts`). El teleférico no: desde el 13 de noviembre de 2026 a la cumbre llegan todos los premios juntos, en una cabina, y nadie que gana se baja. La piñata tampoco: hay tantas estrellas como premios, y nadie que se lleva una sale antes. En El Toborochi todos los que ganan se quedan en el árbol, y el colibrí los visita del último lugar al primero. La Entrada (desde el 21 de octubre de 2026) dice el premio y no el nombre ("Se quedan 3, uno con premio"), y el nombre se lee recién en el cartel (lista "Chicos" de la sección 10 de la auditoría de juegos).
- **El cartel de la corona.** Cada ganador va con su cara, el primer premio más grande, y los demás entran de a uno, cada uno con su golpe: dos notas, más graves cuanto más abajo en la lista. Hasta diez van todos: con más de cuatro, o con nombres largos que no entran así, el primero en su renglón y los demás debajo, en dos columnas con la pantalla acostada y en una con el celular parado, enteros y nunca más chicos que la letra que se lee (`cartel-de-varios.ts`). Con más de diez, los tres primeros con su lugar "y 9 más", igual que el relator, y el resultado los nombra a todos (en un sorteo de premios; en un orden de turnos el cartel lista hasta ocho [seis en celular vertical] y completa con "y N más", `stage-cartel.ts`). Con un solo premio el cartel no cambia.
- **A qué hora es cada golpe** (`golpesDePremios`, `kit/golpes.ts`). La misma regla en todos los juegos, en segundos de verdad. Con uno, nada cambia. Dos o tres, del último lugar al primero, a menos de un segundo uno de otro. De cuatro a diez, una ola, y el primero al final. Más de diez, o más de la mitad de la gente, los demás juntos y después tercero, segundo y primero. El golpe del primero es siempre el último, y todo junto suma dos segundos como mucho. Recibe cuántos premios y cuánta gente, nunca quién ganó. La carrera cumple la misma regla con sus horas (`horasDeLaFoto`, `foto-de-llegada.ts`): la foto de llegada enciende a cada premiada en su orden, y suma 1,8 s como mucho.
- **Lo que un juego puede pedir al coronar** (`Plan.alCoronar` y las opciones de `S.crown`). `golpeEn`, a cuántos segundos reales de coronar cae el golpe, con foco o sin él. `renglonesJuntos`, el cartel escribe todos los nombres a la vez, porque el juego ya le dio a cada uno su golpe. `sinPenumbra`, el golpe no apaga la escena ni le pone cono, rayos o luz. `sinOndas`, no se abren los dos aros desde quien gana: con gente alrededor les cruzaban la cara. `destello`, de 0 a 1, cuánto blanco lleva. `sinPapelitos`, no cae papel picado, porque en ese juego vuela otra cosa (el algodón del Toborochi). Y `Plan.quedanAlFinal`, el número del contador en el golpe si no es 1. Sin decir ninguna, todo queda como siempre.
- **Para auditarlo sin red:** la escena fija acepta `?nw=N` (`?pose=trompo&nw=3`). El primer ganador es el de siempre y los demás quedan repartidos por la lista.

**De a un premio por show, del último al primero** (issue #630, 20 de diciembre de 2026). Con un solo sello y dos o más premios distintos, la sala ve un show por lugar, del último al primero, y el premio mayor al final. El comprobante no cambia. El número de cada premio es su lugar en lo sellado, en todas las pantallas: la tarjeta dice Premio 3 de 3, después 2 y al final 1, que es el mayor. En la fiesta en 3D quienes ganaron llegan al podio en ese mismo orden, uno cada 0,35 segundos, y el 1 queda al medio y en lo más alto. Con más de una fila va en la de atrás, que lleva un número impar si las otras tienen lugar. Con las filas pares y llenas (ocho en un celular) queda a medio lugar del centro.

- **Quien ya ganó no vuelve a un show** (`src/ui/show-sin-ganadores.ts`). Cada show se arma sin quienes ganaron los lugares que la sala ya vio, por su puesto en la lista sellada. La excepción es la ruleta del motor nuevo: quien ya ganó queda en la rueda, apagado y con la medalla de su lugar, y la rueda nunca amaga ni se traba en su gajo. En el motor de respaldo (`?motor=clasico` o sin WebGL) la ruleta no sabe apagar a nadie, así que juega sin ellos como los demás juegos. Su cartel tampoco dice Se lleva: el premio lo dice la tarjeta del show.
- **Con una sola persona en juego, gana sola.** Si sacar a quienes ya ganaron deja una sola persona (tres personas y tres premios, en el último show), no hay juego: no hay con quién competir y quien ya ganó no puede volver a la pista. Va directo al resultado, en grande si el show venía de ahí.
- **La tarjeta nombra a quienes ya ganaron, con tope.** Los dos últimos que vio la sala y cuántos más (Ya ganaron: Ana, Beto y 3 más). Con uno solo, en singular (Ya ganó: Ana). Una persona con otra participación que sigue en el show no se nombra: la tarjeta no dice que ya ganó alguien que está compitiendo.
- **El cartel dice qué se lleva** (Se lleva: Parlante), en uno o dos renglones y nunca más chico que la letra que se lee en el cartel. Si ni así entra, se corta con puntos suspensivos (`premioEnRenglones`, `src/games/pixi/stage-cartel.ts`).
- **El celular de quien mira va en el mismo orden.** Su show es el del primer show de la sala, con el mismo lugar y su placa (`showALaPar` con el premio sellado del enlace), y Lo que salió pone cada lugar en su puesto a medida que la sala lo muestra: el premio mayor también llega al final.
- **Ver de nuevo repite como lo vio la sala:** un show por lugar, del último al primero, cada uno con su lugar y su premio (la corona, la medalla de la ruleta y la tarjeta). A mitad de la secuencia, solo los que ya se vieron.
- **Hasta cuántos premios cuenta cada juego** (6 de noviembre de 2026, con el tope del contrato en 300). La carrera, hasta ocho (un carril de la recta final por premio), y el sapo, hasta doce (un agujero de la final por premio: con trece, `planQualifier` rechaza el sorteo y el juego se cierra sin mostrar nada). Si igual llega una carrera con más de ocho o un sapo con más de doce, se juega la ruleta, que cuenta cualquier cantidad, y con más de 200 personas, la piñata (`playableGame`). Con más, el selector los atenúa y dice por qué (`rec.race.premios`, `rec.sapo.premios`) y el juego que queda elegido, y el que sigue después de cada premio, es otro (`Rango.premios` en `src/ui/recomendar.ts`). Los demás cuentan cualquier cantidad: la ruleta, cuando todos los premios van en un solo show (la campaña, con su celular de quien mira, el ensayo, Ver de nuevo), gira una sola vez con una luz por premio, hasta diez, y con más, o si gana más de la mitad de la gente, con tres para los tres primeros, y una sola corona al final ([`docs/juegos/ruleta.md`](juegos/ruleta.md)). Hasta diciembre de 2026 giraba una vez por premio: donde estas notas dicen la cadena, hablan de esos giros; en el sorteo normal la sala ve un premio por show, con Siguiente premio, y cada uno gira con su propio azar, y el celular de quien mira con ese QR gira una vez, a la par de la sala. En los de eliminación los demás premiados se van «con premio». Los planes de La Entrada, el teleférico, Guajojó y Toborochi se probaron con 50, 100 y 200 premios sin que falle ninguno; cómo se ve cada show con tantos premiados todavía no se miró en un navegador.
- **Lo que dice la velocidad de la ruleta al trabarse** (9 de diciembre de 2026, revisión del issue 424). Entre la traba y la parada final el tiempo es fijo, así que la velocidad al trabarse crece con lo que falta recorrer: si la rueda se traba despacio, casi siempre se queda, y si se traba rápido, avanza. Es igual con uno o con varios premios. En el giro de un premio, el de siempre, que sigue cuadro por cuadro igual: con la rueda trabada despacio (hasta 1,1 gajos por segundo de juego) el trabado gana entre la mitad y las tres cuartas partes de las veces, y con la rueda rápida, casi nunca. En los giros 2 y 3 de un show de varios premios, sin tomados detrás del trabado, pasa lo mismo, más marcado. Pasar por encima de gajos tomados exige ir rápido, y con una racha larga de tomados detrás del trabado (el caso forzado, sobre todo en un Siguiente premio con casi todos los premios dados) la rueda se traba más rápido todavía y el relator se queda sin ventana para nombrar. En el Siguiente premio, la mediana de la velocidad al trabarse queda por debajo de medio gajo por segundo de juego si se queda, entre uno y cinco si avanza como siempre y entre unos seis y veinte en el caso forzado, según la gente y qué está tomado. Trabada rápido, el trabado casi nunca gana, y en el caso forzado no gana nunca: avanza siempre, así que no dice a quién gana más que un avance normal. Se acepta como algo propio del final de la ruleta y no como un defecto: esconderlo pediría trabarse en un tomado o mover la hora de la traba, y un final distinto (la traba a velocidad fija, o sin traba en los giros con tomados) queda para decidir aparte. Las cifras se midieron el 9 de diciembre de 2026, con el extremo ya en dos partes, sobre dos poblaciones, y otras mezclas las corren sin cambiar el orden:
  - **Con los ganadores del protocolo**, en el giro de siempre: rondas al azar con 5, 8, 12, 18, 24, 40 y 200 personas, cuatro semillas por cantidad y, en cada ronda, el primer giro, los giros 2 y 3 de un show de tres premios y cada Siguiente premio hasta que queda uno sin premio (unos 2.500 Siguiente premio por cantidad y semilla). En el primer giro, trabada despacio el trabado gana del 52 al 79 % según la cantidad y la semilla (con 200 personas no se cuenta: son menos de diez giros por semilla), y trabada rápido, ninguna de unas 600 veces. En los giros 2 y 3, sin tomados detrás del trabado, del 60 al 88 % trabada despacio, y trabada rápido, 6 de unos 3.300 giros. En el Siguiente premio, las medianas van de 0,29 a 0,41 si se queda, de 1,1 a 1,6 si avanza como siempre y de 5,7 a 9,8 en el caso forzado, y trabada rápido el trabado no ganó ninguna de 16.268 veces.
  - **Con tomados puestos a mano**, en el giro de siempre: una racha larga justo detrás de quien gana, un solo libre o el 80 % tomado, con 8 personas de a tres gajos, 12 de a dos, 18 y 24, dos semillas y 1.500 giros por grupo. Las medianas van de 0,29 a 0,40 si se queda, de 2,5 a 4,5 si avanza como siempre y de 5,9 a 19 en el caso forzado, que con 24 personas y una racha larga es casi siempre el extremo.
- **El extremo del caso forzado** (9 de diciembre de 2026, vuelta 5 de la revisión del issue 424). En el caso forzado el último tramo suma vueltas enteras hasta tener la forma de siempre: frena parejo, o más suave al final, hasta pararse. El extremo es cuando sumar vueltas haría arrancar el último tramo más rápido que a fondo antes de llegar a esa forma, y nada más: no mira si hay grupos ni cuántos gajos faltan. Ahí el último tramo va en dos partes que se empalman en la traba, con la misma velocidad y el mismo frenado: hasta la traba frena apenas y recorre más, y desde la traba frena con la forma de siempre o una más suave al final (`enDosPartes` en `wheel-motion.ts`). La forma nunca baja de la de siempre, 0,2 s antes de pararse va a menos de 1,5 gajos por segundo y no frena más fuerte que el giro normal que más frena en los mismos tramos. Lo prueba `wheel-motion.test.ts` con rachas largas, un solo libre, el 80 y el 95 % tomados y todos menos quien gana, con 8 y 12 personas con y sin repetir gajos, y con 18, 24 y 40. Hasta esta vuelta, en el extremo la forma bajaba hasta 0,49 y la rueda frenaba en seco. En un show de varios premios hay como mucho dos tomados y el extremo no llega a darse: aparece en un Siguiente premio con casi todos los premios dados.
- **El avance después del amague, con quien ya ganó** (9 de diciembre de 2026, vuelta 5 de la revisión del issue 424). Después de la parada falsa la rueda se destraba y avanza hasta quien gana. Con tomados ese avance puede pasar por encima de una racha, y en el tiempo de siempre frenaba en seco: hasta 41,6 gajos por segundo cada segundo en un Siguiente premio y 53,5 en la cadena, y 0,2 s antes de pararse a 8,1 y 9,6 gajos por segundo. Ahora, con tomados, se destraba de golpe y frena como el último tramo, con la forma de 1 en adelante (`entraElAvance` en `wheel-motion.ts`). La parada se acorta solo si lo que se ve desde el señuelo lo pide, y entonces igual se quede o avance (`paradaParaLaVista`; `wheel.ts` lee la hora en que se destraba): en la vuelta 6 de la revisión, con la parada acortada solo para el que avanzaba, una rueda todavía quieta insinuaba que se quedaba (el señuelo ganaba 0 de 133 veces con la parada acortada y 37 de cada 100 con la de siempre. Ahora, en 49.959 sustos del Siguiente premio, 37 y 35). La parada más corta deja la línea de que se movió junto con el movimiento y por lo menos a 0,545 s de juego de la línea de la parada en el Siguiente premio y a 0,35 s en la cadena, después de los 0,4 s que la línea de la parada puede esperar tras un nombre: siempre por encima de los 0,3 s del auditor exigente (`paradaMinima` y `lineaTrasElAmague`). Los 0,545 s son 0,3 / `MIN_STRETCH`. El selector estira el giro de siempre por (los segundos del ritmo - `WINNER_HOLD` - `LECTURA_DE_LA_TARJETA_S`) / `T_CROWN`, que en Rápido es (20 - 3 - 3,5) / 17,6 = 0,77, así que son unos 0,42 s reales, y nunca lo acorta por debajo de `MIN_STRETCH` (0,55, en `src/estiramiento.ts`), así que son 0,3 s reales o más con cualquier ritmo y cualquier tarjeta. Hasta la vuelta 7 de la revisión eran 0,5 s de juego fijos: 0,38 s reales en Rápido, pero 0,275 con el estiramiento mínimo. Con 0,5 s también en la cadena dejaban de amagar 161 de 2.449 sustos de la cadena. El giro termina a la misma hora. Sin nadie tomado, y con un premio, la parada falsa sigue igual cuadro por cuadro. Lo prueba `wheel-motion.test.ts`: con rachas largas, un solo libre, el 80 y el 95 % tomados y como en la cadena, en el Siguiente premio y en los dos giros de la cadena, 0,2 s antes de pararse va a menos de 1,5 gajos por segundo, y ninguno frena más que el giro normal que más frena en los mismos tiempos. **Con un avance largo no hay amague:** si desde algún gajo encendido ni con la parada más corta entraría, ese giro no amaga y termina con la traba de siempre en el gajo del ganador (`sinAmague` en `wheel-motion.ts`, `planGiro` en `wheel-lugares.ts`), porque un amague que después corre quince gajos o más no se lee como susto sino como otro arranque, y así el tope de frenado vale para todos. Se decide solo con lo que ve la sala, qué gajos están apagados y de quién es cada uno: desde cada gajo encendido, que puede ser el señuelo de algún ganador posible, hasta el gajo sin apagar más lejano que podría ser el del ganador con ese señuelo como su primer o segundo gajo libre, contados como en `libre` (`vistaDesdeElSenuelo` y `vistaMasLarga`). Así, con la misma lista de ganadores anteriores, amagan todos los ganadores posibles o ninguno, y desde el señuelo de verdad lo que se ve cubre siempre el avance de verdad. Mirar el avance que tocaba dejaba a la vista amagues delante de una racha larga que ganaban 83 de cada 100 veces, contra 36 de cualquier señuelo, y hasta la vuelta 6 la regla todavía miraba el avance de verdad cuando no entraba. Hasta la vuelta 7 se decidía desde el señuelo de cada ganador: con nueve tomados pegados o más, el giro no amagaba nunca con el señuelo justo antes de la racha, y un giro sin amague hacía hasta 1,27 veces más probable al de justo antes de la racha. Con qué rachas deja de amagar ahora, y lo medido por candidato, está en [`docs/juegos/ruleta.md`](juegos/ruleta.md), Cuándo no amaga. Con los ganadores del protocolo, con 8 a 40 personas, dejan de amagar 1.005 de 4.998 sustos del Siguiente premio (eran 524 decidiéndolo desde el señuelo de cada ganador, 281 antes de la vuelta 6, cuando la parada podía bajar hasta un 30 % de la de siempre, y habrían sido 68 con solo los avances que no entraban), y en la cadena ninguno de 2.449. Por la racha apagada que tiene delante, en 49.959 sustos del Siguiente premio el señuelo gana 35, 36 y 38 de cada 100 veces (hasta 3, de 4 a 6 y de 7 a 10 gajos apagados), como cualquier señuelo. El giro con tomados que más frena es una traba normal, 9,87 gajos por segundo cada segundo contra 9,79 sin tomados; antes, esos avances largos frenaban hasta 16,8. Sin nadie tomado, en la cadena el amague de siempre llega a 2,7 gajos por segundo 0,2 s antes de pararse: no se tocó.

## Los cierres

Un cierre por cada golpe que pasa una vez. Una condición como `if (t >= T_LOCK && flash === 0)` vuelve a cumplirse en cuanto el destello decae, y el golpe de la traba llegó a dispararse catorce veces encima de la fanfarria. Lo mismo con el narrador: una ventana de `t >= X && t < X + 0.05` dura cuatro o cinco cuadros, y cada `say` cancela al anterior, así que el narrador tartamudea. **Cierre booleano, no ventana.**

## Vertical

El estadio está pensado para una pantalla grande, pero el organizador prueba el sorteo en su teléfono antes del evento. Ahí la escena es vertical y hay tres trampas que no se ven en un proyector:

- **El tamaño de la tipografía sale del alto de la pantalla** (`u()` es `canvas.height / 720`). En vertical eso no dice nada del ancho: el cartel del ganador salía con tipografía de 150 píxeles sobre un lienzo de 780. Todo lo que tenga texto se mide contra el ancho disponible, no sólo contra `u()`.
- **Las disposiciones de dos columnas no existen.** La ruleta tenía la rueda a la derecha y los nombres a la izquierda, y en vertical la placa terminaba encima de la rueda. Un juego con esa forma necesita una disposición propia para vertical, no un reescalado.
- **La barra de arriba y la caja del comentario son HTML por encima del lienzo**, así que el juego no las ve y dibuja debajo. `chrome(c)` en [`overlay.ts`](../src/games/overlay.ts) devuelve cuántos píxeles de lienzo ocupan, arriba y abajo.

Las grillas se reparten con la proporción real de la pantalla y no con una constante: `sqrt(m * ancho / alto)`. Un 1,7 escrito a mano es la proporción de un proyector y en un celular deja las celdas diminutas apretadas en una esquina.

## Salir en el video

El [video del sorteo](video.md) muestra el final del juego de verdad, cuadro por cuadro y filmado con otras cámaras. Salen los ocho que se ven en 3D. Un juego que todavía no puede llega en el viaje en micro, nunca en 2D. Para sumar uno:

1. **Tiene que tener su 3D** en `JUEGOS_CON_3D`. El video usa solo el lienzo del 3D (`#tres-canvas`): los rótulos, el relator y los carteles de siempre quedan afuera, porque el video pone los suyos.
2. **Dice su momento decisivo** (`decisivoEn` del estadio, `pixi/decisivo.ts`). El estadio y `enchufar3D` le cuentan al video la hora, ese momento, cuándo termina y dónde está cada quien (`src/games/para-el-video.ts`). El juego no hace nada. Nunca se le dice quién gana ni quién va adelante. Si con varios premios se ve a alguien irse con el suyo antes del final, el juego dice además cuáles son esos ratos y cuál es el último instante honesto (`video` en el plan, `FinalParaElVideo`), y el video los saltea. El último instante lo dicen el Toborochi, el sapo, el Guajojó, la ruleta y las bolillas. Los ratos, solo el Guajojó: el susto, que es siempre de alguien que gana. Con varios premios, todos los juegos los dan juntos al final, y desde que quedan solo quienes ganan (`sinNombres`) el video no escribe ningún nombre.
3. **Se mueve solo con su reloj.** Todo sale de la hora que le da el estadio y nada de `Math.random` ni de una animación de CSS, que es lo que ya pide el auditor exigente.
4. **Lo que marca a alguien** adentro de la escena, y lo que de muy cerca taparía la pantalla, lleva `userData.fueraDelVideo = true`, y el video no lo dibuja.
5. **Se suma a la lista** en `src/video/trato.ts` (`SALEN_EN_EL_VIDEO`), a `JUEGOS` en `src/video/cuarto.ts` y a `RECETAS` en `src/video/tomas.ts`: en qué instante se congela, que tiene que ser antes de que se sepa, y desde dónde se mira cada tramo.
6. **Se mira** con `node scripts/ver-video.mjs --juego <juego>`, con 2, 12 y 60 personas y con varias semillas: hasta la foto, nadie tiene que poder adivinar quién gana. `finales.test.ts` lo mira con los planes de verdad y muchas rondas.

## Lo que el auditor no puede ver

El ritmo de la animación, la legibilidad del cartel y el tartamudeo de los subtítulos ya los mide el auditor exigente, y el ritmo de los hechos, el de emoción. Lo que sigue no, y lo revisás vos antes de subirlo (con las marcas de lo que ya se mide):

- ¿Se entiende qué pasa sin leer el relator? Ya no es de ojo: lo mide [`audit-nino`](#la-prueba-del-niño), con la foto, la tira y la verdad del plan.
- ¿Se lee desde el fondo de la sala, proyectado?
- ¿Dura lo suficiente para generar tensión y lo bastante poco para no aburrir? La ventana útil en modo normal son 24 a 34 segundos: menos y la sala no llega a girar la cabeza, más y se va.
- ¿Hay un hecho legible nuevo cada 1,5 a 2,5 segundos, y nunca más de 4 segundos sin novedad? Ya no es de ojo: lo mide [el ritmo de los hechos](#el-ritmo-de-los-hechos), con la línea de tiempo del plan.
- ¿Los primeros 3 segundos son llamada de atención y no información? Entre el clic y "todos mirando" hay gente hablando; lo que se cuente ahí se lo pierde media sala. También lo mide el ritmo de los hechos.
- ¿Hay silencio justo antes del golpe? Un cuarto de segundo sin nada es el efecto más barato que existe. Lo mide el ritmo de los hechos (de 0,2 a 0,6 s, sobre los efectos).
- ¿Cada pasada, ronda o fase elimina a alguien de verdad? Hubo una que el narrador anunciaba como "¡última pasada!" y no sacaba a nadie. Lo mide el ritmo de los hechos: un subtítulo de «última» sin un hecho `salio` ni `gano` en los 3 s siguientes es una pasada vacía.
- ¿El dato de la tarjeta es verdad? El auditor comprueba que haya un enlace, no que el enlace diga lo que la tarjeta dice. Eso lo comprobás vos, en la fuente primaria, antes de subirlo.
- ¿Se ve bien con 2 participantes y con 200? Que funcione, fluya y no quede quieto lo mide el auditor exigente; si se entiende quién es quién, lo mirás vos. El protocolo tiene su propia prueba de carga en [`src/protocol/carga.test.ts`](../src/protocol/carga.test.ts): sellar diez mil nombres y sortear el máximo de ganadores (trescientos) entre ellos pasa desapercibido.
- ¿El ganador queda claro al final, sin ambigüedad?

## La boleta

Un solo veredicto por juego, con las nueve cosas que un juego tiene que demostrar, armado con lo que los auditores ya dejan en su línea JSON. Un juego entra al selector con las nueve filas en verde más dos vetos humanos: el cultural y el del momento.

```bash
pnpm audit:todo --boleta <juego>                       # corre lo que alimenta la boleta y la arma
node scripts/boleta.mjs <juego> --de docs/capturas/auditorias/<fecha>.json   # la arma sola con JSON ya guardados
```

Escribe `docs/capturas/boletas/<juego>.md` (no se versiona, como las auditorías) y, con `--json`, una línea `{"auditor":"boleta","objetivo":<juego>,"aprobadas":N,"total":9,…}`. Sale con 1 si no aprueba. `--de` acepta varios archivos separados por coma, el informe de la batería o líneas de resumen sueltas (la de `audit-nino --juzgar --json`); `--delatores <archivo>` suma el Bayes máximo del detalle de `audit-delatores --json <archivo>`.

| # | Dimensión | De dónde sale | Verde si |
|---|---|---|---|
| 1 | Justicia | `audit-delatores` (aprobado y el Bayes máximo en %), `audit-rigor` (cero `Math.random`), `audit-game` (comprobación 2: el ganador es el del protocolo) | las tres |
| 2 | Comprensión | `audit-nino` (corridas que pasan sobre el total) | el juego pasa |
| 3 | Identificación | `audit-identidad` (con 8, con 18 y con 50) | 100 % con 8, 90 % o más con 18 |
| 4 | Momento | `audit-emocion` y el veto del momento | todas las de emoción y el veto en ok |
| 5 | Sala y proyector | `audit-legible`, `audit-mezcla` (si corrió), destellos y contorno de `audit-rigor` | todo aprobado; la mezcla sin correr se muestra gris, no roja |
| 6 | Sin olor a apuesta | `audit-palabras` grupo `apuesta` y la pregunta `olor` de `audit-nino` | cero hallazgos |
| 7 | Verdad y respeto | `check-lore` para la tarjeta del juego, `audit-palabras` grupo `vocabulario` y el veto cultural | fuente viva, cero hallazgos, veto ok |
| 8 | Robustez | `audit-rigor` (2, 60 y 200 personas, fugas, saltar), `audit-game` (celular, temas, inglés), `smoke` | todo aprobado |
| 9 | Ganas de volver | la revisión de la experiencia, con la rúbrica de 10 criterios (puntaje sobre 30), leído de `docs/boletas-vetos.json` | 24 o más sobre 30 y sin patrón oscuro; sin entrada, pendiente (gris) |

**Verde, rojo y gris.** Cada fila junta partes. Una parte es verde si pasó, roja si falló y gris si no hay dato: el auditor no corrió, todavía no existe o falta un veto. La fila es roja si alguna parte lo es, gris si no hay rojas pero sí grises, y verde solo si todas lo son. Una fila gris no es verde: la boleta aprueba únicamente con las nueve en verde. Como el resumen de un auditor trae solo lo que falló, «pasó» quiere decir que la corrida existe y ninguna falla le toca al juego (en una corrida de `todos`, las fallas con el prefijo de otro juego no cuentan). `audit:todo --boleta <juego>` corre además `audit-palabras <juego>` (sin Chrome); sus fallas se llaman `apuesta: <unidad>` o `vocabulario: <unidad>` y cada juego toma las de su unidad. La pregunta del olor de `audit-nino` queda en la fila 6: la fila 2 no la cuenta como falta de comprensión, y si no hubo respuestas la parte queda gris.

**Los vetos humanos** viven en `docs/boletas-vetos.json` (versionado, chico): `{ "<juego>": { "cultural": { "ok": true, "fecha": "2026-11-02", "nota": "tarjeta y fuente leídas" }, "momento": { "ok": false }, "volver": { "puntaje": 24, "de": 30, "fecha": "2026-11-02", "patronOscuro": false, "nota": "…" } } }`. Sin entrada, la fila dice «pendiente». Los escribe a mano quien organiza el proyecto; la boleta solo los lee.

**Lo que la boleta no tiene todavía.** La línea JSON de un auditor trae aprobadas, total y fallas, no cada cifra: el Bayes máximo solo está en el detalle de delatores (y solo de la recta de la carrera), y los porcentajes de identificación no están en ninguna línea. Donde falta la cifra, la celda dice «sin cifra» o «sin auditor» y la fila queda gris o verde con esa nota; los auditores no se tocaron para sacar más.

## Qué juegos se ven en 3D por defecto

Desde el pedido 629 (diciembre de 2026), los juegos del selector se ven en 3D, en Prueba y en Oficial, sin interruptor: la carrera de llamas, el trompo, la piñata, El Toborochi, el sapo, el Guajojó y, desde el issue 633, la ruleta (la lista es `JUEGOS_CON_3D` en `src/games/tres/ofrecidos.ts`, que también tiene Bolillas). Desde el pedido 773, en todo aparato con WebGL: un equipo sin placa de video, con 2 GB o 2 núcleos, o donde dos shows ya tropezaron en la última semana, abre el mismo 3D en la calidad mínima (menos resolución, sin sombras ni suavizado, veinticuatro cuadros por segundo parejos), y los nombres se leen igual porque van en otro lienzo. Ni el ahorro de datos ni una conexión lenta lo apagan: el juego se baja apenas hay lista. Si los cuadros se atrasan en medio del show baja la calidad, nunca el motor. El modo para compartir le pide la mitad de las partículas y como mucho la calidad media. Sin WebGL, o si el 3D no llegó a bajar o perdió su contexto y no volvió, el show es el mundo del juego en una imagen con las personas de la lista paradas adentro (`src/games/mundo/`), con el mismo ganador y la misma hora de arranque. La carrera, el Guajojó, El Toborochi y Bolillas cuentan ahí la misma ronda que en 3D. El sapo, el trompo, la piñata y la ruleta son la excepción: quién sale, cuándo y lo que dice el relator son de una ronda propia, y solo coincide quién gana. `?motor=clasico` o `?motor=2d` en la dirección quedan solo para probar y para los auditores, hasta que se borren. La demo (`?demo=`) y la escena fija (`?pose=`) siguen la misma regla. Detalle de la regla y de las medidas en [motores.md](motores.md).

**¿Por qué baja la calidad si los cuadros llegan parejos?** Con un cuadro cada 33 ms no se distingue una pantalla de 30 Hz de una de 60 Hz que no llega a tiempo. Si el juego está en calidad alta, tanto en 3D como en PixiJS baja a media. Si en media sigue a 33 ms parejos, se queda ahí. En cambio, si pierde más de uno de cada cuatro cuadros (13 de los 48 que mira), deja de contar como un ritmo parejo de 30 cuadros por segundo, aunque antes lo fuera, y baja de calidad como cualquier equipo que no llega.

**Los auditores y el 3D.** Un auditor que no pide un motor mira lo que ve la sala, o sea el 3D en los juegos de la lista: con la placa de video (`TINKAZO_GPU=1`), en la calidad de ese equipo, y sin ella, en la calidad mínima. Si se dibujó otra cosa lo dice y sale con error (`scripts/lib/motor-visto.mjs`). `--motor pixi` mira el 2D de esos juegos, `--motor 3d` fuerza el 3D en cualquiera que tenga versión, y `--motor clasico` el motor anterior. `audit-pantalla` (y el grupo de pantalla de `audit-rigor`, que lo usa) también mira lo que ve la sala: junta el lienzo del 3D con el de PixiJS para los destellos y el contraste, anota en cada fila qué motor midió y, con `--compartir`, avisa si midió el 2D; `--motor 2d` o `pixi` mide el 2D. Los de choques, física y altura del ganador miran el cálculo del juego y piden el 2D a propósito. Los que comparan los dos motores (encuadre, tacto, sólidos, lavado) piden cada uno. `?instant=1` se salta el show, así que tampoco hay 3D. Para medir cuadros por segundo con la CPU frenada cuatro veces, `node scripts/medir-3d.mjs` (la compuerta: 30 cuadros por segundo y el 95 % bajo 70 ms con 18 y con 60 personas en un celular de 390 por 844).

## Las ediciones de un juego

Una edición es un juego que ya existe en otro lugar y a otra hora. La primera es **La carrera de noche** ([issue 849](https://github.com/nema1502/tinkazo/issues/849)): la carrera de llamas en el Salar de Uyuni, de noche, sobre una capa fina de agua que refleja la Vía Láctea. Se abre con `?demo=salar` y, con `VITE_JUEGOS_DE_PREMIO=1`, se elige en [su fila](#la-fila-de-las-ediciones). No es un noveno juego: `SELECTOR` sigue con los ocho.

La carrera por dentro es la misma. `carrera-show.ts`, los tiempos, los obstáculos, la cámara y el relator no saben que hay una edición, y la misma ronda cuenta la misma carrera, segundo por segundo. Lo cuida `carrera-salar.test.ts`.

| Qué | Dónde |
|---|---|
| Lo que una edición puede cambiar: la luz, el lugar en 3D y en 2D, la ropa, dos o tres palabras del relator y el festejo | `src/games/llamas/carrera-edicion.ts`, solo tipos |
| Los colores, las ondas y los faroles, sin motor | `carrera-salar.ts` |
| El cielo y el agua, en los programas de la placa | `carrera-salar-agua.ts` |
| La escena en 3D y el respaldo en 2D | `carrera-salar-3d.ts` y `carrera-salar-2d.ts` |
| La ropa de abrigo | `src/games/tres/gente/abrigo.ts` |
| De qué juego es cada edición, y cómo viaja su nombre a otro aparato | `src/games/ediciones.ts` |
| Su música | `src/sonidos/noche-del-salar.ts` |
| Su escena para elegir el juego: la largada de la carrera, con cada llama en el mismo lugar | `src/games/largadas/salar.ts` |
| Su tarjeta | `src/ui/juegos-de-premio/textos.ts` y `public/juegos/portada/salar*.webp` |

**El reflejo.** El cielo en el agua es una cuenta en el piso y lo ve todo el mundo. Las llamas y quienes las montan se reflejan con una segunda pasada, a menos resolución, solo donde la carrera de siempre hace su mapa de sombras (una PC en calidad alta), que acá se apaga. El reflejo manda a dibujar más piezas que esa sombra, en un cuadro más chico: medido por software, con 18 y con 200 personas el cuadro tarda lo mismo. En los demás se reflejan las luces de cada uno. Lo que está sobre el agua y no tiene que verse dos veces va en la capa `SIN_REFLEJO`: las marcas del piso, como el aro de quien va adelante y el de quien se queda, y los signos de los sustos.

**Lo que la placa hace una sola vez.** El cielo se pinta en doce fajas, una por cuadro, y los programas del espejo se piden de a uno, todo detrás del título (`aparte`, en `MundoDeEdicion`, que entra al [armado por partes](motores.md#lo-que-aguanta-un-celular)). `cuadro` no dibuja nada: lo que se dibuja aparte va en `reflejar`, que se llama cuando la escena ya se puede dibujar. Si el título se salta, el cielo se termina antes del primer cuadro.

**Lo que le pide a un celular.** Lo mismo que su juego, o menos: `scripts/probar-celular.mjs` mira también las ediciones (`EDICIONES`, en `scripts/lib/juegos.mjs`) y las compara con los topes de su juego. Una edición no tiene topes propios.

**El nombre viaja entero.** En el enlace de quien mira y en la noche en vivo, el juego sigue siendo la carrera (`g`) y la edición va aparte (`s`, en `paraElViaje`). Una página guardada de antes no mira `s` y muestra la carrera de siempre, a la misma hora y con el mismo final. Una edición que la página no conoce cae en lo mismo. Ver de nuevo, el que retoma después de recargar y el video (también el que se pide desde el comprobante o desde Mis sorteos, en el navegador donde se vio) usan la edición. La tarjeta del juego lleva su portada. De fondo, a pantalla entera, va la foto de su lugar sin nadie (`fotoDeEdicion`, en `mundo/imagenes.ts`).

**La música.** Un charango punteado, la zampoña que contesta desde lejos y un bombo que se oye del otro lado del agua y llega en la recta. Es la misma banda del sitio con un arreglo propio (`paso`, en `PerfilMusica`), pura y en la escala de los efectos. Los momentos los manda el show, así que son los de la carrera, y los efectos también. Baja con la edición y suena igual de fuerte que la de siempre hecha en el navegador: unos -28,7 LUFS las dos, medido sin parlante. Se la escucha en `escucha.html?escucha=1`.

**En el video.** Se filma a las mismas horas que la carrera, sin ladear la cámara. El video mueve la cámara recién al dibujar, así que el cielo se vuelve a apoyar en ese momento, y el espejo no va: se reflejan las luces, como en un celular.

### La fila de las ediciones

Con `VITE_JUEGOS_DE_PREMIO=1`, la ventana de los juegos lleva una fila aparte debajo de los ocho (`src/ui/juegos-de-premio/`). Es lo que se abre al verificar la cuenta.

- **Cerrada**, la tarjeta va a todo color, con Probarla y Abrirla. A quien entró solo con una billetera, o con el servicio apagado, le queda Probarla. Probarla lleva a la demostración, que no graba nada, y la lista a medio armar vuelve al terminar. No se muestra con la lista sellada, con el resultado puesto, ni en la demostración, el ensayo o el stand.
- **Abierta**, es una carta más. El toque lo atiende la misma ventana, con las mismas reglas que las ocho: una edición va con la lista si va su juego (`juegoBase`), y si no, dice por qué.
- **Quién la abre** se conecta en `main.ts` con `conectarLosDePremio` (`puerta.ts`): `tiene()` contesta en el acto y `abrir()` hace lo que haga falta. Cuando cambia, `tinkazo:confirmado` en `document` vuelve a dibujar la fila. Sin nadie conectado se prueba y nada más.
- **Lo que no hace.** Las flechas, Sorprendeme y el juego que se pone solo nunca llegan a una edición. La elige la persona, vuelve al recargar con la lista guardada, y el premio que sigue sale con otro juego.
- **No es una cerradura.** El juego es solo cómo se ve el sorteo: no entra en el sello ni cambia quién gana.
- **Con la llave apagada** no baja nada de la carpeta. En el código de siempre cada condición lleva `import.meta.env.VITE_JUEGOS_DE_PREMIO === "1"` escrita entera, y así el armado la borra.

**Para sumar otra edición:**

1. Su nombre en `Game` (`src/state.ts`), en `ediciones.ts`, en `GAMES` (`src/main.ts`) y en las dos listas de `tres/ofrecidos.ts`. Su título y su frase, en los dos idiomas.
2. Un módulo que exporta su `Edicion`, y su renglón en `src/games/pixi/index.ts`, que la baja recién cuando se la juega.
3. Su plan sin 3D en `mundo/de-los-juegos.ts` y su imagen con `scripts/capturas-mundo.mjs`.
4. Su foto en `mundo/imagenes.ts`, su receta en `src/video/tomas.ts` y `cuarto.ts`, y adónde llega la espera en `espera-viva/viaje/ruta.ts`.
5. Su tarjeta: un renglón en `LOS_DE_PREMIO` con su frase en los dos idiomas, y su portada en `public/juegos/portada/` (`<id>.webp` de 640x360 y `<id>-360.webp` de 360x203, y las dos con `-light`). Con dos juegos o más las frases de la fila pasan solas al plural.
6. Su escena para elegirla: un archivo en `src/games/largadas/` con `largadaDe` y lo que la edición tiene en 3D, sin su música ni su dibujo en dos dimensiones, su renglón en `indice.ts` y su tope en `topes.ts`. El color de su piso va en `PISOS` (`src/ui/mundo/escenario.ts`) y en `fila.css`. La portada de la carrera de noche salió de ahí, con cuatro personas: la herramienta con `?motor=3d&auditar=vitrina`, `__vitrina.foto(5.2)` y un recorte. La de día es la misma, un poco más clara, para que no sea un pozo en la página clara.
7. Su música, si la trae: un módulo que llama a `registrarMusica`, importado desde la edición, y su identidad en `src/music.ts`.
8. Su nombre en `EDICIONES` (`scripts/lib/juegos.mjs`), y `node scripts/probar-celular.mjs --juegos <id> --topes`, también con `--fuerte` y con `--titulo`.
9. Las pruebas de `carrera-salar.test.ts`, `carrera-salar-3d.test.ts`, `carrera-salar-viaja.test.ts` y `largadas/salar.test.ts`, con la suya: la misma ronda, nada en el camino, nada que baje de más. `juegos-de-premio/fila.test.ts` mira sola que a cada juego de la fila no le falte nada.

## Juegos actuales

Los ocho del selector, en su orden: los de la auditoría de juegos que siguen, de las salas chicas a las grandes, y al final el Guajojó y El Toborochi (entraron el 2 de noviembre de 2026, después de pasar la batería, la prueba de justicia y la prueba del niño), y Bolillas, que entró a fines de diciembre de 2026 ([issue 72](https://github.com/nema1502/tinkazo/issues/72)). **La chovena, el teleférico y La Entrada salieron del selector el 8 de diciembre de 2026** (la chovena y el teleférico no se entendieron en la pantalla grande en los eventos del 28 de noviembre: no se veía quién avanzaba ni quién ganaba; La Entrada es una danza de grupos y la sala ve comparsas, no personas; quedan en observación, [issue 333](https://github.com/nema1502/tinkazo/issues/333), para ver si tienen arreglo): siguen abriendo con `?demo=chovena`, `?demo=teleferico` y `?demo=oruro`, sus archivos no se tocan, sus botones quedan en `index.html` apagados (`hidden`), y salieron de `SELECTOR` en `src/ui/recomendar.ts` y `scripts/lib/juegos.mjs` y de `RANGOS`; con un orden de turnos la chovena ya no se ofrece (`JUEGOS_DE_TURNOS`: quedan la ruleta, el Guajojó y la carrera). **De pie y El Trueque salieron del selector el 26 de octubre de 2026** (decisión del proyecto: El Trueque no pasa la prueba del niño y De pie es un juego de leer que un chico de cinco años no sigue; la prueba del niño pide que cualquier cuadro de un juego diga, sin leer, quién va adelante, hacia dónde van, cuánto falta y qué acaba de pasar): siguen abriendo con `?demo=quien` y `?demo=trueque` (De pie vive sobre el kit: `crearJuego`, el primero en migrar, el 26 de octubre de 2026), sus archivos no se tocan, sus botones quedan en `index.html` apagados (`hidden`: `audit-game` dice «apagado»), y salieron de `SELECTOR` en `src/ui/recomendar.ts` y `scripts/lib/juegos.mjs` y de `RANGOS`. Con la lista sellada, el selector los reordena según cuántas personas hay ([`src/ui/recomendar.ts`](../src/ui/recomendar.ts)).

| Juego | `?demo=` | Tipo | Hasta | Documento |
|---|---|---|---|---|
| Carrera de llamas | `race` | Kit de juegos (`crearJuego`), motor PixiJS | 200: hasta 30 corren todas y se van echando de a una. Con más, por tandas. Ocho en la final (y hasta ocho premios) | [carrera.md](juegos/carrera.md), el plan, las tandas, la recta y lo que mide el auditor de delatores. El motor de respaldo tiene la carrera de antes (ver el párrafo que sigue a la tabla) |
| Sapo | `sapo` | Módulo propio (solo motor nuevo) | De 2 a 40 en el selector, ideal de 6 a 12, y hasta doce premios (`RANGOS` en `src/ui/recomendar.ts`). El juego en sí lo aguanta con 200, con clasificatoria a 12 (`?demo=` y los auditores) | [sapo.md](juegos/sapo.md) |
| Trompo | `trompo` | Módulo propio (solo motor nuevo) | De 2 a 14 en el selector, ideal de 5 a 14 (`RANGOS` en `src/ui/recomendar.ts`). El juego en sí lo aguanta con 200 (`?demo=` y los auditores) | [trompo.md](juegos/trompo.md) |
| Piñata | `pinata` | Módulo propio (solo motor nuevo) | 200 | [pinata.md](juegos/pinata.md) |
| Ruleta | `wheel` | Módulo propio | 200 (con más de 24, cada gajo reúne a un grupo) | [ruleta.md](juegos/ruleta.md) |
| Guajojó | `guajojo` | Kit de juegos (`crearJuego`), motor PixiJS | 64 en el selector (desde el 8 de diciembre de 2026: por encima nadie lo miró y el grupo es una masa de figuras diminutas), ideal de 8 a 30 | [guajojo.md](juegos/guajojo.md): la noche en vela en el curichi. El canto da sueño, a quien se duerme se le apaga la vela, y quien llega en vela al amanecer recibe una pluma de oro |
| El Toborochi | `toborochi` | Kit de juegos (`crearJuego`), motor PixiJS | 200, ideal de 8 a 40 | [toborochi.md](juegos/toborochi.md): cada persona en su flor, el surazo que las baja como en paracaídas y el colibrí que encuentra la suya |
| Bolillas | `bolillas` | Kit de juegos (`crearJuego`), en 3D donde el equipo puede y en PixiJS donde no | 200, ideal de 5 a 12, y hasta once premios. Con más de doce, antes pintan por grupos hasta que quedan doce canicas | [bolillas.md](juegos/bolillas.md): atardece en el Salar de Uyuni, y cada canica guarda un color: por turnos una saca a otra, la que sale vuelve a su dueño y pinta la sal, y la última atrapa el último rayo de sol y pinta el Salar entero |

**La carrera de llamas en el motor de respaldo.** El motor anterior, el que corre con `?motor=clasico`, no se actualiza: su carrera es `src/games/race.ts` y sigue siendo la de antes, con hasta ocho carriles fijos. No tiene las llamas que se van echando de a una, ni las tandas con más de 30 personas, ni la marcha pareja ni lo sólido que se describe en [carrera.md](juegos/carrera.md). El sorteo es el mismo, porque el show no decide nada: cambia lo que se ve. La tarjeta de la carrera en la portada (`jgRaceB`), `juegos.html` y las recomendaciones del selector (`rec.race.ideal` y `rec.race.alto`) describen al motor principal, que es el de todos desde el 28 de septiembre de 2026 ([motores.md](motores.md)).

**El selector quedó en diez** el 21 de octubre de 2026, con la auditoría de juegos: entró El Trueque, la fusión del Aguayo y la Constelación, y esos dos salieron. La tómbola había salido el 20, cuando el selector empezó a recomendar según la cantidad de personas. **Y quedó en ocho el 26 de octubre de 2026,** cuando salieron De pie y El Trueque (arriba). **Volvió a diez el 2 de noviembre de 2026**, cuando entraron el Guajojó y El Toborochi. **Y quedó en siete el 8 de diciembre de 2026**, cuando salieron la chovena, el teleférico y La Entrada (arriba). **Volvió a ocho a fines de diciembre de 2026**, cuando entró Bolillas. Los que salieron siguen abriendo con `?demo=` y conservan su captura (`public/juegos/<juego>.webp`, que también es el fondo de su tarjeta de cómo se juega), pero salieron de la página de juegos y de la portada, igual que los que salieron antes: la página muestra lo que se puede elegir. Si la ruleta está elegida y hay más de doscientas personas, el sorteo pasa a la carrera, o a la piñata con más de ocho premios, que se ven en 3D (hasta el pedido 773 era la tómbola, que no tiene botón: `showFrozen` en `src/ui/freeze.ts` y `playableGame` en `src/state.ts`).

**Luz roja, luz verde salió del selector** el 5 de octubre de 2026, cuando entró la Chovena: cubría la misma necesidad (parar y seguir), pero sin nombre boliviano, con la sombra de una serie de apuestas y con un Faro que era un concepto técnico escondido.

**Los que salieron del selector** el 30 de septiembre de 2026, porque sumaban poco: la carrera de cohetes y las balsas de totora eran la misma carrera de llamas con otra piel, y el Cierre de Libro era el menos visual. El código sigue y se abren con `?demo=` mientras se decide si se borran; la ruleta con más de 24 personas pasaba a la carrera de llamas, no al Cierre de Libro. Desde el 16 de octubre de 2026 pasaba a la tómbola, que muestra a todos con su número: la carrera ponía ocho en pista y dejaba afuera al resto. Hoy la carrera los hace pasar a todos, y desde el pedido 773 la ruleta con más de 200 vuelve a ella.

| Juego | `?demo=` | Documento |
|---|---|---|
| Cierre de Libro | `ledger` | [cierre-de-libro.md](juegos/cierre-de-libro.md) |
| Carrera de cohetes | `rockets` | [carrera-stellar.md](juegos/carrera-stellar.md) |
| Luz roja, luz verde | `luz` | [luz-roja-luz-verde.md](juegos/luz-roja-luz-verde.md) |
| Balsas de totora | `totora` | [balsas-de-totora.md](juegos/balsas-de-totora.md) |
| Tómbola (salió el 20 de octubre de 2026) | `tombola` | [tombola.md](juegos/tombola.md) |
| Aguayo, antes Pasanaku (salió el 21 de octubre de 2026; lo reemplaza El Trueque) | `pasanaku` | [pasanaku.md](juegos/pasanaku.md), que ahora cuenta el Aguayo |
| Constelación Stellar (salió el 21 de octubre de 2026; la reemplaza El Trueque) | `stellar` | [constelacion-stellar.md](juegos/constelacion-stellar.md) |
| De pie, antes ¿Quién es? (salió el 26 de octubre de 2026) | `quien` | [quien-es.md](juegos/quien-es.md) |
| El Trueque (salió el 26 de octubre de 2026) | `trueque` | [trueque.md](juegos/trueque.md) |
| Chovena (salió el 8 de diciembre de 2026: no se entendió en la pantalla grande en los eventos del 28 de noviembre, queda en observación, issue 333) | `chovena` | [chovena.md](juegos/chovena.md) |
| Teleférico (salió el 8 de diciembre de 2026: no se entendió en la pantalla grande en los eventos del 28 de noviembre, queda en observación, issue 333) | `teleferico` | [teleferico.md](juegos/teleferico.md) |
| La Entrada, antes Carnaval de Oruro (salió el 8 de diciembre de 2026: es una danza de grupos y la sala ve comparsas, no personas, queda en observación, issue 333) | `oruro` | [la-entrada.md](juegos/la-entrada.md) |

**En camino al selector:** ninguno por ahora. Un juego nuevo nace apagado (`?demo=<id>` lo abre) y entra con `node scripts/nuevo-juego.mjs --encender <juego>` al pasar la batería y con el sí de quien mantiene el proyecto.
