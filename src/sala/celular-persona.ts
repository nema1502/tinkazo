import type { EstadoPropio } from "../campana/celular";
import {
  anotarConLector,
  consultarYo,
  estadoPublico,
  leerAlta,
  resultadoDeCampana,
  type AltaEnCampana,
  type DependenciasDeCampana,
  type Lectura,
  type OpcionesDeAlta,
} from "./campana";
import type { Dependencias } from "./cliente";

/**
 * La sala de una campaña de personas, vista desde el celular de quien se anota. Es la misma sala y las mismas esperas que en
 * una campaña de cuentas (`campana.ts`), con tres diferencias: el alta lleva el token de identidad de Google y no una sesión
 * del proveedor de cuentas, la consulta propia va solo con la llave de este celular y el resultado nombra a quienes ganaron por
 * su línea de persona. Lo que contesta el servicio está en `workers/sala/src/index.ts` (ruta `campana/alta`).
 *
 * El token de Google viaja solo en el cuerpo del alta. Nada de acá lo guarda ni lo escribe en la consola. Si la página se
 * construyó para guardar el perfil de quien se anota, el alta lleva además el permiso (`perfil: true`): la sala guarda el
 * correo, el nombre y la foto solo con ese permiso y con su propio interruptor prendido.
 */

/**
 * Un pedido a la consulta propia que se corta a los `tope` milisegundos, también a mitad de la lectura. Si no llegó a tiempo da `siNo`.
 * Con su propio reloj: el ayudante que comparten las demás páginas sería otro pedazo que la entrada del celular tiene que nombrar.
 */
