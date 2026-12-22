# Los dibujos de los premios

Cada premio tiene su dibujo: una cosita de 16 por 16 cuadritos, con dos ojos que parpadean. El código está en `src/premios-vivos/` y todavía no lo usa ninguna página. Son cincuenta y dos, en cinco estantes, y la caja sorpresa es la de todo lo que no se reconoce.

El dibujo es una etiqueta. No promete nada, no mueve plata y no entra en lo que se sella ni en el comprobante: ahí va el nombre del premio, tal como lo escribió la persona. Qué dibujo le toca se decide en su aparato, sin red.

## Cómo se suma uno

1. **Dibujalo** en `src/premios-vivos/dibujos.ts`: 16 renglones de 16 letras. Cada letra es un color de `PALETA`, en minúscula el claro y en mayúscula su sombra, que va a la derecha y abajo. El punto no pinta nada. El contorno es `k`, y el borde claro de afuera se agrega solo.
2. **Ponele los ojos:** cada uno son dos `e`, una arriba de la otra, y los dos van a la misma altura. A los costados va un color y no el contorno, porque de ahí sale el párpado. La boca son dos `k` más abajo.
3. **Sumá su renglón** en `src/premios-vivos/catalogo.ts`, en el estante que le toca: el nombre en español y en inglés y, después de la barra, las otras palabras con que la gente lo escribe. Las reglas están arriba de ese archivo.
4. **Agregá dos o tres ejemplos** en `src/premios-vivos/ejemplos.json`, escritos como los escribe la gente.
5. **Miralo** a 44 y a 58 píxeles, sin el nombre al lado, de noche y de día. Si alguien que no sabe qué es no lo reconoce, se redibuja.

Las pruebas miran lo demás: las medidas, las letras, los ojos, que no haya dos iguales, que el borde se distinga (3 a 1) en los fondos de noche y de día, que cada palabra encuentre su dibujo y que todo pese menos de 9 KB comprimido. `pnpm check:peso-participar` cuenta esta carpeta, porque no entra en la página del celular de quien participa.

## Lo que no va

- Alcohol, tabaco, armas ni juego por plata. Si alguien lo escribe, sale la caja sorpresa.
- Amarillo, que en Tinkazo es solo de quien ganó.
- Logos de otros, tampoco redibujados. La moneda del USDC es nuestra, turquesa y con el signo de dólar, y del otro lado lleva una estrella de cuatro puntas con su órbita ([marca.md](marca.md), Marcas de otros).

## Cómo se usa

- `premioSvg` da el texto para la página y `premios-vivos.css` lo hace parpadear. Con movimiento reducido queda quieto y completo. El tamaño lo pone la pantalla, y con `--pv-pausa` cada uno parpadea a su tiempo.
- `pintarPremio` lo pinta en un lienzo, para la foto y el video, con los ojos abiertos o cerrados.
- `ESTANTES` y `nombreDe` arman el catálogo, y `cualPremio` da el dibujo de lo que se escribe.
- `conMonto` escribe el nombre de los cuatro que llevan un número (USDC, vale, efectivo y descuento), en bolivianos en español y en dólares en inglés.
