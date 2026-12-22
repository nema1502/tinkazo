/** Las hojas de estilo que fallaron. Una que todavía baja también está sin nada adentro (`sheet`), y esa no se toca: alguien la espera. */
const caidas = new Set<HTMLLinkElement>();
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  // El fallo de una hoja no sube por la página: se oye antes de llegar a ella.
  document.addEventListener("error", (e) => e.target instanceof HTMLLinkElement && e.target.rel === "stylesheet" && caidas.add(e.target), true);
}

/** Lo más que una ventana espera a las hojas que se volvieron a pedir. No se sabe si son suyas. */
export const TOPE_DE_LAS_HOJAS_MS = 3_000;

/** Las hojas que se volvieron a pedir y todavía bajan. */
let enCamino: Promise<void> | null = null;

/**
 * Una hoja de estilos que falló queda en la página sin nada adentro, y el cargador no la vuelve a pedir ni la espera: la parte llegaría al
 * segundo intento sin sus estilos. Se cambia por otra igual, que el navegador sí baja. Devuelve cuándo llegaron, o null si no falta ninguna.
 */
function volverAPedirLasHojas(): Promise<void> | null {
  const pedidas: Promise<unknown>[] = [];
  for (const hoja of caidas) {
    if (!hoja.isConnected || hoja.disabled) continue;
    const otra = hoja.cloneNode() as HTMLLinkElement;
    pedidas.push(new Promise((lista) => ["load", "error"].forEach((como) => otra.addEventListener(como, lista, { once: true }))));
    hoja.replaceWith(otra);
  }
  caidas.clear();
  if (pedidas.length > 0) {
    const tope = new Promise((r) => setTimeout(r, TOPE_DE_LAS_HOJAS_MS));
    const estas: Promise<void> = Promise.race([Promise.all([enCamino, ...pedidas]), tope]).then(() => {
      if (enCamino === estas) enCamino = null;
    });
    enCamino = estas;
  }
  return enCamino;
}

/**
 * Para una ventana con estilos propios que la persona pide y puede pedir otra vez: `conSalida(conSusEstilos(import("./ventana")), si, no)`.
 * Las hojas que habían fallado se vuelven a pedir, y la ventana las espera un momento para no abrirse sin sus estilos. Cuáles son está en
 * la lista de `carga-con-salida.test.ts`.
 *
 * Va aparte de `conSalida` a propósito: el sello, el show y el resultado en grande no esperan ninguna hoja ni la piden en ese momento
 * (docs/ux.md, principio 9).
 */
export function conSusEstilos<T>(carga: Promise<T>): Promise<T> {
  const hojas = volverAPedirLasHojas();
  return hojas ? carga.then((parte) => hojas.then(() => parte)) : carga;
}

/**
 * Una parte del sitio que se baja a pedido, con lo que pasa si llega y lo que pasa si no: `conSalida(import("./parte"), si, no)`.
 *
 * No es lo mismo que `import("./parte").then(si, no)`. El armado mete ese `then` adentro de su cargador, que primero baja las hojas de
 * estilo de la parte: sin internet fallan ellas, el `import()` no llega a pedirse y `no` nunca corre. El toque quedaba mudo (#793).
 * Pasado a esta función, el `import()` va solo en el cargador y `no` corre falle lo que falle. Lo vigila `carga-con-salida.test.ts`.
 *
 * El fallo sigue llegando al aviso de versión nueva (`version-nueva.ts`), como el de cualquier otra parte: si no bajó porque se publicó
 * otra versión, lo que lo arregla es recargar, y eso no lo sabe quien llama.
 */
export function conSalida<T, A, B>(carga: Promise<T>, si: (parte: T) => A | PromiseLike<A>, no: (motivo: unknown) => B | PromiseLike<B>): Promise<A | B> {
  return carga.then(si, no);
}
