/**
 * Mostrar que uno es quien dice, la mitad del Worker (`/v1/identidad*`). Apagado devuelve null y el pedido sigue de largo: contesta igual que
 * una ruta que no existe.
 *
 *   POST   /v1/identidad/abrir    (sesión) {nombre, apellido, idioma, vuelta, texto, vale?, deNuevo?}   200 lo mismo que el estado, con `enlace`
 *          400 nombre {campo, que: falta|largo|correo|simbolos} | forma {campo}   409 ya-esta   502 sin-respuesta
 *          429 freno {que: persona|mes|conexion|dia|hora, reintentarEn, texto, abierta?}   503 sin-lugares {abre, abreEl, texto, abierta?}
 *          503 pausado {texto, abierta?}. `abierta` {enlace, vence}: la que ya tenía, que sigue valiendo
 *          `texto`: la versión de lo que aceptó (`TEXTOS_ACEPTADOS`). `vale`: el de su conexión IPv4, que da el sitio (`vale-ipv4.ts`)
 *   POST   /v1/identidad/vuelta   (sesión) {revision?, vale?}: `revision` es el `verificationSessionId` que Didit suma a la dirección al volver
 *          200 el estado   400 forma   409 otra-cuenta {texto}
 *   POST   /v1/identidad/anular   {revision}, sin sesión: quien hizo la revisión de otra cuenta la deshace   200 {anulada}   400 forma
 *   GET    /v1/identidad          (sesión)   200 {estado: nada|esperando|volver|lista|no, …, lugares: {hay, abreEl: día|null}, antes?, frenado?}
 *          También es llegar: si la revisión ya había salido bien y coincide, queda confirmada acá
 *          antes {es, en}: lo que conviene decirle antes de que empiece
 *          esperando {enlace, vence}: `enlace` es null si ya venció, y ahí `abrir` da otro
 *          no {motivo: menor|vencido|otro-nombre|cara|no-se-leyo|abandono|no-volviste|sin-comparar, texto?}
 *          volver {vence, falta: conexion|comparar, texto}: salió bien. `conexion`: falta que entre desde donde se sacaron las fotos. `comparar`:
 *          no se pudo saber si fue desde ahí, y volver no lo arregla. En las dos puede abrir otra con `deNuevo: true`
 *          frenado {que: persona|mes|conexion|dia|hora, reintentarEn, texto}: ahora no puede abrir otra. Se dice antes de pedirle el nombre
 *          lista {dia, nombre, corto, mostrar: completo|corto|nada|null, otra?}
 *   POST   /v1/identidad/mostrar  (sesión) {como: completo|corto|nada}   200 el estado   409 sin-nombre
 *   DELETE /v1/identidad[?todo=1] (sesión)   200 el estado
 *   GET    /v1/identidad/de?cuenta=…          200 {nombre: texto|null}   abierta, para el comprobante
 *   POST   /v1/identidad/aviso    el aviso firmado de Didit   200 {}   401 firma|hora
 *   GET    /v1/admin/identidad    (ADMIN_TOKEN)   200 solo cantidades
 *   Con sesión, además: 401 sesion {razon?}   403 origen|otra-app   429 cupo-ip|intentos   502 ingreso
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { CLAVE_MINIMA, claveIgual } from "../admin";
import type { Env } from "../config";
import { largoDeclarado, leerCuerpoConTope } from "../cuerpo";
import { cors, json, origenPermitido } from "../http";
import { PorIp } from "../por-ip";
import { registrador } from "../registrador";
import { recordarConTope } from "../rutas-altas";
import type { Respuesta } from "../servicio";
import { leerAviso } from "./aviso-firmado";
import { type EnvIdentidad, leerIdentidad } from "./config-identidad";
import type { PedidoIdentidad, RutaIdentidad } from "./objeto-identidad";

const RUTAS: Readonly<Record<string, Readonly<Record<string, RutaIdentidad>>>> = Object.freeze({
  "/v1/identidad": { GET: "estado", DELETE: "borrar" },
  "/v1/identidad/abrir": { POST: "abrir" },
  "/v1/identidad/vuelta": { POST: "volvio" },
  "/v1/identidad/anular": { POST: "anular" },
  "/v1/identidad/mostrar": { POST: "mostrar" },
  "/v1/identidad/aviso": { POST: "aviso" },
  "/v1/identidad/de": { GET: "de" },
  "/v1/admin/identidad": { GET: "cantidades" },
});

const MAX_CUERPO = 4 * 1024;
/** Un aviso trae la respuesta entera de Didit, con sus direcciones firmadas. */
const MAX_AVISO = 1024 * 1024;
/** Pedidos por conexión y por hora, en la memoria de cada nodo: una sala entera comparte la suya. */
export const PERSONAS_POR_IP_HORA = 1200;
export const NOMBRES_POR_IP_HORA = 3000;
export const AVISOS_POR_IP_HORA = 3000;

/** Cuánto recuerda cada nodo el nombre de una cuenta. Es lo que puede tardar en irse uno que se borra. */
export const VIDA_DEL_NOMBRE_MS = 60_000;
const MAX_NOMBRES = 1000;
/** Lo mínimo que tarda en contestar por una cuenta: así el tiempo no dice si existe, si no quiso mostrarlo o si no tiene. */
export const PISO_DEL_NOMBRE_MS = 200;

