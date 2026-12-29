/**
 * Ayudante de `esperas-de-las-pruebas.ts`: el mismo `setTimeout` o `setInterval`, pero lo que arma no hace nada una vez que
 * `terminado.ya` es verdad. Lo demás (el número que devuelve, sus propiedades) es del reloj de siempre.
 */
export const hastaQueTermine = <F extends typeof setTimeout | typeof setInterval>(reloj: F, terminado: { readonly ya: boolean }): F =>
  new Proxy(reloj, {
    apply: (armar, este, [hacer, ...resto]: [(...datos: unknown[]) => unknown, ...unknown[]]) =>
      Reflect.apply(armar, este, [
        function (this: unknown, ...datos: unknown[]) {
          if (!terminado.ya) Reflect.apply(hacer, this, datos);
        },
        ...resto,
      ]),
  });
