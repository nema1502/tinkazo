const MARCA = "tinkazo.nocontar";

/** Conserva tal cual los demás parámetros y lo que va después del #. */
export function sinMarca(enlace: string): string {
  const q = enlace.indexOf("?");
  const h = enlace.indexOf("#");
  if (q < 0 || (h >= 0 && h < q)) return enlace;
  const partes = enlace.slice(q + 1, h < 0 ? undefined : h).split("&");
  // Con un par delante, URLSearchParams no descarta un `?` que forma parte de la clave.
  const resto = partes.filter((p) => !new URLSearchParams(`_=&${p}`).has("nocontar"));
  if (resto.length === partes.length) return enlace;
  return enlace.slice(0, q) + (resto.length ? `?${resto.join("&")}` : "") + (h < 0 ? "" : enlace.slice(h));
}

function avisar(excluir: boolean, guardado: boolean): void {
  const en = document.documentElement.lang === "en";
  const aviso = document.createElement("div");
  aviso.setAttribute("role", "status");
  aviso.style.cssText = `
    position: fixed; z-index: 9999; bottom: calc(16px + env(safe-area-inset-bottom)); inset-inline: 12px;
    margin: auto; width: fit-content; max-width: calc(100% - 24px); box-sizing: border-box;
    padding: 12px 16px; border-radius: 12px; background: var(--ink, #171126); color: var(--paper, #fff6e9);
    font-size: 16px; font-weight: 700; text-align: center; pointer-events: none;`;
  document.body.append(aviso);
  if (!guardado) aviso.textContent = en ? "Couldn’t save the change in this browser." : "No se pudo guardar el cambio en este navegador.";
  else if (excluir) aviso.textContent = en ? "We won’t count visits from this browser." : "No contamos las visitas de este navegador.";
  else aviso.textContent = en ? "We removed the mark from this browser." : "Quitamos la marca de este navegador.";
  setTimeout(() => aviso.remove(), 6000);
}

/** Al abrir, antes del primer conteo y de armar enlaces con la dirección actual. */
function aplicarMarca(): boolean {
  if (typeof location === "undefined") return false;
  const valor = new URLSearchParams(location.search).get("nocontar");
  if (valor === null) return false;
  try {
    history.replaceState(history.state, "", sinMarca(location.href));
  } catch { /* Si el navegador no deja cambiar la dirección, igual respetamos el pedido. */ }
  if (valor !== "1" && valor !== "0") return false;
  const excluir = valor === "1";
  let guardado = false;
  try {
    if (excluir) localStorage.setItem(MARCA, "1");
    else localStorage.removeItem(MARCA);
    guardado = localStorage.getItem(MARCA) === (excluir ? "1" : null);
  } catch { /* Sin almacenamiento, la exclusión vale solo para esta página. */ }
  // La portada elige el idioma al arrancar, después de cargar este módulo.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => avisar(excluir, guardado), { once: true });
  else if (document.readyState === "interactive") setTimeout(() => avisar(excluir, guardado), 0);
  else avisar(excluir, guardado);
  return !guardado;
}

const soloEstaPagina = aplicarMarca();

/** Otra pestaña puede poner o quitar la marca mientras esta sigue abierta. */
export function noContar(): boolean {
  try {
    return soloEstaPagina || localStorage.getItem(MARCA) === "1";
  } catch {
    return soloEstaPagina;
  }
}

type Nav = Pick<Navigator, "doNotTrack"> & { globalPrivacyControl?: boolean; webdriver?: boolean };

/** El sitio de verdad, con una persona que no pidió que no la sigan. Es la regla de los avisos de error, que salen también con la marca. */
export function esVisitaDeVerdad(where: Pick<Location, "hostname">, nav: Nav): boolean {
  return where.hostname === "tinkazo.app" && nav.globalPrivacyControl !== true && nav.doNotTrack !== "1" && nav.webdriver !== true;
}

export function puedeContar(where: Pick<Location, "hostname">, nav: Nav, enMarco = false): boolean {
  return !enMarco && esVisitaDeVerdad(where, nav) && !noContar();
}