const personasPorIp = new PorIp();
const nombresPorIp = new PorIp();
const avisosPorIp = new PorIp();
const nombres = new Map<string, { hasta: number; respuesta: Respuesta }>();
const registrar = registrador();
/** Solo para las pruebas: un nodo que arranca. */
export function olvidarNombres(): void {
  nombres.clear();
}

const espera = (ms: number): Promise<void> => new Promise((listo) => setTimeout(listo, ms));

/** Lo que contestó el objeto por una cuenta, recordado un minuto. Una falla no se recuerda. */
async function nombreDe(cuenta: string, preguntar: () => Promise<Respuesta>, reloj: () => number): Promise<Respuesta> {
  const guardado = nombres.get(cuenta);
  if (guardado && guardado.hasta > reloj()) return guardado.respuesta;
  const respuesta = await preguntar();
  if (respuesta.estado === 200) recordarConTope(nombres, cuenta, { hasta: reloj() + VIDA_DEL_NOMBRE_MS, respuesta }, MAX_NOMBRES);
  return respuesta;
}

export async function atenderIdentidad(
  request: Request,
  env: EnvIdentidad & Partial<Env>,
  objeto: (pedido: PedidoIdentidad) => Promise<Respuesta>,
  despues: (p: Promise<unknown>) => void = (p) => void p.catch(() => undefined),
  reloj: () => number = () => Date.now(),
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!Object.hasOwn(RUTAS, url.pathname)) return null;
  const cfg = leerIdentidad(env);
  if (!cfg.activa) return null;
  const metodos = RUTAS[url.pathname] as Readonly<Record<string, RutaIdentidad>>;
  const origen = request.headers.get("Origin");
  const cabeceras = { ...cors(origen, false, true), "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS" };
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  const pedido = (ruta: RutaIdentidad, datos: unknown, token: string | null = null): PedidoIdentidad => ({ ruta, token, ip, anfitrion: url.hostname, origen: origen ?? "", datos });
  const contestar = (r: Respuesta, extra: Record<string, string> = cabeceras) => json(r.cuerpo, r.estado, extra);
  try {
    if (url.pathname === "/v1/admin/identidad") {
      if ((env.ADMIN_TOKEN ?? "").length < CLAVE_MINIMA) return null;
      const dado = /^Bearer (\S{1,512})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
      if (!(await claveIgual(dado, env.ADMIN_TOKEN ?? ""))) return json({ motivo: "clave" }, 401);
      return metodos[request.method] ? contestar(await objeto(pedido("cantidades", null)), {}) : json({ motivo: "metodo" }, 405);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
    const ruta = metodos[request.method];
    if (!ruta) return json({ motivo: "metodo" }, 405, cabeceras);

    if (ruta === "aviso") {
      if (!avisosPorIp.toca(ip, AVISOS_POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429);
      if ((largoDeclarado(request) ?? 0) > MAX_AVISO) return json({ motivo: "cuerpo" }, 413);
      const texto = await leerCuerpoConTope(request, MAX_AVISO);
      if (texto === null) return json({ motivo: "cuerpo" }, 413);
      const aviso = await leerAviso(texto, request.headers, cfg.secretoAviso, reloj());
      if (!aviso.ok) {
        registrar("identidad-aviso", { resultado: aviso.razon });
        return json({ motivo: aviso.razon }, 401);
      }
      if (aviso.sesion !== null) {
        const r = await objeto(pedido("aviso", aviso.sesion));
        // Un 5xx hace que Didit lo mande de nuevo.
        if (r.estado !== 200) return json({ motivo: "interno" }, 500);
        // Didit espera cinco segundos: se le contesta ya, y el resultado se lee después.
        if (typeof r.cuerpo.intento === "string") despues(objeto(pedido("leer", r.cuerpo.intento)));
      }
      return json({}, 200);
    }

    if (ruta === "de") {
      if (!nombresPorIp.toca(ip, NOMBRES_POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
      const cuenta = url.searchParams.get("cuenta") ?? "";
      if (!StrKey.isValidEd25519PublicKey(cuenta) && !StrKey.isValidContract(cuenta)) return json({ motivo: "forma", campo: "cuenta" }, 400, cabeceras);
      const [r] = await Promise.all([nombreDe(cuenta, () => objeto(pedido("de", cuenta)), reloj), espera(PISO_DEL_NOMBRE_MS)]);
      return contestar(r, { ...cabeceras, ...(r.estado === 200 ? { "Cache-Control": `private, max-age=${VIDA_DEL_NOMBRE_MS / 1000}` } : {}) });
    }

    if (!origenPermitido(origen)) return json({ motivo: "origen" }, 403, cabeceras);
    if (!personasPorIp.toca(ip, PERSONAS_POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
    let datos: unknown = ruta === "borrar" ? { todo: url.searchParams.get("todo") === "1" } : null;
    if (request.method === "POST") {
      const texto = (largoDeclarado(request) ?? 0) > MAX_CUERPO ? null : await leerCuerpoConTope(request, MAX_CUERPO);
      try {
        datos = texto === null ? null : JSON.parse(texto);
      } catch {
        datos = null;
      }
      if (!datos || typeof datos !== "object" || Array.isArray(datos)) return json({ motivo: "forma", campo: "cuerpo" }, 400, cabeceras);
    }
    const token = /^Bearer (\S{1,4200})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;
    return contestar(await objeto(pedido(ruta, datos, token)));
  } catch (e) {
    registrar("error-interno", { donde: "identidad-puerta", error: e instanceof Error ? e.name : "desconocido" });
    return json({ motivo: "interno" }, 500, cabeceras);
  }
}
