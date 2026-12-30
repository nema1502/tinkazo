/**
 * Quien mira la portada casi siempre toca Entrar, y la herramienta es lo que más pesa. Primero se ve la portada. Cuando ya terminó de cargar,
 * los archivos de la herramienta bajan por detrás sin correr, y cuando el celular queda libre se la arma. Así la foto y las letras no
 * esperan a nadie, y el toque encuentra la ventana lista. Sin esto, de tocar Entrar a verla pasaban más de tres segundos en un celular común.
 *
 * Los nombres son los de la etiqueta del vigía (`data-herramienta`, los escribe el armado). Nadie pidió nada todavía: si un archivo no llega,
 * no se arma ni se avisa, y con el toque se vuelve a pedir, que de eso se ocupa el vigía.
 */

/** Lo que se deja tranquila a la portada con todo bajado, antes de armar la herramienta. */
export const CALMA_MS = 700;

/** Con el ahorro de datos prendido o una red muy lenta no se baja nada que no se haya pedido. */
export function hayLugarParaAdelantar(): boolean {
  const red = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !red?.saveData && !/2g/.test(red?.effectiveType ?? "");
}

/** Pide los archivos sin correrlos. Dice si llegaron todos. */
async function traer(): Promise<boolean> {
  const nombres = document.querySelector<HTMLElement>("script[data-herramienta]")?.dataset.herramienta?.split(" ").filter(Boolean) ?? [];
  const llegaron = await Promise.all(
    nombres.map(
      (nombre) =>
        new Promise<boolean>((listo) => {
          const l = document.createElement("link");
          const hoja = nombre.endsWith(".css");
          l.rel = hoja ? "prefetch" : "modulepreload";
          if (hoja) l.as = "style";
          else l.crossOrigin = "";
          l.setAttribute("fetchpriority", "low");
          // Safari no avisa de una hoja pedida así: no se la espera.
          if (hoja) listo(true);
          l.onload = () => listo(true);
          l.onerror = () => listo(false);
          l.href = `/assets/${encodeURIComponent(nombre)}`;
          document.head.append(l);
        }),
    ),
  );
  return nombres.length > 0 && llegaron.every(Boolean);
}

/** `armar` es el mismo arranque que pide un toque: si ya empezó, no hace nada. */
export function adelantarHerramienta(armar: () => void): void {
  if (!hayLugarParaAdelantar()) return;
  const empezar = async (): Promise<void> => {
    if (!(await traer())) return;
    await new Promise((listo) => setTimeout(listo, CALMA_MS));
    if (typeof requestIdleCallback === "function") requestIdleCallback(armar);
    else armar();
  };
  if (document.readyState === "complete") void empezar();
  else addEventListener("load", () => void empezar(), { once: true });
}
