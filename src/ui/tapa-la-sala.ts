/**
 * Lo que tapa la página para la sala: la espera en grande, la tarjeta del juego, la cortina del número, la lista o el
 * resultado en grande, la lista con la cara del mundo (`.vp`) y la pantalla del stand. Todo eso se cuelga del cuerpo de la página. El estadio no: es fijo y se
 * muestra con su estilo, y lo mira `laSalaMira`.
 *
 * Una sola lista para todo el sitio: lo que no se abre solo encima de la sala (`cuenta-lista-flujo.ts`), lo que cierra Tu
 * logo (`logo-editor.ts`) y lo que espera a que se cierre el anuncio (`al-cerrar-el-anuncio.ts`) miran lo mismo.
 *
 * El cuerpo con `data-sala-en-camino` también cuenta: el resultado en grande ya se pidió y su módulo todavía baja
 * (`capaEnCamino`). Con wifi lento eso tarda más que la espera de la página quieta, y lo que espera al cierre del anuncio
 * saldría en ese hueco, justo antes de que se abra encima.
 */
export const TAPA_LA_SALA = ".espera, .game-card, .cortina, .sala, .vp, .stand-sala.grande, body[data-sala-en-camino]";

/** La marca del cuerpo mientras una capa para la sala viene en camino (`capaEnCamino`). */
export const SALA_EN_CAMINO = "data-sala-en-camino";

/**
 * La marca de que el sorteo está en marcha aunque nada tape la página: desde el toque de Sortear, con la espera en la página, hasta que
 * empieza el juego. La pone quien organiza (`momento-en-la-pagina.ts`) y el celular de quien mira (`juntos/caras.ts`).
 */
export const EN_EL_MOMENTO = "data-sorteando";
/** El aviso de que hay que recargar porque una parte de la página no bajó (`wallet-ui.ts`). */
export const FALTA_UNA_PARTE = "falta-una-parte";

/** La marca del cuerpo mientras el show sigue sin verse porque la persona volvió a la página con Atrás (`show-aparte.ts`). Sacarla lo muestra. */
export const APARTE = "data-show-aparte";
/** La marca del cuerpo desde el silencio de antes del golpe (`games/respiro.ts`) hasta que arranca otro show: quién ganó se ve entero, y Atrás no esconde ni achica nada. */
export const EN_EL_GOLPE = "data-golpe";
export const vaAparte = (): boolean => document.body.hasAttribute(APARTE);

/** Lo más que dura la marca: si el módulo nunca contesta, la página no queda tapada para siempre. */
export const EN_CAMINO_MAX_MS = 20_000;

let enCamino = 0;

/**
 * Marca que una capa para la sala ya se pidió y todavía no está (el módulo de la pantalla grande baja). Devuelve con qué
 * soltar la marca, una vez abierta la capa o si no llegó a abrirse. Soltarla dos veces no hace nada.
 */
export function capaEnCamino(): () => void {
  if (typeof document === "undefined") return () => undefined;
  enCamino++;
  document.body.setAttribute(SALA_EN_CAMINO, "");
  let suelta = false;
  const soltar = (): void => {
    if (suelta) return;
    suelta = true;
    clearTimeout(tope);
    enCamino = Math.max(0, enCamino - 1);
    if (enCamino === 0) document.body.removeAttribute(SALA_EN_CAMINO);
  };
  const tope = setTimeout(soltar, EN_CAMINO_MAX_MS);
  return soltar;
}

/** La sala está mirando algo a pantalla completa: una de las capas de arriba, o el estadio del show. */
export function laSalaMira(): boolean {
  if (typeof document === "undefined") return false;
  return document.querySelector(TAPA_LA_SALA) !== null || document.getElementById("stadium")?.style.display === "block";
}
