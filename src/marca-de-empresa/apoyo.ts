import type { Tinta } from "../logo-apoyo";

/**
 * El logo de Tu marca se guarda como es, sin placa. Donde se muestra directo sobre el fondo de la página (la cabecera y el cartel de Tu
 * marca), unas letras blancas sobre un fondo claro no se ven: van sobre una placa, con la misma cuenta que hacen las demás pantallas
 * (`logo-apoyo.ts`). Cambia solo lo que se dibuja. Si no se puede leer, el logo se ve como es.
 */
const TINTAS = new WeakMap<HTMLImageElement, Promise<Tinta | null>>();

/** La tinta de un logo que se apoya directo en la pantalla. El que ya trae su placa o es un sello no necesita otra: null. */
async function tintaDe(img: HTMLImageElement): Promise<Tinta | null> {
  const { mirarLogo } = await import("../logo-apoyo");
  await img.decode();
  const c = document.createElement("canvas"), mayor = Math.max(img.naturalWidth, img.naturalHeight), k = Math.min(1, 320 / mayor);
  if (!(mayor > 0)) return null;
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  const { tinta, forma } = mirarLogo(c);
  return forma === "suelto" && tinta.contorno.length > 0 ? tinta : null;
}

/** El color de fondo de una caja, en seis cifras. Lo que deja ver de atrás no cuenta: es poco y cambia con el juego. */
export function fondoDe(caja: Element): string | null {
  const n = /^rgba?\(([^)]+)\)$/u.exec(getComputedStyle(caja).backgroundColor)?.[1]?.split(/[\s,/]+/u).filter(Boolean).map(Number) ?? [];
  if (n.length < 3 || n.some(Number.isNaN) || n[3] === 0) return null;
  return `#${n.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Pone detrás de la imagen la placa que le haga falta sobre el fondo de esta caja, o se la saca. */
export async function apoyarElLogo(img: HTMLImageElement | null, caja: Element): Promise<void> {
  if (!img) return;
  let placa: string | null = null;
  try {
    let suya = TINTAS.get(img);
    if (!suya) TINTAS.set(img, (suya = tintaDe(img)));
    const tinta = await suya, fondo = tinta && fondoDe(caja);
    if (tinta && fondo) {
      const p = (await import("../logo-apoyo")).apoyo(tinta, fondo);
      placa = typeof p === "string" ? p : null;
    }
  } catch {
    TINTAS.delete(img);
  }
  img.classList.toggle("tm-apoyado", placa !== null);
  if (placa) img.style.setProperty("--tm-apoyo", placa);
  else img.style.removeProperty("--tm-apoyo");
}
