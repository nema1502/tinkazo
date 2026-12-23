import { clave, type Clave } from "../../personajes/clave";
import { figuraSvg } from "../../personajes/svg";

/**
 * La entrada del celular (`vivo.html`): el campo donde cada quien escribe su nombre y su personaje, que aparece mientras escribe.
 *
 * Es lo único que anda antes de que baje lo demás, así que no importa el diccionario ni nada del sorteo. No sabe quién está en la
 * lista: eso llega después (`soy.ts`), en este mismo campo y sin borrar lo escrito.
 */
export interface Vestibulo {
  capa: HTMLElement;
  campo: HTMLInputElement;
  /** Dibuja a quien se está escribiendo. `claves`: la figura que tiene cada nombre de la lista, si ya se sabe. */
  dibujar: (claves?: (nombre: string) => Clave | null) => void;
  /** Tocó Solo quiero mirar antes de que hubiera quién lo oyera. */
  quiereMirar: () => boolean;
  sinRed: (si: boolean) => void;
}

const pieza = <T extends HTMLElement>(capa: HTMLElement, sel: string): T => {
  const e = capa.querySelector<T>(sel);
  if (!e) throw new Error(`falta ${sel}`);
  return e;
};

export function abrirVestibulo(capa: HTMLElement = document.getElementById("vivo") as HTMLElement): Vestibulo {
  const campo = pieza<HTMLInputElement>(capa, "#jv-soy-q"), figura = pieza(capa, ".vv-campo .vv-fig"), mirar = pieza(capa, "[data-mirar]");
  let mira = false, dibujada: string | null = null;
  let deLaLista: (nombre: string) => Clave | null = () => null;
  const dibujar = (): void => {
    const escrito = campo.value.trim().replace(/\s+/g, " "), k = escrito ? (deLaLista(escrito) ?? clave(escrito)) : null;
    if (dibujada === String(k)) return;
    dibujada = String(k);
    figura.classList.toggle("vv-nadie", k === null);
    figura.innerHTML = figuraSvg(k, "chico");
  };
  campo.addEventListener("input", dibujar);
  mirar.addEventListener("click", () => (mira = true));
  dibujar();
  return {
    capa,
    campo,
    dibujar: (claves) => {
      if (claves) deLaLista = claves;
      dibujar();
    },
    quiereMirar: () => mira,
    sinRed: (si) => void (pieza(capa, ".jv-red").hidden = !si),
  };
}
