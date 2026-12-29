import { texto } from "../../idioma";
import { irAPagina } from "../../se-va";
import { SOMBRA } from "../../personajes/sombra";

/**
 * La entrada del celular (`vivo.html`): el campo donde cada quien escribe su nombre, con la sombra de alguien al lado. Su muñeco aparece
 * apenas se sabe quién es, y lo pone `soy.ts`: nadie sale primero dibujado de otra manera.
 *
 * Es lo único que anda antes de que baje lo demás, así que no importa el diccionario ni nada del sorteo. No sabe quién está en la
 * lista: eso llega después (`soy.ts`), en este mismo campo y sin borrar lo escrito.
 */
export interface Vestibulo {
  capa: HTMLElement;
  campo: HTMLInputElement;
  /** Dibuja a quien se está escribiendo. `poner`: con lo demás ya acá, pone a quien es, o su sombra. */
  dibujar: (poner?: PonerA) => void;
  /** Tocó Solo quiero mirar antes de que hubiera quién lo oyera. Lo pregunta quien desde ahora contesta en la entrada. */
  quiereMirar: () => boolean;
  sinRed: (si: boolean) => void;
}

/** Pone en `figura` a quien se llama así. */
type PonerA = (figura: HTMLElement, escrito: string) => void;

const pieza = <T extends HTMLElement>(capa: HTMLElement, sel: string): T => {
  const e = capa.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

/** La misma lectura antes y después de bajar la noche. `.n`: entró por el nombre del enlace (camino.ts). */
export function leerEnlace(id: string, fragmento: string) {
  const porNombre = fragmento.endsWith(".n"), clave = porNombre ? fragmento.slice(0, -2) : fragmento;
  return /^[0-9A-Za-z]{8}$/.test(id) && /^[A-Za-z0-9_-]{22}$/.test(clave) ? { id, clave, ...(porNombre ? { porNombre: true as const } : {}) } : null;
}

/** Sin sala no hay campo ni espera. Los dos textos del aviso vienen en el HTML. */
export function avisarIncompleto(capa: HTMLElement = document.getElementById("vivo") as HTMLElement): void {
  capa.dataset.cara = "aviso";
  const dice = document.createElement("div"), titulo = document.createElement("h1"), ir = document.createElement("button");
  dice.className = "vv-dice-hola";
  titulo.setAttribute("role", "alert");
  titulo.textContent = texto("espEnlaceRoto");
  dice.append(titulo);
  ir.className = "vv-tecla";
  ir.textContent = texto("espIrALaPagina");
  ir.addEventListener("click", () => irAPagina("/"));
  pieza(capa, ".jv-cuerpo").replaceChildren(dice, ir);
}

export function abrirVestibulo(capa: HTMLElement = document.getElementById("vivo") as HTMLElement): Vestibulo {
  const campo = pieza<HTMLInputElement>(capa, "#jv-soy-q"), figura = pieza(capa, ".vv-campo .vv-fig"), mirar = pieza(capa, "[data-mirar]");
  const linea = pieza(capa, ".jv-soy-linea"), abriendo = pieza(capa, ".jv-abriendo");
  let mira = false;
  let poner: PonerA = () => figura.firstElementChild ?? (figura.innerHTML = SOMBRA);
  const dibujar = (): void => {
    const escrito = campo.value.trim().replace(/\s+/g, " ");
    figura.classList.toggle("vv-nadie", !escrito);
    poner(figura, escrito);
  };
  /** Lo que se toca o se escribe antes de que baje lo demás se contesta igual. Después lo contesta `soy.ts`, en este mismo renglón. */
  let llego = false;
  const contestar = (): void => {
    if (!llego) linea.textContent = mira || campo.value.trim().length > 1 ? abriendo.textContent : "";
  };
  campo.addEventListener("input", dibujar);
  campo.addEventListener("input", contestar);
  mirar.addEventListener("click", () => {
    if (llego) return;
    mira = true;
    mirar.setAttribute("aria-pressed", "true");
    contestar();
  });
  dibujar();
  return {
    capa,
    campo,
    dibujar: (con) => {
      poner = con ?? poner;
      dibujar();
    },
    quiereMirar: () => {
      llego = true;
      mirar.removeAttribute("aria-pressed");
      return mira;
    },
    sinRed: (si) => void (pieza(capa, ".jv-red").hidden = !si),
  };
}
