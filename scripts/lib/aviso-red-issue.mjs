/**
 * El aviso de la vigilancia de la red en un issue de GitHub, para que le llegue a quien mantiene
 * el repositorio (a quien lo mira o está asignado) y no solo como una corrida en rojo.
 *
 * Hay UN solo issue abierto con un título fijo. Lo abre la primera corrida que falla, y desde ahí:
 * - el cuerpo siempre dice el último estado visto (se reescribe);
 * - se suma un comentario solo cuando el estado cambió respecto del que ya decía el cuerpo, o en el
 *   recordatorio diario. Un rojo que sigue igual no suma un comentario cada media hora.
 * Cerrarlo es cosa de quien mantiene, cuando ya se atendió.
 *
 * Esta parte es pura: decide qué hacer con lo que hay. `scripts/avisar-red.mjs` lo ejecuta con `gh`.
 */

export const TITULO = "Aviso de la red de Stellar";

const MARCA = "Último estado visto: ";
const SIN_LECTURA = "no se pudo mirar la red";

/** El estado en una sola línea y sin saltos, para guardarlo en el cuerpo y compararlo después. */
export function limpiarEstado(resumen) {
  const t = String(resumen ?? "").replace(/\s+/g, " ").trim();
  return t === "" ? SIN_LECTURA : t.slice(0, 500);
}

/** El estado que dice el cuerpo de un issue, o null si el cuerpo no lo tiene. */
export function estadoDelCuerpo(cuerpo) {
  for (const linea of String(cuerpo ?? "").split(/\r?\n/)) {
    if (linea.startsWith(MARCA)) return linea.slice(MARCA.length).trim();
  }
  return null;
}

export function cuerpoDelAviso(estado) {
  return [
    "La vigilancia de la red de Stellar vio algo nuevo. Es el mismo aviso que deja la corrida en rojo en la pestaña de Actions, ahora donde le llega a quien mantiene.",
    "",
    `${MARCA}${estado}`,
    "",
    "Qué significa cada nivel y qué hacer: docs/deployments.md, sección Vigilancia de la red, y docs/operacion.md, sección Si la red de prueba pasa su objetivo.",
    "",
    "Este issue lo mantiene la corrida: reescribe el estado de arriba y suma un comentario cuando cambia. Cuando ya se atendió, cerralo. Si vuelve a haber algo, se abre otro.",
  ].join("\n");
}

/**
 * Qué hacer. `codigo` es la salida del guion de vigilancia (0 sin novedades, 1 alarma, 2 no se pudo
 * mirar). `abierto` es el issue abierto con este título, o null: `{ numero, cuerpo }`.
 * Devuelve `{ accion: "nada" }`, `{ accion: "abrir", cuerpo }` o
 * `{ accion: "actualizar", numero, cuerpo, comentario }` (comentario null si no hace falta uno).
 */
export function decidirAvisoDeRed({ resumen, codigo, diario = false, abierto = null }) {
  if (Number(codigo) === 0) return { accion: "nada" };
  const estado = limpiarEstado(resumen);
  const cuerpo = cuerpoDelAviso(estado);
  if (!abierto) return { accion: "abrir", cuerpo };
  const antes = estadoDelCuerpo(abierto.cuerpo);
  const cambio = antes !== estado;
  const comentario = cambio ? `Cambió el estado: ${estado}` : diario ? `Sigue igual: ${estado}` : null;
  return { accion: "actualizar", numero: abierto.numero, cuerpo, comentario };
}
