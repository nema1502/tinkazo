/**
 * Las rutas de los nombres (`/v1/nombres/...`), con las reglas de `nombres.ts`:
 *
 *   GET    /v1/nombres/<pedir>        200 los bytes cifrados, o 404. Con `X-Nombre-Dado: 1` si es de una marca y Tinkazo se lo dio
 *   GET    /v1/nombres/<pedir>/libre  200 {"libre": true | false}, y nada más. Con `?e=<enlace>`, si se guardó para ese enlace dice
 *                                     además "dado": true
 *   POST   /v1/nombres/<pedir>        {"e", "p", "d"}: 201 {"permiso"}
 *   PUT    /v1/nombres/<pedir>        Authorization: Bearer <permiso del nombre>, {"e", "p", "d"}: 204
 *   DELETE /v1/nombres/<pedir>        Authorization: Bearer <permiso del nombre, o ADMIN_TOKEN>: 204. Con ADMIN_TOKEN, `?como=reserva`
 *                                     (y con `&para=<enlace>`, solo para ese enlace) o `?como=libre`
 *
 * Cuando el nombre ya no es de quien lo pide, lo dice con su propio motivo: `nombre-no-existe` y `nombre-ajeno`. El sitio tira el permiso
 * que tiene guardado solo con esos dos. El servicio de antes contesta `no-existe` a cualquier ruta que no conoce, y con eso no alcanza.
 *
 * `<pedir>` sale del nombre en el navegador (`src/nombre/clave.ts`): el nombre no llega nunca.
 */
import type { Almacen } from "./index";
import { conexionDe } from "./libro-errores";
import { type ComoSacar, ES_NOMBRE, ES_PERMISO, MAX_CUERPO_NOMBRE, type Pedido, leerPedido } from "./nombres";
import { sinCortar } from "./por-conexion";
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
 * Los nombres que se acaban de abrir, unos segundos: cuando un salón entero lo escribe a la vez, el objeto lo lee una. Hay una memoria en
 * cada lugar donde corre el servicio, y solo se vacía en el que atendió el cambio: un nombre que se dejó o que lleva a otro lado puede
 * seguir contestando lo de antes este ratito.
 */
const RECIENTES_MS = 10_000;
const recientes = new Seguidas<{ datos: ArrayBuffer; dado: boolean }>(RECIENTES_MS, 0, 200);
/**
 * Los nombres que cada conexión ya abrió, una hora: siguen abriendo desde ahí aunque alguien gaste los intentos de ese wifi probando
 * otros. Lo recuerda también el objeto de los cupos (`CuposDeNombres.abiertos`), que se duerme si nadie lo llama. Acá alcanza con que los
 * celulares del lugar sigan leyendo la noche. En ninguno de los dos se escribe.
 */
const deAca = new Seguidas<true>(3_600_000, 0, 2_000);

