# La figura de cada persona

Cada persona de la lista tiene su personaje, que sale solo de su nombre: el muñeco de los juegos y, donde no hay 3D o mientras llega, el mismo muñeco dibujado con pocas curvas. El código está en `src/personajes/`. Lo usan la herramienta nueva (`?mundo=1`), el show, el viaje en micro (`?espera=micro`), el sitio con la cara nueva ([sitio.md](sitio.md)), los dibujos del [blog](blog.md), que se arman con el sitio y no son de ningún sorteo, y la foto que se comparte (`src/foto/figurantes.ts`). Cuando la cara nueva se prenda para todos, reemplaza al emblema cuadrado de `src/avatar.ts` en todos lados a la vez, para que nadie tenga dos caras en el mismo sorteo.

## Qué dice y qué no

- **El cuerpo es el mismo para todos, y la piel también.** Ninguna cara de la lista tiene pestañas, labios ni barba. La piel es una sola, de arcilla clara, y no sale del nombre: nada habla del color de piel, de la edad ni del origen de nadie. Lo que cambia es lo que cualquiera se puede poner: la ropa, el gorro y el pelo en tres castaños.
- **Lee el nombre solo para no confundir.** El pelo es lo único que una sala lee como de mujer o de varón. Si el nombre de pila es claramente de mujer o de varón, a la persona no le toca un pelo que se lea del otro. Si no es seguro, lleva una gorra o un sombrero y el pelo hasta la oreja, que le quedan a cualquiera. Lo hace `genero.ts` en el aparato, con el final de cada palabra: sin red, sin guardar nada y sin escribirlo en ningún lado. La tabla de finales (`nombres.ts`) sale de registros públicos de Chile, España y Brasil, con más de doscientos mil nombres, y de una lista de nombres y apodos de Bolivia. La arma y la mide `scripts/aprender-nombres.mjs`: con nombre y apellido lee bien a 95 de cada 100, duda con 5 y se equivoca con dos o tres de cada mil. Ante la duda no contesta. Una prueba lee el código y falla si algo de afuera de esta carpeta lo usa. Puede equivocarse, y por eso ninguna pieza es una burla para nadie.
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
- `clavesDeLasLineas(lineas)` da uno por renglón, en su orden. Es lo que pide un juego. Al juego del segundo premio le llega la lista sin quien ya ganó: si están todos en la lista cerrada (`src/lista-cerrada.ts`), sale de ella, y nadie cambia de cara entre un premio y el otro del mismo sello. Con otro sello (Otro sorteo o No está) la lista es otra: lo que cambia está en "La misma persona en dos sorteos distintos", más abajo, y al pasar de 301 a 300 personas cambia además la regla de abajo.
- Hasta 300 personas se cuida que no haya dos iguales. Con más, cada una va con la figura de su nombre a secas.
- Quien tiene varias participaciones es una sola persona. Quien no se llama igual letra por letra es otra, como en el sello.

Para poner a alguien al lado de su nombre en la página está `src/ui/cara-de-persona.ts`: `caraHtml(nombre, lado)` deja el lugar y `vestirCaras(donde, lineas)` lo llena cuando está por verse, primero con la figura y después con el retrato. Así una lista de mil no cuesta más que una de doce. Con más de 200 personas van todas con la figura sola, porque cada retrato se moldea en 3D y no entran todos en la memoria. Cuentan las personas y no los lugares: la cinta de la espera escribe cada nombre más de una vez. Cuánto mide cada lugar lo dice `src/ui/cara-de-persona.css`, que ya está cuando los dibujos bajan. Si lo que está escrito dice algo más que lo que se leyó en el juego (un equipo con el comienzo de su cuenta), se le pasa aparte cómo se leyó: la cara sale de ahí. Donde hay muchas listas que no son la del sorteo de ahora (Mis sorteos, la página de un evento) va `quienEsQuienDeATramos`, que no traba la página ni recuerda la lista. `src/quien-es-quien.test.ts` y `src/verify-caras.test.ts` comparan a la misma persona en cada lugar.

**El emblema de cuadraditos (`src/avatar.ts`) no es una persona.** Con la cara nueva no se usa para nadie de una lista. Queda en dos lados, siempre sin la cara nueva, y `src/emblema.test.ts` no deja sumar otro sin escribir por qué:

- Donde estuvo siempre, y en el motor anterior de los juegos, que solo se abre con `?motor=clasico`.
- En la cuenta de quien organiza (`src/ui/account.ts` y `src/ui/wallet-ui.ts`, su botón), cuando no trae foto ni nombre y se dibuja su dirección. Con la cara nueva va ahí el ícono de una persona, y al bajar las ventanas nuevas, el personaje de quien entró.

