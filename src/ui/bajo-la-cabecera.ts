/**
 * Una línea que hay que ver apenas se llega (el cupón del enlace, a dónde llega un premio): va justo debajo de la cabecera. En la
 * herramienta, donde el lugar del juego tapa la página entera, esa línea quedaba detrás y su botón no se podía tocar: ahí va en la hoja, al
 * pie de la escena, en un lugar que es de todas las líneas: una debajo de la otra, y la escena les deja el alto que de verdad tienen. No van
 * con la tecla, que queda pegada abajo: en una pantalla chica taparían cómo salen los premios. La que sale con el resultado (`conLaTecla`) sí,
 * porque ahí la escena es de quien ganó. Al pasar de un lugar a otro la línea se muda sola, la misma, con su botón y lo que ya decía.
 */
const lineas = new Map<HTMLElement, boolean>();
let mira: MutationObserver | null = null;

/** El lugar de las líneas en la hoja. */
function lugarEnLaHoja(hoja: HTMLElement): HTMLElement {
  const ya = hoja.querySelector<HTMLElement>(":scope > .mu-lineas");
  if (ya) return ya;
  const lugar = document.createElement("div");
  lugar.className = "mu-lineas";
  hoja.prepend(lugar);
  if (typeof ResizeObserver === "function") new ResizeObserver(() => hoja.style.setProperty("--mu-lineas", `${lugar.offsetHeight}px`)).observe(lugar);
  return lugar;
}

function ubicar(linea: HTMLElement, conLaTecla: boolean): void {
  const tecla = document.body.hasAttribute("data-mundo-vivo") ? document.getElementById("tecla") : null, cabecera = document.querySelector("header");
  const mesa = tecla?.closest<HTMLElement>("#momento-mesa"), hoja = !conLaTecla || mesa?.hidden === true ? tecla?.closest<HTMLElement>(".mu-hoja") : null;
  const lugar = hoja ? lugarEnLaHoja(hoja) : tecla;
  // La mesa se esconde y vuelve con la lista: la que va con la tecla la sigue.
  if (mesa && conLaTecla) mira?.observe(mesa, { attributeFilter: ["hidden"] });
  if (lugar ? linea.parentElement === lugar && (lugar !== tecla || lugar.firstElementChild === linea) : linea.isConnected && !linea.closest("main")) return;
  const foco = linea.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  if (lugar) lugar.prepend(linea);
  else if (cabecera) cabecera.after(linea);
  else document.body.prepend(linea);
  foco?.focus({ preventScroll: true });
}

export function ponerBajoLaCabecera(linea: HTMLElement, conLaTecla = false): void {
  lineas.set(linea, conLaTecla);
  if (!mira && typeof MutationObserver === "function") {
    mira = new MutationObserver(() => {
      for (const [l, suTecla] of lineas) {
        // La que ya se sacó no vuelve.
        if (l.isConnected) ubicar(l, suTecla);
        else lineas.delete(l);
      }
    });
    mira.observe(document.body, { attributeFilter: ["data-mundo-vivo"] });
  }
  ubicar(linea, conLaTecla);
}
