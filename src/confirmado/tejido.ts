/**
 * El prendedor en el pecho de tu personaje, en Tu cuenta (#849): su muñeco se dibuja de nuevo con el prendedor puesto, que se apoya en su
 * ropa como una cosa de verdad. Mientras llega, o donde no se puede, queda la imagen que pone la hoja (`tarjeta.css`) en el mismo lugar.
 * Quien dibuja al personaje no sabe nada de esto: se cambia desde afuera, y se devuelve si el prendedor ya no va.
 */
import type { Clave } from "../personajes/clave";
import { pedirRetratos } from "../personajes/retrato";
import { copiar, ponerEntero } from "../ui/mundo/retratos";
import { elPrendedor } from "./prendedor";

/** Cuánto se espera a que esté su personaje, que lo pone otra parte de la página. */
const CADA_MS = 150, VECES = 20;
/** El último, para no dibujarlo cada vez que se abre Tu cuenta. */
let ultimo: { llave: string; retrato: HTMLCanvasElement } | null = null;
/** Lo que había antes en cada personaje. */
const antes = new WeakMap<HTMLElement, Element>();
/** Los que no se pudieron dibujar: no se piden otra vez cada vez que algo cambia en la ventana. */
const noSePudo = new WeakSet<HTMLElement>();

const personaje = (caja: HTMLElement): HTMLElement | null => caja.closest(".acct-body")?.querySelector<HTMLElement>(":scope > .vn-escena .vn-persona[data-vn-de]") ?? null;
const lleva = (caja: HTMLElement): boolean => caja.isConnected && !caja.hidden && caja.dataset.pin === "puesto";

/**
 * Lo tiene puesto. No alcanza con la marca: quien lo dibuja sin él espera a que se lo vea, y puede llegar después y cambiarlo por el de
 * siempre.
 */
const tejido = (p: HTMLElement): boolean => p.dataset.tejido !== undefined && p.querySelector(":scope > .cf-tejido") !== null;

function sacar(p: HTMLElement): void {
  const suyo = antes.get(p), puesto = p.querySelector(":scope > .cf-tejido");
  delete p.dataset.tejido;
  antes.delete(p);
  if (!suyo || !puesto) return;
  puesto.replaceWith(suyo);
  // Si su muñeco no había llegado, quedó la sombra de su figura: se pide de nuevo.
  if (suyo instanceof SVGElement) {
    suyo.style.filter = "";
    ponerEntero(p, (p.dataset.vnDe ?? null) as Clave | null, { pose: "saluda", lado: p.clientHeight || 200 });
  }
}

let mira: MutationObserver | null = null, mirada: readonly (Element | null)[] = [];
/**
 * Tu cuenta vuelve a dibujar a tu personaje sin avisar: al repintarse el panel, o al volver de Mis dólares y de Mis aparatos, que además sacan
 * la caja de la página por un rato. Al nuevo se le pone el suyo, también si el cambio llegó mientras se dibujaba.
 */
function vigilar(caja: HTMLElement): void {
  const ventana = caja.dataset.pin === "puesto" ? caja.closest(".modal-card") ?? document.querySelector(".modal-card:not(.cf)") : null;
  if (ventana === mirada[0] && caja === mirada[1]) return;
  mira?.disconnect();
  mirada = [ventana, caja];
  if (!ventana) return;
  mira = new MutationObserver(() => {
    const p = personaje(caja);
    if (p && lleva(caja) && !tejido(p) && !noSePudo.has(p)) void alDia(caja);
  });
  mira.observe(ventana, { childList: true, subtree: true });
}

/** Se lo pone a tu personaje si le toca, o se lo saca. */
export async function alDia(caja: HTMLElement, quedan = VECES): Promise<void> {
  vigilar(caja);
  const p = personaje(caja);
  if (!lleva(caja)) return void (p && sacar(p));
  if (!p) return void (quedan > 0 && setTimeout(() => void alDia(caja, quedan - 1), CADA_MS));
  if (tejido(p)) return;
  // Los mismos tamaños que usa quien lo dibuja sin él.
  const de = p.dataset.vnDe as Clave, pide = (p.clientHeight || 200) * Math.min(2, window.devicePixelRatio || 1), lado = [160, 256, 384].find((m) => m >= pide) ?? 512, llave = `${lado}|${de}`;
  let retrato = ultimo?.llave === llave ? ultimo.retrato : null;
  if (!retrato) {
    const encima = await elPrendedor();
    retrato = encima && ((await pedirRetratos([de], { vista: "entero", pose: "saluda", hora: 0.7, lado, ya: true, encima }))[0] ?? null);
  }
  if (!retrato) return void noSePudo.add(p);
  ultimo = { llave, retrato };
  // Mientras tanto pudo cambiar todo: la ventana, su personaje o cómo está su cuenta.
  const figura = p.querySelector(":scope > .fig");
  if (!p.isConnected || !lleva(caja) || !figura || tejido(p) || p.dataset.vnDe !== de) return;
  const nueva = copiar(retrato, lado);
  nueva.classList.add("cf-tejido");
  antes.set(p, figura);
  figura.replaceWith(nueva);
  p.dataset.tejido = "";
}