**Dónde no se puede saber quién es.** La página de comprobar tiene solo lo que se selló. En una lista de cuentas de equipos, el juego muestra el nombre del equipo y esta página la cuenta, así que cada una dibuja lo que nombra. En una campaña de personas lo sellado no trae nombres: va el hueco neutro, sin inventarle una cara a nadie. Mis sorteos guarda también lo que se selló: mientras la pestaña conoce los nombres, cada equipo y cada persona van con la cara del juego, y después, con el hueco neutro. La foto que se comparte desde ahí va igual mientras la pestaña los conoce. Después, a cada cuenta la dibuja con la figura de la cuenta, como la página de comprobar, y a cada persona sin nombre con el hueco neutro. Si los dibujos no bajan, en cada lugar queda una silueta neutra.

**La excepción: el celular de quien se anota en una campaña.** La página de quien participa dibuja a la persona con la figura de su nombre a secas (`src/campana/cara/cara.ts`), también cuando ganó. No tiene la lista con los nombres de los demás, y sin ella no puede saber si en la pantalla grande le tocó otra vuelta para no repetirse con alguien. Conserva siempre su color y la forma de la cabeza. El pelo, la ropa o la cara pueden ser otros, y más seguido cuanta más gente hay.

### En una lista

Lo que sigue es cómo se reparten las claves por dentro. Quien dibuja usa la regla de arriba.

`clavesDeLista(nombres)` recibe la lista entera y devuelve la clave de cada uno, para que dos personas de la misma lista no salgan iguales ni se repita mucho un pelo. Es aparte de `clave`, no la cambia y no sabe de qué sorteo es la lista.

- Da siempre lo mismo para la misma lista en el mismo orden. Sumar a alguien al final no cambia a los que ya estaban. Sacar a alguien, corregir su nombre o sumarlo en el medio sí puede cambiarles el pelo, la ropa o la cara a algunos de los que siguen, porque las vueltas para no repetirse se cuentan en orden.
- La clave que devuelve se usa entera. Si otra pantalla dibuja a la persona, hay que mandarle esa clave: con el nombre a secas puede salir otra figura.
- Lo que se lee en un nombre no depende de la lista. Un curso suele ir con el apellido primero, y cada renglón se da cuenta solo: por eso el largo del pelo de alguien es el mismo en la lista y en su celular.
- **La misma persona en dos sorteos distintos** conserva siempre la forma de la cabeza, la inclinación, el lado al que mira y su color. El pelo, la ropa y la cara pueden cambiar si en una de las dos listas se parece a alguien que está antes. Medido con listas inventadas, sale igual en las dos siete de cada diez veces con 25 personas, y cuatro de cada diez con 200. Donde importe que sea siempre la misma, se usa `clave`.

## De qué color va cada cosa

Hasta el 22 de diciembre de 2026 la piel, el pelo y la ropa compartían cuatro tonos crema. Una multitud entera se veía apagada. Ahora cada parte va de su color, y todos salen de un solo lugar: `src/personajes/paleta.ts`.

