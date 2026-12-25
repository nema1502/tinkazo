/**
 * Lo que se ve de los precios en la moneda de cada persona: el renglón al lado de un precio en dólares y, abajo, el botón para verlo en
 * otra. Baja siempre después, con `import()`, y quien la usa pregunta antes por `VITE_PRECIOS_LOCALES`: sin ella, nada de esto llega al
 * sitio. Si no se puede bajar, queda el dólar y nada más.
 *
 * El renglón es cualquier elemento con `data-usd` (el precio en diezmillonésimos de dólar). Al elegir otra moneda, o al cambiar de
 * idioma, se escriben todos de nuevo.
 */
import { getLang, onLangChange } from "../idioma";
import { CAMBIOS } from "./cambios";
import { type Elegida, elegirMoneda, esElegida, leerDolares, MONEDAS, precioEnTuMoneda, vale } from "./en-tu-moneda";
import "./en-tu-moneda.css";
import { TEXTOS_DE_MONEDAS } from "./textos";

export const CLAVE_DE_LA_MONEDA = "tinkazo.moneda";
/** Donde la compra recuerda que esta persona eligió pagar con el QR de su banco (`CLAVE_DEL_MEDIO`, en `ui/medio-de-pago.ts`). */
export const CLAVE_DEL_QR = "tinkazo:medio-de-pago";

/** Lo que vale si el aparato no deja guardar: dura lo que dura la página. */
let sinGuardar: Elegida | null = null;

function guardado(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

/** La que ya usó: la que eligió acá o, si ya pagó con el QR de su banco, bolivianos. */
function usada(): unknown {
  if (sinGuardar) return sinGuardar;
  const suya = guardado(CLAVE_DE_LA_MONEDA);
  return esElegida(suya) ? suya : guardado(CLAVE_DEL_QR) === "qr" ? "BOB" : null;
}

function zona(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

export const monedaDeAhora = (): Elegida => elegirMoneda({ usada: usada(), zona: zona() });

/** Escribe cada renglón con lo de ahora. Donde queda solo el dólar, el renglón queda vacío y no se anuncia nada. */
export function repintar(raiz: ParentNode = document): void {
  const moneda = monedaDeAhora(), idioma = getLang(), ahora = Date.now();
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-usd]")) {
    const usd = el.dataset.usd ?? "";
    const dice = /^\d+$/.test(usd) ? (precioEnTuMoneda({ usd: BigInt(usd), moneda, idioma, ahora }).alLado ?? "") : "";
    if (el.textContent !== dice) el.textContent = dice;
  }
}

function recordar(m: Elegida): void {
  sinGuardar = m;
  try {
    localStorage.setItem(CLAVE_DE_LA_MONEDA, m);
    sinGuardar = null;
  } catch {
    // Sin lugar o sin permiso: vale mientras la página esté abierta.
  }
}

function escribirElegidor(el: HTMLElement): void {
  const t = TEXTOS_DE_MONEDAS[getLang()], ahora = monedaDeAhora();
  const [abrir, lista] = [el.querySelector(".tm-abrir"), el.querySelector(".tm-lista")];
  if (abrir) abrir.textContent = t.otra;
  lista?.setAttribute("aria-label", t.cual);
  for (const b of el.querySelectorAll<HTMLButtonElement>("[data-moneda]")) {
    const m = b.dataset.moneda as Elegida;
    b.textContent = t[m];
    b.setAttribute("aria-pressed", String(m === ahora));
  }
}

function escribirTodo(): void {
  repintar();
  document.querySelectorAll<HTMLElement>(".tm-elegir").forEach(escribirElegidor);
}

/** El botón «Ver en otra moneda» y, al tocarlo, cada moneda con el suyo. `null` si hoy no hay ninguna para mostrar. */
export function botonDeOtraMoneda(): HTMLElement | null {
  const hay = MONEDAS.filter((m) => vale(CAMBIOS[m], Date.now()));
  if (hay.length === 0) return null;
  const el = document.createElement("div"), abrir = document.createElement("button"), lista = document.createElement("div");
  el.className = "tm-elegir";
  abrir.type = "button";
  abrir.className = "tm-abrir";
  abrir.setAttribute("aria-expanded", "false");
  lista.className = "tm-lista";
  lista.setAttribute("role", "group");
  lista.hidden = true;
  const mostrar = (si: boolean): void => {
    lista.hidden = !si;
    abrir.setAttribute("aria-expanded", String(si));
  };
  abrir.addEventListener("click", () => mostrar(lista.hidden === true));
  for (const m of [...hay, "USD"] as Elegida[]) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.moneda = m;
    b.addEventListener("click", () => {
      recordar(m);
      mostrar(false);
      escribirTodo();
      abrir.focus({ preventScroll: true });
    });
    lista.append(b);
  }
  el.append(abrir, lista);
  escribirElegidor(el);
  return el;
}

/** El renglón de un precio, ya escrito. */
export function renglon(usd: bigint): HTMLElement {
  const el = document.createElement("span");
  el.className = "tm-renglon";
  el.dataset.usd = String(usd);
  const caja = document.createDocumentFragment();
  caja.append(el);
  repintar(caja);
  return el;
}

/** Lo de una ventana que se escribe de nuevo en cada toque: el renglón de un precio (escrito con punto, como lo dice el servicio) y el botón. */
export type EnUnaVentana = (usdc: string) => { renglon: HTMLElement; boton: HTMLElement | null } | null;

/** El botón es uno solo por ventana: armado en cada pintada, se cerraría solo. */
export function enUnaVentana(): EnUnaVentana {
  const boton = botonDeOtraMoneda();
  return (usdc) => {
    const usd = leerDolares(usdc);
    return usd === null ? null : { renglon: renglon(usd), boton };
  };
}

/** Pone el renglón y el botón en un lugar propio de un panel. Con el mismo lugar cambia solo el renglón, y sin monto queda vacío. */
export function ponerEnTuMoneda(lugar: HTMLElement, usd: bigint | null): void {
  const suyo = lugar.querySelector("[data-usd]");
  if (usd === null || usd <= 0n) lugar.replaceChildren();
  else if (suyo) suyo.replaceWith(renglon(usd));
  else lugar.replaceChildren(renglon(usd), ...[botonDeOtraMoneda()].filter((x) => x !== null));
}

/** En la página de precios los renglones ya vienen en el HTML: se escriben, y el botón va en su lugar. */
export function empezarEnLaPagina(): void {
  repintar();
  const boton = botonDeOtraMoneda();
  if (boton) document.querySelector("[data-otra-moneda]")?.replaceChildren(boton);
}

onLangChange(escribirTodo);
