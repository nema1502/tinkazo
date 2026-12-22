/** Lo que la cara nueva sabe de esta página mientras está abierta. No se guarda en ningún lado: el nombre vive acá y se va con ella. */
import { texto } from "../../idioma";
import type { DepsDelCelular } from "../celular";

export const estado: {
  deps: DepsDelCelular | null;
  nombre: string | null;
  /** Cuánta gente dice la sala que hay en la lista. */
  total: number;
} = { deps: null, nombre: null, total: 0 };

/** La campaña que ya terminó y este celular recuerda que ganó: no es la pantalla de Ganaste, pero dice Ganaste. */
export const siguioGanando = (seccion: Element): boolean =>
  seccion.classList.contains("cmp-termino") && seccion.querySelector("h1")?.textContent === texto("cpGanaste");