- **Sale del nombre y de nada más.** La misma clave da los mismos colores en la lista, en la foto y en el retrato que un juego pone en un gajo o en un caramelo. La excepción son los muñecos hechos a medida (`src/games/tres/gente/a-medida.ts`): llevan lo suyo en los juegos en 3D y en su retrato, y donde no hay 3D van con la figura común de su nombre. La ropa y el gorro van del color de esa persona, el segundo color es otro de los cuatro o la tela sin teñir, y el tercero, uno distinto de los dos. Las rayas, los cuadros y las guardas se ven con ellos.
- **`TINTA` dice qué lugar tiene cada cosa** en la paleta. Lo que solo se ve de cuerpo entero (los cachetes, el pantalón y el zapato) lo suma `paletaDeCuerpoEntero`.
- **Los muñecos de cuerpo entero que hay hoy todavía no usan esta paleta.** La gente del teleférico en 3D lleva el color del emblema viejo, con una piel y un pelo propios, y los chicos que miran el trompo son parte del lugar y no son nadie de la lista. El que venga a reemplazarlos tiene que tomar los colores de acá, con `paletaDeCuerpoEntero`: hasta entonces nada fuera de las pruebas la usa.
- **La figura no es más viva que su muñeco.** En el retrato la luz de su lugar apaga un poco los colores. `colorDe` los lleva a ese mismo punto, así que al llegar el retrato el color no salta. La línea, los ojos y lo blanco quedan como están en la paleta.
- **Lo que va en la cabeza lleva dos colores.** La gorra, el paño de la llama de uno, y la visera y la red del otro. La boina y el sombrero son lisos, con su cinta. En la vincha la cinta es de uno y las colas del otro.
- **Quien está atrás conserva sus colores, más apagados.** Se pierde en el aire del lugar, que tiene dos colores y nada más: `AIRE_DEL_LUGAR`, en `tonos.ts`, con uno oscuro para la noche y un lila claro para el día. La herramienta y el sitio usan el de su tema, y el show, la foto y el video, que son siempre de noche, el oscuro. La hoja del sitio lo repite en `--s-aire-fig`, y una prueba mira que sea el mismo. Cuánto se pierde alguien lo dice cada lugar: `aire` en los tonos de un lienzo, y `--fig-aire` y `--fig-lejos` en la página. Nadie va en gris ni en crema.
- **Sin contorno.** Ni negro ni lila: la figura se separa del fondo por su color y por el volumen, igual que el muñeco, y es la misma de día y de noche. Las líneas de la cara van siempre oscuras (`LINEA`).
- **Sin distinguir el rojo del verde** cada persona se sigue encontrando por la forma: el pelo, el gorro, los lentes y el dibujo de la ropa. Otra prueba mira que en una sala de cuarenta no haya dos iguales sin contar el color. El dorado también se separa: con los colores como los ve quien no tiene los conos del verde, la tela que más se acerca, la naranja, queda a más de 11.
- **El retrato** que un juego pone en un gajo o en un caramelo va sobre el color de esa persona, muy claro (`fondoDelRetrato`). Su piel, su pelo, su ropa y su gorro quedan todos a más de 10 de ese fondo, y una prueba lo mide. El naranja se aclara más que los otros: a medio camino era igual a la piel.
- **La piel y la tela que la toca se distinguen.** También donde la piel está en sombra, y también la ropa de su dibujo: van todas a más de 10, y una prueba lo mide. Por eso el naranja claro tira a rosado.
- **Quien no tiene un nombre que mostrar** va en un lila liso, que no es el color de nadie. Si ganó, va en dorado liso.

## Cómo se dibuja

La figura es el muñeco de esa persona visto de frente. La cabeza, los ojos, el gorro y los hombros caen en el mismo lugar que en su retrato, con la misma inclinación: cuando el retrato llega con su fundido, casi nada se mueve. Lo dibuja `trazos.ts`, y `figuras.ts` es la puerta para todos los demás.

- **Dos tamaños.** Las medidas van en celdas, que son la unidad de quien pone una figura en su lugar: la chica ocupa 16 por 18 y la grande 48 por 54. La grande no es la chica ampliada: suma las cejas, los pliegues de la ropa, el brillo en el borde de los ojos y un paso más de luz. `nivelPara(lado)` dice cuál va: la grande desde 120 píxeles, y desde 186 con los brazos arriba.
- **Con volumen.** La luz viene de arriba y de la izquierda. Cada forma va en su tono de sombra y encima la misma forma sin su lado oscuro, y el pelo, el gorro y la ropa llevan un brillo. No hay degradados: en un SVG piden un nombre, y dos figuras en la misma página se lo pisarían.
- **Siempre en un cuadrado transparente**, centrada y apoyada abajo. `figuraSvg` la da como texto para la página, con los colores de la persona adentro. `lienzoDeFigura` y `pintarFigura` pintan las mismas curvas en un lienzo. Se ve nítida en cualquier tamaño.
- **El pelo oscuro lleva una luz por detrás**, fina y clara, igual que en el muñeco: de noche se separa del fondo y sobre algo claro no se nota.
- **Con pocas formas.** Una chica son unos 23 trazos y unos 2.500 caracteres, y una grande, unos 40 y 4.300. Los trazos del mismo color que no tapan a otro se juntan en uno.
- **Con gestos.** Quien dibuja puede pedir que salude, que gane o que parpadee. `TONOS_GANA` la pinta en dorado, con la piel más clara que la ropa y lo que se toca en dos tonos, para que no quede una mancha lisa, y suma el resplandor (en la página, `TONOS_DE_LA_PAGINA_GANA`, con los colores que la página diga en `--fig-brillo` y `--fig-brillo-2`): cambia toda la paleta, y las líneas, los dientes y los ojos quedan iguales para que la cara se lea igual. Con el gesto de ganar ya sale en dorado.
- **Con memoria acotada.** Lo ya dibujado se guarda hasta un tope y después se suelta lo que hace más tiempo no se pide. Una lista de 2.000 personas entra en chico y no crece más. Los brazos que se mueven suben en pasos, tres en la chica y cincuenta en la grande, y así un movimiento repite dibujos ya guardados en lugar de armar uno nuevo en cada cuadro de la pantalla.
- **Pesa menos de 14 KB comprimido**, y una prueba lo mide. Eran 12 hasta el 24 de diciembre de 2026: lo que subió es la tabla para leer los nombres. No entra en la página del celular de quien participa, que está en su tope: `pnpm check:peso-participar` cuenta esta carpeta. Con la cara nueva (`VITE_ANOTARSE_NUEVO`) baja después de pintar y tiene su propio tope, que mide la misma comprobación.

