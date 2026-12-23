# Los premios de vinilo

Cada premio es un juguete de la misma caja que los muñecos: gordo, brillante y con carita, con los ojos que parpadean. Son cincuenta y dos, en cinco estantes, y la caja sorpresa es la de todo lo que no se reconoce. Los usan la herramienta nueva (`?mundo=1`), el show, el viaje en micro (`?espera=micro`), el sitio con la cara nueva ([sitio.md](sitio.md)), el blog, la foto que se comparte (`src/foto/figurantes.ts`) y el video.

El premio es una etiqueta. No promete nada, no mueve plata y no entra en lo que se sella ni en el comprobante: ahí va el nombre del premio, tal como lo escribió la persona. Cuál le toca se decide en su aparato, sin red.

Cada uno existe dos veces, y las dos salen del mismo molde:

- **En 3D**, para los juegos: `crearPremio` en `src/games/tres/premios/premios.ts`. Se moldea con código, con el vinilo de la gente (`src/games/tres/gente/`). Está listo y probado, y todavía no lo usa ningún juego: hoy, en todos lados, el premio que se ve es la imagen. Cuando se use, lo bajan solo los juegos.
- **En imagen**, para todo lo demás: `public/premios/<cual>.webp`, de 256 por 256, sacada del molde con `node scripts/premios-a-imagen.mjs`. La página no abre 3D para mostrar una taza. De cada una hay otra del doble de lado en `public/premios-grandes/`, para el video y para el show en una pantalla grande, que la bajan mientras corre el juego. No la baja ninguna página de lectura, y un celular tampoco, ni parado ni acostado, salvo para armar el video.

## Cómo se suma uno

1. **Moldealo** en el archivo de su estante, en `src/games/tres/premios/` (`merch.ts`, `tecno.ts`, `salidas.ts` o `casa.ts`), con las piezas de `molde.ts`: cajas, bolas, tubos, tornos, placas y calcos que se apoyan solos sobre lo que ya está. Los colores salen de `C`. Todo gordo y de bordes suaves, nada finito. No importa el tamaño ni dónde queda: se acomoda solo.
2. **Ponele la carita** al final, con `m.carita(x, y)`, de frente y donde entre bien.
3. **Sacá las imágenes** con `node scripts/premios-a-imagen.mjs` (usa ffmpeg con libwebp y no abre un navegador). Escribe también `src/premios-vivos/dibujos.ts`, que es la lista de los que hay, y no se edita a mano. Con uno ya hecho alcanza con nombrarlo: `node scripts/premios-a-imagen.mjs taza`.
4. **Sumá su renglón** en `src/premios-vivos/catalogo.ts`, en el estante que le toca: el nombre en español y en inglés y, después de la barra, las otras palabras con que la gente lo escribe. Las reglas están arriba de ese archivo.
5. **Agregá dos o tres ejemplos** en `src/premios-vivos/ejemplos.json`, escritos como los escribe la gente.
6. **Miralo** a 40 píxeles y a tamaño real, sin el nombre al lado, de noche y de día. Si alguien que no sabe qué es no lo reconoce en un segundo, se exagera lo que lo hace distinto: el asa de la taza, las dos ruedas de la bici.

Las pruebas miran lo demás: que cada uno tenga menos de 3.000 triángulos, mida lo mismo que todos y esté apoyado, que su imagen pese menos de 12 KB (la grande, menos de 30) y sea la de su molde de ahora, que ninguno sea dorado entero ni se pierda sobre los fondos de la herramienta y del sitio, que los moldes juntos pesen menos de 26 KB comprimidos, que cada palabra encuentre su premio y que lo que baja la página pese menos de 9 KB.

Si se rehace alguna, la dirección de todas cambia (`HUELLA`, en `dibujos.ts`): nadie se queda con la que tenía guardada.

Las imágenes no van en ningún paquete de código: cada una baja cuando se la ve. En la portada, que comparte su página con la herramienta, esperan a estar por verse (`premiosAlAcercarse`). Mientras no llegó, o si no llega, en su lugar se ve su silueta, del mismo color y de su mismo tamaño, así que nada salta ni queda un hueco.

## Los iconos

