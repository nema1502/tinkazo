import { boton, nodo, unCuadro } from "./mundo/piezas";
import { cambioDesdeQueFalto, volvio } from "./mundo/noche";
import { preguntarAca } from "./mundo/preguntar-aca";
import { crearVentana, type Ventana } from "./mundo/ventana";
import { di } from "./quien-no-esta-textos";

/**
 * Antes de sortear de nuevo el premio de quien no estaba, todavía puede aparecer (#744). Con una sola persona es un botón con su nombre. Con
 * varias, uno solo que abre la lista: uno por persona, apilados, en el celular tapaban los premios que hay que mirar antes de sortear.
 */
export interface QuienVuelve {
  readonly ventana: Ventana;
  /** Lo que va al lado de la tecla, para estas personas. */
  botones(nombres: readonly string[]): HTMLElement[];
}

export function montarQuienVuelve(hoja: HTMLElement): QuienVuelve {
  const ventana = crearVentana("mundo-quien-volvio", "quienVolvio", { vuelve: "mundo-sigue" });
  hoja.append(ventana.caja);

  /** `b`, en su caja: vuelve en ese toque. Lo que se cambió para el sorteo del reemplazo se pierde al volver, y ahí se pregunta antes. */
  const deUna = (nombre: string, hacer: (alTocar: () => void) => HTMLButtonElement): HTMLElement => {
    const caja = nodo("div", "mu-ausente"), vuelve = (): void => {
      void ventana.cerrar(true);
      volvio(nombre);
    };
    const b = hacer(() => {
      if (cambioDesdeQueFalto()) preguntarAca(caja, b, di("volvioPierde", { nombre }), di("volvioSi"), vuelve);
      else vuelve();
    });
    caja.append(b);
    return caja;
  };
  const alLado = (dice: string, alTocar: () => void): HTMLButtonElement => {
    const b = boton("mu-chip mu-volvio", "volver", "mundo-volver");
    b.append(nodo("span", "", dice));
    b.addEventListener("click", alTocar);
    return b;
  };

  return {
    ventana,
    botones(nombres) {
      const [una] = nombres;
      if (una === undefined) return [];
      if (nombres.length === 1) return [deUna(una, (alTocar) => alLado(di("volvioQuien", { nombre: una }), alTocar))];
      const lista = nodo("div", "mu-azulejos");
      lista.append(...nombres.map((nombre, i) => deUna(nombre, (alTocar) => unCuadro(`mundo-volver-${i}`, "volver", alTocar, nombre))));
      ventana.cuerpo.replaceChildren(lista);
      return [alLado(di("volvioAlguien"), () => ventana.abrir(lista.querySelector("button")))];
    },
  };
}
