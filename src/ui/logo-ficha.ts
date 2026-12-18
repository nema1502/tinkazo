import { onLangChange, texto as t } from "../idioma";
import { alCambiarLogo, logoActual, ponerGuardado, puestoPerdido } from "../logo-guardado";

/**
 * Tu logo en la ficha del sorteo: el cuadro de Más opciones que abre la ventana (`logo-ventana.ts`, que baja recién al
 * abrirla). Lo puesto se ve sin abrir nada: el cuadro lleva el logo en lugar del ícono y, si Más opciones está plegado, su
 * renglón también. Con un logo puesto Más opciones se abre solo: un logo recordado que no se ve saldría en el sorteo de
 * otra comunidad sin que nadie lo note. Si el navegador borró el puesto, el cuadro lleva un reloj y su nombre lo dice.
 * Después de Quitar, el mismo cuadro ofrece Deshacer durante 6 segundos.
 *
 * Pesa poco y baja siempre con la página del sorteo. No es parte del sorteo.
 */

const boton = (): HTMLButtonElement | null => document.getElementById("logo-poner") as HTMLButtonElement | null;
let ultimaHuella: string | null | undefined;
let deshacer: { huella: string; t: number } | null = null;

/** La ventana, pedida antes de hacer falta: al pasar el puntero o el foco por Tu logo, al arrastrar una imagen o con la página quieta. */
let ventana: Promise<typeof import("./logo-ventana")> | null = null;
export const pedirVentana = (): Promise<typeof import("./logo-ventana")> => (ventana ??= import("./logo-ventana").catch((e: unknown) => {
  // Sin red en el evento: la próxima vez se vuelve a pedir.
  ventana = null;
  throw e;
}));

/** Una imagen con un más: el mismo dibujo del cuadro Tu logo. Marcado fijo. */
const ICONO_LOGO =
  '<svg viewBox="0 0 24 24"><path d="M20 12.5V19H4V5h9.5M4 16.2l4.5-4.5 3.6 3.6 3-3 4.9 4.9"/><path d="M18 2.8v6.4M14.8 6h6.4"/></svg>';

function img(src: string, clase: string, alt = ""): HTMLImageElement {
  const i = document.createElement("img");
  i.className = clase;
  i.alt = alt;
  i.src = src;
  return i;
}

/** Pinta el cuadro y el renglón de Más opciones con lo que hay puesto. */
function pintar(): void {
  const b = boton();
  if (!b) return;
  const a = logoActual(), perdido = !a && puestoPerdido(), dice = b.querySelector<HTMLElement>("[data-i]");
  b.querySelector(".logo-mini")?.remove();
  b.querySelector(".logo-reloj")?.remove();
  b.classList.toggle("con-logo", !!a);
  b.classList.toggle("perdido", perdido);
  b.classList.toggle("deshacer", !!deshacer);
  if (dice) {
    dice.dataset.i = deshacer ? "logoDeshacer" : "logoPoner";
    dice.textContent = t(dice.dataset.i);
  }
  if (perdido) b.setAttribute("aria-label", t("logoPerdido"));
  else b.removeAttribute("aria-label");
  // El archivo ya pasó por `validarLogo`: una imagen PNG o WebP, que en una etiqueta de imagen no ejecuta nada.
  if (a && !deshacer) b.prepend(img(`data:${a.logo.t};base64,${a.logo.b}`, "logo-mini"));
  if (perdido) b.insertAdjacentHTML("afterbegin", '<i class="logo-reloj" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></i>');
  const det = b.closest("details"), sum = det?.querySelector("summary");
  sum?.querySelector(".logo-resumen")?.remove();
  if (a && sum) sum.append(img(`data:${a.logo.t};base64,${a.logo.b}`, "logo-resumen", t("logoPoner")));
  // Sin logo, el renglón plegado lleva el ícono de imagen con un más: se ve desde la primera pantalla que ahí se pone el logo.
  else if (sum && !perdido) sum.insertAdjacentHTML("beforeend", `<i class="logo-resumen ico" aria-hidden="true">${ICONO_LOGO}</i>`);
  // Cuando cambia lo puesto (al cargar la página, con Listo o con Deshacer), Más opciones se abre para que se vea.
  const huella = a?.huella ?? null;
  if (det && (a || perdido) && huella !== ultimaHuella) det.open = true;
  ultimaHuella = huella;
}

/** Después de Quitar: el cuadro dice Deshacer durante 6 segundos, con el foco puesto, y un toque lo devuelve. */
export function ofrecerDeshacer(huella: string): void {
  const b = boton();
  if (!b) return;
  if (deshacer) clearTimeout(deshacer.t);
  deshacer = { huella, t: window.setTimeout(soltarDeshacer, 6000) };
  const det = b.closest("details");
  if (det) det.open = true;
  pintar();
  b.focus({ preventScroll: true });
  // En un celular el cuadro queda debajo de la tecla fija: se trae al medio de la pantalla, así Deshacer se ve sin buscarlo.
  const r = b.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight * 0.7) b.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
function soltarDeshacer(): void {
  if (!deshacer) return;
  clearTimeout(deshacer.t);
  deshacer = null;
  pintar();
}

/** Si en este navegador ya se trajo un logo alguna vez: entonces hay Tus logos para elegir, y se abre la ventana. */
function yaUsoLaVentana(): boolean {
  try {
    return !!localStorage.getItem("tinkazo.logo.flechas") || !!localStorage.getItem("tinkazo.logo.movio");
  } catch {
    return true;
  }
}

/** Abre la ventana. En un celular sin ningún logo, el mismo toque abre la galería: la ventana aparece con la imagen ya acomodada. */
function abrir(): void {
  const entrada = document.getElementById("logo-input") as HTMLInputElement | null;
  if (entrada && !logoActual() && matchMedia("(pointer: coarse)").matches && !yaUsoLaVentana()) {
    entrada.click();
    void pedirVentana();
    return;
  }
  void pedirVentana().then((m) => m.abrir());
}

/** Engancha el cuadro Tu logo. Una vez, al arrancar la página del sorteo. */
export function iniciarLogo(): void {
  const b = boton();
  if (!b) return;
  b.addEventListener("click", () => {
    if (deshacer) {
      const h = deshacer.huella;
      deshacer = null;
      ponerGuardado(h);
      pintar();
      return;
    }
    abrir();
  });
  const entrada = document.getElementById("logo-input") as HTMLInputElement | null;
  entrada?.addEventListener("change", () => {
    const f = entrada.files?.[0];
    entrada.value = "";
    if (f) void pedirVentana().then((m) => m.traer(f));
  });
  // Se pide antes de hacer falta, así se abre al instante.
  const antes = (): void => void pedirVentana().catch(() => undefined);
  for (const e of [b, b.closest("details")?.querySelector("summary")]) {
    e?.addEventListener("pointerenter", antes, { once: true });
    e?.addEventListener("focusin", antes, { once: true });
  }
  alCambiarLogo(pintar);
  // Si cambia en otra pestaña, se vuelve a leer.
  addEventListener("storage", (e) => {
    if (e.key === "tinkazo.logos") pintar();
  });
  onLangChange(pintar);
  pintar();
}
