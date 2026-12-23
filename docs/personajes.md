# La figura de cada persona

Cada persona de la lista tiene su personaje: un busto de bloques que sale solo de su nombre. El código está en `src/personajes/`. Lo usan la herramienta nueva (`?mundo=1`), el show, el viaje en micro (`?espera=micro`), el sitio con la cara nueva ([sitio.md](sitio.md)), los dibujos del [blog](blog.md), que se arman con el sitio y no son de ningún sorteo, y la foto que se comparte (`src/foto/figurantes.ts`). Cuando la cara nueva se prenda para todos, reemplaza al emblema cuadrado de `src/avatar.ts` en todos lados a la vez, para que nadie tenga dos caras en el mismo sorteo.

## Qué dice y qué no

- **El cuerpo es el mismo para todos, y la piel también.** Ninguna cara de la lista tiene pestañas, labios ni barba. La piel es una sola, de arcilla clara, y no sale del nombre: nada habla del color de piel, de la edad ni del origen de nadie. Lo que cambia es lo que cualquiera se puede poner: la ropa, el gorro y el pelo en tres castaños.
- **Lee el nombre solo para no confundir.** El pelo es lo único que una sala lee como de mujer o de varón. Si el nombre de pila es claramente de mujer o de varón, a la persona no le toca un pelo que se lea del otro. Si no es seguro, lleva una gorra o un sombrero y el pelo hasta la mandíbula, que le quedan a cualquiera. Lo hace `genero.ts` en el aparato, con una lista corta de nombres y la terminación: sin red, sin guardar nada y sin escribirlo en ningún lado. Ante la duda no contesta. Una prueba lee el código y falla si algo de afuera de esta carpeta lo usa. Puede equivocarse, y por eso ninguna pieza es una burla para nadie.
- **No dice quién gana.** El módulo no conoce la ronda ni el resultado, y una prueba lee sus archivos y falla si alguno los importa. Tampoco usa azar, reloj ni red. El gesto de ganar lo pide quien dibuja, y se pide con el resultado a la vista y nunca antes.
- **El dorado y el resplandor son de quien ganó.** `colorDePersona` da un acento de la [marca](marca.md) a cada nombre, y el amarillo no está entre ellos. Ninguna ropa, ningún pelo y nada de lo que alguien lleva se le parece: una prueba mide la distancia entre los colores como la ve el ojo (CIEDE2000), y la tela que más se acerca, el naranja, queda a más de 28 del amarillo. Desde 10 se nota de un vistazo.

## La regla de la clave

`clave(nombre)` deja el nombre sin los caracteres que no se ven, sin tildes, en minúsculas y con un solo espacio entre palabras. Las letras anchas de algunos teclados y las voladas, como en Mª, cuentan como las comunes. Con eso se elige cada pieza, así que "María  PEÑA" y "maria pena" tienen la misma figura.

| Qué llega | Qué da |
|---|---|
| Dos personas con el mismo nombre | La misma figura con `clave`, a propósito. Para separarlas está la función de la lista |
| Otro alfabeto, emojis, un nombre de 200 letras, un correo o una cuenta | Su figura, como cualquier texto |
| Un nombre vacío o hecho solo de caracteres que no se ven | `null`, y se dibuja el hueco neutro: una cabeza y unos hombros lisos, iguales para todos |
| Una línea interna de persona (empieza con `p1:`) | `null`. No es un nombre, y dibujarla le inventaría una figura a alguien |

La función recibe el nombre ya listo. Cambiar una cuenta por el nombre de su equipo, o sacarle a una participación su número, es de quien la llama.

Con `clave` sola y listas inventadas de dos nombres y dos apellidos, medido el 21 de diciembre de 2026 en el tamaño chico: con 25 personas no se repitió ninguna en 100 listas, con 70 se repitió una en 3 de cada 100 y con 200 hay en promedio 0,4 repetidas por lista, dos en la peor. Al lado siempre va el nombre.

### Quién es quién: una sola regla

