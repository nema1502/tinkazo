/**
 * El tiempo de quien mira. Con la pestaña tapada o el teléfono dormido la página no corre: lo que se esperaba no llega y nadie lo está
 * mirando. Un plazo que igual se gasta vence sin que haya fallado nada, y el show de esa persona no arrancaba.
 */

/** Se cumple con la página a la vista. */
export const aLaVista = (): Promise<void> => new Promise((ya) => {
  if (!document.hidden) return ya();
  const oir = (): void => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", oir);
    ya();
  };
  document.addEventListener("visibilitychange", oir);
});

export interface Plazo {
  /** Los milisegundos que quedan. */
  queda(): number;
  /** `p`, pero si el plazo se gasta antes, `siVence`. Lo que ya llegó vale siempre, aunque no quede nada. */
  dentro<T>(p: Promise<T>, siVence: T): Promise<T>;
}

/** Se cumple cuando el plazo se gastó entero, con la página a la vista. */
export const alGastarse = (p: Plazo): Promise<void> => p.dentro(new Promise<void>(() => undefined), undefined);

/** Un plazo de `ms` que corre solo con la página a la vista. */
export function plazoALaVista(ms: number): Plazo {
  let gastado = 0, desde = document.hidden ? null : performance.now();
  const corrio = (): number => gastado + (desde === null ? 0 : performance.now() - desde), queda = (): number => Math.max(0, ms - corrio());
  document.addEventListener("visibilitychange", () => {
    gastado = corrio();
    desde = document.hidden ? null : performance.now();
  });
  return {
    queda,
    dentro: (p, siVence) => new Promise((listo, mal) => {
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const soltar = (): void => {
        clearTimeout(reloj);
        document.removeEventListener("visibilitychange", mirar);
      };
      const mirar = (): void => {
        clearTimeout(reloj);
        if (!document.hidden) reloj = setTimeout(() => (soltar(), listo(siVence)), queda());
      };
      document.addEventListener("visibilitychange", mirar);
      mirar();
      p.then((v) => (soltar(), listo(v)), (e: unknown) => (soltar(), mal(e)));
    }),
  };
}
