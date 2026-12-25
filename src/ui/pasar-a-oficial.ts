import { onLangChange, t } from "../i18n";

/**
 * Pasar a Oficial desde el resultado de un sorteo de Prueba (`showAgain`, en draw.ts).
 *
 * Cambiar de modo recarga la página: se pierde lo que la sala está mirando. Por eso el toque no recarga de una. Abre, en
 * la misma fila, una línea que dice qué se deja y dos botones, Pasar a Oficial y Quedarme. No es una ventana: no tapa el
 * resultado ni atrapa el foco. El foco va a Quedarme (lo seguro) y vuelve al botón de origen al quedarse o con Escape. Si
 * la guarda del cambio de modo lo frena, la misma línea dice por qué y no deja el botón mudo.
 *
 * Antes de sellar (freeze.ts) no hace falta confirmar: la lista queda guardada como borrador al recargar.
 */

type Estado = "cerrada" | "pregunta" | "bloqueado" | "fallo";

let estado: Estado = "cerrada";
let ofrecido = false;
/** Ya se pidió el cambio de modo y la página nueva todavía no cargó: un segundo toque no llama a `pasarAModo` otra vez. */
let saltando = false;

const ID_CONFIRMA = "pasar-oficial-confirma";

const boton = (): HTMLButtonElement | null => document.getElementById("btn-pasar-oficial") as HTMLButtonElement | null;

/** La línea de confirmación y sus dos botones, armados una vez, pegados al botón de origen. */
function confirma(): HTMLElement | null {
  const existente = document.getElementById(ID_CONFIRMA);
  if (existente) return existente;
  const origen = boton();
  if (!origen?.parentElement) return null;
  const grupo = document.createElement("div");
  grupo.id = ID_CONFIRMA;
  grupo.className = "pasar-confirma";
  grupo.setAttribute("role", "group");
  grupo.setAttribute("aria-labelledby", `${ID_CONFIRMA}-t`);
  grupo.hidden = true;
  const texto = document.createElement("p");
  texto.id = `${ID_CONFIRMA}-t`;
  texto.className = "note";
  texto.setAttribute("aria-live", "polite");
  const ir = document.createElement("button");
  ir.type = "button";
  ir.className = "ghost";
  ir.id = `${ID_CONFIRMA}-ir`;
  const quedar = document.createElement("button");
  quedar.type = "button";
  quedar.className = "ghost";
  quedar.id = `${ID_CONFIRMA}-quedar`;
  grupo.append(texto, ir, quedar);
  origen.after(grupo);
  ir.addEventListener("click", () => void pasar());
  quedar.addEventListener("click", () => cerrar(true));
  grupo.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      ev.stopPropagation();
      cerrar(true);
    }
  });
  return grupo;
}

/** Repinta el botón y la línea según el estado y el idioma. */
function pintar(): void {
  const origen = boton();
  if (!origen) return;
  const grupo = document.getElementById(ID_CONFIRMA);
  const abierta = ofrecido && estado !== "cerrada";
  origen.style.display = ofrecido && !abierta ? "" : "none";
  // En Más, corto: el resultado con Más abierto no pasa de 25 palabras (docs/ux.md). En inglés, Live
  // solo se confundía con lo que se ve en vivo. Lo dice entero la ayuda y la línea que abre, y el lector de pantalla oye la
  // frase entera, como en el botón hermano de la ficha.
  if (ofrecido) {
    origen.textContent = t("switchToLiveCorto");
    origen.title = t("switchToLive");
    origen.setAttribute("aria-label", t("switchToLive"));
  }
  if (!grupo) return;
  grupo.hidden = !abierta;
  const texto = grupo.querySelector("p") as HTMLElement;
  texto.textContent = t(estado === "bloqueado" ? "modeSwitchBlocked" : estado === "fallo" ? "modeSwitchFail" : "switchToLiveConfirma");
  const ir = document.getElementById(`${ID_CONFIRMA}-ir`) as HTMLButtonElement;
  ir.textContent = t("switchToLive");
  ir.style.display = estado === "pregunta" ? "" : "none";
  ir.disabled = saltando;
  origen.disabled = saltando;
  (document.getElementById(`${ID_CONFIRMA}-quedar`) as HTMLElement).textContent = t(estado === "pregunta" ? "switchToLiveQuedar" : "switchToLiveEntendido");
}

/** Cierra la línea. Con `devolverElFoco`, el foco vuelve al botón de origen, que es de donde se abrió. */
function cerrar(devolverElFoco: boolean): void {
  const teniaFoco = !!document.getElementById(ID_CONFIRMA)?.contains(document.activeElement);
  estado = "cerrada";
  pintar();
  if (devolverElFoco && teniaFoco) boton()?.focus();
}

async function pasar(): Promise<void> {
  // Un toque doble llega antes de que baje `modo-ui`: la bandera se pone acá, antes del primer await.
  if (saltando) return;
  saltando = true;
  pintar();
  try {
    const m = await import("./modo-ui");
    // Pedido el cambio, la página se recarga: los botones quedan apagados hasta que cargue la nueva.
    if (m.pasarAModo("mainnet")) return;
    estado = m.puedeCambiarDeModo() ? "fallo" : "bloqueado";
  } catch {
    // El trozo de la hoja del modo no bajó (red lenta o caída): se dice, no se queda mudo.
    estado = "fallo";
  }
  saltando = false;
  pintar();
  (document.getElementById(`${ID_CONFIRMA}-quedar`) as HTMLElement | null)?.focus();
}

/** Lo llama `showAgain` cada vez que pinta el resultado: si se ofrece, y con el idioma vigente. */
export function ofrecerPasarAOficial(ofrecer: boolean): void {
  const origen = boton();
  if (!origen) return;
  ofrecido = ofrecer;
  if (!origen.dataset.pasarListo) {
    origen.dataset.pasarListo = "1";
    origen.addEventListener("click", () => {
      if (saltando || !confirma()) return;
      estado = "pregunta";
      pintar();
      (document.getElementById(`${ID_CONFIRMA}-quedar`) as HTMLElement | null)?.focus();
    });
  }
  if (!ofrecer) estado = "cerrada";
  else confirma();
  pintar();
}

/** Un resultado nuevo o una lista nueva: la pregunta del anterior no pasa al siguiente. */
export function olvidarPasarAOficial(): void {
  estado = "cerrada";
  pintar();
}

onLangChange(pintar);