Quien se vio en el juego con un gorro rojo lo lleva también en la lista, en el micro, en la foto, en el video, en Mis sorteos, en el celular de quien mira y al comprobar el sorteo. La regla vive en un solo archivo, `src/quien-es-quien.ts`, y nadie más decide qué personaje le toca a alguien de una lista:

- `quienEsQuien(lineas)` es la lista entera leída por persona: `clave(linea)` da el personaje de alguien, por su línea o por su nombre, y `esta(linea)` dice si está.
- `clavesDeLasLineas(lineas)` da uno por renglón, en su orden. Es lo que pide un juego. Al juego del segundo premio le llega la lista sin quien ya ganó: si están todos en la lista cerrada (`src/lista-cerrada.ts`), sale de ella, y nadie cambia de cara entre un premio y el otro.
- Hasta 300 personas se cuida que no haya dos iguales. Con más, cada una va con la figura de su nombre a secas.
- Quien tiene varias participaciones es una sola persona. Quien no se llama igual letra por letra es otra, como en el sello.

Para poner a alguien al lado de su nombre en la página está `src/ui/cara-de-persona.ts`: `caraHtml(nombre, lado)` deja el lugar y `vestirCaras(donde, lineas)` lo llena cuando está por verse, primero con la figura y después con el retrato. Así una lista de mil no cuesta más que una de doce. `src/quien-es-quien.test.ts` y `src/verify-caras.test.ts` comparan a la misma persona en cada lugar.

**El emblema de cuadraditos (`src/avatar.ts`) no es una persona.** Con la cara nueva no se usa para nadie de una lista. Queda en tres lados, y `src/emblema.test.ts` no deja sumar otro sin escribir por qué:

- Sin la cara nueva, donde estuvo siempre, y en el motor anterior de los juegos, que solo se abre con `?motor=clasico`.
- En la cuenta de quien organiza (`src/ui/account.ts` y `src/ui/cuenta-chip.ts`), cuando se dibuja una dirección. Una dirección no es alguien de la lista, y darle una cara haría creer que sí. Con las ventanas nuevas ese lugar lo ocupa el personaje de quien entró.

**Dónde no se puede saber quién es.** La página de comprobar tiene solo lo que se selló. En una lista de cuentas de equipos, el juego muestra el nombre del equipo y esta página la cuenta, así que cada una dibuja lo que nombra. En una campaña de personas lo sellado no trae nombres: va el hueco neutro, sin inventarle una cara a nadie.

### En una lista

Lo que sigue es cómo se reparten las claves por dentro. Quien dibuja usa la regla de arriba.

`clavesDeLista(nombres)` recibe la lista entera y devuelve la clave de cada uno, para que dos personas de la misma lista no salgan iguales ni se repita mucho un pelo. Es aparte de `clave`, no la cambia y no sabe de qué sorteo es la lista.

- Da siempre lo mismo para la misma lista en el mismo orden. Sumar a alguien al final no cambia a los que ya estaban, salvo lo que sigue.
- La clave que devuelve se usa entera. Si otra pantalla dibuja a la persona, hay que mandarle esa clave: con el nombre a secas puede salir otra figura.
- La lista también dice en qué orden están escritos los nombres. Un curso suele ir con el apellido primero, y ahí el nombre de pila es la tercera palabra. Si al sumar gente cambia lo que se lee del orden, puede cambiar la figura de alguno.
- **La misma persona en dos sorteos distintos** conserva siempre la forma de la cabeza, la inclinación, el lado al que mira y su color. El pelo, la ropa y la cara pueden cambiar si en una de las dos listas se parece a alguien que está antes. Medido con listas inventadas, sale igual en las dos siete de cada diez veces con 25 personas, y cuatro de cada diez con 200. Donde importe que sea siempre la misma, se usa `clave`.

## De qué color va cada cosa

Hasta el 22 de diciembre de 2026 la piel, el pelo y la ropa compartían cuatro tonos crema. Una multitud entera se veía apagada. Ahora cada parte va de su color, y todos salen de un solo lugar: `src/personajes/paleta.ts`.

