/**
 * Cuánto trabaja el aparato con la escena de quien ganó (#773). Queda abierta mientras la sala la mira, a veces varios minutos.
 */

/** Los píxeles que se pintan como mucho cuando la pantalla tiene más de uno por punto, y el tope de cualquier pantalla. */
const TOPE_FINO = 2880 * 1620, TOPE = 3840 * 2160;

/**
 * Cuántos píxeles del lienzo por punto de la pantalla. Un celular y una pantalla común van con toda su nitidez. En una compu con
 * pantalla fina se pinta casi la mitad, y como el dibujo es de cuadritos no se nota.
 */
export const nitidez = (W: number, H: number, dpr: number): number => {
  const puntos = Math.max(1, W * H);
  return Math.min(dpr || 1, 2, Math.max(1, Math.sqrt(TOPE_FINO / puntos)), Math.sqrt(TOPE / puntos));
};

/** La entrada va con todos los cuadros. */
const ENTRA_S = 5;
/** Con el festejo ya visto. */
const YA_SE_VIO_S = 60;

/** Lo que hay que esperar entre un cuadro y otro, en milisegundos: unos treinta por segundo tras la entrada, y quince más tarde. */
export const cadaCuanto = (t: number): number => (t <= ENTRA_S ? 0 : t <= YA_SE_VIO_S ? 30 : 62);
