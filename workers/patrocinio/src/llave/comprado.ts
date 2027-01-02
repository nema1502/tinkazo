/**
 * Lo comprado y el cupón con la llave de quien organiza (#552): las rutas 11 a 14 del contrato, en el objeto.
 *
 *  10. POST /v1/llave/cupon   (sesión) {cupon}               200 {repetido, sorteosSumados, sorteos}
 *                             404 cupon-no-existe   410 cupon-vencido {vence} | cupon-anulado   409 cupon-usado | lote-usado
 *                             429 intentos {reintentarEn}   400 forma   401 sesion   503 apagado {detalle}
 *  11. POST /v1/llave/orden   (sesión) {producto, cantidad?}  200 {orden}
 *                             400 producto | forma   503 venta-pausada | fuera-del-piloto | bolsa | apagado {detalle}   401 sesion
 *  12. POST /v1/llave/pago    (sesión) {orden}                200 {pagada: true, sorteos} | {pagada: false, recibido, total, minimo}
 *                             404 orden   410 orden-cerrada   502 red {detalle}   400 forma   401 sesion   503 apagado {detalle}
 *  13. GET  /v1/llave/comprado (sin sesión)                  200 {cupon, venta, bolsa?}   503 apagado {detalle}
 *
 * Lo que dan es de la persona de la sesión (`v1:`), nunca de una cuenta: el derecho nace con la cuenta en NULL y el pagador
 * `portero`, sin ninguna alta del proveedor, como el regalo de la llave (la regla de los dos mundos de `Cupos.otorgar`). La
 * sesión propia nunca va hacia el proveedor, y nada de esto le pide nada al proveedor ni mira sus créditos:
 *
 *  - El cupón es el mismo cupón de siempre (la misma huella con `CUPON_SECRETO`, los mismos usos y el mismo lote): un uso más,
 *    el canje a nombre de la persona y sus sorteos del portero. La misma persona con el mismo cupón otra vez es `repetido`, sin
 *    gastar otro uso, y un mismo lote no se canjea dos veces por la misma persona, tampoco una vez por cada camino si el portero
 *    conoce su correo en los dos (`mismo-correo.ts`). El freno de intentos es el de
 *    `/v1/alta/cupon`, por persona y por conexión, y los dos caminos lo comparten (`PuertaAltas.paraLaLlave`).
 *  - La orden es una orden de siempre (`Cobros.crearOrden`) a nombre de la persona: el mismo precio, la misma nota y la misma
 *    lectura de los pagos. Una orden nueva no mira el piso de créditos del proveedor: frena por la llave (su pausa, la pausa de
 *    las altas y la bolsa de sellos de 24 horas llena, `bolsa`), por la venta pausada y por el piloto. Una ya abierta se devuelve
 *    igual. El primer paquete (`alta`) no es para la llave: la persona no tiene un alta que activar.
 *  - El pago dice si la orden de la persona ya está pagada, después de leer los pagos nuevos. Lo pagado lo concede la lectura
 *    de siempre (`Cobros.conceder`), que con una orden de una persona da los sorteos a la persona y sin alta.
 *  - Lo que se atiende hoy (14) le dice al sitio si ofrecer el cupón y la compra con la llave, con lo mismo que miran las otras
 *    tres antes de la sesión, la pausa, la venta pausada y el piloto. No lee ni escribe nada de nadie.
 *
 * El orden es el de las demás rutas de la llave: primero lo que espera (la sesión, la huella del cupón, la lectura de los pagos)
 * y después, en un solo tramo sin esperas, la fila de la persona y lo que se escribe. Nada de lo que se anota lleva la persona,
 * la sesión, el código ni la orden: solo resultados fijos.
 */
import type { Respuesta } from "../servicio";
import { porQueNoSeUne } from "./rutas-unir";
import { ERRORES, type Motivo, type OrdenDeLaPersona, type PedidoCupon, type PedidoOrden, type PedidoPago, type SorteosDeLaPersona } from "../../../../src/llave/contrato-portero";
import { huella, normalizar } from "../altas";
import { AJUSTE_VENTA_PAUSADA, type Cobros, type FilaOrden, VIDA_PARA_PAGAR_MS, enlaceDePago, estaCerrada, memoIdDe, normalizarOrden, notaDe, productoPorUnidad, puedeHonrarse, usdcTexto } from "../cobros";
import { AJUSTE_PAUSA, type Producto, loQueSeVende } from "../config";
import type { Cupos, Sql } from "../cupos";
import { buzonDeLaCuenta, delMismoBuzon } from "./cuentas-de-correo";
import type { ContextoLlave, ManejadorLlave } from "./index-llave";
import { algunoCanjeoElLote, delMismoCorreo } from "./mismo-correo";
import { Personas } from "./personas";
import { personaVigente, sesionDe } from "./rutas-identidad";
import { permisoSeAtiende, permisoSinLugar } from "./permiso-prendido";
import { limitesDeTitular, llaveEnPausa } from "./topes-llave";

