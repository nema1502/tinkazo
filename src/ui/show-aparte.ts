import { cerrarElShow } from "../games/en-hora";
import { t } from "../i18n";
import { isMuted, silenciarPorAhora } from "../sound";
import { app, type Drawn } from "../state";
import { pedirPantallaCompleta, soltarPantallaCompleta } from "./pantalla-completa";
import { APARTE, laSalaMira, vaAparte } from "./tapa-la-sala";
import { entornoDeAhora, frenarGrande, grandeRechazada } from "./vista-grande";

/**
 * Cerrar el show a la mitad no lo termina ni dice quién ganó (#955): sigue corriendo aparte, sin verse ni oírse, y la página ofrece Volver
 * al show en el punto donde va. Al terminar vuelve solo, con su festejo: `draw.ts` saca la marca, y acá se deja todo como estaba.
 */
let conSonido = false, enGrande = false, sinGrande = false, boton: HTMLButtonElement | null = null;

export function apartarElShow(): void {
  if (vaAparte()) return;
  conSonido = !isMuted();
  enGrande = document.fullscreenElement !== null;
  if (conSonido) silenciarPorAhora(true);
  // El juego que todavía se arma pide la pantalla completa al salir: mientras tanto la pantalla es de la página.
  sinGrande = grandeRechazada(entornoDeAhora());
  frenarGrande(true);
  soltarPantallaCompleta();
  boton = document.createElement("button");
  boton.type = "button";
  boton.id = "btn-volver-show";
  boton.className = "primary lista";
  boton.dataset.i = "showVolver";
  boton.textContent = t("showVolver");
  boton.addEventListener("click", () => {
    document.body.removeAttribute(APARTE);
    dejarComoEstaba();
    if (enGrande) pedirPantallaCompleta();
  });
  // Desde el segundo premio la página está en el resultado, y la parte de Sortear no se ve: va donde estaba Siguiente premio.
  const enElResultado = (document.getElementById("again-row")?.style.display ?? "none") !== "none";
  document.getElementById(enElResultado ? "btn-again-sin" : "btn-draw")?.after(boton);
  document.body.setAttribute(APARTE, "");
}

/** La marca se fue. Devuelve si el show vuelve ahora. */
export function dejarComoEstaba(): boolean {
  if (!boton || vaAparte()) return false;
  boton.remove();
  boton = null;
  if (!sinGrande) frenarGrande(false);
  if (conSonido) silenciarPorAhora(false);
  return true;
}

/** Hay un juego al que volver. Si el número tarda, la tarjeta ya no está. */
export const hayShowAparte = (): boolean =>
  vaAparte() && (document.getElementById("stadium")?.style.display === "block" || document.querySelector(".game-card, .cortina") !== null);

/** El resultado de la pantalla, si alguien lo vio: el del show que sigue aparte ya está puesto, y la página todavía no lo dice. */
export const loQueSeVio = (): Drawn | null => (vaAparte() && document.getElementById("winner-box")?.style.display !== "block" ? null : app.drawn);

/** Cada cuánto se mira si el juego que se armaba ya se puede cerrar. */
const MIRAR_SI_CERRO_MS = 250;
/**
 * Cierra el show que sigue aparte sin decir quién ganó, cuando su cuenta salió (`mundo/noche.ts`): mientras cierra la página no tiene sorteo,
 * y su final no escribe nada (`draw.ts`). Devuelve si ya no queda ninguno. Si el juego todavía se arma, avisa en un rato para probar de nuevo.
 */
export function cerrarElDeAparte(otraVez: () => void): boolean {
  if (!vaAparte()) return true;
  const { frozen, drawn } = app;
  app.frozen = app.drawn = null;
  try {
    cerrarElShow();
  } finally {
    app.frozen = frozen;
    app.drawn = drawn;
  }
  const queda = laSalaMira();
  if (queda) setTimeout(otraVez, MIRAR_SI_CERRO_MS);
  return !queda;
}
