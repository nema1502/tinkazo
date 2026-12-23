# Los dibujos de los premios

Cada premio tiene su dibujo: una cosita de 16 por 16 cuadritos, con dos ojos que parpadean. El código está en `src/premios-vivos/`. Lo usan la herramienta nueva (`?mundo=1`), el show, el viaje en micro (`?espera=micro`), el sitio con la cara nueva ([sitio.md](sitio.md)) y la foto que se comparte (`src/foto/figurantes.ts`). Son cincuenta y dos, en cinco estantes, y la caja sorpresa es la de todo lo que no se reconoce.

El dibujo es una etiqueta. No promete nada, no mueve plata y no entra en lo que se sella ni en el comprobante: ahí va el nombre del premio, tal como lo escribió la persona. Qué dibujo le toca se decide en su aparato, sin red.

## Cómo se suma uno

1. **Dibujalo** en `src/premios-vivos/dibujos.ts`: 16 renglones de 16 letras. Cada letra es un color de `PALETA`, en minúscula el claro y en mayúscula su sombra, que va a la derecha y abajo. El punto no pinta nada. El contorno es `k`, y el borde claro de afuera se agrega solo.
2. **Ponele los ojos:** cada uno son dos `e`, una arriba de la otra, y los dos van a la misma altura. A los costados va un color y no el contorno, porque de ahí sale el párpado. La boca son dos `k` más abajo.
3. **Sumá su renglón** en `src/premios-vivos/catalogo.ts`, en el estante que le toca: el nombre en español y en inglés y, después de la barra, las otras palabras con que la gente lo escribe. Las reglas están arriba de ese archivo.
4. **Agregá dos o tres ejemplos** en `src/premios-vivos/ejemplos.json`, escritos como los escribe la gente.
5. **Miralo** a 44 y a 58 píxeles, sin el nombre al lado, de noche y de día. Si alguien que no sabe qué es no lo reconoce, se redibuja.

Las pruebas miran lo demás: las medidas, las letras, los ojos, que no haya dos iguales, que el borde se distinga (3 a 1) en los fondos de noche y de día, que cada palabra encuentre su dibujo y que todo pese menos de 9 KB comprimido.

Bajan aparte y con la página quieta, y la foto los baja recién al compartir, así que no le suman peso a lo que se abre primero. La del celular de quien participa no la tiene que traer: si un cambio la mete en lo que esa página baja al abrir, `pnpm check:peso-participar` la cuenta contra su tope.

## Qué dibujo sale

`cualPremio` busca lo que se regala. Al sumar palabras, ante la duda va la caja sorpresa: es mejor que mostrarle un celular a quien va a recibir una funda.

- **En español manda lo primero** ("Mochila para laptop") **y en inglés lo último** ("Laptop backpack").
- **Lo que viene después de "para" o de "for" dice para qué sirve.** "Soporte para celular" no es un celular. Las pipocas del cine y el control de la consola son la excepción, porque también van bien con "Combo para el cine" y "Juego para PlayStation".
- **Un vale es un vale, valga por lo que valga.** "Vale por mentoría" y "Gift card de Netflix" llevan el dibujo del vale, porque eso es lo que se entrega. Le ganan el descuento y el USDC, que tienen el suyo, y lo que no se dibuja (más abajo). Una recarga también es un vale, y una suscripción lo es si no nombra algo con dibujo propio, como el gimnasio o un curso.
- **Un accesorio no es lo que acompaña.** Un casco, una funda, un soporte o un palo de selfie son la caja sorpresa. Están en `SIN_DIBUJO`, en `catalogo.ts`.

## Lo que no va

- Dibujos de alcohol, tabaco, armas ni juego por plata. Las palabras más comunes del alcohol, el tabaco y el juego por plata están en `SIN_DIBUJO`, y con ellas "Botella de vino" y "Boleto de rifa" son la caja sorpresa. No es un filtro: si el premio es otra cosa y solo las nombra, sale su dibujo, y "Cena con vino" es la cena. De las armas no hay lista. Solas no se reconocen, y lo que no se reconoce es la caja sorpresa.
- Amarillo, que en Tinkazo es solo de quien ganó.
- Logos de otros, tampoco redibujados. La moneda del USDC es nuestra, turquesa y con el signo de dólar, y del otro lado lleva una estrella de cuatro puntas con su órbita ([marca.md](marca.md), Marcas de otros).

## Cómo se usa

- `premioSvg` da el texto para la página y `premios-vivos.css` lo hace parpadear. Con movimiento reducido queda quieto y completo. El tamaño lo pone la pantalla, y con `--pv-pausa` cada uno parpadea a su tiempo.
- `pintarPremio` lo pinta en un lienzo, para la foto y el video, con los ojos abiertos o cerrados.
- `ESTANTES` y `nombreDe` arman el catálogo, y `cualPremio` da el dibujo de lo que se escribe.
- `conMonto` escribe el nombre de los cuatro que llevan un número (USDC, vale, efectivo y descuento), en bolivianos en español y en dólares en inglés.