/** El freno de intentos del cupón: el mismo de `/v1/alta/cupon`, por persona y por conexión. */
export interface IntentosDelCupon {
  /** Hasta cuándo (ms) no se atiende otro cupón de esta persona o de esta conexión, o null. */
  trabado(usuario: string, ip: string): number | null;
  /** Un código que no sirvió: cuenta para la persona y para la conexión. */
  fallido(usuario: string, ip: string): void;
}

/**
 * Lo que estas rutas necesitan del objeto. Lo arma la puerta de las altas (`PuertaAltas.paraLaLlave`): fuera de la red
 * principal, o sin las altas, no hay nada de esto y las tres contestan 503 `apagado` `config`.
 */
export interface DependenciasDeComprado {
  /** `CUPON_SECRETO`, solo si las altas están prendidas y tiene su largo. Sin él, el cupón está apagado. */
  cuponSecreto: string | null;
  /** Las órdenes y los pagos, solo con la cuenta de cobros. Sin ellos, la orden y el pago están apagados. */
  cobros: Cobros | null;
  /** Quien lee los pagos que llegan (como mucho una vez cada 5 segundos para todo el objeto). */
  lector: { leer(): Promise<{ ok: boolean }> } | null;
  /** La cuenta que recibe los pagos. */
  destino: string | null;
  intentos: IntentosDelCupon;
  /** Si se pueden crear órdenes nuevas: el pago prendido y sus columnas. */
  ventaAbierta(): boolean;
  /** Si una orden nueva de la llave queda fuera del piloto de la venta (la persona no tiene una cuenta G en la lista). */
  fueraDelPiloto(): boolean;
  /** Se llama cuando se devolvió una orden, para que la alarma lea los pagos sola. Lo que lance se ataja. */
  alCrearOrden?: () => void;
}

const error = (motivo: Motivo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });
const apagado = (detalle: "config" | "pausa"): Respuesta => error("apagado", { detalle });
const anotar = (c: ContextoLlave, evento: string, datos: Record<string, string | number>): void => c.registrar?.(evento, datos);

/** Lo que el canje no deja pasar porque alguien probó un código: cuenta como intento fallido, como en `/v1/alta/cupon`. */
const FALLIDOS: ReadonlySet<Motivo> = new Set(["cupon-no-existe", "cupon-vencido", "cupon-anulado", "cupon-usado", "lote-usado"]);

/** Los sorteos oficiales de la persona (los del portero), como los ve el sitio después de un cupón o un pago. */
function sorteosDe(cupos: Cupos, persona: string, ahora: number): SorteosDeLaPersona {
  const q = cupos.quedanDeLaBolsa(persona, ahora);
  return { quedan: q.quedan, proximoVence: q.proximoVence };
}

/** Si la llave o las altas están en pausa: nada nuevo se da con la llave (lo ya abierto sigue). */
function enPausa(c: ContextoLlave): boolean {
  const ajuste = (clave: string) => c.cupos.ajuste(clave);
  return llaveEnPausa(ajuste) || ajuste(AJUSTE_PAUSA) === "1";
}

type Canje =
  | { ok: true; repetido: boolean; sorteosSumados: number; lote: string }
  | { ok: false; motivo: "pausa" | "cupon-no-existe" | "cupon-anulado" | "cupon-usado" | "lote-usado" }
  | { ok: false; motivo: "cupon-vencido"; vence: number };

