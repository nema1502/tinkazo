/**
 * Las novedades de quien organiza, desde Tu cuenta (issue 861): `GET` y `POST /v1/llave/novedades`, con la sesión propia, según
 * `src/contrato-contacto.ts`.
 *
 *  - `atenderNovedades`, en el Worker, va antes que `atenderLlave`. Con la llave apagada devuelve null y el pedido sigue hasta el 404 de siempre.
 *  - `atenderNovedadesEnElObjeto`, en el objeto. En la red de prueba, o sin su tabla, no hay nadie guardado y lo dice así.
 *  - `atenderContactoDelProveedor`, en el Worker, es la puerta de `POST /v1/llave/contacto`. Lo que hace está en `contacto-del-proveedor.ts`.
 */
import { CAMINO_DEL_PROVEEDOR, CAMINO_DE_NOVEDADES, type CambioDeNovedades, leerCambio, leerPedidoDelProveedor } from "../../../../src/contrato-contacto";
import { sesionDeCabecera } from "../../../../src/llave/contrato-portero";
import { type Env, leerConfig } from "../config";
import { cors, json, origenPermitido } from "../http";
import { registrador } from "../registrador";
import type { Respuesta } from "../servicio";
import type { EnvLlave } from "./config-llave";
import type { PedidoDelProveedor } from "./contacto-del-proveedor";
import { guardaContactos, novedadesDe } from "./contactos";
import { type ContextoLlave, leerConTope, llaveAtiende } from "./index-llave";
import { Personas } from "./personas";
import { personaVigente, sesionDe } from "./rutas-identidad";

export interface PedidoDeNovedades {
  sesion: string;
  anfitrion: string;
  cambio?: CambioDeNovedades;
}

const registrar = registrador();

export async function atenderNovedades(request: Request, env: Partial<Env & EnvLlave>, objeto: (p: PedidoDeNovedades) => Promise<Respuesta>): Promise<Response | null> {
  const url = new URL(request.url);
  // El preflight lo contesta `atenderLlave`, igual para todas las de la llave.
  if (url.pathname !== CAMINO_DE_NOVEDADES || request.method === "OPTIONS") return null;
  if (!llaveAtiende(leerConfig(env), url.hostname)) return null;
  const origen = request.headers.get("Origin");
  const contestar = (estado: number, cuerpo: Record<string, unknown>) => json(cuerpo, estado, cors(origen, false, true));
  if (request.method !== "GET" && request.method !== "POST") return contestar(405, { motivo: "metodo" });
  if (!origenPermitido(origen)) return contestar(403, { motivo: "origen" });
  const sesion = sesionDeCabecera(request.headers.get("Authorization"));
  if (sesion === null) return contestar(401, { motivo: "sesion", razon: "forma" });
  let cambio: CambioDeNovedades | null = null;
  if (request.method === "POST") {
    try {
      cambio = leerCambio(JSON.parse((await leerConTope(request)) ?? ""));
    } catch {
      cambio = null;
    }
    if (cambio === null) return contestar(400, { motivo: "forma" });
  }
  try {
    const r = await objeto({ sesion, anfitrion: url.hostname, ...(cambio ? { cambio } : {}) });
    return contestar(r.estado, r.cuerpo);
  } catch (e) {
    registrar("error-interno", { donde: "novedades", error: e instanceof Error ? e.name : "desconocido" });
    return contestar(500, { motivo: "interno" });
  }
}

/** Lo de quien entró con el código del proveedor de cuentas: el token va en el cuerpo, como al unir. */
export async function atenderContactoDelProveedor(request: Request, env: Partial<Env & EnvLlave>, objeto: (p: PedidoDelProveedor) => Promise<Respuesta>): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== CAMINO_DEL_PROVEEDOR || request.method === "OPTIONS") return null;
  if (!llaveAtiende(leerConfig(env), url.hostname)) return null;
  const origen = request.headers.get("Origin");
  const contestar = (estado: number, cuerpo: Record<string, unknown>) => json(cuerpo, estado, cors(origen, false, true));
  if (request.method !== "POST") return contestar(405, { motivo: "metodo" });
  if (!origenPermitido(origen)) return contestar(403, { motivo: "origen" });
  let cuerpo: unknown = null;
  try {
    cuerpo = JSON.parse((await leerConTope(request)) ?? "");
  } catch {
    cuerpo = null;
  }
  const p = leerPedidoDelProveedor(cuerpo);
  if (p === null) return contestar(400, { motivo: "forma" });
  try {
    const r = await objeto({ ...p, anfitrion: url.hostname, ip: request.headers.get("CF-Connecting-IP") ?? "0.0.0.0" });
    return contestar(r.estado, r.cuerpo);
  } catch (e) {
    // Solo el nombre del error: el mensaje podría llevar algo del pedido.
    registrar("error-interno", { donde: "contacto-proveedor", error: e instanceof Error ? e.name : "desconocido" });
    return contestar(500, { motivo: "interno" });
  }
}

export async function atenderNovedadesEnElObjeto(p: PedidoDeNovedades, c: ContextoLlave): Promise<Respuesta> {
  if (!llaveAtiende(c.cfg, p.anfitrion)) return { estado: 404, cuerpo: { motivo: "no-existe" } };
  if (c.tablas.sinLlaves) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const ahora = c.reloj();
  const v = personaVigente(s.carga, new Personas(c.sql, c.cupos), ahora);
  if (!v.ok) return v.respuesta;
  if (!guardaContactos(c)) return { estado: 200, cuerpo: { guardado: false, novedades: false } };
  if (p.cambio) c.registrar?.("novedades", { si: p.cambio.novedades ? 1 : 0 });
  return { estado: 200, cuerpo: { ...c.sql.transaccion(() => novedadesDe(c.sql, v.fila.persona, ahora, p.cambio)) } };
}