Lo que acompaña a un texto en las páginas y en las ventanas es de la misma caja: el candado, la estrella, el celular, la llave de este aparato y las tres caras de Comprobar que no son una fiesta (`casi`, `duda` y `mal`). No se pueden elegir como premio, y por eso viven aparte: el molde en `src/games/tres/iconos/iconos.ts`, la imagen en `public/iconos/` y cómo se muestra en `src/iconos-vivos/`.

- Para sumar o cambiar uno se moldea ahí y se corre `node scripts/iconos-a-imagen.mjs`, con su nombre si es uno ya hecho. La prueba de `iconos.test.ts` avisa si un molde cambió y su imagen no.
- La imagen es de 384 por 384 y pesa menos de 9 KB, porque en Comprobar se ve a 300 píxeles.
- En una página va con `deVinilo("candado")`, que la pide recién cuando está por verse. En una ventana, con `iconoSvg`.
- Van siempre escondidos para el lector de pantalla y con su texto escrito al lado. Las caras de Comprobar se distinguen por la forma y el gesto, no solo por el color: una vuelta sin completar, un signo de pregunta y una equis preocupada.
- La llave es turquesa. El amarillo es solo de quien ganó.

## Qué premio sale

`cualPremio` busca lo que se regala. Al sumar palabras, ante la duda va la caja sorpresa: es mejor que mostrarle un celular a quien va a recibir una funda.

- **En español manda lo primero** ("Mochila para laptop") **y en inglés lo último** ("Laptop backpack").
- **Lo que viene después de "para" o de "for" dice para qué sirve.** "Soporte para celular" no es un celular. Las pipocas del cine y el control de la consola son la excepción, porque también van bien con "Combo para el cine" y "Juego para PlayStation".
- **Un vale es un vale, valga por lo que valga.** "Vale por mentoría" y "Gift card de Netflix" llevan el dibujo del vale, porque eso es lo que se entrega. Le ganan el descuento y el USDC, que tienen el suyo, y lo que no se dibuja (más abajo). Una recarga también es un vale, y una suscripción lo es si no nombra algo con dibujo propio, como el gimnasio o un curso.
- **Un accesorio no es lo que acompaña.** Un casco, una funda, un soporte o un palo de selfie son la caja sorpresa. Están en `SIN_DIBUJO`, en `catalogo.ts`.

## Lo que no va

- Dibujos de alcohol, tabaco, armas ni juego por plata. Las palabras más comunes del alcohol, el tabaco y el juego por plata están en `SIN_DIBUJO`, y con ellas "Botella de vino" y "Boleto de rifa" son la caja sorpresa. No es un filtro: si el premio es otra cosa y solo las nombra, sale su dibujo, y "Cena con vino" es la cena. De las armas no hay lista. Solas no se reconocen, y lo que no se reconoce es la caja sorpresa.
- El dorado entero, que en Tinkazo es solo de quien ganó. Un detalle sí: el borde de una moneda, la llama de una vela.
- Marcas, ni en la consola, ni en el celular, ni en la tarjeta de regalo.
- Logos de otros, tampoco redibujados. La moneda del USDC es nuestra: verde agua y dorada, con el signo de dólar en relieve y, del otro lado, la llama de Tinkazo ([marca.md](marca.md), Marcas de otros).

## Cómo se usa

- `premioSvg` da el texto para la página y `premios-vivos.css` lo hace parpadear. Con movimiento reducido queda quieto y completo. El tamaño lo pone la pantalla, y con `--pv-pausa` cada uno parpadea a su tiempo. `fundirPremios` hace que entren con un fundido.
- `pintarPremio` lo pinta en un lienzo, para la foto, el video y el show, con los ojos abiertos o cerrados. Antes hay que traer las imágenes con `cargarPremios`, que se espera como mucho tres segundos desde que se las pidió y nunca falla. Con `grandes` trae también las del doble de lado. Donde el dibujo queda a la vista, `cuandoLlegue` avisa cuando la imagen llegó tarde, para completarlo.
- `crearPremio` lo da en 3D, para el juego que lo quiera usar. El cero está abajo, por donde se lo agarra: `sala.sostener(i, premio.malla)` y la pose `gana`, y va en alto entre las dos manos.
- `ESTANTES` y `nombreDe` arman el catálogo, y `cualPremio` da el dibujo de lo que se escribe.
- `conMonto` escribe el nombre de los cuatro que llevan un número (USDC, vale, efectivo y descuento), en bolivianos en español y en dólares en inglés.
