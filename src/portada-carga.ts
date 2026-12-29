import { initialLang } from "./idioma";
import { recargarPagina } from "./se-va";
import { enPractica } from "./ensayo-modo";
import { hayNocheGuardada } from "./juntos/carga";
import { MARCA_INGRESAR } from "./ui/cuenta-estado";

/** La portada nueva puede pedir un juego. Sin su bandera no se incluye el selector. */
export const alAbrir: { juego?: (armada: Promise<unknown>) => void; escuchando?: () => void; temblor?: () => void } = {};

/** Solo se difiere en la portada. Las direcciones especiales (incluso las de una bandera nueva) conservan el arranque completo. */
export function necesitaHerramienta(): boolean {
  if (location.hash && !/^#(portada|juegos|confiar|para-quien|preguntas)$/.test(location.hash)) return true;
  for (const k of new URLSearchParams(location.search).keys()) {
    if (!/^(lang|theme|o|nocontar|utm_.*|gclid|fbclid)$/.test(k)) return true;
  }
  if (enPractica() || hayNocheGuardada()) return true;
  try {
    return [MARCA_INGRESAR, "tinkazo.abrir", "tinkazo.stand-salir", "tinkazo.stand-lista"].some((k) => sessionStorage.getItem(k) !== null);
  } catch {
    return false;
  }
}

/** Un solo arranque, aunque se toque más de una vez. Los enlaces normales siguen a cargo del navegador. */
export function esperarHerramienta(abrir: () => Promise<unknown>, guardada: () => boolean, prepararIngreso: () => void): () => void {
  const directa = necesitaHerramienta() || guardada();
  let carga: Promise<unknown> | undefined;
  let pendiente: HTMLElement | null = null;
  let preparado = false;
  const preparar = (): void => {
    if (!preparado) prepararIngreso();
    preparado = true;
  };
  const adelantar = (e: PointerEvent): void => {
    if (e.target instanceof Element && e.target.closest("[data-cta-entrar], #wallet-box .cuenta-chip")) preparar();
  };
  const soltar = (): void => {
    document.removeEventListener("pointerdown", adelantar);
    document.removeEventListener("click", tocar, true);
    removeEventListener("hashchange", navegar);
    removeEventListener("popstate", navegar);
    removeEventListener("storage", sesion);
    delete alAbrir.escuchando;
  };
  const cargar = (): void => {
    carga ??= abrir().then(() => {
      soltar();
      pendiente?.removeAttribute("aria-busy");
      if (!pendiente || document.body.dataset.vista !== "portada") return;
      // La cuenta se vuelve a pintar con la sesión real: el botón original ya no existe.
      if (pendiente.matches(".netbadge")) document.querySelector<HTMLElement>("#wallet-box .netbadge")?.click();
      else if (pendiente.matches(".cuenta-chip")) document.querySelector<HTMLElement>("#wallet-box .cuenta-chip.fuera")?.click();
      else pendiente.click();
    }, () => {
      olvidar();
      // El vigía ya entregó la página. Si falla el módulo diferido, el navegador necesita una recarga.
      const aviso = document.createElement("div");
      aviso.className = "wallet-notice bad";
      aviso.setAttribute("role", "alert");
      const ingles = initialLang() === "en";
      const recargar = document.createElement("button");
      recargar.type = "button";
      recargar.textContent = ingles ? "Reload" : "Recargar";
      recargar.addEventListener("click", recargarPagina);
      aviso.append(ingles ? "The page did not finish loading." : "La página no terminó de cargar.", recargar);
      document.body.append(aviso);
    });
  };
  const olvidar = (): void => {
    pendiente?.removeAttribute("aria-busy");
    pendiente = null;
    document.querySelector("[data-tocado]")?.removeAttribute("data-tocado");
    document.getElementById("toque-aviso")?.replaceChildren();
  };
  const navegar = (): void => {
    olvidar();
    if (necesitaHerramienta()) cargar();
  };
  const sesion = (): void => { if (guardada()) cargar(); };
  const tocar = (e: MouseEvent): void => {
    if (!(e.target instanceof Element)) return;
    olvidar();
    const boton = e.target.closest<HTMLElement>("[data-cta-entrar], [data-entrar-ensayo], [data-entrar-stand], #wallet-box button");
    if (!boton) return;
    e.preventDefault();
    if (boton.matches("[data-cta-entrar], .cuenta-chip")) preparar();
    // El mismo mecanismo que usa el vigía. Solo ui/toque-temprano.ts cumple ese toque.
    if (boton.matches("[data-cta-entrar], [data-entrar-ensayo]")) {
      boton.dataset.tocado = "";
      const aviso = document.getElementById("toque-aviso");
      if (aviso) {
        aviso.lang = document.documentElement.lang === "en" ? "en" : "es";
        aviso.textContent = aviso.lang === "en" ? "Loading..." : "Cargando...";
      }
    } else {
      pendiente = boton;
      boton.setAttribute("aria-busy", "true");
    }
    cargar();
  };
  alAbrir.escuchando = soltar;
  document.addEventListener("pointerdown", adelantar, { passive: true });
  document.addEventListener("click", tocar, true);
  addEventListener("hashchange", navegar);
  addEventListener("popstate", navegar);
  addEventListener("storage", sesion);
  // Sin esperar ningún import: al recibir load, el vigía comprueba que la entrada eligió una vista.
  document.body.dataset.vista = directa ? "cargando" : "portada";
  // El aviso de ?nocontar se pinta antes de que llegue el diccionario.
  const idioma = initialLang();
  document.documentElement.lang = idioma;
  if (directa) document.body.dataset.esperaDirecta = idioma === "en" ? "Loading..." : "Cargando...";
  // El vigía ya registró un toque: lo cumple ui/toque-temprano.ts con sus comprobaciones habituales.
  if (document.querySelector("[data-tocado][data-cta-entrar]")) preparar();
  if (document.querySelector("[data-tocado]") || directa) cargar();
  return cargar;
}
