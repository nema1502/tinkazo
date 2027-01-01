/** Corre `f` una vez, con la página ya cargada y el navegador libre: no compite con lo que se está dibujando. Sin importar nada. */
export function conLaPaginaQuieta(f: () => void): void {
  const luego = (): void => void (typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 3_000 }) : setTimeout(f, 1_500));
  if (document.readyState === "complete") luego();
  else addEventListener("load", luego, { once: true });
}

/** Lo más que un toque en Entrar espera a que baje la pieza que pide la huella, con una llave anotada acá y sin ninguna. */
export const TOPE_DE_BAJARLA_MS = { conLlave: 2_000, sinLlave: 700 } as const;

/** Lo que baja, si llegó a tiempo. Si no, o si falló, null: quien tocó sigue por el camino de siempre y lo que llega tarde no hace nada. */
export function aTiempo<T>(baja: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((listo) => {
    const reloj = setTimeout(() => listo(null), ms);
    const dar = (x: T | null): void => {
      clearTimeout(reloj);
      listo(x);
    };
    baja.then(dar, () => dar(null));
  });
}
