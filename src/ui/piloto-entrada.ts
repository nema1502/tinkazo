import type { Lang } from "../idioma";
import { imagenDeLlama, type PoseDeLlama } from "./llama-lanuda";
import "./piloto-entrada.css";

export type EntryScreen = "entry" | "offer" | "confirm" | "saving" | "done" | "account";
export type EntryAction = "google" | "email" | "add" | "close" | "offer";

interface PilotOptions {
  enabled?: boolean;
  lang: Lang;
  onAction: (action: EntryAction) => void;
}

const es = {
  entry: "Entrá a tu cuenta",
  google: "Continuar con Google",
  email: "Entrar con mi correo",
  offer: "Sellá como desbloqueás tu celular",
  add: "Crear mi llave de acceso",
  later: "Ahora no",
  confirm: "Confirmá que sos vos",
  first: "Para crear tu llave de acceso, primero entrá con Google.",
  saving: "Guardando tu llave de acceso…",
  done: "Listo",
  saved: "Ya podés sellar con tu llave de acceso.",
  close: "Cerrar",
  account: "Llave de acceso",
  create: "Crear",
};
const en: Record<keyof typeof es, string> = {
  entry: "Sign in to your account",
  google: "Continue with Google",
  email: "Sign in with my email",
  offer: "Seal the way you unlock your phone",
  add: "Create my passkey",
  later: "Not now",
  confirm: "Confirm it's you",
  first: "To create your passkey, sign in with Google first.",
  saving: "Saving your passkey...",
  done: "Done",
  saved: "You can now seal with your passkey.",
  close: "Close",
  account: "Passkey",
  create: "Create",
};

const poses: Record<Exclude<EntryScreen, "account">, PoseDeLlama> = {
  entry: "saluda", offer: "anima", confirm: "anima", saving: "espera", done: "festeja",
};

/**
 * Vista aislada para una muestra con los estilos de la herramienta. No abre una ventana ni inicia sesión.
 * Quien la monta se ocupa del diálogo, su título y el retorno del foco. Elige cada pantalla con show:
 * offer si acaba de entrar, confirm si pasó un rato, account para la fila de Tu cuenta sin llave.
 * Los botones solo comunican intenciones: close (también Ahora no) solo debe cerrar la muestra.
 * Ni guardar ni confirmar se deducen del toque o de un reloj. No conectar al ingreso real sin autorización.
 */
export function createEntryPilot({ enabled, lang, onAction }: PilotOptions) {
  if (enabled !== true) return null;
  const copy = lang === "es" ? es : en;
  const element = document.createElement("div");
  element.className = "entry-pilot";
  element.lang = lang;
  element.innerHTML = `
    <div class="pilot-trail" aria-hidden="true"><span><img alt=""></span></div>
    <svg aria-hidden="true" focusable="false" viewBox="0 0 32 24" width="40" height="30" fill="currentColor">
      <circle cx="9" cy="6" r="5"/><path d="M0 22v-2a9 7 0 0 1 18 0v2z"/>
      <path fill-rule="evenodd" d="M22 12a6 6 0 1 1 5 0v2l-2 2 2 2-2 2v2l-2 2-1-1zM22 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0"/>
    </svg>
    <div role="status" aria-atomic="true"><h2 tabindex="-1"></h2><p></p></div>
    <div class="pilot-actions"></div>`;
  const llama = element.querySelector("img")!;
  const title = element.querySelector("h2")!;
  const detail = element.querySelector("p")!;
  const actions = element.querySelector(".pilot-actions")!;

  function button(action: EntryAction, label: string, style = "primary") {
    const control = document.createElement("button");
    control.type = "button";
    control.className = style;
    control.textContent = label;
    control.addEventListener("click", () => onAction(action));
    actions.append(control);
    return control;
  }

  function show(screen: EntryScreen) {
    if (element.dataset.screen === screen) return;
    const hadFocus = element.contains(document.activeElement);
    element.dataset.screen = screen;
    if (screen !== "account") llama.src = imagenDeLlama(poses[screen], screen === "done" ? "grande" : "chica");
    title.textContent = copy[screen];
    detail.textContent = screen === "confirm" ? copy.first : screen === "done" ? copy.saved : "";
    actions.replaceChildren();
    switch (screen) {
      case "entry":
        button("google", copy.google);
        button("email", copy.email, "ghost");
        break;
      case "offer":
      case "confirm":
        if (screen === "offer") button("add", copy.add);
        else button("google", copy.google);
        button("close", copy.later, "ghost");
        break;
      case "account":
        button("offer", copy.create, "ghost").setAttribute("aria-label", copy.add);
        break;
      case "done":
        button("close", copy.close);
        break;
    }
    if (hadFocus) title.focus();
  }

  show("entry");
  return { element, show };
}
