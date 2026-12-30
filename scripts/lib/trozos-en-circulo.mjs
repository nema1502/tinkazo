/**
 * Los trozos del armado que se importan en círculo. El que arranca primero ve sin definir lo que trae del otro, y nadie avisa: el 30 de
 * diciembre de 2026 la tecla de sellar quedó sin oír dos de sus avisos porque su trozo escuchaba un nombre que todavía no existía. El
 * código de origen puede tener círculos sin que pase nada. Entre trozos no, porque el orden lo decide el armado.
 *
 * Recibe `{ trozo: [los que importa de entrada] }` y devuelve cada grupo que se alcanza a sí mismo, con sus nombres en orden.
 */
export function trozosEnCirculo(imports) {
  const orden = new Map(), bajo = new Map(), pila = [], grupos = [];
  const ir = (v) => {
    orden.set(v, orden.size);
    bajo.set(v, orden.get(v));
    pila.push(v);
    for (const w of imports[v] ?? []) {
      if (!(w in imports)) continue;
      if (!orden.has(w)) ir(w);
      if (pila.includes(w)) bajo.set(v, Math.min(bajo.get(v), bajo.get(w)));
    }
    if (bajo.get(v) !== orden.get(v)) return;
    const grupo = pila.splice(pila.indexOf(v));
    if (grupo.length > 1) grupos.push(grupo.sort());
  };
  for (const v of Object.keys(imports)) if (!orden.has(v)) ir(v);
  return grupos;
}
