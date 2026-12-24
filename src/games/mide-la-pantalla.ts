/**
 * Lo que mide la pantalla, leído una vez y cada vez que cambia (#851). Un juego lo pregunta cientos de veces por cuadro, y cada lectura
 * de `innerWidth` le hace al navegador poner al día los estilos de la página: en un celular eso era la cuarta parte de lo que costaba
 * dibujar. El aviso va en captura, así quien también escucha el cambio ya encuentra la medida nueva.
 */
let ancho = 0, alto = 0, mirando = false;

/** Lee la medida ahora. La llama cada show al montarse, y el aviso de la ventana. */
export function medirLaPantalla(): void {
  ancho = innerWidth;
  alto = innerHeight;
  if (mirando) return;
  mirando = true;
  addEventListener("resize", medirLaPantalla, { capture: true });
}

export function anchoDeLaPantalla(): number {
  if (!mirando) medirLaPantalla();
  return ancho;
}

export function altoDeLaPantalla(): number {
  if (!mirando) medirLaPantalla();
  return alto;
}
