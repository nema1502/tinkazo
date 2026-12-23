# La figura de cada persona

Cada persona de la lista tiene su personaje: un busto de bloques que sale solo de su nombre. El código está en `src/personajes/`. Lo usan la herramienta nueva (`?mundo=1`), el show, el viaje en micro (`?espera=micro`), el sitio con la cara nueva, los dibujos del [blog](blog.md), que se arman con el sitio y no son de ningún sorteo, y la foto que se comparte (`src/foto/figurantes.ts`). Cuando la cara nueva se prenda para todos, reemplaza al emblema cuadrado de `src/avatar.ts` en todos lados a la vez, para que nadie tenga dos caras en el mismo sorteo.

## Qué dice y qué no

- **El cuerpo es el mismo para todos, y la piel también.** Ninguna cara tiene pestañas, labios ni barba. La piel es una sola, de arcilla clara, y no sale del nombre: nada habla del color de piel, de la edad ni del origen de nadie. Lo que cambia es lo que cualquiera se puede poner: la ropa, el gorro y el pelo en tres castaños.
- **Lee el nombre solo para no confundir.** El pelo es lo único que una sala lee como de mujer o de varón. Si el nombre de pila es claramente de mujer o de varón, a la persona no le toca un pelo que se lea del otro. Si no es seguro, lleva una gorra o un sombrero y el pelo hasta la mandíbula, que le quedan a cualquiera. Lo hace `genero.ts` en el aparato, con una lista corta de nombres y la terminación: sin red, sin guardar nada y sin escribirlo en ningún lado. Ante la duda no contesta. Una prueba lee el código y falla si algo de afuera de esta carpeta lo usa. Puede equivocarse, y por eso ninguna pieza es una burla para nadie.
- **No dice quién gana.** El módulo no conoce la ronda ni el resultado, y una prueba lee sus archivos y falla si alguno los importa. Tampoco usa azar, reloj ni red. El gesto de ganar lo pide quien dibuja, y se pide con el resultado a la vista y nunca antes.
- **El dorado y el resplandor son de quien ganó.** `colorDePersona` da un acento de la [marca](marca.md) a cada nombre, y el amarillo no está entre ellos. Ninguna ropa, ningún pelo y nada de lo que alguien lleva se le parece: una prueba mide la distancia entre los colores como la ve el ojo (CIEDE2000), y la tela que más se acerca, el naranja claro, queda a más de 23 del amarillo. Desde 10 se nota de un vistazo.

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

### En una lista

`clavesDeLista(nombres)` recibe la lista entera y devuelve la clave de cada uno, para que dos personas de la misma lista no salgan iguales ni se repita mucho un pelo. Es aparte de `clave`, no la cambia y no sabe de qué sorteo es la lista.

- Da siempre lo mismo para la misma lista en el mismo orden. Sumar a alguien al final no cambia a los que ya estaban, salvo lo que sigue.
- La clave que devuelve se usa entera. Si otra pantalla dibuja a la persona, hay que mandarle esa clave: con el nombre a secas puede salir otra figura.
- La lista también dice en qué orden están escritos los nombres. Un curso suele ir con el apellido primero, y ahí el nombre de pila es la tercera palabra. Si al sumar gente cambia lo que se lee del orden, puede cambiar la figura de alguno.
- **La misma persona en dos sorteos distintos** conserva siempre la forma de la cabeza, la inclinación, el lado al que mira y su color. El pelo, la ropa y la cara pueden cambiar si en una de las dos listas se parece a alguien que está antes. Medido con listas inventadas, sale igual en las dos siete de cada diez veces con 25 personas, y cuatro de cada diez con 200. Donde importe que sea siempre la misma, se usa `clave`.

## De qué color va cada cosa

Hasta el 22 de diciembre de 2026 la piel, el pelo y la ropa compartían cuatro tonos crema. Una multitud entera se veía apagada, y al lado de su muñeco de los juegos, que va en color, la misma persona parecía otra. Ahora cada parte va de su color, y los dos lo sacan del mismo lugar: `src/personajes/paleta.ts`.

