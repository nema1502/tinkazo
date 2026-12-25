/**
 * El acceso automático de quien organiza una campaña: `POST /v1/alta/organizadora`, que llama la sala de las campañas cuando
 * comprueba en la red que la comisión del evento se pagó desde la cuenta de quien organiza. Acá vive lo de la puerta del Worker:
 * quién llama (el secreto de la sala) y cómo se lee el cuerpo. Lo que se da (sorteos, libro, topes) vive en
 * `Altas.admitirOrganizadora` y en `PuertaAltas.organizadora`, el mismo camino de las altas a mano.
 *
 * No es una ruta del navegador: la llama la sala, de servidor a servidor, con la cabecera `x-sala-secreto`. Por eso no lleva CORS ni
 * sesión de Pollar. El secreto se compara en tiempo constante; sin el secreto cargado (o de menos de 32 caracteres) la ruta no
 * atiende y contesta `503 apagada`, y en testnet no existe.
 *
 *   POST /v1/alta/organizadora   {cuenta, evento, premios?, sorteo?}   cabecera x-sala-secreto. `premios`: cuántos premios en dólares
 *        anuncia. `sorteo`: cuándo se sortea (ms)
 *        200 {ok:true, ya}    400 forma    401 secreto    409 evento-usado    409 evento-devuelto    429 cupo {liberaEn}    503 apagada
 *
 *   POST /v1/alta/organizadora/devuelto   {evento}   cabecera x-sala-secreto   SOLO LECTURA: no da acceso ni escribe nada
 *        200 {devuelto:boolean}    400 forma    401 secreto    405 metodo    503 apagada
 *        Dice si Tinkazo devolvió la inscripción de ese evento (`POST /v1/admin/campanas/devolver`). La sala lo pregunta al
 *        recuperar una campaña y al crear su sala, y sigue como siempre si el portero no contesta bien (falla abierta).
 *
 * Nunca anota la cuenta ni el evento en el registro.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { type Config, SALA_SECRETO_MINIMO } from "./config";
import { largoDeclarado, leerCuerpoConTope } from "./cuerpo";
import { json } from "./http";
import type { Respuesta } from "./servicio";

/** El cuerpo ya leído: la cuenta G de quien organiza y el id del evento de la campaña. */
export interface PedidoDeOrganizadora {
  cuenta: string;
  evento: string;
  /** Cuántos premios en dólares anuncia. Falta si la sala no lo dijo. */
  premios?: number;
  /** Cuándo se sortea, en ms. Falta si la sala no lo dijo. */
  sorteo?: number;
}

/** Los premios que lleva una campaña, como mucho. */
const PREMIOS_MAXIMO = 10;
/** Lo más que se acepta de cuerpo: `{"cuenta":"G…","evento":"…"}` pesa unos 150 bytes. */
const MAX_CUERPO = 1024;
/** La forma del id de un evento, igual que la que exige el sitio y la sala. */
export const FORMA_EVENTO = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/u;

/** Lee `{cuenta, evento}`: una cuenta G válida (nunca una M) y un evento con la forma de siempre. Todo lo demás, null. */
export function leerPedidoDeOrganizadora(cuerpo: unknown): PedidoDeOrganizadora | null {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
  const { cuenta, evento } = cuerpo as Record<string, unknown>;
  if (typeof cuenta !== "string" || !StrKey.isValidEd25519PublicKey(cuenta)) return null;
  if (typeof evento !== "string" || !FORMA_EVENTO.test(evento)) return null;
  const premios = leerPremios(cuerpo);
  const { sorteo } = cuerpo as Record<string, unknown>;
  return { cuenta, evento, ...(premios === undefined ? {} : { premios }), ...(typeof sorteo === "number" && Number.isSafeInteger(sorteo) && sorteo > 0 ? { sorteo } : {}) };
}

/** Los premios en dólares que dice un cuerpo. Un número que no se entiende es como no decirlo: por él no se le niega el acceso a quien pagó. */
function leerPremios(cuerpo: unknown): number | undefined {
  const { premios } = cuerpo as Record<string, unknown>;
  return typeof premios === "number" && Number.isInteger(premios) && premios >= 0 && premios <= PREMIOS_MAXIMO ? premios : undefined;
}

/**
 * Si `dado` es el secreto de la sala, en tiempo constante: se comparan las huellas SHA-256 de los dos (siempre de 32 bytes, así no
 * importa cuánto del texto coincide) juntando todas las diferencias en lugar de cortar en la primera. No usa `timingSafeEqual` de
 * Cloudflare para que se pueda probar en Node. Sin secreto cargado (o corto) o sin dato, siempre false.
 */
