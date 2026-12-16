/**
 * Marcar perdida a mano una cuenta de sellar, cuando su dueña lo pide por correo y no la puede marcar ella (perdió el aparato, o
 * alguien preparó uno que no es suyo). Las dos rutas, con la clave de operar, solo en la red principal y con la llave prendida:
 *
 *   POST /v1/admin/llave/cuentas  {correo}          200 {cuentas: [{cuenta, estado, preparada, ultimoSello, perdida}]}
 *   POST /v1/admin/llave/perdida  {cuenta, correo}  200 {ok, repetido}   404 cuenta   409 otro-correo | creando
 *        las dos: 400 cuerpo   503 apagado {detalle: "tablas-llave"}
 *
 * `correo` es desde el que escribió la persona. Se compara su huella (`huellaDeCorreo`) con la de la dueña de la cuenta: quien opera
 * no puede apagar la cuenta equivocada, y quien escribe desde otro correo no apaga la de nadie. Las dos son POST porque el correo va
 * en el cuerpo: en la dirección quedaría escrito en los registros.
 *
 * Marcarla corta las sesiones de esa persona y le manda el mismo aviso que cuando la marca ella, a ese correo. Es una sola vez: con
 * una que ya estaba perdida, `repetido` y nada más. Queda anotado en `cuentas_llave.perdida_a_mano` con la hora (vacía si la marcó la
 * persona con su Google). El correo no se guarda ni se anota, y el registro lleva solo el resultado.
 */
import { esCorreo } from "../correo-bienvenida";
import type { Cupos, Sql } from "../cupos";
import type { Respuesta } from "../servicio";
import type { Aviso } from "./aviso-correo";
import { Personas, esLlave, huellaDeCorreo } from "./personas";

export interface DependenciasDePerdida {
  sql: Sql;
  cupos: Cupos;
  /** `CORREO_SECRETO_V1`, con el que se hicieron las huellas de los correos. */
  secretoDelCorreo: string;
  reloj?: () => number;
  registrar?: (evento: string, datos?: Record<string, string | number>) => void;
  /** El aviso por correo (`LLAVE_AVISO_CORREO`). Sin esto no se avisa. */
  aviso?: Aviso;
}

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** El pedido con sus claves y ninguna más: el correo sin espacios alrededor y, si va, la cuenta. null si está mal armado. */
function leerPedido(datos: unknown, conCuenta: boolean): { correo: string; cuenta: string } | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const o = datos as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "correo" && !(conCuenta && k === "cuenta"))) return null;
  const correo = typeof o.correo === "string" ? o.correo.trim() : "";
  if (!esCorreo(correo) || (conCuenta && !esLlave(o.cuenta))) return null;
  return { correo, cuenta: conCuenta ? String(o.cuenta) : "" };
}

const fecha = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

/** Las cuentas de sellar de quien escribe desde ese correo, de la más vieja a la más nueva: para elegir cuál es la del aparato. */
export async function cuentasDelCorreo(d: DependenciasDePerdida, datos: unknown): Promise<Respuesta> {
  const pedido = leerPedido(datos, false);
  const huella = pedido && (await huellaDeCorreo(pedido.correo, d.secretoDelCorreo));
  if (!huella) return r(400, { motivo: "cuerpo" });
  const cuentas = new Personas(d.sql, d.cupos).cuentasDeLaHuella(huella);
  d.registrar?.("admin-llave-cuentas", { cuantas: cuentas.length });
  return r(200, { cuentas: cuentas.map((c) => ({ cuenta: c.cuenta, estado: c.estado, preparada: fecha(c.creada), ultimoSello: fecha(c.ultimoSello), perdida: fecha(c.perdida) })) });
}

/** Marca perdida esa cuenta si su dueña es la de ese correo. Desde la huella, sin esperas: mirar, marcar y cortar es una sola jugada. */
export async function marcarPerdidaAMano(d: DependenciasDePerdida, datos: unknown): Promise<Respuesta> {
  const pedido = leerPedido(datos, true);
  const huella = pedido && (await huellaDeCorreo(pedido.correo, d.secretoDelCorreo));
  if (!pedido || !huella) return r(400, { motivo: "cuerpo" });
  const ahora = (d.reloj ?? (() => Date.now()))();
  const resultado = d.sql.transaccion(() => new Personas(d.sql, d.cupos).marcarPerdidaAMano({ huella, cuenta: pedido.cuenta }, ahora));
  d.registrar?.("admin-llave-perdida", { resultado });
  if (resultado === "cuenta") return r(404, { motivo: "cuenta" });
  if (resultado === "otro-correo" || resultado === "creando") return r(409, { motivo: resultado });
  // El aviso va al correo de la dueña (el del pedido coincidió con el suyo), solo la primera vez. Nunca hace esperar ni fallar.
  if (resultado === "ok") d.aviso?.(pedido.correo, "perdida");
  return r(200, { ok: true, repetido: resultado === "repetida" });
}
