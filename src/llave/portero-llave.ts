/**
 * El cliente de las rutas de la llave (`/v1/llave/*`). Cada respuesta se valida con el contrato (`problemaDeRespuesta`): lo
 * que no es del contrato no se toma por bueno.
 *
 * Lo que manda a la red (crear, sellar y el permiso por horas) tiene una regla más: un corte, un tiempo vencido, un 500 o cualquier respuesta que no
 * es del contrato se trata como que la transacción PUDO haber salido (`incierto`). Antes de repetir se pregunta el estado
 * (ruta 3 para crear, ruta 9 para sellar), nunca se repite a ciegas. Este cliente no repite nada solo: quien llama decide con
 * `resolverSelloIncierto` y `buscarLlaveEnElEstado`.
 */
import {
  ERRORES,
  PREFIJO_RUTAS,
  RUTAS,
  esMotivo,
  problemaDeRespuesta,
  pudoSalir,
  type FilaDeError,
  type LlaveDeEstado,
  type Motivo,
  type PedidoCrear,
  type PedidoPermiso,
  type PedidoSellar,
  type Proposito,
  type RespuestaComprado,
  type RespuestasDe,
  type RutaLlave,
} from "./contrato-portero";
import { CAMINO_DEL_PROVEEDOR, CAMINO_DE_NOVEDADES, consultaDelRenglon, leerNovedades, type CambioDeNovedades, type LoDelProveedor, type Novedades, type RenglonLeido } from "../contrato-contacto";
import { plazoDe } from "./plazo";
import type { LecturaDelLedger } from "./rpc-llave";

export type RespuestaDelPortero<R extends RutaLlave> =
  /** 200 (o 202 en crear) con la forma del contrato. */
  | { tipo: "ok"; estado: number; cuerpo: RespuestasDe[R] }
  /** Un error del contrato, con su fila de la tabla y si la transacción pudo haber salido. */
  | { tipo: "error"; estado: number; motivo: Motivo; cuerpo: Record<string, unknown>; fila: FilaDeError; pudoSalir: boolean }
  /** Crear o sellar sin una respuesta del contrato: pudo haber salido. Se pregunta antes de nada. */
  | { tipo: "incierto"; detalle: string }
  /** Las demás rutas sin una respuesta del contrato: no se sabe nada, y no mandaron nada a la red. */
  | { tipo: "sin-respuesta"; detalle: string };

export interface OpcionesDelCliente {
  /** La base del portero de la red (sin la barra del final). */
  base: string;
  fetch?: typeof fetch;
  /** Cuánto se espera cada pedido, en milisegundos. */
  topeMs?: number;
  /** Cabeceras de más en cada pedido (solo para pruebas contra el portero de mentira). */
  cabeceras?: Record<string, string>;
}

/**
 * Cuánto se espera, como mucho, la pregunta de lo que atiende el portero (ruta 14): la hacen Tu cuenta y Sumar sorteos antes de
 * ofrecer el cupón y la compra con la llave, y no tiene que hacer esperar a nadie.
 */
export const TOPE_DE_LA_PREGUNTA_MS = 3_000;

/** Las rutas que mandan una transacción a la red. */
const MANDAN: ReadonlySet<RutaLlave> = new Set(["crear", "sellar", "permiso"]);

