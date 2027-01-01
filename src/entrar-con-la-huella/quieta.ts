/** Corre `f` una vez, con la página ya cargada y el navegador libre: no compite con lo que se está dibujando. Sin importar nada. */
export function conLaPaginaQuieta(f: () => void): void {
  const luego = (): void => void (typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 3_000 }) : setTimeout(f, 1_500));
  if (document.readyState === "complete") luego();
  else addEventListener("load", luego, { once: true });
}
