import { fotoDeEdicion } from "../../games/mundo/imagenes";
import type { Game } from "../../state";

/** Los juegos con su lugar en una foto liviana (`public/juegos/portada/`). Los demás van con la carrera. */
const CON_FOTO: readonly string[] = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas", "chovena", "oruro", "teleferico"];

/** De noche o de día: el tema elegido en la dirección, o el del aparato. */
export function deNoche(): boolean {
  const { theme } = document.documentElement.dataset;
  return theme === "dark" || (theme !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
}

export const fotoDelLugar = (juego: Game | string, noche: boolean): string => fotoDeEdicion(juego) ?? `/juegos/portada/${CON_FOTO.includes(juego) ? juego : "race"}${noche ? "" : "-light"}.webp`;

/** Hasta este ancho la foto de entrada (`vivo.html`), que es la de la carrera en chico, alcanza. */
const CELULAR = 520;

/** Pone la foto del lugar de este juego. Entra de a poco encima de la que está, cuando ya bajó: el fondo nunca queda vacío. */
export function ponerElLugar(fondo: HTMLElement, juego: Game | string): void {
  const src = fotoDelLugar(juego, deNoche());
  if (fondo.dataset.foto === src) return;
  fondo.dataset.foto = src;
  const enChico = innerWidth <= CELULAR && src === fotoDelLugar("race", deNoche());
  // El mismo lugar, siempre de noche, detrás de Te ponemos al día (vivo.css). En un celular, la carrera en chico: de noche ya está acá,
  // y quien llega tarde no la espera.
  document.documentElement.style.setProperty("--vv-lugar", `url("${enChico ? `/juegos/portada/race-360.webp` : fotoDelLugar(juego, true)}")`);
  // Ya está puesta, más liviana: otra igual le sacaría lugar a lo que falta bajar.
  if (enChico && fondo.querySelector("picture")) return;
  const img = new Image();
  img.className = "vv-foto vv-entra";
  img.alt = "";
  img.onload = () => {
    if (fondo.dataset.foto !== src) return;
    const antes = [...fondo.children];
    fondo.append(img);
    setTimeout(() => antes.forEach((x) => x.remove()), 700);
  };
  img.src = src;
}