/**
 * El canje de un cupón para una persona de la llave, en una transacción y sin esperar a nadie. Las mismas reglas que
 * `Altas.canjear`, sin alta y sin cuenta: la misma persona con el mismo cupón otra vez es `repetido` sin gastar otro uso; si
 * no, que exista, que no esté anulado ni vencido, que le queden usos y que la persona no tenga otro del mismo lote, tampoco con su
 * cuenta del proveedor (`delMismoCorreo`, por la huella de su correo). Si pasa, un
 * uso más, el canje a nombre de la persona y sus sorteos del portero con la referencia `cupon:<huella>:<persona>`. `frenado` es
 * la pausa, como el freno de `Altas.canjear`: se mira después del repetido, que no escribe ni cuesta nada.
 */
export function canjearParaLaPersona(sql: Sql, cupos: Cupos, p: { huella: string; persona: string }, ahora: number, frenado: () => boolean = () => false): Canje {
  const filas = (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces).toArray();
  return cupos.transaccion((): Canje => {
    const previo = filas("SELECT lote FROM canjes WHERE huella = ? AND usuario = ?", p.huella, p.persona)[0];
    if (previo) return { ok: true, repetido: true, sorteosSumados: 0, lote: String(previo.lote) };
    if (frenado()) return { ok: false, motivo: "pausa" };
    const c = filas("SELECT lote, vence, usos_max, usos, sorteos, dias, anulado FROM cupones WHERE huella = ?", p.huella)[0];
    if (!c) return { ok: false, motivo: "cupon-no-existe" };
    if (Number(c.anulado)) return { ok: false, motivo: "cupon-anulado" };
    if (ahora > Number(c.vence)) return { ok: false, motivo: "cupon-vencido", vence: Number(c.vence) };
    if (Number(c.usos) >= Number(c.usos_max)) return { ok: false, motivo: "cupon-usado" };
    const lote = String(c.lote);
    if (filas("SELECT 1 AS n FROM canjes WHERE lote = ? AND usuario = ?", lote, p.persona).length) return { ok: false, motivo: "lote-usado" };
    // La misma persona con su cuenta del proveedor (por la huella de su correo): un lote es uno por persona en los dos caminos.
    // Y las que entran con un código cuentan por buzón: `ana+1@` y `ana+2@` son una sola para un cupón (`cuentas-de-correo.ts`).
    const buzon = buzonDeLaCuenta(sql, p.persona)?.buzon;
    if (algunoCanjeoElLote(sql, lote, [...delMismoCorreo(sql, p.persona, buzon ? [buzon] : []), ...delMismoBuzon(sql, p.persona)])) return { ok: false, motivo: "lote-usado" };
    const sorteos = Number(c.sorteos);
    sql.exec("UPDATE cupones SET usos = usos + 1 WHERE huella = ?", p.huella);
    sql.exec("INSERT INTO canjes (huella, usuario, lote, creado) VALUES (?, ?, ?, ?)", p.huella, p.persona, lote, ahora);
    cupos.otorgar({ usuario: p.persona, cuenta: null, origen: "cupon", ref: `cupon:${p.huella}:${p.persona}`, sorteos, dias: Number(c.dias), pagador: "portero" }, ahora);
    return { ok: true, repetido: false, sorteosSumados: sorteos, lote };
  });
}

/** 10. Canjear un cupón a nombre de la persona de la sesión. */
const cupon: ManejadorLlave = async (p, c) => {
  const d = c.comprado;
  if (!d?.cuponSecreto) return apagado("config");
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const codigo = normalizar((p.pedido as PedidoCupon).cupon);
  const h = codigo ? await huella(codigo, d.cuponSecreto) : null;
  // Desde acá, sin esperas: la sesión con la fila de la persona, el freno y el canje.
  const ahora = c.reloj();
  const personas = new Personas(c.sql, c.cupos);
  const v = personaVigente(s.carga, personas, ahora);
  if (!v.ok) return v.respuesta;
  const persona = v.fila.persona;
  const trabado = d.intentos.trabado(persona, p.ip);
  if (trabado !== null) return error("intentos", { reintentarEn: trabado });
  if (!h) {
    d.intentos.fallido(persona, p.ip);
    anotar(c, "llave-cupon", { resultado: "forma" });
    return error("forma");
  }
  const r = canjearParaLaPersona(c.sql, c.cupos, { huella: h, persona }, ahora, () => enPausa(c));
  if (!r.ok) {
    if (r.motivo === "pausa") return apagado("pausa");
    if (FALLIDOS.has(r.motivo)) d.intentos.fallido(persona, p.ip);
    anotar(c, "llave-cupon", { resultado: r.motivo });
    return r.motivo === "cupon-vencido" ? error(r.motivo, { vence: r.vence }) : error(r.motivo);
  }
  anotar(c, "llave-cupon", r.repetido ? { resultado: "repetido" } : { resultado: "ok", lote: r.lote, sorteos: r.sorteosSumados });
  return { estado: 200, cuerpo: { repetido: r.repetido, sorteosSumados: r.sorteosSumados, sorteos: { ...sorteosDe(c.cupos, persona, ahora) } } };
};

