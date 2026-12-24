/**
 * Quiero más eventos (#775): quien se quedó sin eventos le escribe a Tinkazo en un toque, con el mensaje ya escrito. Es un puente hasta
 * que se pueda pagar en el sitio: cuando la compra esté a la vista, este archivo y sus usos se sacan.
 *
 * - `VITE_WHATSAPP_EVENTOS`: un número con su país. Con uno bien escrito, el mensaje va por WhatsApp. Mal escrito no se usa, y el armado
 *   no sale (`pedir-eventos-en-el-build.ts`).
 * - `VITE_PEDIR_EVENTOS=1`: sin número, el mensaje va por correo a la dirección pública de Tinkazo.
 * - Sin ninguna de las dos todo queda como siempre. Cada uso va detrás del literal de las dos variables, así el armado no se lleva nada
 *   de acá, y adentro mira `sePuedePedir`, que además comprueba el número.
 *
 * El mensaje es siempre el mismo: no lleva el correo, la cuenta ni nada de la persona. Y nunca aparece en el momento del sorteo: lo cuida
 * quien lo pone (docs/ux.md, principio 9).
 */
import type { Lang } from "./idioma";
import { cifrasDelNumero } from "./pedir-eventos-en-el-build";
import { esCelular } from "./ui/mandar";

const CORREO = "hola@tinkazo.app";

export const TEXTOS_DE_PEDIR = {
  es: {
    boton: "Quiero más eventos",
    mensaje: "Hola. Se me acabaron los eventos en Tinkazo y quiero más. ¿Cómo pago?",
    // Los de cada mes no llegan solos: se piden con su botón, y mientras haya lugar.
    vuelven: "El 1 de {mes} podés pedir {n} más, mientras haya lugar.",
    ahora: "Si los necesitás ahora, escribinos.",
    cupon: "Usar un cupón",
    noSeAbrio: "¿No se abrió? Escribinos a hola@tinkazo.app.",
    porCorreo: "Mandarlo por correo",
  },
  en: {
    boton: "I want more events",
    mensaje: "Hi. I ran out of events on Tinkazo and I want more. How do I pay?",
    vuelven: "Get {n} more on {mes} 1, while there's room.",
    ahora: "If you need them now, write to us.",
    cupon: "Use a coupon",
    noSeAbrio: "Didn't open? Write to us at hola@tinkazo.app.",
    porCorreo: "Send it by email",
  },
} as const satisfies Record<Lang, Record<string, string>>;

export const textoDePedir = (clave: keyof (typeof TEXTOS_DE_PEDIR)["es"], idioma: Lang): string => TEXTOS_DE_PEDIR[idioma][clave];

/** El número de WhatsApp, solo con cifras y con su país, o null si no está o no tiene forma de número. */
export const numeroParaPedir = (): string | null => cifrasDelNumero(import.meta.env.VITE_WHATSAPP_EVENTOS);

/** Si el botón va en este sitio. */
export const sePuedePedir = (): boolean => import.meta.env.VITE_PEDIR_EVENTOS === "1" || numeroParaPedir() !== null;

const enElCorreoDelAparato = (idioma: Lang): string => `mailto:${CORREO}?subject=${encodeURIComponent(textoDePedir("boton", idioma))}&body=${encodeURIComponent(textoDePedir("mensaje", idioma))}`;

/** La dirección que abre el mensaje ya escrito: WhatsApp (la app en el celular, WhatsApp Web en la compu, como `mandar.ts`) o el correo. */
export function enlaceParaPedir(idioma: Lang, celular = esCelular()): string {
  const numero = numeroParaPedir();
  if (numero === null) return enElCorreoDelAparato(idioma);
  const mensaje = encodeURIComponent(textoDePedir("mensaje", idioma));
  return celular ? `https://wa.me/${numero}?text=${mensaje}` : `https://web.whatsapp.com/send?phone=${numero}&text=${mensaje}`;
}

/**
 * El mismo mensaje por otro camino, si el primero no se abrió. En el celular sin WhatsApp, el correo del teléfono. En una compu casi nunca
 * hay un programa de correo puesto, y si el correo del aparato ya no se abrió no sirve repetirlo: ahí va el correo de Google en el
 * navegador. En los dos el mensaje ya está escrito.
 */
export function enlacePorCorreo(idioma: Lang, celular = esCelular()): string {
  if (celular && numeroParaPedir() !== null) return enElCorreoDelAparato(idioma);
  const carta = new URLSearchParams({ view: "cm", fs: "1", to: CORREO, su: textoDePedir("boton", idioma), body: textoDePedir("mensaje", idioma) });
  return `https://mail.google.com/mail/?${carta.toString()}`;
}

