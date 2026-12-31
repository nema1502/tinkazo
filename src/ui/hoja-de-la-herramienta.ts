import direccion from "../styles.css?url";

/** Lo más que se la espera. Sin ella no hay show: saldría a medio vestir. */
const TOPE_MS = 20_000;

/**
 * La hoja de la herramienta, para una página que no la lleva (Comprobar, el evento): el estadio y la tarjeta del juego se visten con ella.
 *
 * Baja sin aplicarse, y quien la pide la pone recién con la página tapada: si no, a la página de abajo le cambiaría la cara delante de quien
 * la mira. Va primera, como en la herramienta, así las demás le ganan igual que allá. Al terminar se saca y la página queda como estaba. Con
 * el show en chico se quita un rato, y se vuelve a poner sin bajarla de nuevo.
 */
export async function traerLaHojaDeLaHerramienta(): Promise<{ poner(): void; quitar(): void; sacar(): void }> {
  const hoja = document.createElement("link");
  hoja.rel = "stylesheet";
  hoja.media = "not all";
  hoja.href = direccion;
  const llego = new Promise<void>((si, no) => {
    const reloj = setTimeout(() => no(new Error("La hoja de la herramienta tarda")), TOPE_MS);
    hoja.addEventListener("load", () => (clearTimeout(reloj), si()), { once: true });
    hoja.addEventListener("error", () => (clearTimeout(reloj), no(new Error("Falta la hoja de la herramienta"))), { once: true });
  });
  const primera = document.head.querySelector('link[rel="stylesheet"], style');
  if (primera) primera.before(hoja);
  else document.head.append(hoja);
  try {
    await llego;
  } catch (e) {
    hoja.remove();
    throw e;
  }
  return { poner: () => void (hoja.media = "all"), quitar: () => void (hoja.media = "not all"), sacar: () => hoja.remove() };
}
