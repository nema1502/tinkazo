/** Lo chico que comparten las partes del ensayo del contrato v3. Sin efectos al importarse. */
export const dormir = (ms) => new Promise((listo) => setTimeout(listo, ms));
export const primerRenglon = (e) => String(e?.message ?? e).split("\n")[0].slice(0, 300);

/** Un texto igual para dos valores iguales: los campos ordenados, y los enteros grandes con su cifra. */
export function comoTexto(x) {
  return JSON.stringify(x, (_, v) => {
    if (typeof v === "bigint") return `${v}n`;
    if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
    if (v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)));
    return v;
  });
}

/** Espera a que `leer` devuelva algo. Pasado el tope, lanza y dice qué esperaba y qué fue lo último que falló. */
export async function hastaQue(que, leer, { tope = 60_000, pausa = 300 } = {}) {
  const hasta = Date.now() + tope;
  let ultimo = "";
  for (;;) {
    try {
      const v = await leer();
      if (v !== null && v !== undefined && v !== false) return v;
    } catch (e) {
      if (e?.definitivo) throw e;
      ultimo = primerRenglon(e);
    }
    if (Date.now() > hasta) throw new Error(`se esperó ${Math.round(tope / 1000)} s y no pasó: ${que}${ultimo ? ` (lo último: ${ultimo})` : ""}`);
    await dormir(pausa);
  }
}

/** Corre `hacer` sobre cada cosa, de a `juntas`. Devuelve los resultados en orden. Si una lanza, lanza. */
export async function deA(juntas, cosas, hacer) {
  const salida = new Array(cosas.length);
  let sigue = 0;
  await Promise.all(
    Array.from({ length: Math.min(juntas, cosas.length) }, async () => {
      while (sigue < cosas.length) {
        const i = sigue++;
        salida[i] = await hacer(cosas[i], i);
      }
    }),
  );
  return salida;
}
