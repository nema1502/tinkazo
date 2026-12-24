/**
 * Una línea que hay que ver apenas se llega (el cupón del enlace, a dónde llega un premio): va justo debajo de la cabecera. En la
 * herramienta, donde el lugar del juego tapa la página entera, esa línea quedaba detrás y su botón no se podía tocar: ahí va arriba de la
 * tecla. Con la lista vacía esa tecla no está a la vista (su mesa va escondida) y va en la hoja, arriba de Traé a tu gente. Al pasar de una
 * a otra la línea se muda sola, la misma, con su botón y lo que ya decía.
 */
const lineas = new Set<HTMLElement>();
let mira: MutationObserver | null = null;

function ubicar(linea: HTMLElement): void {
  const tecla = document.body.hasAttribute("data-mundo-vivo") ? document.getElementById("tecla") : null, cabecera = document.querySelector("header");
  const mesa = tecla?.closest<HTMLElement>("#momento-mesa"), lugar = (mesa?.hidden === true ? mesa.closest<HTMLElement>(".mu-hoja") : null) ?? tecla;
  // La mesa se esconde y vuelve con la lista: la línea la sigue.
  if (mesa) mira?.observe(mesa, { attributeFilter: ["hidden"] });
  if (lugar ? linea.parentElement === lugar && (lugar !== tecla || lugar.firstElementChild === linea) : linea.isConnected && !linea.closest("main")) return;
  const foco = linea.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  if (lugar) lugar.prepend(linea);
  else if (cabecera) cabecera.after(linea);
  else document.body.prepend(linea);
  foco?.focus({ preventScroll: true });
}

export function ponerBajoLaCabecera(linea: HTMLElement): void {
  lineas.add(linea);
  if (!mira && typeof MutationObserver === "function") {
    mira = new MutationObserver(() => {
      for (const l of lineas) {
        // La que ya se sacó no vuelve.
        if (l.isConnected) ubicar(l);
        else lineas.delete(l);
      }
    });
    mira.observe(document.body, { attributeFilter: ["data-mundo-vivo"] });
  }
  ubicar(linea);
}
