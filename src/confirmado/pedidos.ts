/** Los pedidos que hace solo la ventana de verificar la cuenta (#849): abrir, volver, elegir cómo se ve el nombre, borrarlo y anular. */
import type { Manera, Respuesta } from "./estado";
import { conSesion, ESPERA_AL_ABRIR_MS, pedir, type Quien, vale } from "./servicio";

export interface ParaAbrir {
  nombre: string;
  apellido: string;
  idioma: "es" | "en";
  /** La página a la que vuelve, sin nada detrás. */
  vuelta: string;
  /** Qué versión del texto aceptó. */
  texto: string;
  deNuevo?: true;
}

export const abrir = (q: Quien, p: ParaAbrir): Promise<Respuesta> => vale().then((v) => conSesion(q, "POST", "/abrir", { ...p, ...v }, ESPERA_AL_ABRIR_MS));
export const volvio = (q: Quien, revision: string): Promise<Respuesta> => vale().then((v) => conSesion(q, "POST", "/vuelta", { revision, ...v }, ESPERA_AL_ABRIR_MS));
export const mostrar = (q: Quien, como: Manera): Promise<Respuesta> => conSesion(q, "POST", "/mostrar", { como });
export const borrar = (q: Quien, todo: boolean): Promise<Respuesta> => conSesion(q, "DELETE", todo ? "?todo=1" : "");
/** Sin sesión: quien hizo la revisión de otra persona quizá no tiene cuenta. */
export const anular = (red: Quien["red"], revision: string): Promise<Respuesta> => pedir(red, "POST", "/anular", null, { revision });
