import { t } from "../i18n";
import { isMuted, silenciarPorAhora } from "../sound";
import { pedirPantallaCompleta, soltarPantallaCompleta } from "./pantalla-completa";
import { APARTE, vaAparte } from "./tapa-la-sala";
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

/** La marca se fue. */
export function dejarComoEstaba(): void {
  if (!boton || vaAparte()) return;
  boton.remove();
  boton = null;
  if (!sinGrande) frenarGrande(false);
  if (conSonido) silenciarPorAhora(false);
}

/** Hay un juego al que volver. Si el número tarda, la tarjeta ya no está. */
export const hayShowAparte = (): boolean =>
  vaAparte() && (document.getElementById("stadium")?.style.display === "block" || document.querySelector(".game-card, .cortina") !== null);
