import { recargarPagina, reemplazarPagina } from "./se-va";
/**
 * El freno de los saltos que la página hace sola (#854).
 *
 * `/en/` mandaba a `/en/`: la página se recargaba sin parar y unas pocas pestañas hicieron miles de pedidos. Todo cambio de página que
 * ocurre sin que la persona toque nada pasa por acá, y `saltos-de-pagina.test.ts` no deja que nazca uno por afuera.
 *
 * - Si el destino es la dirección en la que ya se está, no salta ni una vez.
 * - El mismo destino, tres veces seguidas con menos de diez segundos entre una y otra, y no salta más: un círculo siempre repite destino
 *   y un camino de verdad no. Diez destinos distintos en ese rato tampoco son una persona: es una dirección que crece en cada vuelta.
 *
 * La cuenta es de la pestaña (`sessionStorage`). Si el navegador no deja guardar, va en `window.name`, que también queda al cambiar de
 * página. No se usa `document.referrer`: las páginas de los enlaces mandan solo el sitio, sin decir cuál era.
 *
 * Lo que no cubre: un círculo de más de diez segundos por vuelta, y una página cuyo código ni siquiera baja (eso lo mira el vigía).
 */
const CLAVE = "tinkazo.saltos";
const EN_MS = 10_000;
const VECES = 3;
const DISTINTOS = 10;

/** A qué destino, cuántas veces seguidas y cuándo fue la última. Del destino queda un número: la dirección puede llevar una clave. */
type Salto = [destino: number, veces: number, cuando: number];

function leer(): Salto[] {
  try {
    const recientes = JSON.parse(window.name.split(CLAVE)[1] ?? sessionStorage.getItem(CLAVE) ?? "[]") as Salto[];
    return recientes.filter((s) => Math.abs(Date.now() - s[2]) < EN_MS);
  } catch {
    return [];
  }
}

function guardar(saltos: Salto[]): void {
  const dicho = JSON.stringify(saltos);
  try {
    const [nombre = ""] = window.name.split(CLAVE);
    try {
      sessionStorage.setItem(CLAVE, dicho);
      window.name = nombre;
    } catch {
      window.name = nombre + CLAVE + dicho;
    }
  } catch {
    /* sin ventana no hay dónde contar */
  }
}

/** Anota un salto más a ese destino. `false` si ya son demasiados. */
function sePuede(destino: string): boolean {
  let numero = 0;
  for (let i = 0; i < destino.length; i++) numero = (Math.imul(numero, 31) + destino.charCodeAt(i)) | 0;
  const saltos = leer();
  const este = saltos.find((s) => s[0] === numero) ?? ([numero, 0, 0] as Salto);
  if (este[1] >= VECES || saltos.length >= DISTINTOS) return false;
  guardar([...saltos.filter((s) => s !== este), [numero, este[1] + 1, Date.now()]]);
  return true;
}

/** Va sola a otra página de este sitio, sin dejar esta en el historial. Si daría vueltas, se queda y lo dice. */
export function irSolo(destino: string): void {
  const va = new URL(destino, location.origin);
  const otra = va.origin === location.origin && va.pathname + va.search !== location.pathname + location.search;
  if (otra && sePuede(va.href)) reemplazarPagina(destino);
  else frenar();
}

/** Vuelve a cargar esta página sola. Con el mismo tope. */
export function recargarSolo(): void {
  if (sePuede(`otra vez ${location.href}`)) recargarPagina();
  else frenar();
}

/** La persona tocó para volver a mirar la misma página: la cuenta empieza de nuevo. */
export const laPersonaLoPidio = (): void => guardar([]);

/** Lo que se ve cuando frena: qué pasó y por dónde seguir. Nunca una página en blanco ni Entrando para siempre. */
function frenar(): void {
  if (document.getElementById("sin-vueltas")) return;
  const [dice, abrir, otraVez] =
    document.documentElement.lang === "en"
      ? ["We couldn't open this page", "Go to Tinkazo", "Try again"]
      : ["No pudimos abrir esta página", "Ir a Tinkazo", "Probar de nuevo"];
  const crear = (etiqueta: string, texto: string, estilo: string): HTMLElement => {
    const e = document.createElement(etiqueta);
    e.textContent = texto;
    e.style.cssText = estilo;
    return e;
  };
  // Los estilos van acá: la página que se frena puede ser cualquiera, con la cara de antes o con la nueva.
  const boton = "display:block;box-sizing:border-box;width:100%;max-width:320px;padding:14px 24px;font:800 18px/1.3 system-ui,sans-serif;text-align:center;text-decoration:none;border-radius:16px;cursor:pointer;color:#191919;";
  const caja = crear("div", "", "position:fixed;inset:0;z-index:999;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:16px;padding:24px;background:var(--paper,#fff6e9)");
  caja.id = "sin-vueltas";
  caja.setAttribute("role", "alert");
  const ir = crear("a", abrir as string, `${boton}background:#ff5cb3;border:2px solid #191919`) as HTMLAnchorElement;
  ir.href = "/";
  const probar = crear("button", otraVez as string, `${boton}margin-bottom:auto;background:#fff;border:2px solid #191919`);
  probar.addEventListener("click", () => {
    laPersonaLoPidio();
    recargarPagina();
  });
  caja.append(crear("h1", dice as string, "margin:auto 0 0;max-width:560px;font:800 26px/1.3 system-ui,sans-serif;text-align:center;text-wrap:balance;color:var(--ink,#191919)"), ir, probar);
  // Lo de atrás no se lee ni se toca: dice que está abriendo, y ya no.
  for (const e of Array.from(document.body.children)) (e as HTMLElement).inert = true;
  document.body.append(caja);
  ir.focus();
}