- **Sale del nombre y de nada más.** La misma clave da los mismos colores en la lista, en la foto y en el retrato que un juego pone en un gajo o en un caramelo. La excepción son los muñecos hechos a medida (`src/games/tres/gente/a-medida.ts`): llevan lo suyo en los juegos en 3D y en su retrato, y donde no hay 3D van con la figura común de su nombre. La ropa y el gorro van del color de esa persona, el segundo color es otro de los cuatro o la tela sin teñir, y el tercero, uno distinto de los dos. Las rayas, los cuadros y las guardas se ven con ellos.
- **`TINTA` dice qué lugar tiene cada cosa** en la paleta. Lo que solo se ve de cuerpo entero (los cachetes, el pantalón y el zapato) lo suma `paletaDeCuerpoEntero`.
- **Los muñecos de cuerpo entero que hay hoy todavía no usan esta paleta.** La gente del teleférico en 3D lleva el color del emblema viejo, con una piel y un pelo propios, y los chicos que miran el trompo son parte del lugar y no son nadie de la lista. El que venga a reemplazarlos tiene que tomar los colores de acá, con `paletaDeCuerpoEntero`: hasta entonces nada fuera de las pruebas la usa.
- **La grilla no cambió ni una celda.** `partes.ts` dice de qué parte es cada una: lo sabe cada pieza al pegarse. Quien pide la grilla recibe los mismos números de siempre: `vectores.json` guarda los de antes del color, y sumó los de quien saluda con trenzas, que tocan los dos costados a la vez.
- **Lo que va en la cabeza lleva dos colores.** La gorra, el paño de la llama de uno, y la visera y la red del otro. La boina y el sombrero son lisos, con su cinta. En la vincha la cinta es de uno y las colas del otro.
- **Una guarda va entera del segundo color.** En el poncho y en el tejido el tercero entra en un solo renglón fino de la grande, y la chica, que no tiene ese renglón, no lo lleva.
- **Quien está atrás conserva sus colores, más apagados.** Se pierde en el aire del lugar, que tiene dos colores y nada más: `AIRE_DEL_LUGAR`, en `tonos.ts`, con uno oscuro para la noche y un lila claro para el día. La herramienta y el sitio usan el de su tema, y el show, la foto y el video, que son siempre de noche, el oscuro. La hoja del sitio lo repite en `--s-aire-fig`, y una prueba mira que sea el mismo. Cuánto se pierde alguien lo dice cada lugar: `aire` en los tonos de un lienzo, y `--fig-aire` y `--fig-lejos` en la página. Nadie va en gris ni en crema.
- **El contorno se separa del fondo en los dos temas.** De día es oscuro. De noche es lila, porque uno oscuro dejaba el pelo castaño perdido en el fondo. Las líneas de la cara van siempre oscuras (`LINEA`) y se pintan encima del contorno. Contra los fondos donde se para la gente mide 3 a 1 o más, y una prueba lo mira. A quien se busca y se encuentra en la página de comprobar lo marca un renglón del color de la letra, y ahí el contorno va del color de la página. El lila va también donde el fondo es oscuro en los dos temas, como la ventanilla del micro, y en la figura del sitio que viaja en un archivo solo, porque se ve de día y de noche. En el blog queda oscuro: ahí la gente está parada contra un cielo de color, y el lila se perdería en él.
- **Sin distinguir el rojo del verde** cada persona se sigue encontrando por la forma: el pelo, el gorro, los lentes y el dibujo de la ropa. Otra prueba mira que en una sala de cuarenta no haya dos iguales sin contar el color. El dorado también se separa: con los colores como los ve quien no tiene los conos del verde, la tela que más se acerca, la naranja, queda a más de 11.
- **El retrato** que un juego pone en un gajo o en un caramelo va sobre el color de esa persona, muy claro (`fondoDelRetrato`). Su piel, su pelo, su ropa y su gorro quedan todos a más de 10 de ese fondo, y una prueba lo mide. El naranja se aclara más que los otros: a medio camino era igual a la piel.
- **La piel y la tela que la toca se distinguen.** También donde la piel está en sombra, y también la ropa de su dibujo: van todas a más de 10, y una prueba lo mide. Por eso el naranja claro tira a rosado.
- **Quien no tiene un nombre que mostrar** va en un lila liso, que no es el color de nadie. Si ganó, va en dorado liso.

