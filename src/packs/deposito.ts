/**
 * La pantalla de mandar un depósito (#486): la red, la dirección con su QR, el aviso, y lo que se copia. Pinta lo que le dan: qué se sabe y cuándo se
 * muestra lo decide `ventana.ts`, y que la dirección sea la de esa persona lo comprueba antes `huella.ts`.
 *
 * La dirección va entera y en grupos de cuatro, con las puntas más oscuras: lo que se compara al pegarla. El QR lleva solo la dirección, sin monto:
 * muchas apps no entienden nada más.
 */
import "./deposito.css";
import type { RedDeDeposito } from "../cuenta-para-pagar/redes";
import { copiarTexto } from "../ui/copiar-texto";
import { pintarQr } from "../ui/qr";
import { seAgranda } from "../ui/qr-tocar";
import type { LugarDelDeposito } from "./contrato";
import { cuantoMandar, enGrupos, llegoAlgo, nombreDeRed, puntas } from "./lugar";
import { type ClaveDePacks, type Idioma, dolaresDichos } from "./textos";

type Tx = (clave: ClaveDePacks, vars?: Record<string, string>) => string;

const nodo = <K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", texto = ""): HTMLElementTagNameMap[K] => {
  const x = document.createElement(etiqueta);
  if (clase) x.className = clase;
  x.textContent = texto;
  return x;
};

function direccion(cuenta: string, tx: Tx): HTMLElement {
  const p = nodo("p", "dep-direccion");
  p.append(nodo("span", "dep-dicha", tx("depDicha", puntas(cuenta))));
  // Sin espacios entre los grupos: lo que se elige apretando se copia de corrido.
  const todo = nodo("span", "dep-entera");
  todo.setAttribute("aria-hidden", "true");
  for (const g of enGrupos(cuenta)) {
    const grupo = nodo("span", "dep-grupo");
    grupo.append(...g.map((x) => nodo(x.firme ? "b" : "span", "", x.texto)));
    todo.append(grupo, document.createElement("wbr"));
  }
  p.append(todo);
  return p;
}

/** Las redes, con la que ya autorizó marcada. Con algo ya adentro no se ofrece cambiar: lo que falta va a la misma. */
function redes(d: LugarDelDeposito, tx: Tx, alTocar: (red: RedDeDeposito, b: HTMLButtonElement) => void): HTMLElement {
  const grupo = nodo("div", "dep-redes");
  grupo.setAttribute("role", "radiogroup");
  grupo.setAttribute("aria-label", tx("depRedes"));
  const botones = d.redes.map((red) => {
    const b = nodo("button", "", nombreDeRed(red));
    b.type = "button";
    b.dataset.red = red;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(red === d.red));
    b.tabIndex = red === d.red ? 0 : -1;
    b.addEventListener("click", () => red !== d.red && alTocar(red, b));
    return b;
  });
  // Con las flechas se pasa de una a otra sin elegirla: elegir pide su confirmación.
  grupo.addEventListener("keydown", (e) => {
    const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const aca = botones.indexOf(document.activeElement as HTMLButtonElement);
    if (!paso || aca < 0) return;
    e.preventDefault();
    botones[(aca + paso + botones.length) % botones.length]?.focus();
  });
  grupo.append(...botones);
  return grupo;
}

/** El cuerpo de la pantalla. `conQr`: el QR a la vista. */
export function pintarElDeposito(d: LugarDelDeposito, o: { tx: Tx; idioma: Idioma; conQr: boolean; alTocarRed: (red: RedDeDeposito, b: HTMLButtonElement) => void }): HTMLElement {
  const { tx } = o;
  const caja = nodo("div", "dep");
  const falta = llegoAlgo(d);
  if (!falta && d.redes.length > 1) caja.append(redes(d, tx, o.alTocarRed), nodo("p", "dep-elegi", tx("depElegi")));
  const aCual = { red: nombreDeRed(falta ? d.enRed : d.red), usd: dolaresDichos(cuantoMandar(d), o.idioma) };
  const junto = nodo("div", "dep-junto");
  if (o.conQr) {
    const cuadro = nodo("div", "dep-qr");
    const img = nodo("img");
    img.alt = tx("depQr");
    cuadro.append(img);
    junto.append(cuadro);
    void pintarQr(img, d.cuenta, 232);
    // Agrandado tapa todo lo demás: lleva con él la red y el monto, que es lo que hay que elegir en la otra app. Sin Mandar: la dirección sola es como se
    // pierde un pago.
    img.dataset.qrDice = tx("depQrGrande", aCual);
    seAgranda(img, "pagar", d.cuenta);
  }
  junto.append(direccion(d.cuenta, tx));
  caja.append(junto, nodo("p", "dep-aviso", tx("depAviso", aCual)));
  return caja;
}

/** Copia la dirección o el monto, y devuelve lo que se dice al lado del botón. El monto va con punto: es como lo piden las apps. */
export async function copiarDelDeposito(que: "direccion" | "monto", d: LugarDelDeposito, tx: Tx, donde: HTMLElement): Promise<string> {
  const monto = cuantoMandar(d);
  if (que === "monto") return tx((await copiarTexto(monto, donde)) ? "copiado" : "noSeCopioMonto", { monto });
  return (await copiarTexto(d.cuenta, donde)) ? tx("copiada", puntas(d.cuenta)) : tx("noSeCopio");
}
