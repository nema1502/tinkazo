import type { Logo } from "../../logo";
import { huellaLogo, logoALienzo } from "../../logo";
import { luzDe } from "../../logo-apoyo";
import { logoSobreLoOscuro } from "../../marca-de-empresa/puesta";
import { OSCURA, telaPara, type TelaDelLogo } from "./tela-de-la-pancarta";

/**
 * Con cuál de los dos dibujos de una marca se hace su pancarta (#749): el de siempre o, si a ese le toca una tela oscura o no se lee en ninguna, el que
 * hizo para lo oscuro. La misma elección en la pantalla, en la foto y en el video: lo que se comparte es lo que se vio.
 */
export interface TelaDeLaMarca {
  /** El dibujo que quedó. */
  readonly fuente: HTMLCanvasElement;
  readonly tela: TelaDelLogo;
}

/** El que esa marca hizo para lo oscuro, si tiene uno. */
export function laOscuraDe(logo: Logo): Logo | null {
  const otra = logoSobreLoOscuro(huellaLogo(logo), logo);
  return otra && otra.b !== logo.b ? otra : null;
}

/** La tela de una marca ya abierta. `null` si no se lee en ninguna, con ninguno de los dos: ahí no va pancarta. */
export async function telaDeLaMarca(fuente: HTMLCanvasElement, oscura: Logo | null): Promise<TelaDeLaMarca | null> {
  const tela = telaPara(fuente), otra = oscura && (!tela || luzDe(tela.fondo) <= OSCURA) ? await logoALienzo(oscura) : null, suya = otra && telaPara(otra);
  if (otra && suya) return { fuente: otra, tela: suya };
  return tela && { fuente, tela };
}