## Cómo se dibuja

- **Dos tamaños.** El chico tiene 16 por 18 celdas y el grande 48 por 54. `nivelPara(lado)` dice cuál va: el grande desde 110 píxeles, y desde 186 con los brazos arriba.
- **Con luz.** En la grande la cara mira un poco hacia un lado y el costado de la oreja queda en un cuarto tono, la piel en sombra. Es el mismo para todos: sale de la luz y no del nombre.
- **Siempre en un cuadrado transparente**, centrada y apoyada abajo. `figuraSvg` la da como texto para la página, con los colores de la persona adentro, y toma del tema el contorno. `lienzoDeFigura` y `pintarFigura` la pintan en un lienzo, con celdas de píxeles enteros para que nunca quede borrosa. En un cuadrado de menos de 19 píxeles no se pinta nada.
- **Con gestos.** Quien dibuja puede pedir que salude, que gane o que parpadee. `TONOS_GANA` la pinta en dorado, con la piel más clara que la ropa y la guarda más oscura para que no quede una mancha lisa, y suma el resplandor (en la página, `TONOS_DE_LA_PAGINA_GANA`, con los colores que la página diga en `--fig-brillo` y `--fig-brillo-2`): cambia toda la paleta, y las líneas, los dientes y los ojos quedan iguales para que la cara se lea igual. Con el gesto de ganar ya sale en dorado.
- **Con memoria acotada.** Lo ya dibujado se guarda hasta un tope y después se suelta lo que hace más tiempo no se pide. Una lista de 2.000 personas entra en chico y no crece más. Los brazos que se mueven suben en pasos, tres en la chica y cincuenta en la grande, y así un movimiento repite dibujos ya guardados en lugar de armar uno nuevo en cada cuadro de la pantalla.
- **Pesa menos de 12 KB comprimido**, y una prueba lo mide. Hoy son unos 11,1: la paleta y saber de qué parte es cada celda entraron en lo que ahorró comprimir los dibujos. No entra en la página del celular de quien participa, que está en su tope: `pnpm check:peso-participar` cuenta esta carpeta. Con la cara nueva (`VITE_ANOTARSE_NUEVO`) baja después de pintar y tiene su propio tope, que mide la misma comprobación.

## El muñeco de los juegos

En los juegos en 3D la misma persona es un juguete de vinilo de cuerpo entero (`src/games/tres/gente/`, con su [guía](../src/games/tres/gente/README.md)). Toma de acá las piezas y los colores, así que en la lista y en el juego se la reconoce. La excepción son unos pocos muñecos hechos a mano, más abajo.

- **La cara es suave** desde el 22 de diciembre de 2026: ojos redondos con brillo, cejas arqueadas, nariz de botón y sonrisa curva. Hace el mismo gesto que la de la lista, que sigue hecha de bloques. Antes el muñeco llevaba esos bloques en relieve, y de cerca se veía dura.
- **Las pestañas largas** las llevan solo los muñecos con pelo largo o trenzas, que esta carpeta le da únicamente a un nombre que se lee de mujer sin dudas. El muñeco mira el pelo que le tocó y nunca el nombre.
- **A unos pocos nombres les toca un muñeco hecho a mano.** En los juegos en 3D y en su retrato llevan otro peinado, otra ropa y otros colores. Donde no hay 3D, y al comprobar un sorteo, va su figura de siempre. En el código no está el nombre, sino un número que sale de él: evita que se lea, pero no es un secreto.

## El retrato

En los juegos en 3D cada persona es un muñeco de vinilo (`src/games/tres/gente/`), con la cara, el gorro y la ropa que le da la misma clave. Donde hay gente y no hay un juego, va el retrato de ese muñeco: `src/personajes/retrato.ts`.

