/**
 * Las rutas de los nombres (`/v1/nombres/...`), con las reglas de `nombres.ts`:
 *
 *   GET    /v1/nombres/<pedir>        200 los bytes cifrados, o 404
 *   GET    /v1/nombres/<pedir>/libre  200 {"libre": true | false}, y nada más
 *   POST   /v1/nombres/<pedir>        {"e", "p", "d", "a"?}: 201 {"permiso"}
 *   PUT    /v1/nombres/<pedir>        Authorization: Bearer <permiso del nombre>, {"e", "p", "d"}: 204
 *   DELETE /v1/nombres/<pedir>        Authorization: Bearer <permiso del nombre, o ADMIN_TOKEN>: 204
 *
 * `<pedir>` sale del nombre en el navegador (`src/nombre/clave.ts`): el nombre no llega nunca.
 */
import type { Almacen } from "./index";
import { ES_NOMBRE, ES_PERMISO, MAX_CUERPO_NOMBRE, type Pedido, leerPedido } from "./nombres";
import { Seguidas } from "./seguidas";

type Cabeceras = Record<string, string>;
export interface DepsDeNombres {
  /** El objeto que guarda un enlace, el que guarda un nombre y el de los cupos. */
  deEnlace: (id: string) => DurableObjectStub<Almacen>;
  deNombre: (nombre: string) => DurableObjectStub<Almacen>;
  cupos: () => DurableObjectStub<Almacen>;
  json: (cuerpo: unknown, estado: number, extra?: Cabeceras) => Response;
  cors: (origen: string | null, metodos: string) => Cabeceras;
  origenPermitido: (origen: string | null) => boolean;
  esAdmin: (dado: string) => Promise<boolean>;
}

/**
 * Los nombres que se acaban de abrir, unos segundos: cuando un salón entero lo escribe a la vez, el objeto lo lee una. Y esos abren
 * también desde una conexión que gastó sus intentos: quien pruebe nombres con el wifi del lugar no deja afuera a los demás.
 */
const RECIENTES_MS = 30_000;
const recientes = new Seguidas<ArrayBuffer>(RECIENTES_MS, 0, 200);

const METODOS = "GET, POST, PUT, DELETE, OPTIONS";
const NO_GUARDAR = { "Cache-Control": "no-store" };