/** La orden como la ve el sitio, la misma vista de `/v1/alta/orden` (sin el recargo del QR: con la llave no hay compra con QR). */
function vistaDeOrden(o: FilaOrden, destino: string): OrdenDeLaPersona {
  const usdc = usdcTexto(o.monto);
  const nota = notaDe(o.id);
  return { id: o.id, producto: o.producto, usdc, sorteos: o.sorteos, destino, nota, memoId: memoIdDe(o.id), enlace: enlaceDePago({ destino, usdc, nota }), vence: o.vence };
}

/**
 * Los productos que se venden con la llave: los de `PRECIOS` y los packs, menos el primer paquete (`alta`), que activa un alta del proveedor,
 * y con la llave no hay alta que activar. La orden (12) y lo que se atiende (14) miran la misma lista.
 */
function vendibleConLaLlave(precios: readonly Producto[] | null | undefined): Producto[] {
  return (precios ?? []).filter((x) => x.id !== "alta");
}

/** 11. La orden abierta de la persona para ese producto, o una nueva. */
const orden: ManejadorLlave = async (p, c) => {
  const d = c.comprado;
  const cobros = d?.cobros;
  if (!d || !cobros || !d.destino || !d.ventaAbierta()) return apagado("config");
  const destino = d.destino;
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const pedido = p.pedido as PedidoOrden;
  const elegido = vendibleConLaLlave(loQueSeVende(c.cfg)).find((x) => x.id === pedido.producto);
  if (!elegido) return error("producto");
  const producto: Producto | null = elegido.id === "sorteo" ? productoPorUnidad(elegido, pedido.cantidad) : pedido.cantidad === undefined ? elegido : null;
  if (!producto) return error("forma");
  // Un pago que todavía no se leyó no tiene que terminar en una orden nueva.
  if (d.lector && cobros.tieneOrdenSinPagar(s.carga.p, c.reloj())) await d.lector.leer();
  // Desde acá, sin esperas: la sesión, los frenos y crear la orden son una sola jugada.
  const ahora = c.reloj();
  const v = personaVigente(s.carga, new Personas(c.sql, c.cupos), ahora);
  if (!v.ok) return v.respuesta;
  const persona = v.fila.persona;
  const ajuste = (clave: string) => c.cupos.ajuste(clave);
  const frenado: { por: "pausa" | "bolsa" | null } = { por: null };
  const res = cobros.crearOrden(
    {
      usuario: persona,
      producto,
      conVidaMs: c.cfg.pagosCompra ? VIDA_PARA_PAGAR_MS : 0,
      // Solo para una orden nueva: la que ya está abierta se devuelve igual, como en `/v1/alta/orden`.
      freno: () => {
        if (d.fueraDelPiloto()) return "fuera-del-piloto";
        if (enPausa(c)) frenado.por = "pausa";
        else if (c.cupos.sinLugarParaVender(persona, ahora, limitesDeTitular(c.cfg, ajuste))) frenado.por = "bolsa";
        return frenado.por ? "altas-pausadas" : null;
      },
    },
    ahora,
  );
  if (!res.ok) {
    anotar(c, "llave-orden", { resultado: frenado.por ?? res.motivo });
    if (res.motivo === "altas-pausadas") return frenado.por === "bolsa" ? error("bolsa") : apagado("pausa");
    if (res.motivo === "venta-pausada" || res.motivo === "fuera-del-piloto") return error(res.motivo);
    // Sin recargo del QR no hay compra en curso que reemplazar: no debería pasar.
    throw new Error("orden-llave");
  }
  if (res.nueva) anotar(c, "llave-orden", { resultado: "nueva", producto: producto.id });
  try {
    d.alCrearOrden?.();
  } catch {
    // Sin la alarma, el pago se acredita igual cuando la persona vuelve a preguntar.
  }
  return { estado: 200, cuerpo: { orden: { ...vistaDeOrden(res.orden, destino) } } };
};

