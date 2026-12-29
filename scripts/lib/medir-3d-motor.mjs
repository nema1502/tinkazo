/**
 * Qué motor dibujó una corrida de `scripts/medir-3d.mjs`, sin navegador.
 *
 * Un número de cuadros por segundo vale solo si es del motor que se quiso medir: el 6 de noviembre de 2026 la línea de base de
 * la carrera tuvo cuatro filas de "3D" que habían dibujado el 2D, que anda al doble, y las dio por aprobadas.
 *
 * Regla: una fila vale solo si el motor que se pidió es el que dibujó, al abrir el estadio y al terminar de medir. Si no,
 * no es una medida del motor pedido: se descarta, se explica por qué y se repite en un Chrome nuevo.
 */

/** Los valores de `?motor=` que son el 2D. Todo lo demás (vacío, `3d`) pide el 3D por defecto o a la fuerza. */
const MOTORES_2D = ["pixi", "clasico", "2d"];

/** ¿Lo que se pidió es el 3D? Sin `--motor` se mide el 3D por defecto (la compuerta del 3D por defecto). */
export const pide3D = (motor) => !MOTORES_2D.includes(String(motor ?? ""));

/**
 * ¿La fila es una medida del motor pedido?
 *
 * @param motor      el `--motor` de la corrida (`""`, `3d`, `pixi`...)
 * @param inicio3D   si había lienzo 3D apenas abrió el estadio
 * @param fin3D      si lo había al terminar de medir
 * @returns `{ ok, motivo }`; `motivo` queda vacío si `ok`
 */
export function motorDeLaFila({ motor, inicio3D, fin3D }) {
  if (inicio3D !== fin3D) return { ok: false, motivo: `el 3D ${inicio3D ? "estaba al abrir y ya no estaba al terminar" : "no estaba al abrir y apareció después"}: la medida mezcla dos motores` };
  if (pide3D(motor) && !fin3D) return { ok: false, motivo: "se pidió el 3D y la página dibujó en 2D" };
  if (!pide3D(motor) && fin3D) return { ok: false, motivo: "se pidió el 2D y la página dibujó en 3D" };
  return { ok: true, motivo: "" };
}

/**
 * Por qué pudo no verse el 3D, con lo que anotó la página: la conexión que estimó el navegador,
 * los avisos `[3d]` de la consola y los lienzos que había. Es una pista para quien lee, no una causa probada.
 */
export function diagnosticoDeArranque({ conexiones = [], avisos = [], lienzos = [], webgl = null } = {}) {
  const pistas = [];
  const lenta = conexiones.filter((c) => !/^4g/.test(String(c)));
  if (lenta.length) pistas.push(`el navegador estimó la conexión en ${[...new Set(lenta.map((c) => String(c).split("/")[0]))].join(", ")}: el 3D pudo no llegar a bajar`);
  if (webgl === false) pistas.push("sin WebGL");
  for (const a of avisos.slice(0, 2)) pistas.push(`consola: ${String(a).slice(0, 160)}`);
  if (!pistas.length) pistas.push(`sin avisos en la consola; lienzos: ${lienzos.join(", ") || "ninguno"}`);
  return pistas.join("; ");
}

/** El máximo revela pausas que se pierden en el promedio y el percentil. */
export function medirCuadros(dt) {
  const orden = [...dt].sort((a, b) => a - b);
  const prom = dt.reduce((a, b) => a + b, 0) / dt.length;
  const p95 = orden[Math.floor(orden.length * 0.95)] ?? 0;
  const fps = 1000 / prom;
  const maxMs = orden.length ? Math.round(orden.at(-1)) : null;
  return { fps: Number(fps.toFixed(1)), p95Ms: Number(p95.toFixed(0)), maxMs, pasa: fps >= 30 && p95 <= 70 };
}

/**
 * La fila final de un caso a partir de la mejor corrida válida; si ninguna lo fue, una fila con el error y `pasa: false`.
 *
 * @param intentos  las corridas, cada una `{ fila, valida, motivo }`; `fila` es lo medido (con `fps`, `pasa`...)
 */
export function filaDelCaso(intentos) {
  const validas = intentos.filter((i) => i.valida);
  if (validas.length) {
    const mejor = validas.reduce((a, b) => ((b.fila.fps ?? 0) > (a.fila.fps ?? 0) ? b : a));
    return { ...mejor.fila, intentos: intentos.length, descartadas: intentos.length - validas.length };
  }
  const ultima = intentos[intentos.length - 1];
  // Los cuadros por segundo de otro motor no son una medida de este: no se dejan en la fila.
  const { fps, p95Ms, maxMs, ...resto } = ultima.fila;
  void fps;
  void p95Ms;
  void maxMs;
  return { ...resto, pasa: false, error: `no se pudo medir el motor pedido en ${intentos.length} intento(s): ${ultima.motivo}`, intentos: intentos.length, descartadas: intentos.length };
}