export interface ClientePortero {
  desafio(proposito: Proposito): Promise<RespuestaDelPortero<"desafio">>;
  /** `leido`: qué renglón mostró la ventana (`contrato-contacto.ts`). Sin él, el servicio no guarda ni el nombre ni el correo. */
  entrar(token: string, leido?: RenglonLeido | null): Promise<RespuestaDelPortero<"entrar">>;
  estado(sesion: string): Promise<RespuestaDelPortero<"estado">>;
  regalo(sesion: string): Promise<RespuestaDelPortero<"regalo">>;
  /** Con `sesion` (la recién hecha, de menos de 180 s), el pedido puede ir sin el token de Google. */
  crear(pedido: PedidoCrear, sesion?: string): Promise<RespuestaDelPortero<"crear">>;
  perdida(token: string, cuenta: string): Promise<RespuestaDelPortero<"perdida">>;
  cerrarSesiones(sesion: string): Promise<RespuestaDelPortero<"cerrar-sesiones">>;
  /** `sesion` solo con un sello firmado con el permiso por horas (issue 850): el portero la pide además de esa firma. */
  sellar(pedido: PedidoSellar, sesion?: string): Promise<RespuestaDelPortero<"sellar">>;
  sello(cuenta: string, nonce: string): Promise<RespuestaDelPortero<"sello">>;
  /** Une la cuenta de antes (la del proveedor, por su token) con la persona de la sesión propia. */
  unir(sesion: string, pollar: string): Promise<RespuestaDelPortero<"unir">>;
  /** Canjear un cupón a nombre de la persona de la sesión (#552). */
  cupon(sesion: string, cupon: string): Promise<RespuestaDelPortero<"cupon">>;
  /** La orden de un producto (con su cantidad, solo el de por unidad) a nombre de la persona de la sesión. */
  orden(sesion: string, producto: string, cantidad?: number): Promise<RespuestaDelPortero<"orden">>;
  /** Si la orden de la persona ya está pagada. */
  pago(sesion: string, orden: string): Promise<RespuestaDelPortero<"pago">>;
  /**
   * Lo que este portero atiende hoy con la llave: el cupón y la venta (ruta 14, un GET sin sesión). Los dos en `false` si contesta
   * que la ruta no existe (el portero de antes, o la llave apagada), y `no-se-sabe` si no contestó algo del contrato dentro de
   * `topeMs` (`TOPE_DE_LA_PREGUNTA_MS` sin decir nada).
   */
  conoceLoComprado(topeMs?: number): Promise<RespuestaComprado | "no-se-sabe">;
  /** Abrir o renovar el permiso por horas (ruta 15), ya firmado con la passkey. */
  permiso(sesion: string, pedido: PedidoPermiso): Promise<RespuestaDelPortero<"permiso">>;
  /**
   * Si este portero atiende hoy el permiso por horas (la ruta 14 con `?permiso=1`). `no-se-sabe` si no contestó a tiempo, si está
   * en pausa o si no se entendió: no es un no, y se puede volver a preguntar. `sin-lugar`: sella con los que ya están, y hoy no abre ni
   * renueva ninguno más.
   */
  atiendeElPermiso(topeMs?: number): Promise<boolean | "sin-lugar" | "no-se-sabe">;
  /** Si su nombre y su correo están guardados y si pidió novedades. Con `cambio`, primero lo cambia. null si no se supo. */
  novedades(sesion: string, cambio?: CambioDeNovedades): Promise<Novedades | null>;
  /**
   * Lo mismo para quien entró con el código del proveedor de cuentas, con el token de esa sesión, y al entrar guarda quién es. "espera": ahora
   * no se pudo, y en un rato sí.
   */
  contacto(pollar: string, pide: LoDelProveedor): Promise<Novedades | "espera" | null>;
}

