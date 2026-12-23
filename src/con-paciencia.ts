/**
 * Volver a pedir algo que no bajó, sin insistir de más: pocas veces y cada vez más separadas, y apenas vuelve internet. Sin internet no
 * se prueba nada hasta que vuelva, así no gasta batería.
 */

/** Cuánto se espera antes de cada nuevo pedido, en ms. */
const ESPERAS_MS = [2_000, 6_000, 20_000, 60_000];

export interface Paciencia {
  /** No bajó: `pedir` se llama una vez, cuando toque. `false` si ya se probó bastante y no se va a llamar. */
  otraVez(pedir: () => void): boolean;
  /** Bajó: la próxima vez se empieza de cero. */
  bajo(): void;
}

export function crearPaciencia(): Paciencia {
  let fallaron = 0;
  return {
    otraVez(pedir) {
      const hay = navigator.onLine !== false;
      if (hay && ++fallaron > ESPERAS_MS.length) return false;
      const ya = new AbortController(), volver = (): void => {
        ya.abort();
        clearTimeout(reloj);
        pedir();
      };
      const reloj = hay ? setTimeout(volver, ESPERAS_MS[fallaron - 1]) : undefined;
      addEventListener("online", volver, { signal: ya.signal });
      return true;
    },
    bajo: () => void (fallaron = 0),
  };
}
