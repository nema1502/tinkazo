/**
 * Quien mira la portada casi siempre toca Entrar, y la herramienta es lo que más pesa. Primero se ve la portada. Cuando ya terminó de cargar,
 * los archivos de la herramienta bajan por detrás sin correr, y cuando el celular queda libre se la arma. Así la foto y las letras no
 * esperan a nadie, y el toque encuentra la ventana lista. Sin esto, de tocar Entrar a verla pasaban más de tres segundos en un celular común.
 *
 * Los nombres son los de la etiqueta del vigía (`data-herramienta`, los escribe el armado). Se bajan con `fetch` y no con `modulepreload`: van
 * a la memoria del navegador, y uno que no llega no queda recordado como un módulo roto. Nadie pidió nada todavía, así que si algo falta no se
 * arma ni se avisa, y el toque lo pide como siempre.
 */

/** Lo que se deja tranquila a la página con todo bajado, sin que nadie la deslice ni la toque, antes de armar la herramienta. */
export const CALMA_MS = 700;
const SE_USA = ["scroll", "pointerdown", "keydown", "touchmove"] as const;

/** Con el ahorro de datos prendido o una red muy lenta no se baja nada que no se haya pedido. */
export function hayLugarParaAdelantar(): boolean {
  const red = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !red?.saveData && !/2g/.test(red?.effectiveType ?? "");
}

/** Baja los archivos sin correrlos. Dice si llegaron todos. */
async function traer(): Promise<boolean> {
  const nombres = document.querySelector<HTMLElement>("script[data-herramienta]")?.dataset.herramienta?.split(" ").filter(Boolean) ?? [];
  const uno = async (nombre: string): Promise<boolean> => {
    const r = await fetch(`/assets/${encodeURIComponent(nombre)}`, { priority: "low" } as RequestInit);
    // Hasta que no se lee entero no queda guardado.
    await r.arrayBuffer();
    return r.ok;
  };
  try {
    return nombres.length > 0 && (await Promise.all(nombres.map(uno))).every(Boolean);
  } catch {
    return false;
  }
}

/** Espera a que pasen `CALMA_MS` seguidos sin que se use la página. */
function calma(): Promise<void> {
  return new Promise((listo) => {
    let reloj: ReturnType<typeof setTimeout>;
    const otraVez = (): void => {
      clearTimeout(reloj);
      reloj = setTimeout(() => {
        for (const que of SE_USA) removeEventListener(que, otraVez, true);
        listo();
      }, CALMA_MS);
    };
    for (const que of SE_USA) addEventListener(que, otraVez, { capture: true, passive: true });
    otraVez();
  });
}

/** `armar` es el mismo arranque que pide un toque: si ya empezó, no hace nada. */
export function adelantarHerramienta(armar: () => void): void {
  if (!hayLugarParaAdelantar()) return;
  const empezar = async (): Promise<void> => {
    if (!(await traer())) return;
    await calma();
    if (typeof requestIdleCallback === "function") requestIdleCallback(armar);
    else armar();
  };
  if (document.readyState === "complete") void empezar();
  else addEventListener("load", () => void empezar(), { once: true });
}
