/**
 * Quién es la persona que entró, para guardarlo (issue 861). Con el Google de Tinkazo lo leído viaja con la entrada misma. Con el código del
 * proveedor de cuentas va aparte y después de entrar, de fondo: nadie lo espera, no muestra nada y, si no se puede, la persona entró igual.
 * Si se cierra la página antes de que el servicio conteste, queda anotado en el navegador (`por-guardar.ts`) y sale al volver.
 */
import { RENGLON_DE_HOY, VALE_LO_LEIDO_MS, type CambioDeNovedades, type LoDelProveedor, type Novedades, type RenglonLeido } from "../contrato-contacto";
import { getLang } from "../idioma";
import { cargarLlave } from "../llave/carga";
import { dejarPorGuardar, porGuardar, yaSeGuardo, type PorGuardar } from "./por-guardar";
import { tipoDelAparato } from "./tecla";

/** Lo que se le dice al servicio de lo que se vio en la ventana de entrar, o null si no se vio. */
export const loLeido = (visto: { novedades: boolean } | null | undefined): RenglonLeido | null =>
  visto ? { version: RENGLON_DE_HOY, idioma: getLang() === "en" ? "en" : "es", aparato: tipoDelAparato(), novedades: visto.novedades } : null;

/** Cuánto se espera antes de cada intento, si la red o el servicio no contestan. Con una respuesta alcanza: lo que falte lo termina el servicio. */
export const INTENTOS_MS: readonly number[] = [0, 15_000, 60_000, 180_000];

type Token = () => Promise<string | null>;
type Pedir = (token: string, pide: LoDelProveedor) => Promise<Novedades | "espera" | null>;
type Espera = (ms: number) => Promise<void>;

const alServicio: Pedir = async (token, pide) => (await cargarLlave()).contextoDelArmado()?.cliente.contacto(token, pide) ?? null;

/**
 * Manda lo leído, con cuánto hace que se leyó. Nunca lanza. El token se pide en cada intento: la sesión lo cambia, y sin ella no hay a quién
 * guardar.
 */
async function mandar(cuenta: string, { leido, hora }: PorGuardar, token: Token, pedir: Pedir = alServicio, espera: Espera = (ms) => new Promise((ya) => setTimeout(ya, ms))): Promise<Novedades | null> {
  for (const ms of INTENTOS_MS) {
    if (ms > 0) await espera(ms);
    const tk = await token().catch(() => null);
    if (tk === null) return null;
    const hace = Math.min(Math.max(0, Date.now() - hora), VALE_LO_LEIDO_MS);
    const r = await pedir(tk, { leido, hace }).catch(() => "espera" as const);
    if (r !== "espera") {
      if (r !== null) yaSeGuardo(cuenta);
      return r;
    }
  }
  return null;
}

/** Guarda a quien entró con su código. Nunca lanza. */
export const guardarAlEntrar = (cuenta: string, visto: RenglonLeido, token: Token, ...otros: [Pedir?, Espera?]): Promise<Novedades | null> => mandar(cuenta, dejarPorGuardar(cuenta, visto), token, ...otros);

/** Al volver con la sesión: manda lo que quedó sin mandar de esa cuenta, si quedó algo. */
export async function seguirGuardando(cuenta: string, token: Token, ...otros: [Pedir?, Espera?]): Promise<Novedades | null> {
  const quedo = porGuardar(cuenta);
  return quedo === null ? null : mandar(cuenta, quedo, token, ...otros);
}

/**
 * Sus novedades en Tu cuenta: lo que `ponerNovedades` le pregunta al servicio, con la sesión del proveedor. Si las cambió, lo que había
 * quedado sin mandar de esa cuenta ya no vale: el servicio la tiene, y lo último que dijo es esto.
 */
export const novedadesConElProveedor =
  (cuenta: string, token: Token, pedir: Pedir = alServicio) =>
  async (cambio?: CambioDeNovedades): Promise<Novedades | null> => {
    const tk = await token(), r = tk === null ? null : await pedir(tk, cambio ? { cambio } : {});
    if (r === "espera") return null;
    if (cambio && r?.guardado) yaSeGuardo(cuenta);
    return r;
  };