export function crearClientePortero(o: OpcionesDelCliente): ClientePortero {
  const base = o.base.replace(/\/+$/, "");
  if (!/^https?:\/\/[^/?#]+$/.test(base)) throw new Error("portero-base");
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const topeMs = o.topeMs ?? 25_000;

  async function pedir<R extends RutaLlave>(ruta: R, x: { cuerpo?: unknown; sesion?: string; consulta?: Record<string, string>; topeMs?: number } = {}): Promise<RespuestaDelPortero<R>> {
    const def = RUTAS[ruta];
    const manda = MANDAN.has(ruta);
    const incierto = (detalle: string): RespuestaDelPortero<R> => (manda ? { tipo: "incierto", detalle } : { tipo: "sin-respuesta", detalle });
    const cabeceras: Record<string, string> = { ...(o.cabeceras ?? {}) };
    if (def.metodo === "POST") cabeceras["Content-Type"] = "application/json";
    // La sesión opcional (crear) y la de sellar con el permiso van solo si se las pasa.
    if (def.sesion === true || (def.sesion !== false && x.sesion !== undefined)) cabeceras.Authorization = `Bearer ${x.sesion ?? ""}`;
    const consulta = x.consulta ? `?${new URLSearchParams(x.consulta).toString()}` : "";
    // El plazo cubre el pedido y la lectura del cuerpo (`plazo.ts`: sin AbortSignal.timeout, que Safari viejo no trae).
    const plazo = plazoDe(x.topeMs ?? topeMs);
    let r: Response;
    let cuerpo: unknown;
    try {
      try {
        r = await f(`${base}${PREFIJO_RUTAS}${ruta}${consulta}`, {
          method: def.metodo,
          headers: cabeceras,
          ...(def.metodo === "POST" ? { body: JSON.stringify(x.cuerpo ?? {}) } : {}),
          credentials: "omit",
          cache: "no-store",
          signal: plazo.signal,
        });
      } catch {
        return incierto("corte");
      }
      try {
        cuerpo = await r.json();
      } catch {
        return incierto(`ilegible-${r.status}`);
      }
    } finally {
      plazo.soltar();
    }
    const problema = problemaDeRespuesta(ruta, r.status, cuerpo);
    if (problema) return incierto(`fuera-del-contrato-${r.status}`);
    if (r.status === 200 || r.status === 202) return { tipo: "ok", estado: r.status, cuerpo: cuerpo as RespuestasDe[R] };
    const c = cuerpo as Record<string, unknown>;
    const motivo = c.motivo;
    if (!esMotivo(motivo)) return incierto(`fuera-del-contrato-${r.status}`);
    return { tipo: "error", estado: r.status, motivo, cuerpo: c, fila: ERRORES[motivo], pudoSalir: pudoSalir(ruta, r.status, cuerpo) };
  }

  return {
    desafio: (proposito) => pedir("desafio", { cuerpo: { proposito } }),
    // Lo leído va en la consulta: un portero de antes la ignora y entra igual, y un cuerpo con un campo de más lo rechaza.
    entrar: (token, leido) => pedir("entrar", { cuerpo: { token }, ...(leido ? { consulta: consultaDelRenglon(leido) } : {}) }),
    // Este sitio entiende el evento que cuenta como uno: un portero de antes ignora la consulta y contesta como siempre.
    estado: (sesion) => pedir("estado", { sesion, consulta: { evento: "1" } }),
    regalo: (sesion) => pedir("regalo", { sesion, cuerpo: {} }),
    crear: (pedido, sesion) => pedir("crear", { cuerpo: pedido, ...(sesion !== undefined ? { sesion } : {}) }),
    perdida: (token, cuenta) => pedir("perdida", { cuerpo: { token, cuenta } }),
    cerrarSesiones: (sesion) => pedir("cerrar-sesiones", { sesion, cuerpo: {} }),
    sellar: (pedido, sesion) => pedir("sellar", { cuerpo: pedido, ...(sesion !== undefined ? { sesion } : {}) }),
    permiso: (sesion, pedido) => pedir("permiso", { sesion, cuerpo: pedido }),
    async atiendeElPermiso(tope = TOPE_DE_LA_PREGUNTA_MS) {
      const r = await pedir("comprado", { topeMs: tope, consulta: { permiso: "1" } });
      if (r.tipo === "ok") return r.cuerpo.permisoSinLugar === true ? "sin-lugar" : r.cuerpo.permiso === true;
      return r.tipo === "error" && r.motivo === "no-existe" ? false : "no-se-sabe";
    },
    sello: (cuenta, nonce) => pedir("sello", { consulta: { cuenta, nonce } }),
    unir: (sesion, pollar) => pedir("unir", { sesion, cuerpo: { pollar } }),
    cupon: (sesion, cupon) => pedir("cupon", { sesion, cuerpo: { cupon } }),
    orden: (sesion, producto, cantidad) => pedir("orden", { sesion, cuerpo: cantidad === undefined ? { producto } : { producto, cantidad } }),
    pago: (sesion, orden) => pedir("pago", { sesion, cuerpo: { orden } }),
    async conoceLoComprado(tope = TOPE_DE_LA_PREGUNTA_MS) {
      const r = await pedir("comprado", { topeMs: tope });
      if (r.tipo === "ok") return { cupon: r.cuerpo.cupon, venta: r.cuerpo.venta, ...(r.cuerpo.bolsa === true ? { bolsa: true } : {}) };
      return r.tipo === "error" && r.motivo === "no-existe" ? { cupon: false, venta: false } : "no-se-sabe";
    },
    async contacto(pollar, pide) {
      const plazo = plazoDe(topeMs);
      try {
        const r = await f(`${base}${CAMINO_DEL_PROVEEDOR}`, { method: "POST", headers: { ...(o.cabeceras ?? {}), "Content-Type": "application/json" }, body: JSON.stringify({ pollar, ...pide }), credentials: "omit", cache: "no-store", signal: plazo.signal });
        // Un servicio de antes no la conoce (404), y con la sesión rechazada pedir otra vez no cambia nada.
        return r.status === 200 ? leerNovedades(await r.json()) : r.status === 503 || r.status === 502 ? "espera" : null;
      } catch {
        return "espera";
      } finally {
        plazo.soltar();
      }
    },
    async novedades(sesion, cambio) {
      const plazo = plazoDe(topeMs), headers: Record<string, string> = { ...(o.cabeceras ?? {}), Authorization: `Bearer ${sesion}` };
      if (cambio) headers["Content-Type"] = "application/json";
      try {
        const r = await f(`${base}${CAMINO_DE_NOVEDADES}`, { method: cambio ? "POST" : "GET", headers, ...(cambio ? { body: JSON.stringify(cambio) } : {}), credentials: "omit", cache: "no-store", signal: plazo.signal });
        return r.status === 200 ? leerNovedades(await r.json()) : null;
      } catch {
        return null;
      } finally {
        plazo.soltar();
      }
    },
  };
}

// ---------- preguntar antes de repetir ----------

/**
 * Lo que se sabe de un sello después de una respuesta incierta, por la ruta 9:
 * - `sellado`: entró (con el número del sorteo);
 * - `en-curso`: el portero lo tiene (reservado o enviado): se sigue por el hash, no se manda otro;
 * - `ajeno`: el nonce ya se usó por fuera del portero: la lista quedó sellada por otro envío. Con `sorteo`, el número que el
 *   portero leyó en el contrato (paquete D, campo opcional);
 * - `fallo`: entró y falló: no se selló, y otro intento es otro toque;
 * - `devuelto` o `no-recibido` con la firma todavía viva: se puede reenviar la MISMA entrada firmada;
 * - `no-entro`: no se recibió y el vencimiento de la firma ya pasó: no entró ni puede entrar;
 * - `sin-respuesta`: tampoco contestó la ruta 9. No se decide nada.
 */
export type SaberDelSello =
  | { saber: "sellado"; sorteo: string; hash?: string }
  | { saber: "en-curso"; hash?: string }
  | { saber: "ajeno"; sorteo?: string }
  | { saber: "fallo" }
  | { saber: "reenviable"; venceLedger?: number }
  | { saber: "no-entro" }
  | { saber: "sin-respuesta" };

/** El sello que se pregunta: la cuenta, el nonce de la entrada y el vencimiento con que se firmó. */
export interface SelloPreguntado {
  cuenta: string;
  nonce: string;
  vence: number;
}

/**
 * Pregunta por un sello incierto. `leido` es la última lectura del ledger (`leerUltimoLedger`): con ella se sabe si la firma
 * ya venció (el vencimiento que diga el portero o, si no lo dice, el que se firmó). Para eso cuenta el MENOR de los nodos
 * leídos: un nodo adelantado o equivocado no da por vencida una firma que sigue viva.
 */
export async function resolverSelloIncierto(cliente: ClientePortero, s: SelloPreguntado, leido?: Pick<LecturaDelLedger, "menor">): Promise<SaberDelSello> {
  const r = await cliente.sello(s.cuenta, s.nonce);
  if (r.tipo !== "ok") return { saber: "sin-respuesta" };
  const e = r.cuerpo;
  switch (e.estado) {
    case "ok":
      // El contrato exige el número del sorteo con `ok` (`problemaDeRespuesta`).
      return { saber: "sellado", sorteo: e.sorteo ?? "", ...(e.hash ? { hash: e.hash } : {}) };
    case "reservado":
    case "enviado":
      return { saber: "en-curso", ...(e.hash ? { hash: e.hash } : {}) };
    case "ajeno":
      return { saber: "ajeno", ...(e.sorteo !== undefined ? { sorteo: e.sorteo } : {}) };
    case "fallo":
      return { saber: "fallo" };
    case "devuelto":
    case "no-recibido": {
      const vence = e.venceLedger ?? s.vence;
      if (leido !== undefined && leido.menor > vence) return { saber: "no-entro" };
      return { saber: "reenviable", venceLedger: vence };
    }
  }
  return { saber: "sin-respuesta" };
}

/**
 * La llave de un par credencial y llave en el estado de la persona (ruta 3): para saber en qué quedó una creación incierta o
 * una que se está creando. `no-esta` quiere decir que el portero no la tiene: crear de nuevo con el MISMO par es seguro (es
 * idempotente por el par), y nunca se registra otra passkey para eso.
 */
export type SaberDeLaLlave = { saber: "esta"; llave: LlaveDeEstado } | { saber: "no-esta" } | { saber: "sesion" } | { saber: "sin-respuesta" };

export async function buscarLlaveEnElEstado(cliente: ClientePortero, sesion: string, credentialId: string, publicKey: string): Promise<SaberDeLaLlave> {
  const r = await cliente.estado(sesion);
  if (r.tipo === "error" && r.motivo === "sesion") return { saber: "sesion" };
  if (r.tipo !== "ok") return { saber: "sin-respuesta" };
  const llave = r.cuerpo.llaves.find((l) => l.credentialId === credentialId && l.publicKey === publicKey);
  return llave ? { saber: "esta", llave } : { saber: "no-esta" };
}