- **Sale del nombre y de nada más.** La misma clave da los mismos colores en la lista, en el juego, en el celular y en la foto. La excepción son los muñecos hechos a medida (`src/games/tres/gente/a-medida.ts`), que existen solo en los juegos en 3D: en la lista y en la foto esas personas llevan todavía su figura común. La ropa y el gorro van del color de esa persona, el segundo color es otro de los cuatro o la tela sin teñir, y el tercero, uno distinto de los dos. Las rayas, los cuadros y las guardas se ven con ellos.
- **`TINTA` dice qué lugar tiene cada cosa** en la paleta. Lo que solo se ve de cuerpo entero (los cachetes, el pantalón y el zapato) lo suma `paletaDeCuerpoEntero`.
- **La grilla no cambió ni una celda.** `partes.ts` dice de qué parte es cada una: lo sabe cada pieza al pegarse. Quien pide la grilla recibe los mismos números de siempre, y `vectores.json` quedó como estaba.
- **Quien está atrás conserva sus colores, más apagados.** `aire`, en `tonos.ts`, dice de qué color es la noche o el día del lugar y cuánto se pierde alguien en él. En la página son `--fig-aire` y `--fig-lejos`. Nadie va en gris ni en crema.
- **El contorno se separa del fondo en los dos temas.** De día es oscuro. De noche es lila, porque uno oscuro dejaba el pelo castaño perdido en el fondo. Las líneas de la cara van siempre oscuras (`LINEA`) y se pintan encima del contorno. Contra los fondos donde se para la gente mide 3 a 1 o más, y una prueba lo mira.
- **Sin distinguir el rojo del verde** cada persona se sigue encontrando por la forma: el pelo, el gorro, los lentes y el dibujo de la ropa. Otra prueba mira que en una sala de cuarenta no haya dos iguales sin contar el color.
- **Quien no tiene un nombre que mostrar** va en un lila liso, que no es el color de nadie.

## Cómo se dibuja

- **Dos tamaños.** El chico tiene 16 por 18 celdas y el grande 48 por 54. `nivelPara(lado)` dice cuál va: el grande desde 110 píxeles, y desde 186 con los brazos arriba.
- **Con luz.** En la grande la cara mira un poco hacia un lado y el costado de la oreja queda en un cuarto tono, la piel en sombra. Es el mismo para todos: sale de la luz y no del nombre.
- **Siempre en un cuadrado transparente**, centrada y apoyada abajo. `figuraSvg` la da como texto para la página, con los colores de la persona adentro, y toma del tema el contorno. `lienzoDeFigura` y `pintarFigura` la pintan en un lienzo, con celdas de píxeles enteros para que nunca quede borrosa. En un cuadrado de menos de 19 píxeles no se pinta nada.
- **Con gestos.** Quien dibuja puede pedir que salude, que gane o que parpadee. `TONOS_GANA` la pinta en dorado y suma el resplandor: cambia toda la paleta, y las líneas, los dientes y los ojos quedan iguales para que la cara se lea igual. Con el gesto de ganar ya sale en dorado.
- **Con memoria acotada.** Lo ya dibujado se guarda hasta un tope y después se suelta lo que hace más tiempo no se pide. Una lista de 2.000 personas entra en chico y no crece más. Los brazos que se mueven suben en pasos, tres en la chica y cincuenta en la grande, y así un movimiento repite dibujos ya guardados en lugar de armar uno nuevo en cada cuadro de la pantalla.
- **Pesa menos de 11 KB comprimido**, igual que antes del color, y una prueba lo mide. No entra en la página del celular de quien participa, que está en su tope: `pnpm check:peso-participar` cuenta esta carpeta.

## Cómo se guardan los dibujos

Las celdas de cada pieza van comprimidas en `CELDAS` (`src/personajes/dibujos.ts`), y `piezas.ts` las lee la primera vez que hacen falta: las chicas primero, y las grandes recién cuando alguien pide una. Medido en una compu, leer todas las chicas lleva unas dos centésimas de segundo, y todas las grandes, menos de una décima. Pasa una sola vez por página.

No se escriben a mano. `node scripts/dibujos-personajes.mjs sacar dibujos.txt` las pasa a un texto con una letra por celda, que se puede mirar y cambiar, y `guardar` las vuelve a comprimir. Una prueba comprueba que la ida y la vuelta den lo mismo.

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

Cada pieza se elige por su lugar en la lista. Por eso, desde que las figuras estén a la vista, en `src/personajes/dibujos.ts`, `motor.ts` y `genero.ts` no se suma, no se saca, no se redibuja y no se cambia de orden nada: le cambiaría la figura a todos, también en los sorteos que ya se hicieron. `src/personajes/vectores.json` guarda la huella de más de doscientos nombres en los dos tamaños, la de todas las piezas, la de las poses y las claves de cuatro listas. Si esa prueba falla, lo que está mal es el cambio, no los vectores.
