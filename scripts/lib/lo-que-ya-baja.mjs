/**
 * Lo que una página ya bajó no se vuelve a nombrar.
 *
 * Por cada `import()`, el armado escribe en el código la lista de todos los trozos que bajan con él, para pedirlos juntos. En la
 * entrada de una página la mitad de esos nombres son de trozos que ella importa de una: el HTML los pidió al abrir y, sin ellos, ni
 * siquiera estaría corriendo. Pedirlos otra vez no hace nada, y cada nombre lleva una huella de ocho letras que no se comprime.
 *
 * Lo usa `vite.config.ts` con la página del celular, que está al borde de su tope de peso (`peso-participar.mjs`).
 */

/** Todo lo que un trozo importa sin `import()`, y lo que importa cada uno. `imports` es `{ trozo: [los que importa de entrada] }`. */
export function loQueTrae(imports, entrada) {
  const trae = new Set(), pendientes = [...(imports[entrada] ?? [])];
  for (const trozo of pendientes) {
    if (trozo === entrada || trae.has(trozo)) continue;
    trae.add(trozo);
    pendientes.push(...(imports[trozo] ?? []));
  }
  return trae;
}

/**
 * Lo que pide el armado para elegir qué baja con cada `import()` (`build.modulePreload.resolveDependencies`). `bajado` dice, por el
 * nombre de cada entrada que se recorta, qué tiene ya. Los demás trozos, y lo que precarga el HTML, quedan como estaban.
 */
export const sinLoQueYaBajo = (bajado) => (_archivo, trozos, { hostId, hostType }) => {
  const ya = hostType === "js" ? bajado.get(hostId) : undefined;
  return ya ? trozos.filter((t) => !ya.has(t)) : trozos;
};
