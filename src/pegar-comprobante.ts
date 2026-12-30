import { getLang, onLangChange } from "./idioma";
import { sabeDescomprimir } from "./sabe-descomprimir";
import { sigueIgual } from "./sigue-igual";
import "./pegar-comprobante.css";
import { irAPagina } from "./se-va";

/**
 * El campo de Comprobar: se pega el enlace del sorteo (o el mensaje entero) y se abre su comprobante. Lo que lee lo pegado
 * (`enlace-pegado.ts`) baja al tocar el campo: la página de lectura no lo carga para quien solo vino a leer. Este archivo también baja
 * aparte, con lo que dice, y por eso trae sus textos.
 */
export const DICE = {
  es: {
    vacio: "Primero pegá el enlace del sorteo.",
    numero: "Con el número solo no alcanza. Pedile el enlace a quien organizó.",
    ajeno: "Eso no es un enlace de Tinkazo. El del sorteo empieza con tinkazo.app.",
    cortado: "El enlace está cortado. Copialo entero o pedí que te lo manden de nuevo.",
    otra: "Ese enlace es de Tinkazo, pero no es el de un sorteo. Pedile el del resultado a quien organizó.",
    red: "No hay conexión. Probá de nuevo en un momento.",
  },
  en: {
    vacio: "Paste the draw's link first.",
    numero: "The number alone isn't enough. Ask whoever ran the draw for the link.",
    ajeno: "That isn't a Tinkazo link. The one for a draw starts with tinkazo.app.",
    cortado: "The link is cut short. Copy all of it, or ask them to send it again.",
    otra: "That link is from Tinkazo, but it isn't a draw's. Ask whoever ran it for the one with the result.",
    red: "There's no connection. Try again in a moment.",
  },
} as const;
type Dicho = keyof (typeof DICE)["es"];

const traer = (): Promise<typeof import("./enlace-pegado") | null> => import("./enlace-pegado").catch(() => null);

/** Un enlace largo cortado al medio tiene buena forma y no se puede leer: se dice acá, donde está el campo para pegarlo de nuevo. */
async function seLeeEntero(ir: string): Promise<boolean> {
  // El enlace sin nombres no trae nada comprimido, y su forma ya se miró al leerlo.
  if (!/^\/(?:verificar|evento)\.html/.test(ir) || ir.includes("#publico/")) return true;
  const proof = await import("./protocol/proof").catch(() => null);
  // Sin ese código, o en un navegador que no sabe descomprimir, lo dice la página del comprobante.
  if (!proof || !sabeDescomprimir()) return true;
  return proof.decodeFragment(ir.slice(ir.indexOf("#"))).then(() => true, () => false);
}

/** Engancha el formulario. `ir` abre la página: va por parámetro para probarlo sin salir. */
export function engancharPegar(form: HTMLFormElement, ir: (a: string) => void = irAPagina): void {
  const campo = form.querySelector("input"), aviso = document.createElement("p");
  if (!campo) return;
  // El aviso se arma acá: al abrir la página no hay nada que decir, y así tampoco pesa.
  aviso.className = aviso.id = "s-pega-aviso";
  aviso.setAttribute("role", "alert");
  aviso.hidden = true;
  campo.after(aviso);
  campo.setAttribute("aria-describedby", aviso.id);
  // El teclado del celular, para una dirección. El campo es de texto: vale pegar el mensaje entero.
  for (const [k, v] of [["inputmode", "url"], ["autocapitalize", "none"], ["spellcheck", "false"], ["enterkeyhint", "go"]] as const) campo.setAttribute(k, v);
  let dicho: Dicho | null = null;
  const pintar = (): void => {
    aviso.textContent = dicho ? DICE[getLang()][dicho] : "";
    aviso.hidden = !dicho;
    if (dicho) campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
  };
  const decir = (que: Dicho | null): void => {
    dicho = que;
    pintar();
    if (que) campo.focus();
  };
  campo.addEventListener("focus", () => void traer(), { once: true });
  campo.addEventListener("input", () => {
    if (dicho) decir(null);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const pegado = campo.value;
    void (async () => {
      const m = await traer();
      if (!m) return decir("red");
      const r = m.adondeLleva(pegado);
      if ("mal" in r) return decir(r.mal);
      if (!(await seLeeEntero(r.ir))) return decir("cortado");
      decir(null);
      ir(sigueIgual(r.ir));
    })();
  });
  onLangChange(pintar);
  // Recién ahora hay quien atienda la tecla.
  const tecla = form.querySelector("button");
  if (tecla) tecla.disabled = false;
}