async function leerCuerpo(req: Request): Promise<Pedido | "largo" | "tamaño" | null> {
  const largo = Number(req.headers.get("Content-Length") ?? "NaN");
  if (!Number.isFinite(largo)) return "largo";
  if (largo > MAX_CUERPO_NOMBRE) return "tamaño";
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_CUERPO_NOMBRE) return "tamaño";
  try {
    return leerPedido(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch {
    return null;
  }
}

export async function atenderNombres(req: Request, partes: readonly string[], d: DepsDeNombres): Promise<Response> {
  const origen = req.headers.get("Origin");
  const h = d.cors(origen, METODOS);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  const no = (error: string, estado: number, extra: Cabeceras = {}): Response => d.json({ error }, estado, { ...h, ...NO_GUARDAR, ...extra });
  const [nombre, sub] = partes;
  if (!nombre || !ES_NOMBRE.test(nombre) || partes.length > 2 || (sub !== undefined && sub !== "libre")) return no("no-existe", 404);
  const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
  const guardado = d.deNombre(nombre);

  if (sub === "libre") {
    if (req.method !== "GET") return no("metodo", 405, { Allow: "GET, OPTIONS" });
    if (!d.origenPermitido(origen)) return no("origen", 403);
    if (!(await d.cupos().gastarDeNombres("preguntar", ip))) return no("cupo-ip", 429, { "Retry-After": "3600" });
    return d.json({ libre: await guardado.nombreLibre(nombre) }, 200, { ...h, ...NO_GUARDAR });
  }

  if (req.method === "GET") {
    const contestar = (datos: ArrayBuffer): Response => new Response(datos.slice(0), { status: 200, headers: { ...h, ...NO_GUARDAR, "Content-Type": "application/octet-stream" } });
    const reciente = recientes.leer(nombre, Date.now());
    if (reciente) return contestar(reciente);
    if (!(await d.cupos().quedaDeNombres("fallar", ip))) return no("cupo-ip", 429, { "Retry-After": "3600" });
    const fila = await guardado.nombreLeer(nombre);
    if (!fila) return (await d.cupos().gastarDeNombres("fallar", ip)) ? no("no-existe", 404) : no("cupo-ip", 429, { "Retry-After": "3600" });
    // Se sigue usando solo si el enlace al que lleva sigue vivo: entrar a uno que ya terminó no lo estira para siempre.
    if (fila.anotar && (await d.deEnlace(fila.enlace).existe(fila.enlace))) await guardado.nombreUsar(nombre);
    recientes.guardar(nombre, fila.datos, Date.now());
    return contestar(fila.datos);
  }

  const permiso = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  /**
   * Con un permiso inventado se podía averiguar si un nombre existe sin gastar intentos: cuesta lo mismo que abrirlo, y pasado el tope
   * contesta igual por uno que existe que por uno que no. Con el permiso de verdad se puede siempre.
   */
  const noEsSuyo = async (que: "no-existe" | "prohibido"): Promise<Response> => {
    if (!(await d.cupos().gastarDeNombres("fallar", ip))) return no("cupo-ip", 429, { "Retry-After": "3600" });
    return que === "no-existe" ? no("no-existe", 404) : no("token", 403);
  };
  if (req.method === "DELETE") {
    if (!permiso) return no("token", 401);
    const deTinkazo = await d.esAdmin(permiso);
    const r = await guardado.nombreDejar(nombre, deTinkazo ? null : permiso);
    if (r === "no-existe" || r === "prohibido") return noEsSuyo(r);
    recientes.olvidar(nombre);
    await d.deEnlace(r.antes).enlaceSuelta(r.antes, nombre);
    return new Response(null, { status: 204, headers: h });
  }
  if (req.method !== "POST" && req.method !== "PUT") return no("metodo", 405, { Allow: METODOS });

  const mueve = req.method === "PUT";
  if (!d.origenPermitido(origen)) return no("origen", 403);
  if (mueve && !ES_PERMISO.test(permiso)) return no("token", permiso ? 403 : 401);
  const pedido = await leerCuerpo(req);
  if (pedido === "largo") return no("largo", 411);
  if (pedido === "tamaño") return no("tamaño", 413);
  if (!pedido) return no("cuerpo", 400);
  if (mueve) {
    const cupo = await d.cupos().permitirReescritura(ip);
    if (!cupo.ok) return no(cupo.motivo, 429, { "Retry-After": cupo.motivo === "cupo-ip" ? "3600" : "86400" });
  } else {
    if (!(await d.cupos().gastarDeNombres("tomar", ip))) return no("cupo-ip", 429, { "Retry-After": "86400" });
    if (!(await d.cupos().gastarDeNombres("todos", ip))) return no("cupo-dia", 429, { "Retry-After": "86400" });
  }

  // Primero el enlace, que es de quien trae su permiso y lleva un solo nombre a la vez. Queda apartado mientras se toma.
  const enlace = d.deEnlace(pedido.enlace);
  const apartado = await enlace.enlaceAparta(pedido.enlace, pedido.permiso, nombre);
  if (!apartado.ok) return no(apartado.error, apartado.error === "no-existe" ? 404 : apartado.error === "token" ? 403 : 409);
  const { lleva } = apartado;
  const deshacer = (): Promise<void> => enlace.enlaceVuelve(pedido.enlace, nombre, lleva);
  if (lleva !== null && lleva !== nombre) {
    // El que llevaba se suelta solo si quien pide es su dueño. Si ya venció, no hay nada que soltar.
    const suyo = !mueve && pedido.antes?.nombre === lleva;
    const de = await d.deNombre(lleva).nombreDeQuien(lleva, suyo ? (pedido.antes?.permiso ?? "") : "");
    if (de === "de-otro") {
      await deshacer();
      return no("tiene-otro", 409);
    }
  }
  if (mueve) {
    const r = await guardado.nombreMover(nombre, pedido.datos, permiso, pedido.enlace);
    if (r === "no-existe" || r === "prohibido") {
      await deshacer();
      return noEsSuyo(r);
    }
    await enlace.enlaceQueda(pedido.enlace, nombre);
    if (r.antes !== pedido.enlace) await d.deEnlace(r.antes).enlaceSuelta(r.antes, nombre);
    recientes.olvidar(nombre);
    return new Response(null, { status: 204, headers: h });
  }
  const nuevo = await guardado.nombreTomar(nombre, pedido.datos, pedido.enlace);
  if (!nuevo) {
    await deshacer();
    return no("no-disponible", 409);
  }
  await enlace.enlaceQueda(pedido.enlace, nombre);
  recientes.olvidar(nombre);
  const { antes } = pedido;
  if (antes && lleva !== null && lleva !== nombre && antes.nombre === lleva) {
    await d.deNombre(lleva).nombreDejar(lleva, antes.permiso);
    recientes.olvidar(lleva);
  }
  return d.json({ permiso: nuevo }, 201, { ...h, ...NO_GUARDAR });
}