/** Va dentro del toque de la persona, sin esperar nada antes. Lo que es una página, en otra pestaña: la lista de acá no se pierde. */
function abrir(enlace: string): void {
  const a = document.createElement("a");
  a.href = enlace;
  if (a.protocol === "https:") {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  a.click();
}

/** Abre el mensaje. */
export const abrirElPedido = (idioma: Lang): void => abrir(enlaceParaPedir(idioma));

/** Abre el mismo mensaje por correo, si el primero no se abrió. */
export const abrirPorCorreo = (idioma: Lang): void => abrir(enlacePorCorreo(idioma));

/* ------------------------------------------------------------------- cuándo vuelven */

/**
 * Cuántos son los gratis de cada mes en este sitio, o null sin ellos. Es la misma regla que `gratisMesEnElBuild` y `sorteosDelGratisMes`
 * (`alta-textos-con-cobro.ts`), que una prueba compara: importarlas de ahí dejaba un trozo de más en el armado apagado.
 */
export function cuantosPorMes(): number | null {
  const n: unknown = import.meta.env.VITE_GRATIS_MES_SORTEOS;
  return import.meta.env.VITE_GRATIS_MES === "1" && typeof n === "string" && /^(?:[1-9]|10)$/.test(n) ? Number(n) : null;
}

/** El mes del regalo como lo dice el servicio (`gratisMes` del estado). */
interface MesDelServicio {
  mes: string;
  faltaMs: number;
}

let leido: { de: string; mes: string; hasta: number } | null = null;

/**
 * Anota de qué mes son los eventos gratis que `de` ya recibió, o que no se sabe (`null`). Solo con los de este mes recibidos se puede
 * decir que el mes que viene tiene más: a quien le llegan por otra cuenta, o a quien este mes no le tocaron, no se le promete una fecha.
 */
export function anotarMesRecibido(de: string, recibido: MesDelServicio | null, ahora: number): void {
  leido = recibido && cuantosPorMes() !== null ? { de, mes: recibido.mes, hasta: ahora + recibido.faltaMs } : null;
}

/** El mes que `de` ya recibió (`AAAA-MM`), mientras siga siendo ese para el servicio, o null si no se sabe. */
export const mesRecibido = (de: string | null, ahora: number): string | null => (leido !== null && leido.de === de && ahora <= leido.hasta ? leido.mes : null);

/**
 * Cuándo tiene más y que nos puede escribir. `mes` es el que ya recibió, según el servicio y no el reloj del aparato: los que siguen son
 * los del mes de después. Sin él, solo que nos escriba. `corta`: con la fecha, solo la fecha, donde no entran las dos.
 */
export function lineaParaPedir(idioma: Lang, mes: string | null, corta = false): string {
  const ahora = textoDePedir("ahora", idioma);
  const n = cuantosPorMes();
  const [a, m] = (mes ?? "").split("-").map(Number);
  if (!a || !m || n === null) return ahora;
  const nombre = new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { month: "long", timeZone: "UTC" }).format(Date.UTC(a, m, 1));
  const vuelven = textoDePedir("vuelven", idioma).replace("{mes}", nombre).replace("{n}", String(n));
  return corta ? vuelven : `${vuelven} ${ahora}`;
}

/* ------------------------------------------------------------------- la pieza */

/**
 * La línea, el botón y, después del toque, qué hacer si no se abrió nada (una compu sin WhatsApp o sin correo): a dónde escribir y un
 * botón que manda el mismo mensaje por correo. Ese renglón está desde el principio, vacío: así un lector de pantalla lo anuncia. Los
 * estilos van acá para no sumarle nada a las hojas del sitio.
 *
 * `puede` se mira en cada toque: si mientras tanto empezó un sorteo, no abre nada, la pieza se va y el foco queda en su ventana.
 */
export function piezaParaPedir(o: { idioma: Lang; linea: string; clase: string; puede?: () => boolean }): HTMLElement {
  const caja = document.createElement("div");
  caja.className = "pedir-eventos";
  caja.style.cssText = "display:grid;gap:10px;justify-items:stretch";
  const parrafo = (texto: string): HTMLParagraphElement => {
    const p = document.createElement("p");
    p.style.margin = "0";
    p.textContent = texto;
    return p;
  };
  const unBoton = (clase: string, accion: string, texto: "boton" | "porCorreo", hacer: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = clase;
    b.dataset.accion = accion;
    b.textContent = textoDePedir(texto, o.idioma);
    b.addEventListener("click", () => {
      if (o.puede?.() !== false) return hacer();
      caja.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
      caja.remove();
    });
    return b;
  };
  const despues = parrafo("");
  despues.setAttribute("role", "status");
  const correo = unBoton("mini ghost", "pedir-por-correo", "porCorreo", () => abrirPorCorreo(o.idioma));
  const boton = unBoton(o.clase, "pedir-eventos", "boton", () => {
    abrirElPedido(o.idioma);
    despues.textContent = textoDePedir("noSeAbrio", o.idioma);
    caja.append(correo);
  });
  caja.append(parrafo(o.linea), boton, despues);
  return caja;
}
