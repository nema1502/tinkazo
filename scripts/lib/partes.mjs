/**
 * Un trabajo largo, repartido en varias máquinas que corren a la vez: nada queda afuera y nada se hace dos veces. Lo usan
 * `check-paginas.mjs`, `probar-celular.mjs` y la batería de Vitest (`pruebas-parejas.mjs`).
 */

/** `2/3` es la segunda parte de tres. Sin parte pedida, todo junto. Una mal escrita no puede quedar en silencio: no miraría nada y daría verde. */
export function leerParte(texto) {
  if (!texto) return { parte: 1, de: 1 };
  const [, parte, de] = /^(\d+)\/(\d+)$/.exec(texto)?.map(Number) ?? [];
  if (!(parte >= 1 && parte <= de)) throw new Error(`La parte ${texto} no existe: se escribe 2/3, la segunda de tres.`);
  return { parte, de };
}

/** Lo que le toca a una parte, salteado (la 1, la 4, la 7): lo que tarda parecido suele estar seguido en la lista. */
export function laParte(lista, texto) {
  const { parte, de } = leerParte(texto);
  return lista.filter((_, i) => i % de === parte - 1);
}

/**
 * En partes que tardan parecido. De lo más pesado a lo más liviano, cada cosa va a la parte que menos lleva, y con el mismo peso manda el
 * nombre: en cualquier máquina sale el mismo reparto.
 */
export function repartir(nombres, pesoDe, de) {
  const partes = Array.from({ length: de }, () => ({ lleva: 0, nombres: [] }));
  const orden = [...nombres].sort((a, b) => pesoDe(b) - pesoDe(a) || (a < b ? -1 : a > b ? 1 : 0));
  for (const nombre of orden) {
    const parte = partes.reduce((menos, p) => (p.lleva < menos.lleva ? p : menos));
    parte.lleva += pesoDe(nombre);
    parte.nombres.push(nombre);
  }
  return partes.map((p) => p.nombres);
}
