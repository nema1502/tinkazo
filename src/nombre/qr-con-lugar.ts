/**
 * El QR de la lista en grande, con el nombre y el número debajo. Lo escanean desde el fondo del salón, así que mide lo de siempre, y se
 * achica solo lo que falta para que todo entre en la pantalla. Si no se puso nada debajo, o hay lugar de sobra, queda como estaba.
 */

/** Más chico que esto, desde las sillas no se lee: lo que no entra se alcanza bajando. */
const MINIMO = 200;

/** Quien mira cada QR. Si el enlace de la noche cambia con la lista abierta, el de antes deja de mirar. */
const miradores = new WeakMap<HTMLImageElement, ResizeObserver>();

/** `lado`: lo que mide entero. `pintar` lo dibuja de otro tamaño. Se vuelve a medir cuando cambia el nombre, el número o la ventana. */
export function hacerleLugar(caja: HTMLElement, img: HTMLImageElement, lado: number, pintar: (lado: number) => Promise<unknown>): void {
  let ahora = lado;
  const medir = (): void => {
    if (!img.isConnected) {
      mirador?.disconnect();
      return;
    }
    // En el celular, y mientras se elige el nombre, el QR no se muestra.
    if (!img.offsetParent || !caja.parentElement) return;
    const { width, height } = img.style;
    img.style.width = img.style.height = `${lado}px`;
    // Con la barra de desplazamiento a la vista el recuadro es más angosto, los botones pasan a dos renglones y parece que falta más.
    caja.style.overflow = "hidden";
    const sobra = caja.scrollHeight + caja.offsetHeight - caja.clientHeight - caja.parentElement.clientHeight;
    Object.assign(img.style, { width, height });
    caja.style.overflow = "";
    const entra = Math.max(Math.min(MINIMO, lado), lado - Math.max(0, sobra));
    if (Math.abs(entra - ahora) < 1) return;
    ahora = entra;
    void pintar(entra);
  };
  miradores.get(img)?.disconnect();
  const mirador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
  if (mirador) miradores.set(img, mirador);
  for (const x of [caja.parentElement, ...caja.querySelectorAll(".nom, .nom-placa, .nom-cuantos")]) if (x) mirador?.observe(x);
  medir();
}
