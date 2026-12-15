/**
 * Lo que la carrera le dice al auditor del cierre (`scripts/audit-ganador-altura.mjs --comprobar`, con `?auditar=camara`), puro: desde
 * cuándo se mide el cierre y dónde está, en la pantalla, el cuerpo de la llama que gana. Solo lee: no mueve la cámara ni elige a nadie.
 */

type Caja = { x: number; y: number; w: number; h: number };

/**
 * La caja en la pantalla de una llama que dibuja la cámara 3D (`pantallaDe`): de la cabeza al pie, con un ancho parecido a su alto. La
 * única fórmula para los tres que la miden: el auditor de emoción (`ganadorEn`), el del encuadre y el del cierre.
 */
export function cajaDe3D(p: { x: number; y: number; alto: number }): Caja {
  return { x: p.x - p.alto * 0.55, y: p.y, w: p.alto * 1.1, h: p.alto };
}

/** Activo desde la corona, con el reloj del juego contado desde ahí, como el sapo y la ruleta. */
export function carreraEstadoGanador(t: number, tCrown: number): { activa: boolean; tiempo: number; fase: string } {
  return { activa: t >= tCrown, tiempo: t - tCrown, fase: "carrera-final" };
}

/**
 * El cuerpo de la ganadora en la pantalla. En 2D, lo dibujado de su llama (con el salto del festejo y la cámara aplicados). Con el 3D
 * (`pantalla3D` no indefinido), la llama que dibuja su cámara (`cajaDe3D`); si no está en el cuadro (`null`) no hay medida: la del 2D
 * está apagada. Una caja vacía tampoco es medida.
 */
export function carreraCuerpoGanador(o: {
  dibujo2D: { visible: boolean; bounds: { x: number; y: number; width: number; height: number } } | null;
  pantalla3D: { x: number; y: number; alto: number } | null | undefined;
}): Caja | null {
  if (o.pantalla3D !== undefined) {
    const p = o.pantalla3D;
    return p && p.alto > 0 ? cajaDe3D(p) : null;
  }
  if (!o.dibujo2D?.visible) return null;
  const b = o.dibujo2D.bounds;
  return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
}
