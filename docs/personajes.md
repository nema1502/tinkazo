# La figura de cada persona

Cada persona de la lista tiene su personaje: un busto de bloques que sale solo de su nombre. El código está en `src/personajes/`. Todavía no lo usa ninguna página. Cuando entre, va a reemplazar al emblema cuadrado de `src/avatar.ts` en todos lados a la vez, para que nadie tenga dos caras en el mismo sorteo.

## Qué dice y qué no

- **No dice nada de la persona.** Ni varón ni mujer, ni color de piel, ni edad, ni origen. La piel, el pelo y la ropa comparten los mismos tres tonos, y cualquier pieza le puede tocar a cualquiera.
- **No dice quién gana.** La figura es función del nombre y nada más. El módulo no conoce la lista, la ronda ni el resultado, y una prueba lee sus archivos y falla si alguno los importa. Tampoco usa azar, reloj ni red. El gesto de ganar lo pide quien dibuja, y se pide con el resultado a la vista y nunca antes.
- **El amarillo es de quien ganó.** `colorDePersona` da un acento de la [marca](marca.md) a cada nombre, y el amarillo no está entre ellos.

## La regla de la clave

`clave(nombre)` deja el nombre sin los caracteres que no se ven, sin tildes, en minúsculas y con un solo espacio entre palabras. Con eso se elige cada pieza, así que "María  PEÑA" y "maria pena" tienen la misma figura.

| Qué llega | Qué da |
|---|---|
| Dos personas con el mismo nombre | La misma figura, a propósito. No se separan mirando la lista, porque entonces la figura de alguien dependería de los demás |
| Otro alfabeto, emojis, un nombre de 200 letras, un correo o una cuenta | Su figura, como cualquier texto |
| Un nombre vacío o hecho solo de caracteres que no se ven | `null`, y se dibuja el hueco neutro: una cabeza y unos hombros lisos, iguales para todos |
| Una línea interna de persona (empieza con `p1:`) | `null`. No es un nombre, y dibujarla le inventaría una figura a alguien |

La función recibe el nombre ya listo. Cambiar una cuenta por el nombre de su equipo, o sacarle a una participación su número, es de quien la llama.

Con listas inventadas de dos nombres y dos apellidos, medido el 16 de diciembre de 2026: con 25 personas no se repitió ninguna en 200 listas, con 70 se repitió una en 4 de cada 100, y con 200 hay en promedio 0,3 repetidas por lista en el tamaño chico y dos en la peor de 50. En el grande no se repitió ninguna. Al lado siempre va el nombre.

## Cómo se dibuja

- **Dos tamaños.** El chico tiene 16 por 18 celdas y el grande 48 por 54. `nivelPara(lado)` dice cuál va: el grande desde 110 píxeles.
- **Siempre en un cuadrado transparente**, centrada y apoyada abajo. `figuraSvg` la da como texto para la página y toma los colores del tema. `lienzoDeFigura` y `pintarFigura` la pintan en un lienzo, con celdas de píxeles enteros para que nunca quede borrosa. En un cuadrado de menos de 19 píxeles no se pinta nada.
- **Con gestos.** Quien dibuja puede pedir que salude, que gane o que parpadee. La cabeza ladeada baja en tres escalones y los hombros la acompañan. Al ganar, levanta la mano de un lado y lleva una llamita en el hombro del otro, con cualquier pose. `TONOS_GANA` la pinta en amarillo, el color que es solo de quien ganó: cambian los dos tonos de la figura, y el detalle y el contorno quedan iguales para que la cara se lea igual.
- **Con memoria acotada.** Lo ya dibujado se guarda hasta un tope y después se suelta lo que hace más tiempo no se pide. Una lista de 2.000 personas entra en chico y no crece más.
- **Pesa menos de 7 KB comprimido**, y una prueba lo mide. No entra en la página del celular de quien participa, que está en su tope: `pnpm check:peso-participar` cuenta esta carpeta.

Toda silueta cumple tres reglas, y las pruebas las miran una por una: el cuello mide como mucho 0,6 de la cabeza, los hombros son más anchos que la cabeza y la figura es una sola pieza. Además, la boca nunca se pega con los ojos ni con los lentes, la mano que saluda tiene cuatro dedos y el pulgar, la ropa clara deja una franja de luz en el borde después de la sombra del costado y, en la grande, el fondo nunca se ve por un agujero adentro de la figura.

## Una vez publicada no se cambia

Cada pieza se elige por su lugar en la lista. Por eso, desde que las figuras estén a la vista, en `src/personajes/dibujos.ts` y `src/personajes/motor.ts` no se suma, no se saca, no se redibuja y no se cambia de orden ninguna: le cambiaría la figura a todos, también en los sorteos que ya se hicieron. `src/personajes/vectores.json` guarda la huella de cuarenta nombres en los dos tamaños y la de todas las piezas. Si esa prueba falla, lo que está mal es el cambio, no los vectores.
