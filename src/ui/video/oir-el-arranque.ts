/**
 * Lo que oye el video para dejarse cuando arranca otro sorteo (#748). Solo oye avisos de la página y no trae nada: la página del evento y
 * la de comprobar también arman videos, y no tienen que cargar la herramienta por eso. Quien avisa es `arranque.ts`.
 */

export const EMPIEZA = "tinkazo:juego-empieza";
const SIEMPRE = [EMPIEZA, "tinkazo:en-marcha", "tinkazo:sellado"] as const;
/** Los momentos de la escena en que ya hay otro sorteo andando. */
const MOMENTOS: readonly string[] = ["entra", "corre", "sigue"];

/** Llama a `fn` cada vez que arranca otro sorteo. Devuelve con qué dejar de oír. */
export function alArrancarOtroSorteo(fn: () => void): () => void {
  const alShow = (e: Event): void => {
    if (MOMENTOS.includes((e as CustomEvent<{ momento: string }>).detail.momento)) fn();
  };
  for (const aviso of SIEMPRE) document.addEventListener(aviso, fn);
  document.addEventListener("tinkazo:show", alShow);
  return () => {
    for (const aviso of SIEMPRE) document.removeEventListener(aviso, fn);
    document.removeEventListener("tinkazo:show", alShow);
  };
}