- **Nadie espera.** Primero sale la figura en color y, cuando el retrato está hecho, la cambia con un fundido corto y sin que nada se corra. Sin 3D, con ahorro de datos, con una conexión lenta o en un aparato que abriría los juegos en la calidad mínima, queda la figura.
- **Se hacen fuera de la pantalla,** de a varios en una sola llamada de dibujo (`estudio.ts`), con la página quieta y todos con la misma luz y el mismo encuadre. Usan un contexto de WebGL propio que se suelta a los cuatro segundos de terminar, o en el toque de Sortear. Desde el toque de Sortear hasta que se cierra el resultado del último premio no se prepara ninguno. Lo único que se dibuja con quien ganó a la vista es lo que se está esperando: su dorado y los de la foto.
- **Sin frenar la página.** Lo que más cuesta es moldear la ropa, el pelo y la cara de cada quien, y se hace una vez por prenda. Se moldea de a una persona y se suelta la página entre una y otra. Si dos tardan mucho, las que siguen van con menos detalle, que a ese tamaño casi no se nota.
- **Primero se prueba.** Si el aparato va lento no se muestra a nadie: media lista con retrato y media sin él se vería rota. Si se nota después, porque los nombres llegaron de a uno, quienes ya lo tenían vuelven a su figura.
- **No dicen quién gana.** Se preparan los de toda la lista, en su orden, antes de sortear. El dorado se pide aparte, con el resultado a la vista.
- **Ocupan poco.** Uno mide 128 píxeles de lado: los de doscientas cincuenta personas entran en 16 MB, y en la lista solo los renglones a la vista tienen su lienzo. De 251 a 500 personas, para el micro y los juegos se hacen todos de 64 píxeles, con 8 MB aparte. Con más gente que esa, donde se ven todos juntos van todos con su figura. En el video, desde 251.
- **Dentro de un juego, los que ya están.** La cara al lado de cada nombre, la de cada gajo de la rueda y la del cartel de quien ganó son el retrato del muñeco que se ve jugando (`src/ui/show/muneco.ts`). Van si al empezar el show estaban los de todos. Si falta uno, van todos con su figura hasta el final.
- **En el final, los mismos.** La escena de quien ganó y la lista de todos salen con el retrato que ya estaba hecho, así que el golpe no espera nada. El dorado se pide cuando la entrada de quien ganó terminó, y toma su lugar con un fundido (`src/ui/show/munecos-del-final.ts`). Si no llega, queda como estaba. Cuando la fiesta sigue en el mundo del juego no se pide: ahí quien ganó ya festeja en 3D, y todo esto espera por si ese mundo se cae. Un orden de turnos y el Amigo secreto no llevan dorado.
- **Un personaje por persona.** Un juego que dibuja a la gente pide sus claves a `clavesDeLasLineas` (`src/quien-es-quien.ts`) y no a `clavesDeLista`: repartirlas de nuevo con otra lista le cambia la ropa a alguien. Una prueba lo cuida.
- **La foto espera un segundo,** contando las tres medidas juntas. Lo que no llegó va con la figura de todos y queda hecho para la próxima.
- **Todo camino a un juego avisa quiénes son.** La lista que se sella o se retoma, el ejemplo, el ensayo, el celular de quien mira y el enlace de una repetición llaman a `vieneUnShow` (`src/ui/show/enganche.ts`) apenas saben los nombres, y ahí se preparan los de todos. El ejemplo, que se sella solo, los espera hasta seis segundos. Una prueba falla si un camino nuevo no avisa (`src/ui/show/caminos-al-show.test.ts`).
- **Dónde sigue la figura.** Comprobar y la página para anotarse en un evento no hacen retratos: son páginas que cualquiera abre con un QR, muchas veces con pocos datos, no muestran un juego, y el retrato baja el 3D.

`pedirRetratos(claves)` los hace y `retratoListo(clave)` da el que ya está. En la herramienta, `ponerPersona` (`src/ui/mundo/retratos.ts`) hace el cambio solo.

## Cómo se guardan los dibujos

