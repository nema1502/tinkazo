/**
 * El puente de Tinkazo: un Worker propio que lleva los dólares de una cuenta de paso a la cuenta de cobros en Stellar, por el
 * puente oficial de Circle. Acá solo se enchufa a Cloudflare lo que deciden `servicio.ts` y `maquina.ts`. Ver README.md.
 *
 *   alarma       hace avanzar: cada pocos segundos con un pase vivo, cada diez minutos sin nada.
 *   scheduled    cada diez minutos, vuelve a prender la alarma si se perdió.
 *   GET /        que vive, cuándo fue la última vuelta y si conviene seguir cobrando. Pública.
 *   GET /v1/estado              todo lo demás, con la clave de leer o la de operar.
 *   POST /v1/operar/<acción>    con la clave de operar. No lee el cuerpo: no hay ningún dato que se le pueda pasar.
 */
import { DurableObject } from "cloudflare:workers";
import { conSeguridad, rastroDe } from "../../cabeceras";
import { permisoDe } from "./claves";
import type { EntornoDelPuente } from "./config";
import { MIRAR_CADA_MS } from "./maquina";
import { RESPALDO_MS, olvidar, recordar } from "./recuerdo";
import { ACCIONES, type Accion, type Respuesta, Servicio } from "./servicio";

export interface Entorno extends EntornoDelPuente {
  PUENTE_OBJETO: DurableObjectNamespace<Puente>;
}

/** El registro: una línea por hecho, con palabras fijas. Nunca un monto, una cuenta ni una llave. */
const registrar = (evento: string, datos: Record<string, string | number | boolean | null> = {}): void => (evento.startsWith("error-") ? console.error : console.log)(JSON.stringify({ evento, ...datos }));

/** Un solo objeto lleva el libro y hace avanzar los pases: por eso nunca hay dos a la vez. */
export class Puente extends DurableObject<Entorno> {
  private readonly servicio: Servicio;
  /** Una persona pidió algo mientras la alarma trabajaba: la que sigue no espera. */
  private pronto = false;

  constructor(ctx: DurableObjectState, env: Entorno) {
    super(ctx, env);
    const { sql } = ctx.storage;
    this.servicio = new Servicio(env, { exec: (consulta, ...enlaces) => sql.exec(consulta, ...enlaces), transaccion: (fn) => ctx.storage.transactionSync(fn) }, { ahora: () => Date.now() });
    const { mal, falta, prendido } = this.servicio.config;
    if (mal.length || (prendido && falta.length)) registrar("error-config", { mal: mal.join(" "), falta: falta.join(" ") });
  }

  /**
   * Cloudflare repite una alarma que falla unas pocas veces y después la deja. Por eso la siguiente queda puesta antes de
   * trabajar, y de acá no sale ningún error.
   */
  async alarm(): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + RESPALDO_MS);
    this.pronto = false;
    try {
      const { enMs } = await this.servicio.vuelta();
      await this.programar(enMs);
    } catch (e) {
      registrar("error-vuelta", { error: rastroDe(e) });
    }
  }

  private async programar(enMs: number): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + (this.pronto ? 0 : Math.min(Math.max(enMs, 0), MIRAR_CADA_MS)));
  }

  /** La prende si no está puesta, o si la que estaba se pasó de largo. */
  async despertar(): Promise<void> {
    const puesta = await this.ctx.storage.getAlarm();
    if (puesta === null || puesta < Date.now() - RESPALDO_MS) await this.ctx.storage.setAlarm(Date.now());
  }

  async publico(): Promise<ReturnType<Servicio["publico"]>> {
    return this.servicio.publico();
  }

  async estado(): Promise<Record<string, unknown>> {
    await this.despertar();
    return this.servicio.estado();
  }

  async operar(accion: Accion): Promise<Respuesta> {
    const r = await this.servicio.operar(accion);
    registrar("operar", { accion, ok: r.ok, dice: r.dice });
    // Lo que se pidió se nota ya, y si salió un pase lo que sigue no espera a la vuelta que estaba puesta.
    this.pronto = true;
    await this.ctx.storage.setAlarm(Date.now());
    return r;
  }
}

const json = (cuerpo: unknown, status = 200, mas: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...mas } });

const objeto = (env: Entorno): DurableObjectStub<Puente> => env.PUENTE_OBJETO.get(env.PUENTE_OBJETO.idFromName("puente"));

async function servir(req: Request, env: Entorno): Promise<Response> {
  const { pathname } = new URL(req.url);
  if (pathname === "/") {
    if (req.method !== "GET") return json({ motivo: "metodo" }, 405, { Allow: "GET" });
    return json(await recordar(() => objeto(env).publico()));
  }
  const accion = ACCIONES.find((a) => pathname === `/v1/operar/${a}`);
  if (pathname !== "/v1/estado" && !accion) return json({ motivo: "no-existe" }, 404);
  const metodo = accion ? "POST" : "GET";
  if (req.method !== metodo) return json({ motivo: "metodo" }, 405, { Allow: metodo });
  const permiso = await permisoDe(req.headers.get("Authorization"), env);
  if (!permiso) return json({ motivo: "clave" }, 401, { "WWW-Authenticate": "Bearer" });
  if (!accion) return json(await objeto(env).estado());
  if (permiso !== "operar") return json({ motivo: "clave" }, 403);
  const r = await objeto(env).operar(accion);
  olvidar();
  return json(r, r.ok ? 200 : 409);
}

export default {
  async fetch(req: Request, env: Entorno): Promise<Response> {
    try {
      return conSeguridad(await servir(req, env));
    } catch (e) {
      registrar("error-interno", { error: rastroDe(e) });
      return conSeguridad(json({ motivo: "interno" }, 500));
    }
  },

  async scheduled(_controlador: { scheduledTime: number; cron: string }, env: Entorno): Promise<void> {
    await objeto(env).despertar();
  },
};