/** 12. Si la orden de la persona ya está pagada, después de leer los pagos nuevos. Solo lee. */
const pago: ManejadorLlave = async (p, c) => {
  const d = c.comprado;
  const cobros = d?.cobros;
  if (!d || !cobros || !d.lector) return apagado("config");
  const lector = d.lector;
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const id = normalizarOrden((p.pedido as PedidoPago).orden);
  if (!id) return error("forma");
  const personas = new Personas(c.sql, c.cupos);
  const antes = personaVigente(s.carga, personas, c.reloj());
  if (!antes.ok) return antes.respuesta;
  // Una orden de otra persona (o de una cuenta del proveedor) es lo mismo que una que no existe.
  const suya = cobros.orden(id);
  if (!suya || suya.usuario !== antes.fila.persona) return error("orden");
  const lectura = await lector.leer();
  const ahora = c.reloj();
  const v = personaVigente(s.carga, personas, ahora);
  if (!v.ok) return v.respuesta;
  const o = cobros.orden(id) as FilaOrden;
  if (estaCerrada(o)) return !lectura.ok && puedeHonrarse(o) ? error("red", { detalle: "horizon" }) : error("orden-cerrada");
  if (o.pagada === null) {
    if (!lectura.ok) return error("red", { detalle: "horizon" });
    const dados = o.producto === "sorteo" ? { sorteosDados: cobros.dadosDeOrden(id) } : {};
    return { estado: 200, cuerpo: { pagada: false, recibido: usdcTexto(cobros.recibido(id)), total: usdcTexto(o.monto), minimo: usdcTexto(cobros.minimoDeOrden(o)), ...dados } };
  }
  return { estado: 200, cuerpo: { pagada: true, sorteos: { ...sorteosDe(c.cupos, v.fila.persona, ahora) } } };
};

/**
 * 13. Lo que este portero atiende hoy con la llave, sin sesión: el cupón, si tiene los cupones y nada está en pausa, y la venta,
 * si además de eso crea órdenes y lee sus pagos, tiene algo que la llave pueda comprar (no solo el primer paquete), con la venta sin
 * pausar, la bolsa de sellos con lugar y la llave dentro del piloto
 * (que para la llave no depende de quién pregunta: la persona no tiene una cuenta G en la lista). Lo mismo que miran las otras tres, así que el sitio no
 * ofrece algo que el portero va a rechazar. Solo lee ajustes. Si lo que necesita no se pudo armar por una falla del objeto, 503
 * `apagado`: no se sabe, que no es lo mismo que no atender.
 */
const comprado: ManejadorLlave = (_p, c) => {
  if (c.compradoConFalla) return apagado("config");
  const d = c.comprado;
  const libre = !!d && !enPausa(c);
  const cupon = libre && !!d.cuponSecreto;
  const ajuste = (clave: string) => c.cupos.ajuste(clave);
  const abierta =
    libre && !!d.cobros && !!d.destino && !!d.lector && d.ventaAbierta() && ajuste(AJUSTE_VENTA_PAUSADA) !== "1" && !d.fueraDelPiloto() && vendibleConLaLlave(loQueSeVende(c.cfg)).length > 0;
  const venta = abierta && !c.cupos.sinLugarParaVender(null, c.reloj(), limitesDeTitular(c.cfg, ajuste));
  // `bolsa` (#570): este portero junta los sorteos de una persona y los de sus cuentas de antes unidas en una sola bolsa, que se
  // usa desde los dos caminos. Solo si unir puede salir de verdad (`porQueNoSeUne`), con la columna del pagador (sin ella no hay
  // bolsa) y sin la llave ni las altas en pausa: con eso el sitio ofrece la llave también a quien ya usaba su cuenta del
  // proveedor, sin que pierda nada. Sin el aviso, todo como antes. Un portero de antes no lo dice.
  const bolsa = porQueNoSeUne(c) === null && c.cupos.hayPagador && !enPausa(c);
  return { estado: 200, cuerpo: { cupon, venta, ...(bolsa ? { bolsa: true } : {}), ...(permisoSeAtiende(c) ? { permiso: true, ...(permisoSinLugar(c) ? { permisoSinLugar: true } : {}) } : {}) } };
};

/** Los manejadores de lo comprado con la llave, por ruta. */
export const MANEJADORES_DE_LO_COMPRADO = { cupon, orden, pago, comprado } as const;
