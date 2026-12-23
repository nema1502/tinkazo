/**
 * Muestra o esconde una pieza que la hoja de estilos mira desde afuera, y le deja su marca: `[data-fuera]`, si no se ve.
 *
 * Una regla que adentro de `:has()` pregunta por el atributo `style` hace que cualquier cambio de estilo en línea, de cualquier elemento,
 * revise la página entera. Mientras festejan quienes ganaron eso pasa en cada cuadro. Con la marca, la regla se mira solo cuando la pieza
 * aparece o se va. `src/ui/pieza-fuera.test.ts` no deja volver la otra forma. La marca va en la pieza y no en su caja, porque estos
 * botones cambian de caja: la página, la mesa y la pantalla de quien ganó.
 */
export function mostrarPieza(pieza: HTMLElement, si: boolean, como = ""): void {
  pieza.style.display = si ? como : "none";
  pieza.toggleAttribute("data-fuera", !si);
}