Las celdas de cada pieza van comprimidas en `CELDAS` (`src/personajes/celdas.ts`), y `piezas.ts` las lee la primera vez que hacen falta: las chicas primero, y las grandes recién cuando alguien pide una. Medido en una compu, leer todas las chicas lleva entre una y tres centésimas de segundo, y todas las grandes, entre tres centésimas y una décima. Pasa una sola vez por página. La herramienta usa las chicas, y la primera grande es la de quien ganó: para que no se lean justo en ese momento, la pantalla del show las va leyendo antes, de a una y soltando la página entre una y otra (`src/ui/show/adelanto.ts`).

No se escriben a mano. `node scripts/dibujos-personajes.mjs sacar dibujos.txt` las pasa a un texto con una letra por celda, que se puede mirar y cambiar, y `guardar` las vuelve a comprimir. Si no cambió nada, o si no encuentra dónde guardarlas, lo dice. Una prueba comprueba que la ida y la vuelta den lo mismo.

## Los brazos

`poses.ts` dibuja los brazos en la misma grilla, con hombro, codo, puño y mano. En lugar de un gesto se puede pedir una pose, `{ sube, cara }`:

- **La grande** sube los brazos a cualquier punto, de `0` (abajo, la figura quieta) a `1` (las dos manos arriba de la cabeza). Las manos van abiertas, con los dedos para arriba y el pulgar para adentro, donde se apoya lo que sostienen.
- **La chica** tiene tres alturas, `0`, `0.5` y `1`, para que un grupo haga la ola.
- **La cara** ríe, se sorprende o está contenta. Los lentes no se le sacan a nadie.
- **El gesto de ganar** es la pose con las manos arriba, riéndose y con el resplandor. `LUGAR` dice, en celdas del marco, el cuadro libre entre las manos donde quien dibuja pone lo que la persona sostiene, y `lugarEnLienzo` lo da en píxeles.

Una pose usa un marco más grande que la figura quieta, 26 por 35 en chico y 80 por 92 en grande, con el lugar de los brazos y de lo que sostienen. Nada se corta: una prueba recorre la subida de a una centésima y mira que la mano entre entera y que la cara no cambie.

Dos reglas para quien las use, porque esto se proyecta frente a una sala:

- **Las manos arriba siempre llevan algo.** Sin nada entre las manos, la misma pose se lee como alguien que se rinde.
- **Los puntos del medio son de paso.** Sirven para el movimiento, unas centésimas de segundo cada uno, y no para dejar a alguien quieto ahí.

Se miraron las 640 mezclas de cabeza, pelo y ropa con cada pose, en color y en silueta lisa. Quedaron afuera los brazos en V sin nada en las manos (parecía que se rendía), los puños cerrados, las manos a la altura del cuello al empezar a subir y, en la chica, el brazo que terminaba en una punta redonda sin dedos y la mano de dos dedos, que de lejos se leía como un gesto de cuernos. La mano chica tiene tres puntas parejas.

Toda silueta cumple tres reglas, y las pruebas las miran una por una: el cuello mide como mucho 0,6 de la cabeza, los hombros son más anchos que la cabeza y la figura es una sola pieza. Además, la boca nunca se pega con los ojos ni con los lentes, las manos tienen cuatro dedos y el pulgar, los brazos nunca tapan la cara, la ropa clara deja una franja de luz en el borde después de la sombra del costado y, en la grande quieta, el fondo nunca se ve por un agujero adentro de la figura. Con los brazos arriba el fondo sí se ve entre cada brazo y la cabeza, a propósito: es el aire de la pose. Ahí las pruebas piden que ningún hueco quede tan chico que parezca una mancha y que ninguno caiga sobre la cara.

## Una vez publicada no se cambia

Cada pieza se elige por su lugar en la lista. Por eso, desde que las figuras estén a la vista, en `src/personajes/dibujos.ts`, `celdas.ts`, `motor.ts` y `genero.ts` no se suma, no se saca, no se redibuja y no se cambia de orden nada: le cambiaría la figura a todos, también en los sorteos que ya se hicieron. `src/personajes/vectores.json` guarda la huella de más de doscientos nombres en los dos tamaños, la de todas las piezas, la de las poses y las claves de cuatro listas. Si esa prueba falla, lo que está mal es el cambio, no los vectores.
