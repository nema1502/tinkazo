/**
 * Una línea que hay que ver apenas se llega (el cupón del enlace, a dónde llega un premio): va justo debajo de la cabecera. En la
 * herramienta, donde el lugar del juego tapa la página entera, esa línea quedaba detrás y su botón no se podía tocar: ahí va arriba de la
 * tecla. Al pasar de una a otra la línea se muda sola, la misma, con su botón y lo que ya decía.
 */
const lineas = new Set<HTMLElement>();
let mira: MutationObserver | null = null;

function ubicar(linea: HTMLElement): void {
  const tecla = document.body.hasAttribute("data-mundo-vivo") ? document.getElementById("tecla") : null, cabecera = document.querySelector("header");
  if (tecla ? tecla.firstElementChild === linea : linea.isConnected && !linea.closest("#tecla")) return;
  const foco = linea.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  if (tecla) tecla.prepend(linea);
  else if (cabecera) cabecera.after(linea);
  else document.body.prepend(linea);
  foco?.focus({ preventScroll: true });
}

export function ponerBajoLaCabecera(linea: HTMLElement): void {
  lineas.add(linea);
  ubicar(linea);
  if (mira || typeof MutationObserver !== "function") return;
  mira = new MutationObserver(() => {
    for (const l of lineas) {
      // La que ya se sacó no vuelve.
      if (l.isConnected) ubicar(l);
      else lineas.delete(l);
    }
  });
  mira.observe(document.body, { attributeFilter: ["data-mundo-vivo"] });
}
