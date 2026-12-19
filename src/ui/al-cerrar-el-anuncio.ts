import { SALA_EN_CAMINO, laSalaMira } from "./tapa-la-sala";

/**
 * El momento del sorteo no se interrumpe (docs/ux.md, principio 9): mientras la sala mira el show o el resultado en
 * grande, lo que la grabación del sorteo tiene para decir con su botón (el motivo de por qué no se guardó, o que falta
 * aprobarlo en la billetera) no aparece encima de quien ganó. Espera a que quien organiza cierre el resultado en grande,
 * y recién ahí va a la página (`draw.ts`).
 *
 * El momento es lo que tapa la página para la sala, con la misma lista que el resto del sitio (`tapa-la-sala.ts`): el
 * estadio, la tarjeta del juego, la cortina, la espera, la lista o el resultado en grande y la pantalla del stand.
 *
 * Entre una capa y la siguiente puede haber un hueco: el estadio se esconde antes de que se abra el resultado en grande,
 * o Siguiente premio cierra la pantalla grande y abre el show que sigue. Por eso no se suelta en el primer cambio sin
 * capas: se espera a que la página quede quieta (`alQuedarQuieta`) y se vuelve a mirar. Si el resultado en grande ya se
 * pidió y su módulo todavía baja, la página cuenta como tapada hasta que se abre (`capaEnCamino`, en `tapa-la-sala.ts`).
 */

/** Lo que se espera, después de dos cuadros, para dar por quieta la página. */
export const QUIETA_MS = 300;

/** Dos cuadros y un instante: lo que tarda en abrirse la capa que sigue a la que se cerró. */
function alQuedarQuieta(fn: () => void): void {
  const cuadro = (f: () => void): void => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => f());
    else setTimeout(f, 16);
  };
  cuadro(() => cuadro(() => setTimeout(fn, QUIETA_MS)));
}

/** La sala está mirando el show, el resultado en grande o cualquier capa que tapa la página. */
export function enElAnuncio(): boolean {
  return laSalaMira();
}

/**
 * Llama a `fn` cuando la sala deja de mirar el show y el resultado en grande, con la página ya quieta: un instante
 * después, si no los está mirando. Devuelve con qué dejar de esperar.
 */
export function alCerrarElAnuncio(fn: () => void): () => void {
  let suelto = false;
  let probando = false;
  const mira = new MutationObserver(() => probar());
  const soltar = (): void => {
    suelto = true;
    mira.disconnect();
  };
  function probar(): void {
    if (suelto || probando || laSalaMira()) return;
    probando = true;
    alQuedarQuieta(() => {
      probando = false;
      // Se abrió otra capa en el hueco: se sigue esperando, y la próxima vez que se cierre se vuelve a probar.
      if (suelto || laSalaMira()) return;
      soltar();
      fn();
    });
  }
  mira.observe(document.body, { childList: true, attributes: true, attributeFilter: [SALA_EN_CAMINO] });
  const estadio = document.getElementById("stadium");
  if (estadio) mira.observe(estadio, { attributes: true, attributeFilter: ["style"] });
  probar();
  return soltar;
}