export async function esLaSala(dado: string | null, secreto: string | undefined): Promise<boolean> {
  if (!dado || !secreto || secreto.length < SALA_SECRETO_MINIMO) return false;
  const huella = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([huella(dado), huella(secreto)]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diferencia = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferencia === 0;
}

/**
 * Lo que las rutas de la sala piden antes de mirar el cuerpo: que estén prendidas (apagada, con el mismo orden de siempre), el
 * método, el secreto y un cuerpo JSON de poco peso. Devuelve la respuesta que corta, o el cuerpo ya leído.
 */
export async function leerPedidoDeLaSala(
  request: Request,
  cfg: Config,
  secreto: string | undefined,
): Promise<{ respuesta: Response } | { cuerpo: unknown }> {
  if (!cfg.altas || !cfg.organizadoras || !secreto || secreto.length < SALA_SECRETO_MINIMO) return { respuesta: json({ motivo: "apagada" }, 503) };
  if (request.method !== "POST") return { respuesta: json({ motivo: "metodo" }, 405) };
  if (!(await esLaSala(request.headers.get("x-sala-secreto"), secreto))) return { respuesta: json({ motivo: "secreto" }, 401) };
  if ((largoDeclarado(request) ?? 0) > MAX_CUERPO) return { respuesta: json({ motivo: "forma" }, 400) };
  // De a pedazos y con tope: sin `Content-Length`, o con uno que no es un número, tampoco se lee de más.
  const texto = await leerCuerpoConTope(request, MAX_CUERPO);
  if (texto === null) return { respuesta: json({ motivo: "forma" }, 400) };
  try {
    return { cuerpo: JSON.parse(texto) as unknown };
  } catch {
    return { respuesta: json({ motivo: "forma" }, 400) };
  }
}

/**
 * La puerta del Worker para `/v1/alta/organizadora`. Null si la ruta no existe (no es esa ruta, o no es mainnet). Orden de las
 * respuestas: apagada (sin ALTAS, sin las variables bien escritas o sin el secreto cargado), método, secreto, forma y, por último,
 * el objeto, que mira topes y escribe.
 */
export async function atenderOrganizadora(
  request: Request,
  cfg: Config,
  secreto: string | undefined,
  llamar: (pedido: PedidoDeOrganizadora) => Promise<Respuesta>,
  /**
   * Si hoy cabe otro evento pagado (`APARTAR_PAGADO`), con esos premios en dólares. Se pregunta con el cuerpo vacío o solo con `premios`, que es
   * como mira la sala antes de cobrar.
   */
  cabe?: (premios?: number) => Promise<boolean>,
): Promise<Response | null> {
  if (cfg.red !== "mainnet" || new URL(request.url).pathname !== "/v1/alta/organizadora") return null;
  const leido = await leerPedidoDeLaSala(request, cfg, secreto);
  if ("respuesta" in leido) return leido.respuesta;
  const pedido = leerPedidoDeOrganizadora(leido.cuerpo);
  if (!pedido) {
    const pregunta = cabe !== undefined && !!leido.cuerpo && typeof leido.cuerpo === "object" && !Array.isArray(leido.cuerpo) && Object.keys(leido.cuerpo).every((k) => k === "premios");
    if (!pregunta) return json({ motivo: "forma" }, 400);
    // Sin poder saberlo se contesta como siempre: un corte de esta pregunta no cierra la venta.
    if (!(await cabe(leerPremios(leido.cuerpo)).catch(() => true))) return json({ motivo: "apagada", detalle: "sin-lugar" }, 503);
    // `lugar`: es un sí de este momento, que la sala no recuerda.
    return json({ motivo: "forma", lugar: true }, 400);
  }
  try {
    const res = await llamar(pedido);
    return json(res.cuerpo, res.estado);
  } catch {
    // Sin el error en el registro: podría llevar algo del pedido. El objeto anota lo suyo.
    return json({ motivo: "interno" }, 500);
  }
}

/** Lee `{evento}`: un id de evento con la forma de siempre. Todo lo demás, null. */
export function leerEventoDelPedido(cuerpo: unknown): string | null {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
  const { evento } = cuerpo as Record<string, unknown>;
  return typeof evento === "string" && FORMA_EVENTO.test(evento) ? evento : null;
}

/**
 * La puerta de `POST /v1/alta/organizadora/devuelto`: la misma puerta de la sala (el mismo secreto, sin secretos nuevos) para una
 * pregunta de solo lectura. Null si la ruta no existe (no es esa ruta, o no es mainnet). No da acceso, no cuenta contra ningún tope
 * y no escribe nada: dice `{devuelto}` y nada más.
 */
export async function atenderEventoDevuelto(
  request: Request,
  cfg: Config,
  secreto: string | undefined,
  consultar: (evento: string) => Promise<Respuesta>,
): Promise<Response | null> {
  if (cfg.red !== "mainnet" || new URL(request.url).pathname !== "/v1/alta/organizadora/devuelto") return null;
  const leido = await leerPedidoDeLaSala(request, cfg, secreto);
  if ("respuesta" in leido) return leido.respuesta;
  const evento = leerEventoDelPedido(leido.cuerpo);
  if (evento === null) return json({ motivo: "forma" }, 400);
  try {
    const res = await consultar(evento);
    return json(res.cuerpo, res.estado);
  } catch {
    return json({ motivo: "interno" }, 500);
  }
}