async function conTope<T>(
  servicio: string,
  sala: string,
  cuerpo: { llave: string; suelta?: true },
  dep: Dependencias,
  o: { tope: number; siNo: T; leer: (r: Response) => T | Promise<T>; keepalive?: true },
): Promise<T> {
  const corta = new AbortController();
  const reloj = setTimeout(() => corta.abort(), o.tope);
  try {
    const init: RequestInit = { method: "POST", body: JSON.stringify(cuerpo), signal: corta.signal, ...(o.keepalive ? { keepalive: true } : {}) };
    return await o.leer(await (dep.fetch ?? fetch)(`${servicio}/v1/sala/${encodeURIComponent(sala)}/campana/yo`, init));
  } catch {
    return o.siNo;
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Si quien organiza ya escribió el código de este celular, que ganó. `null`: no hay nada que esperar (en esta campaña el código no se
 * escribe, no ganó o la campaña terminó). `red`: no se sabe, se puede preguntar de nuevo.
 */
export async function miCodigoVisto(servicio: string, sala: string, llave: string, dep: Dependencias = {}): Promise<boolean | "red" | null> {
  return conTope<boolean | "red" | null>(servicio, sala, { llave }, dep, {
    tope: 8_000,
    siNo: "red",
    leer: async (r) => {
      if (r.status === 404 || r.status === 400) return null;
      const x: unknown = r.ok ? await r.json() : null;
      return esObjeto(x) ? (typeof x.visto === "boolean" ? x.visto : null) : "red";
    },
  });
}

/** Una línea de persona, con su única escritura posible: 26 letras y la última con los dos bits de sobra en cero. */
export function esLineaDePersona(x: unknown): x is string {
  return typeof x === "string" && /^p1:[a-z2-7]{25}[aeimquy4]$/u.test(x);
}

export interface CuerpoDeAltaDePersona {
  /** El token de identidad que entregó el botón de Google. */
  google: string;
  d: string;
  llave: string;
  p: string | null;
  /**
   * El permiso para guardar el perfil de la persona (su correo, su nombre y su foto de Google). Va solo cuando la página se
   * construyó para guardarlo (`guardarPerfilActivo`), que es cuando mostró los textos que lo dicen. Sin él, el pedido es el de
   * siempre, letra por letra, y la sala no guarda nada del token.
   */
  perfil?: true;
}

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Traduce una respuesta del alta de una campaña de personas. Lo que sale bien no lleva cuenta ni línea, solo `anotada`. Lo demás
 * se lee como el alta de siempre, con dos diferencias: Google sin contestar (`502 google`) es pasajero y se repite, y la sala
 * con el modo apagado (`503 personas-apagadas`) no se arregla esperando.
 */
export function leerAltaDePersona(estado: number, cuerpo: unknown): Lectura {
  const error = esObjeto(cuerpo) && typeof cuerpo.error === "string" ? cuerpo.error : null;
  if (estado === 201 || estado === 200) {
    const ya = esObjeto(cuerpo) && cuerpo.ya === true;
    if (!esObjeto(cuerpo) || cuerpo.anotada !== true || (estado === 200) !== ya) return { tipo: "final", motivo: "otro" };
    // La lectura compartida pide una cuenta: acá no hay ninguna y quien llama no la usa.
    return { tipo: "listo", cuenta: "", ya };
  }
  // Apagado, o con el identificador de Google de la sala distinto del del sitio: en los dos casos esperar no lo arregla.
  if (estado === 503 && (error === "personas-apagadas" || error === "personas-configuracion")) return { tipo: "final", motivo: "apagada" };
  // El tope de la conexión de una sala nueva dice que lo es (`por`): ahí sí sirve probar con los datos del celular. El de la persona
  // y el de una sala vieja, que no dice cuál fue, siguen como siempre en personas: esperar un rato.
  if (estado === 429 && error === "cupo-conexion" && esObjeto(cuerpo) && cuerpo.por === "conexion") return { tipo: "final", motivo: "wifi-conexion" };
  return leerAlta(estado, cuerpo);
}

/**
 * Anota a la persona con el token de identidad de Google. Se repite sola cuando la sala o Google están llenos y avisa con
 * `alReintentar`. Un pedido que queda sin respuesta se manda una vez más: si entonces contesta `ya`, es un alta nueva.
 */
export async function anotarPersonaEnCampana(
  servicio: string,
  sala: string,
  cuerpo: CuerpoDeAltaDePersona,
  dep: DependenciasDeCampana = {},
  alReintentar: (aviso: "mucha" | "creando") => void = () => undefined,
  opciones: OpcionesDeAlta = {},
): Promise<AltaEnCampana> {
  const cuerpoJson = JSON.stringify({
    google: cuerpo.google,
    d: cuerpo.d,
    llave: cuerpo.llave,
    p: cuerpo.p,
    // Solo el true exacto viaja, y va al final: sin el permiso queda sin definir, el JSON lo deja afuera y el cuerpo no cambia ni en una letra.
    perfil: cuerpo.perfil === true || undefined,
  });
  return anotarConLector(servicio, sala, cuerpoJson, leerAltaDePersona, dep, alReintentar, opciones);
}

/**
 * Lo que la sala sabe de este celular, por su llave sola: el celular de una campaña de personas no tiene cuenta que mandar.
 *
 * Una sala que ya no existe (se borró a las 24 horas, o la cerró quien organiza) contesta esta consulta como contestaba antes de
 * que existieran las campañas de personas, con un pedido sin forma (400), y no con el 404 de la consulta de una cuenta: así lo
 * fija la sala para que una sala de cuentas, una borrada y una que nunca existió no se distingan por esta ruta. Por eso, solo
 * cuando la sala contesta 400, se mira lo público, que sí dice si la sala existe: 404 ahí es que terminó. Una consulta que no
 * tuvo respuesta no pregunta nada más, para no sumar pedidos cuando la conexión está cargada.
 *
 * Con `con=mira` dice que esta página entiende lo que contesta el celular que alguien dejó por otro.
 */
export async function miEstadoDePersona(
  servicio: string,
  sala: string,
  llave: string,
  dep: Dependencias = {},
): Promise<EstadoPropio | "red" | "terminada"> {
  let sinForma = false;
  const pedir = dep.fetch ?? fetch;
  const mirar: typeof fetch = async (url, init) => {
    const r = await pedir(`${String(url)}?con=mira`, init);
    if (r.status === 400) sinForma = true;
    return r;
  };
  const propio = await consultarYo(servicio, sala, JSON.stringify({ llave }), { ...dep, fetch: mirar });
  if (propio !== "red" || !sinForma) return propio;
  return (await estadoPublico(servicio, sala, null, dep)) === "terminada" ? "terminada" : "red";
}

/**
 * Alguien dijo No soy yo en el celular de esa llave: la sala olvida de quién era. Dice si la sala lo recibió, o ya no existe. La consulta
 * propia espera este aviso (`conectar-persona.ts`), así que su tope es la mitad que el de los demás: lo que no llega se avisa la próxima vez.
 */
export function soltarEnLaSala(servicio: string, sala: string, llave: string, dep: Dependencias = {}): Promise<boolean> {
  return conTope<boolean>(servicio, sala, { llave, suelta: true }, dep, { tope: 4_000, siNo: false, keepalive: true, leer: (r) => r.ok || r.status === 404 || r.status === 400 });
}

/** Las líneas elegidas y el enlace al comprobante. `null` es que todavía no hay resultado. */
export function resultadoDeCampanaDePersona(
  servicio: string,
  sala: string,
  dep: Dependencias = {},
): ReturnType<typeof resultadoDeCampana> {
  return resultadoDeCampana(servicio, sala, dep, esLineaDePersona);
}