const esComo = (x: string): x is ComoSacar => x === "descansa" || x === "reserva" || x === "libre";
const METODOS = "GET, POST, PUT, DELETE, OPTIONS";
const NO_GUARDAR = { "Cache-Control": "no-store" };
/** Dice que un nombre de marca se dio a mano. Sin esto, el sitio no abre uno así. */
const DADO = "X-Nombre-Dado";
const ES_ENLACE = /^[0-9A-Za-z]{8}$/;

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
  const aca = `${conexionDe(ip)} ${nombre}`;
  /** Esa conexión ya lo abrió, o lo puso: lo que se gaste desde ahí probando otros no lo toca. */
  const seAbreDesdeAca = async (gastado: boolean): Promise<void> => {
    deAca.guardar(aca, true, Date.now());
    await d.cupos().acertoNombre(nombre, ip, gastado);
  };

  if (sub === "libre") {
    if (req.method !== "GET") return no("metodo", 405, { Allow: "GET, OPTIONS" });
    if (!d.origenPermitido(origen)) return no("origen", 403);
    if (!(await d.cupos().gastarDeNombres("preguntar", ip))) return no("cupo-ip", 429, { "Retry-After": "3600" });
    const para = new URL(req.url).searchParams.get("e") ?? "";
    const dado = ES_ENLACE.test(para) && (await guardado.nombreEsDe(nombre, para));
    return d.json({ libre: await guardado.nombreLibre(nombre), ...(dado ? { dado } : {}) }, 200, { ...h, ...NO_GUARDAR });
  }

  if (req.method === "GET") {
    const contestar = (x: { datos: ArrayBuffer; dado: boolean }): Response =>
      new Response(x.datos.slice(0), {
        status: 200,
        headers: { ...h, ...NO_GUARDAR, "Content-Type": "application/octet-stream", "Access-Control-Expose-Headers": DADO, ...(x.dado ? { [DADO]: "1" } : {}) },
      });
    const reciente = recientes.leer(nombre, Date.now());
    if (reciente) {
      deAca.guardar(aca, true, Date.now());
      return contestar(reciente);
    }
    // El intento se gasta antes de mirar: con muchos pedidos a la vez, todos veían que quedaba lugar.
    const intento = deAca.leer(aca, Date.now()) ? "conocido" : await d.cupos().intentarNombre(nombre, ip);
    if (intento === "no") return no("cupo-ip", 429, { "Retry-After": "3600" });
    const fila = await guardado.nombreLeer(nombre);
    if (!fila) return no("nombre-no-existe", 404);
    if (intento === "gastado") await seAbreDesdeAca(true);
    else deAca.guardar(aca, true, Date.now());
    // Se sigue usando solo si el enlace al que lleva sigue vivo: entrar a uno que ya terminó no lo estira para siempre.
    if (fila.anotar && (await d.deEnlace(fila.enlace).existe(fila.enlace))) await guardado.nombreUsar(nombre);
    recientes.guardar(nombre, { datos: fila.datos, dado: fila.dado }, Date.now());
    return contestar(fila);
  }

  const permiso = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  /**
   * Con un permiso inventado se podía averiguar si un nombre existe sin gastar intentos: cuesta lo mismo que abrirlo, y pasado el tope
   * contesta igual por uno que existe que por uno que no. Con el permiso de verdad se puede siempre.
   */
  const noEsSuyo = async (que: "no-existe" | "prohibido", de: "nombre" | "enlace" = "nombre"): Promise<Response> => {
    if (!(await d.cupos().gastarDeNombres("fallar", ip))) return no("cupo-ip", 429, { "Retry-After": "3600" });
    return que === "no-existe" ? no(`${de}-no-existe`, 404) : no(`${de}-ajeno`, 403);
  };
  if (req.method === "DELETE") {
    if (!permiso) return no("token", 401);
    const q = new URL(req.url).searchParams;
    const [como, para] = [q.get("como") ?? "descansa", q.get("para") ?? ""];
    if (!esComo(como) || (para && (como !== "reserva" || !ES_ENLACE.test(para)))) return no("como", 400);
    const r = (await d.esAdmin(permiso)) ? await guardado.nombreSacar(nombre, como, para) : await guardado.nombreDejar(nombre, permiso);
    if (r === "no-existe" || r === "prohibido") return noEsSuyo(r);
    recientes.olvidar(nombre);
    if (r.antes) await d.deEnlace(r.antes).enlaceSuelta(r.antes, nombre);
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

  // Primero el enlace, que es de quien trae su permiso: sin uno propio no se gasta nada de lo que comparten todos.
  const enlace = d.deEnlace(pedido.enlace);
  /** Este enlace no lleva ese: se suelta. No hace falta su permiso, que se pudo perder en el camino: alcanza el del enlace. */
  const suelta = async (otro: string): Promise<void> => {
    await d.deNombre(otro).nombreCede(otro, pedido.enlace);
    recientes.olvidar(otro);
  };
  const aparta = () => enlace.enlaceAparta(pedido.enlace, pedido.permiso, nombre);
  let apartado = await aparta();
  if (apartado.ok && apartado.aMedias) {
    await suelta(apartado.aMedias);
    await enlace.enlaceVuelve(pedido.enlace, apartado.turno);
    apartado = await aparta();
  }
  if (!apartado.ok) return apartado.error === "ocupado" ? no("ocupado", 409) : noEsSuyo(apartado.error === "token" ? "prohibido" : "no-existe", "enlace");
  const { lleva, turno } = apartado;
  /** No salió: el enlace vuelve a llevar el que llevaba. */
  const noSale = async (r: Response | Promise<Response>): Promise<Response> => {
    await enlace.enlaceVuelve(pedido.enlace, turno);
    return r;
  };
  /** Un enlace lleva uno solo. El de antes se suelta primero: si el pedido se corta en el medio, no quedan los dos abriendo. */
  const quedo = async (): Promise<void> => {
    recientes.olvidar(nombre);
    if (lleva && lleva !== nombre) await suelta(lleva);
    const otros = await enlace.enlaceQueda(pedido.enlace, nombre);
    for (const x of otros) if (x !== lleva) await suelta(x);
    await seAbreDesdeAca(false);
  };

  // Primero lo del enlace: uno solo no puede gastar lo de todos los que comparten ese wifi. Confirmar el que ya lleva no se cuenta.
  const que = !mueve ? "nuevo" : lleva === nombre ? null : "vuelta";
  const falta = que ? await enlace.enlacePide(pedido.enlace, que) : 0;
  if (falta) return noSale(no("cupo-enlace", 429, { "Retry-After": String(Math.ceil(falta / 1000)) }));
  /** No salió por algo que no es de ese enlace, como lo que gastaron otros en su wifi: el suyo le vuelve. */
  const noLlego = async (r: Response | Promise<Response>): Promise<Response> => {
    if (que) await enlace.enlaceDevuelve(pedido.enlace, que);
    return noSale(r);
  };

  if (mueve) {
    /** Si cuenta en la hora de su conexión. Si no, salió con lo propio del enlace. */
    let enLaHora = true;
    let cupo = await d.cupos().tomarReescritura(ip);
    // Sin reescrituras en ese wifi por esta hora, que alguien pudo gastar a propósito, queda lo propio del enlace, que ya probó de quién es.
    // Los topes del día, el de la conexión y el de todos, valen igual.
    if (!cupo.ok && cupo.motivo === "cupo-ip" && (await d.cupos().gastarDeNombres("mover", pedido.enlace))) {
      enLaHora = false;
      cupo = await d.cupos().tomarReescritura(ip, enLaHora);
    }
    if (!cupo.ok) return noLlego(no(cupo.motivo, 429, { "Retry-After": cupo.motivo === "cupo-ip" ? "3600" : "86400" }));
    const r = await guardado.nombreMover(nombre, pedido.datos, permiso, pedido.enlace);
    if (r === "no-existe" || r === "prohibido") {
      // Sin el permiso del nombre no se movió nada: el lugar vuelve a su conexión y al día, que es de todos.
      await sinCortar(d.cupos().devolverReescritura(ip, enLaHora));
      return noLlego(noEsSuyo(r));
    }
    await quedo();
    if (r.antes !== pedido.enlace) await d.deEnlace(r.antes).enlaceSuelta(r.antes, nombre);
    return new Response(null, { status: 204, headers: h });
  }
  if (!(await d.cupos().gastarDeNombres("tomar", ip))) return noLlego(no("cupo-ip", 429, { "Retry-After": "86400" }));
  if (!(await d.cupos().gastarDeNombres("todos", ip))) return noLlego(no("cupo-dia", 429, { "Retry-After": "86400" }));
  const tomado = await guardado.nombreTomar(nombre, pedido.datos, pedido.enlace);
  // El cupo de todos cuenta los que de verdad se toman. El de la conexión se queda gastado: probar uno tras otro cuesta.
  if (!tomado?.nuevo) await d.cupos().devolverDeNombres("todos", ip);
  if (!tomado) return noSale(no("no-disponible", 409));
  await quedo();
  return d.json({ permiso: tomado.permiso }, 201, { ...h, ...NO_GUARDAR });
}
