/**
 * Lo que puede hacer quien ya verificó su cuenta (#849): elegir cómo se ve su nombre, y borrarlo. Son pantallas de la misma ventana
 * (`ventana.ts`) y bajan aparte, porque a quien todavía no la verificó no le hacen falta.
 */
import "./hecha.css";
import { adorno, boton, cuadro, h, pin } from "./dibujos";
import type { Manera, Respuesta } from "./estado";
import { marcar } from "./marcas";
import type { Pantalla } from "./pantalla";
import { borrar } from "./pedidos";
import { anotar, loUltimo } from "./seguir";
import type { Quien } from "./servicio";
import { tv } from "./textos-ventana";
import { th } from "./textos-hecha";
import type { Vista } from "./ventana";

export type DeLaHecha = Extract<Pantalla, "mostrar" | "borrar" | "borrartodo">;
/** Lo que presta la ventana. */
export interface Ventana {
  q: Quien;
  viva: () => boolean;
  ir: (p: Pantalla) => void;
  cerrar: () => void;
  /** Un pedido por vez. `trabajando`: hay uno en viaje. */
  trabajar: (b: HTMLButtonElement, hacer: () => Promise<void>) => Promise<void>;
  trabajando: () => boolean;
  /** Lo que contestó mal: `titulo`, lo que no se hizo. */
  tratar: (r: Respuesta, otraVez: () => Promise<void>, titulo: "noborro") => void;
  guardar: (como: Manera) => Promise<void>;
}

function comoSeVe({ q, ir, trabajar, guardar }: Ventana): Vista {
  const v = loUltimo(q.persona), l = v?.estado === "lista" ? v : null, nombres: Record<Manera, string> = { completo: l?.nombre ?? "", corto: l?.corto ?? "", nada: tv("nada") };
  // Quien todavía no eligió no lo muestra en ningún lado: así está, y así se dice.
  let como: Manera = l?.mostrar ?? "nada";
  const muestra = h("div", "cf-muestra"), pinta = (): void =>
    muestra.replaceChildren(...(como === "nada" ? [h("p", "cf-vacio", th("nadap"))] : [h("div", "cf-conf", pin(), h("div", "", h("small", "", th("quien")), h("b", "", th("verificada").replace("{n}", () => nombres[como])))), h("p", "cf-loven", th("loven"))]));
  pinta();
  const grupo = h("div", "cf-opciones", ...(["completo", "corto", "nada"] as const).map((m) => {
    const i = h("input");
    Object.assign(i, { type: "radio", name: "cf-como", value: m, checked: m === como });
    i.addEventListener("change", () => {
      como = m;
      pinta();
    });
    return h("label", "", i, h("i"), h("span", "", nombres[m]));
  }));
  grupo.setAttribute("role", "radiogroup");
  grupo.setAttribute("aria-label", th("como"));
  return { titulo: th("como"), clase: "cf-como", cuerpo: [muestra, grupo], pie: [boton("cf-tecla", tv("bien"), (b) => void trabajar(b, () => guardar(como))), boton("cf-suelto", th("borrar"), () => ir("borrar"))] };
}

/** Borrar el nombre es una pregunta, y borrar todo es otra: ahí se dice qué se pierde. A quien ya borró su nombre le queda solo la segunda. */
function borrarlo(pideTodo: boolean, { q, viva, ir, cerrar, trabajar, trabajando, tratar }: Ventana): Vista {
  const v = loUltimo(q.persona), tieneNombre = v?.estado === "lista" && v.nombre !== null, todo = pideTodo || !tieneNombre;
  const borrarAhora = async (): Promise<void> => {
    const r = await borrar(q, todo);
    if (r.tipo === "visto") {
      // Se anota aunque la ventana ya esté cerrada: el pedido se hizo igual. Con todo borrado, la próxima vez es como la primera.
      if (todo) marcar(q.persona, { fiesta: undefined, ahoraNo: true });
      anotar(q, r);
      if (viva()) cerrar();
    } else if (viva()) tratar(r, borrarAhora, "noborro");
  };
  const dejarlo = boton("cf-tecla", th("dejarlo"), () => {
    // Ya se está borrando: dejarlo no lo frena, y no se promete.
    if (trabajando()) return;
    if (tieneNombre) ir("mostrar");
    else cerrar();
  });
  const si = boton("cf-chata", todo ? tv("borrarTodo") : th("borrarsi"), (b) => {
    dejarlo.setAttribute("aria-disabled", "true");
    void trabajar(b, borrarAhora);
  });
  return {
    titulo: th(todo ? "todot" : "borrart"),
    dice: th(todo ? "todop" : "borrarp"),
    cuerpo: [cuadro({ llama: "saluda", dentro: adorno("cf-suelta", pin()) })],
    pie: [dejarlo, si, todo ? null : boton("cf-suelto", th("todo"), () => trabajando() || ir("borrartodo"))],
  };
}

export const vistaDeLaHecha = (p: DeLaHecha, v: Ventana): Vista => (p === "mostrar" ? comoSeVe(v) : borrarlo(p === "borrartodo", v));