## El muñeco de los juegos

En los juegos en 3D la misma persona es un juguete de vinilo de cuerpo entero (`src/games/tres/gente/`, con su [guía](../src/games/tres/gente/README.md)). Toma de acá las piezas y los colores, así que en la lista y en el juego se la reconoce. La excepción son unos pocos muñecos hechos a mano, más abajo.

- **La cara es suave** desde el 22 de diciembre de 2026: ojos redondos con brillo, cejas arqueadas, nariz de botón y sonrisa curva. La figura dibujada tiene esa misma cara.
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
- **En el celular de quien mira** sí van los muñecos (`src/juntos/mundo/`): se piden con `ponerPersona`, y mientras llegan, o si el aparato no puede, está la figura.

`pedirRetratos(claves)` los hace y `retratoListo(clave)` da el que ya está. En la herramienta, `ponerPersona` (`src/ui/mundo/retratos.ts`) hace el cambio solo.

## De dónde salen los contornos

De las piezas del muñeco (`src/games/tres/gente/`). `node scripts/figuras-de-vinilo.mjs` moldea cada una, la mira de frente sin navegador ni placa de video, sigue el borde de cada color y lo pasa a unas pocas curvas. Los pliegues, las rayas y las guardas van a mano, en `scripts/lib/contornos-piezas.mjs`, porque a este tamaño se leen mejor como una línea. El resultado es un texto corto, `CONTORNOS` (`src/personajes/contornos.ts`), que `trazos.ts` lee una sola vez. Los moldes no viajan con el sitio.

`contornos.ts` no se escribe a mano. Lleva una huella de los moldes, de las piezas a mano y de los guiones que los trazan: si algo de eso cambia y el contorno no, `scripts/lib/figuras-de-vinilo.test.mjs` falla. Se corre el guion, se mira cómo quedó al lado de su retrato y se guarda.

## Los brazos

En lugar de un gesto se puede pedir una pose, `{ sube, cara }`. `poses.ts` tiene sus medidas y `trazos.ts` dibuja los brazos, con hombro, codo, puño y mano:

- **La grande** es de cuerpo entero, y sube los brazos a cualquier punto, de `0` (abajo) a `1` (las dos manos arriba de la cabeza). Suben por afuera, en arco: por adentro taparían la cara. Los gorros anchos se esquivan. Las manos se dibujan al final, delante del pelo y del gorro, con los dedos para arriba.
- **La chica** es un busto con tres alturas, `0`, `0.5` y `1`, para que un grupo haga la ola.
- **La cara** ríe, se sorprende, está contenta o saluda. Con `saluda` levanta una sola mano. Los lentes no se le sacan a nadie.
- **El gesto de ganar** es la pose con las manos arriba, riéndose y con el resplandor. `LUGAR` dice, en celdas del marco, el cuadro libre entre las manos donde quien dibuja pone lo que la persona sostiene, y `lugarEnLienzo` lo da en píxeles.

Una pose usa un marco más grande que la figura quieta, 26 por 35 en chico y 80 por 92 en grande, con el lugar de los brazos y de lo que sostienen. Las pruebas miran que nada se corte con ningún gorro, que las manos queden a los costados de lo que sostienen y que un brazo nunca pase por delante de la cara.

Dos reglas para quien las use, porque esto se proyecta frente a una sala:

- **Las manos arriba siempre llevan algo.** Sin nada entre las manos, la misma pose se lee como alguien que se rinde.
- **Los puntos del medio son de paso.** Sirven para el movimiento, unas centésimas de segundo cada uno, y no para dejar a alguien quieto ahí.

## Una vez publicada no se cambia

Cada pieza se elige por su lugar en la lista. Por eso, desde que las figuras estén a la vista, en `src/personajes/dibujos.ts`, `motor.ts`, `genero.ts` y `nombres.ts` no se suma, no se saca y no se cambia de orden nada: le cambiaría la persona a todos, también en los sorteos que ya se hicieron. Se cambió una vez, el 24 de diciembre de 2026, a las pocas horas de salir: la lectura de antes dudaba con la mitad de la gente y a muchos varones les tocaba el pelo suelto. Si se vuelve a cambiar, también cambia el número de la llave con la que el celular guarda su muñeco (`src/campana/cara/cara.ts`). `src/personajes/vectores.json` guarda qué piezas le tocan a más de doscientos nombres, la lista de todas las piezas y las claves de cuatro listas. Si esa prueba falla, lo que está mal es el cambio, no los vectores. El dibujo sí puede mejorar, mientras cada pieza siga siendo la misma.
