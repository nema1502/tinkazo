/**
 * Lo que el portero le pregunta y le lleva a la sala por un evento de empresa, con el secreto que comparten (`x-sala-secreto`):
 *
 *   POST /v1/campana/como-quedo   {evento}
 *        200 {quedo: "sellado" | "no-sellado" | "abierto" | "sin-sala", lista?, premios?}
 *   POST /v1/campana/sello        {evento, sorteo}   `sorteo` es el número en la red
 *        200 {que: "sellada" | "ya" | "abierta" | "no-coincide" | "sin-sala"}   502 red: se vuelve a traer
 *
 * El sello lo paga el portero, así que él mismo lo trae apenas entra: si a quien organiza se le corta internet justo ahí, su lista igual
 * queda sellada. El show lo hace su página al volver, u otro aparato suyo que toma la campaña (`cambiarToken`): hasta que se vea ahí, los
 * celulares no saben quién ganó. Se comprueba contra la red y contra la sala como el que avisa la página, menos en una cosa: la ronda puede haber salido. Esa
 * regla cuida que nadie selle varias veces y avise la que le conviene, y por acá llega el único sello que ese evento pagó.
 *
 * El portero pregunta cómo quedó justo antes de pagar el sello de esa lista. Desde ahí, y mientras ese sello pueda entrar en la red
 * (`MIENTRAS_SE_SELLA_MS`), la lista no se vuelve a abrir ni sale nadie (`sellandose`): si no, quedaría sellada y pagada una que la sala ya no tiene. Si igual se
 * abrió, el sello contesta `abierta`, y el portero lo trae de nuevo por si se cierra con la misma gente.
 *
 * Sin CORS: no las llama ninguna página. Con `EMPRESA_PROPIA` apagado no existen.
 */
import { esLaSala } from "../../patrocinio/src/secreto-de-la-sala";
import type { SelloEnLaRed, SorteoEnLaRed } from "./cadena";
import { ES_EVENTO_CAMPANA } from "./campana";

const MAX_CUERPO = 300;
const ES_SORTEO = /^[0-9]{1,20}$/;

/** Cuánto puede tardar en entrar un sello que el portero está por mandar: los 60 segundos que vale su transacción, y su margen. */
export const MIENTRAS_SE_SELLA_MS = 90_000;

export type ComoQuedoLaSala = { quedo: "sellado" | "no-sellado" | "abierto"; lista?: string; premios?: number };
export type LoDelSello = { que: "sellada"; sorteoMs: number | null } | { que: "ya" | "abierta" | "no-coincide" | "otra-cuenta" };

/** Lo que estas rutas le piden a la sala de un evento. */
export interface SalaDelEvento {
  comoQuedo(): Promise<ComoQuedoLaSala>;
  redDeCampana(): Promise<{ ok: true; red: "mainnet" | "testnet" } | { ok: false; motivo: string }>;
  selloDelPortero(sorteo: string, sello: SelloEnLaRed): Promise<LoDelSello>;
}

export interface DepsDeComoQuedo {
  secreto: string | undefined;
  /** La última sala de ese evento y si quedó anotado como sellado, aunque la sala ya no viva. */
  evento(evento: string): Promise<{ sala: string | null; sellado: boolean }>;
  sala(id: string): SalaDelEvento;
  leer(red: "mainnet" | "testnet", sorteo: string): Promise<SorteoEnLaRed | "red">;
  /** Pone al día las cuentas con que la dueña puede cerrar. Falso si no se pudo preguntar. */
  ponerCuentasAlDia(id: string): Promise<boolean>;
  marcarSellado(evento: string, sorteoMs: number, sello: { red: string; sorteo: string }): Promise<void>;
}

const responder = (estado: number, cuerpo: Record<string, unknown>): Response =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

/** La puerta de las dos. Null si el camino no es de acá. */
export async function atenderAlPortero(req: Request, d: DepsDeComoQuedo): Promise<Response | null> {
  const camino = new URL(req.url).pathname;
  const pregunta = camino === "/v1/campana/como-quedo";
  if (!pregunta && camino !== "/v1/campana/sello") return null;
  if (req.method !== "POST") return responder(405, { error: "metodo" });
  if (!(await esLaSala(req.headers.get("x-sala-secreto"), d.secreto))) return responder(401, { error: "secreto" });
  const largo = Number(req.headers.get("Content-Length") ?? "NaN");
  const cuerpo = largo > 0 && largo <= MAX_CUERPO ? ((await req.json().catch(() => null)) as { evento?: unknown; sorteo?: unknown } | null) : null;
  const evento = cuerpo?.evento;
  const sorteo = cuerpo?.sorteo;
  if (typeof evento !== "string" || !ES_EVENTO_CAMPANA.test(evento)) return responder(400, { error: "forma" });
  if (!pregunta && (typeof sorteo !== "string" || !ES_SORTEO.test(sorteo))) return responder(400, { error: "forma" });
  const de = await d.evento(evento);
  if (pregunta) return responder(200, { ...(de.sellado ? { quedo: "sellado" } : de.sala === null ? { quedo: "sin-sala" } : await d.sala(de.sala).comoQuedo()) });
  return traerElSello(evento, String(sorteo), de.sala, d);
}

async function traerElSello(evento: string, sorteo: string, id: string | null, d: DepsDeComoQuedo): Promise<Response> {
  if (id === null) return responder(200, { que: "sin-sala" });
  const sala = d.sala(id);
  const deRed = await sala.redDeCampana();
  if (!deRed.ok) return responder(200, { que: "sin-sala" });
  const leido = await d.leer(deRed.red, sorteo);
  // Un nodo atrasado puede no verlo todavía: el portero lo vuelve a traer.
  if (leido === "red" || leido.sello === null) return responder(502, { error: "red" });
  let r = await sala.selloDelPortero(sorteo, leido.sello);
  if (r.que === "otra-cuenta") {
    // Pudo preparar un aparato recién: se le pregunta al portero antes de decir que no es suya.
    if (!(await d.ponerCuentasAlDia(id))) return responder(502, { error: "red" });
    r = await sala.selloDelPortero(sorteo, leido.sello);
  }
  if (r.que === "sellada" && r.sorteoMs !== null) await d.marcarSellado(evento, r.sorteoMs, { red: deRed.red, sorteo }).catch(() => undefined);
  return responder(200, { que: r.que === "otra-cuenta" ? "no-coincide" : r.que });
}
