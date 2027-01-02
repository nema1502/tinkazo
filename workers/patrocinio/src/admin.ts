/**
 * La administración de las altas del portero de mainnet, con dos claves:
 *
 *   Con `CUPONES_TOKEN` (cupones y altas a mano; vive en la laptop para `scripts/cupones.mjs`):
 *     POST /v1/admin/cupones          {lote, codigos:[hasta 500], sorteos, dias, vence, usos}   200 {creados, repetidos}   400 techo
 *     GET  /v1/admin/cupones?lote=    200 {lote, creados, canjeados, cuentas, sorteosUsados, vence, anulado, anulados}
 *     POST /v1/admin/cupones/anular   {lote} | {codigo}                                         200 {anulados}
 *     POST /v1/admin/altas            {cuenta, sorteos, dias, ref}                              200 {ok, repetido, altaNueva, sorteos}
 *     POST /v1/admin/derechos         {cuenta, sorteos, dias, ref}                              200 {ok, repetido, sorteos}   409 fuera-del-libro
 *     POST /v1/admin/campanas/devolver {cuenta, evento, ref}                                   200 {ok, repetido, dados, usados, quitados}
 *          409 otra-cuenta   (se hace ANTES de devolver a mano la inscripción de una campaña: quita sus sorteos sin usar)
 *     POST /v1/admin/ordenes/pagada   {orden, metodo:"a-mano"|"qr-bs", ref}                     200 {ok, repetido}   404 orden
 *     POST /v1/admin/ordenes/cerrar   {orden, ref}                                              200 {ok, repetido, recibido, devolver}
 *          409 orden-pagada | sin-pagos   404 orden   502 red   (se cierra ANTES de devolver a mano lo recibido)
 *     GET  /v1/admin/sueltos          200 {sueltos:[…], parciales?:[…], horizon?:false}
 *     POST /v1/admin/sueltos/asignar  {operacion, orden} | {operacion, devuelto:true, ref}      200 {ok, pagada, sobrante} | {ok, repetido}
 *     POST /v1/admin/compras/piloto   {cuenta, accion:"sumar"|"sacar"}                          200 {ok, cuenta, enLista, cambio, total, todos?}   400 techo
 *     GET  /v1/admin/compras/piloto   200 {cuentas:[{cuenta, desde}], variable:[…], total, todos?}   (todos: true con COMPRAS_QR_PILOTO = "todos")
 *   Con `ADMIN_TOKEN` (operar, como las rutas de siempre):
 *     POST /v1/admin/altas/pausar | reanudar                                                    200 {pausadas}
 *     POST /v1/admin/ventas/pausar | reanudar                                                   200 {ventaPausada}
 *     POST /v1/admin/compras/cerrar   {compra, ref} | {usuario, ref}       200 {ok, repetido, compra, producto, motivo, cargada, reemplazadas}
 *     POST /v1/admin/compras/soltar   {ref}                                200 {ok, soltadas, reserva}
 *          404 compra   409 orden-con-pago | compra-pagada   502 red   (anula una compra con QR que no se pagó)
 *     POST /v1/admin/pagos/pausar | reanudar  {forma:"premio"|"retiro"|"compra"|"alta-premio"|"todas"}
 *          200 {pausadas:{premio, retiro, "alta-premio", compra?}}
 *          (pausa lo nuevo de esa forma sin desplegar: no corta sellos, sorteos ni el reenvío de lo ya reservado. Anda también con
 *          las variables de los pagos apagadas: la pausa queda en los ajustes y sobrevive a un despliegue)
 *     POST /v1/admin/pagos/tope  {presupuestoXlm?, rechazosPorDia?, altasPremioDia?}   200 {topeStroops, rechazosPorDia, altasPremioDia}
 *          400 techo (10 XLM, 100 y 300: más hay que desplegar)   (mueve en caliente los topes de los pagos)
 *     POST /v1/admin/regalos/huellas  {despues, cuantos}   200 {vistos, guardados, sinCorreo, pasajeras, repetidas, faltan, siguiente}
 *          409 relleno-en-curso
 *          (la huella del correo de los regalos de antes, para la llave de quien organiza: `llave/relleno-huellas.ts`)
 *     POST /v1/admin/llave/devolver   {hash, ref}          200 {ok, repetido, devueltos, sorteos}   404 sello
 *          409 no-fallo | no-pendiente | en-prueba | sin-consumo
 *          (devuelve a su persona lo que gastó un sello tardío con la llave que no volvió solo: `llave/devolver-a-mano.ts`. Solo con
 *          la llave prendida: apagada, esta ruta no existe)
 *     POST /v1/admin/llave/cuentas    {correo}             200 {cuentas:[{cuenta, estado, preparada, ultimoSello, perdida}]}
 *     POST /v1/admin/llave/perdida    {cuenta, correo}     200 {ok, repetido}   404 cuenta   409 otro-correo | creando
 *          (un aparato perdido: las cuentas de sellar de quien escribe desde ese correo, y marcar perdida una suya:
 *          `llave/perdida-a-mano.ts`. También solo con la llave prendida)
 *
 * La clave de operar no crea cupones ni da sorteos (devolver un sello con la llave solo repone lo que ese sello gastó, una vez), y
 * la de cupones no apaga ni pausa nada. Sin la clave de una ruta
 * cargada, esa ruta no existe (404, como las de administración de siempre). Solo en mainnet con `ALTAS=1`: en testnet
 * `/v1/admin/` sigue sin existir.
 *
 * Los códigos llegan en claro y acá se convierten en su huella: el código no se guarda ni se anota. Los techos van en el
 * código, aunque se filtre la clave de cupones: 500 usos de cupones nuevos (`TECHO_CUPONES_DIA`) y 500 sorteos que
 * prometen (`TECHO_SORTEOS_CUPONES_DIA`), 50 altas a mano y 500 sorteos dados a mano por día (UTC). Los sorteos de los
 * cupones y los dados a mano tienen techos aparte: con la clave filtrada, un día promete como mucho 1.000.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { type Altas, FORMA_LOTE, MAX_CODIGOS_POR_PEDIDO, SECRETO_MINIMO, huella, normalizar } from "./altas";
import { AJUSTE_VENTA_PAUSADA, type Cobros, type LectorDeCobros, normalizarOrden, usdcTexto } from "./cobros";
import { type ComprasQr, TECHO_PILOTO } from "./compras";
import { type Config, TECHO_ALTAS_PREMIO_DIA, TECHO_PAGOS_RECHAZADOS_DIA, TECHO_TOPE_PAGOS_STROOPS } from "./config";
import { largoDeclarado, leerCuerpoConTope } from "./cuerpo";
import { type Cupos, entre } from "./cupos";
import { json } from "./http";
import {
  AJUSTE_ALTAS_PREMIO_DIA,
  AJUSTE_PAUSA_COMPRA,
  AJUSTE_RECHAZOS_DIA,
  AJUSTE_TOPE_PAGOS,
  AJUSTES_DE_PAUSA,
  limitesDePagos,
  topeEnCaliente,
} from "./pagos-uso";
import type { Red } from "./red";
import { AJUSTE_PAUSA } from "./rutas-altas";
import type { Respuesta } from "./servicio";

/** Altas a mano nuevas por día (UTC). */
export const TECHO_ALTAS_DIA = 50;
/** Sorteos oficiales dados a mano por día (UTC). */
export const TECHO_SORTEOS_DIA = 500;
/** Las formas que se pausan con `pagos/pausar`. `todas` las junta. */
const FORMAS_DE_PAUSA = ["premio", "retiro", "alta-premio", "compra"] as const;
const AJUSTE_DE = { ...AJUSTES_DE_PAUSA, compra: AJUSTE_PAUSA_COMPRA };
const STROOPS_POR_XLM = 10_000_000;
/** Lo más corto que se acepta de una clave de administración. */
export const CLAVE_MINIMA = 32;
/** Un pedido de 500 códigos pesa unos 10 KB. */
const MAX_CUERPO = 64 * 1024;
/** El `ref` de un alta a mano: lo que la explica (`pruebas-internas`, `venta-qr-0001`). */
const FORMA_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** La forma del id de un evento de campaña: la misma que exigen el sitio, la sala y el acceso de quien organiza. */
const FORMA_EVENTO = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/u;
/** El id que Pollar le da a una persona, como lo muestra la exportación (`compras_qr.usuario`). */
const FORMA_USUARIO = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/;

export type AccionAdmin =
  | "cupones-crear"
  | "cupones-estado"
  | "cupones-anular"
  | "altas-admitir"
  | "altas-pausar"
  | "altas-reanudar"
  | "derechos-dar"
  | "campanas-devolver"
  | "ordenes-pagada"
  | "ordenes-cerrar"
  | "packs-quitar"
  | "sueltos-lista"
  | "sueltos-asignar"
  | "ventas-pausar"
  | "ventas-reanudar"
  | "piloto-cambiar"
  | "piloto-lista"
  | "compras-cerrar"
  | "compras-soltar"
  | "pagos-pausar"
  | "pagos-reanudar"
  | "pagos-tope"
  | "regalos-huellas"
  | "llave-devolver"
  | "llave-cuentas"
  | "llave-perdida"
  | "libro-huellas"
  | "llave-unir"
  | "llave-desunir"
  | "llave-formas"
  | "llave-soltar"
  | "llave-borrar-nombre";

/** El id de una operación de Horizon: un entero más grande que uno seguro de JavaScript, siempre en texto. */
const OPERACION = /^\d{1,30}$/;

type Registrar = (evento: string, datos?: Record<string, string | number>) => void;
const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });
const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

export interface DependenciasAdmin {
  cfg: Config;
  cupos: Cupos;
  altas: Altas;
  /** `CUPON_SECRETO`. Sin él (o corto) lo de cupones da `503 apagado`; admitir y pausar siguen. */
  cuponSecreto: string | null;
  /** Para saber si la cuenta que se admite ya existe en la red. */
  red: Pick<Red, "leerCuenta">;
  reloj?: () => number;
  registrar?: Registrar;
  /** Las órdenes y los pagos sueltos. Sin esto, lo de los pagos da `503 apagado`. */
  cobros?: Cobros | null;
  /** Quien lee los pagos en Horizon: la lista de sueltos lee antes lo nuevo. Sin él, lista lo que ya se sabía. */
  lector?: LectorDeCobros | null;
  /** Lo que se pagó en bolivianos por un pack con el QR del banco (`qr-pack/`) y si ya se cobró, o null si esa orden no se pagó así. */
  compraConQr?: (orden: string) => { bs: string; cobrada: boolean; usdc?: { monto: string; a: string } } | null;
  /** La compra con QR, para la lista del piloto. Sin esto, lo del piloto da `503 apagado`. */
  compras?: ComprasQr | null;
}

export class Administracion {
  private readonly reloj: () => number;
  private readonly registrar: Registrar;

  constructor(private readonly d: DependenciasAdmin) {
    this.reloj = d.reloj ?? (() => Date.now());
    this.registrar = d.registrar ?? (() => {});
  }

  private prendida(): boolean {
    return this.d.cfg.red === "mainnet" && this.d.cfg.altas;
  }

  private secreto(): string | null {
    const s = this.d.cuponSecreto;
    return typeof s === "string" && s.length >= SECRETO_MINIMO ? s : null;
  }

  async atender(accion: AccionAdmin, datos: unknown): Promise<Respuesta> {
    if (!this.prendida()) return r(503, { motivo: "apagado" });
    const o = objeto(datos);
    switch (accion) {
      case "cupones-crear":
        return this.crear(o);
      case "cupones-estado":
        return this.estadoDelLote(o);
      case "cupones-anular":
        return this.anular(o);
      case "altas-admitir":
        return this.admitir(o);
      case "altas-pausar":
      case "altas-reanudar": {
        const pausadas = accion === "altas-pausar";
        this.d.cupos.fijarAjuste(AJUSTE_PAUSA, pausadas ? "1" : "0", this.reloj());
        this.registrar(pausadas ? "alta-pausa" : "alta-reanudar", pausadas ? { motivo: "a-mano" } : {});
        return r(200, { pausadas });
      }
      case "derechos-dar":
        return this.dar(o);
      case "campanas-devolver":
        return this.devolverCampana(o);
      case "sueltos-lista":
        return this.sueltosLista();
      case "ordenes-cerrar":
        return this.cerrarOrden(o);
      case "packs-quitar":
        return this.quitarPack(o);
      case "ordenes-pagada":
      case "sueltos-asignar":
      case "ventas-pausar":
      case "ventas-reanudar":
        return this.pagos(accion, o);
      case "piloto-cambiar":
      case "piloto-lista":
        return this.piloto(accion, o);
      case "compras-cerrar":
        return this.cerrarCompra(o);
      case "compras-soltar":
        return this.soltarCompras(o);
      case "pagos-pausar":
      case "pagos-reanudar":
        return this.pausarPagos(accion === "pagos-pausar", o);
      case "pagos-tope":
        return this.topePagos(o);
      default:
        return r(404, { motivo: "accion" });
    }
  }

  /**
   * `POST /v1/admin/pagos/pausar` y `reanudar` `{forma}`: pausa o reanuda lo nuevo de una forma de pago (`premio`, `retiro`,
   * `compra` o `alta-premio`) o de todas a la vez (`todas`). Es un ajuste, no una variable: anda sin desplegar y también con las variables
   * de los pagos apagadas, así el portero puede quedar pausado antes de prender nada. No corta los sellos, los sorteos ni el
   * reenvío de lo que ya está reservado. Otra vez es lo mismo. La respuesta nombra la compra
   * si está prendida o si se pidió por su nombre. La bitácora lleva la forma y nada más.
   */
  private pausarPagos(pausar: boolean, o: Record<string, unknown>): Respuesta {
    const { forma } = o;
    const formas = forma === "todas" ? FORMAS_DE_PAUSA : FORMAS_DE_PAUSA.filter((f) => f === forma);
    if (formas.length === 0) return r(400, { motivo: "cuerpo" });
    const ahora = this.reloj();
    this.d.cupos.transaccion(() => {
      for (const f of formas) this.d.cupos.fijarAjuste(AJUSTE_DE[f], pausar ? "1" : "0", ahora);
    });
    this.registrar("pagos-pausa", { forma: String(forma), pausada: pausar ? 1 : 0 });
    const hoy = (f: (typeof FORMAS_DE_PAUSA)[number]) => this.d.cupos.ajuste(AJUSTE_DE[f]) === "1";
    const compra = this.d.cfg.pagosCompra || forma === "compra" ? { compra: hoy("compra") } : {};
    return r(200, { pausadas: { premio: hoy("premio"), retiro: hoy("retiro"), "alta-premio": hoy("alta-premio"), ...compra } });
  }

  /**
   * `POST /v1/admin/pagos/tope` `{presupuestoXlm?, rechazosPorDia?, altasPremioDia?}`: mueve en caliente los topes de los pagos,
   * los que valen mientras no se despliegue otra cosa. El presupuesto de las comisiones va en XLM (hasta 10), los pagos que la
   * red rechazó por forma y por día (hasta 100) y las altas de quien ganó por día (hasta 300). Más que su techo da `400 techo`
   * y no se escribe nada, tampoco de los otros campos. Contesta los topes que quedan vigentes.
   */
  private topePagos(o: Record<string, unknown>): Respuesta {
    const { presupuestoXlm, rechazosPorDia, altasPremioDia } = o;
    if (presupuestoXlm === undefined && rechazosPorDia === undefined && altasPremioDia === undefined) return r(400, { motivo: "cuerpo" });
    const cambios: Array<[clave: string, valor: number]> = [];
    if (presupuestoXlm !== undefined) {
      const stroops = typeof presupuestoXlm === "number" && Number.isFinite(presupuestoXlm) ? Math.round(presupuestoXlm * STROOPS_POR_XLM) : 0;
      if (!Number.isSafeInteger(stroops) || stroops < 1) return r(400, { motivo: "cuerpo" });
      if (stroops > TECHO_TOPE_PAGOS_STROOPS) return r(400, { motivo: "techo", que: "presupuesto", max: TECHO_TOPE_PAGOS_STROOPS / STROOPS_POR_XLM });
      cambios.push([AJUSTE_TOPE_PAGOS, stroops]);
    }
    const enteros: Array<[valor: unknown, clave: string, techo: number, que: string]> = [
      [rechazosPorDia, AJUSTE_RECHAZOS_DIA, TECHO_PAGOS_RECHAZADOS_DIA, "rechazos"],
      [altasPremioDia, AJUSTE_ALTAS_PREMIO_DIA, TECHO_ALTAS_PREMIO_DIA, "altas"],
    ];
    for (const [valor, clave, techo, que] of enteros) {
      if (valor === undefined) continue;
      if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 1) return r(400, { motivo: "cuerpo" });
      if (valor > techo) return r(400, { motivo: "techo", que, max: techo });
      cambios.push([clave, valor]);
    }
    const ahora = this.reloj();
    this.d.cupos.transaccion(() => {
      for (const [clave, valor] of cambios) this.d.cupos.fijarAjuste(clave, String(valor), ahora);
    });
    const vigentes = {
      topeStroops: limitesDePagos(this.d.cfg, (k) => this.d.cupos.ajuste(k)).topePagos,
      rechazosPorDia: limitesDePagos(this.d.cfg, (k) => this.d.cupos.ajuste(k)).rechazosPorDia,
      altasPremioDia: topeEnCaliente(this.d.cupos.ajuste(AJUSTE_ALTAS_PREMIO_DIA), this.d.cfg.altasPremioDia, TECHO_ALTAS_PREMIO_DIA),
    };
    this.registrar("pagos-tope", vigentes);
    return r(200, vigentes);
  }

  /**
   * La lista del piloto de la compra con QR: `sumar` o `sacar` una cuenta G…, y la lista. Las de `COMPRAS_QR_PILOTO`
   * vienen aparte (`variable`) y se cambian cambiando la variable. Con `COMPRAS_QR_PILOTO = "todos"` las dos respuestas
   * suman `todos: true`: la compra está abierta a cualquier cuenta y la lista no frena a nadie. Sacar a alguien no toca lo
   * que ya está en camino: su permiso de terminar sigue. Sumar más allá de `TECHO_PILOTO` da `400 techo`. La bitácora no
   * lleva la cuenta.
   */
  private piloto(accion: AccionAdmin, o: Record<string, unknown>): Respuesta {
    const compras = this.d.compras;
    if (!compras) return r(503, { motivo: "apagado", detalle: "config" });
    const total = () => new Set([...compras.piloto().map((x) => x.cuenta), ...this.d.cfg.comprasQrPiloto]).size;
    const todos = this.d.cfg.comprasQrTodos ? { todos: true } : {};
    if (accion === "piloto-lista") return r(200, { cuentas: compras.piloto(), variable: [...this.d.cfg.comprasQrPiloto].sort(), total: total(), ...todos });
    const { cuenta } = o;
    if (typeof cuenta !== "string" || !StrKey.isValidEd25519PublicKey(cuenta) || (o.accion !== "sumar" && o.accion !== "sacar")) return r(400, { motivo: "cuerpo" });
    const ahora = this.reloj();
    if (o.accion === "sumar") {
      const res = this.d.cupos.transaccion(() => compras.sumarPiloto(cuenta, ahora));
      if (!res.ok) return res.motivo === "techo" ? r(400, { motivo: "techo", que: "piloto", max: TECHO_PILOTO }) : r(400, { motivo: "cuerpo" });
      if (res.cambio) this.registrar("admin-piloto", { accion: "sumar", total: total() });
      return r(200, { ok: true, cuenta, enLista: true, cambio: res.cambio, total: total(), ...todos });
    }
    const res = this.d.cupos.transaccion(() => compras.sacarPiloto(cuenta));
    if (res.cambio) this.registrar("admin-piloto", { accion: "sacar", total: total() });
    return r(200, { ok: true, cuenta, enLista: compras.enPiloto(cuenta), cambio: res.cambio, total: total(), ...todos });
  }

  /**
   * `POST /v1/admin/compras/cerrar` `{compra, ref}` o `{usuario, ref}`: anula una compra con QR que no se pagó
   * (`ComprasQr.anular`), por su número o la que esa persona tiene en curso. Es lo que suelta el recargo de una compra
   * que se cargó y nunca tuvo QR, y la reserva de una que quedó a medias. Si la compra tiene órdenes sin pagar, primero
   * se leen los pagos nuevos: con Horizon caído, `502 red` y no se anula a ciegas una orden que pudo quedar pagada. Otra
   * vez es lo mismo (`repetido`). `404 compra`, `409 orden-con-pago` (una orden suya recibió algo: se resuelve antes con
   * los sueltos o cerrando esa orden) y `409 compra-pagada`. La bitácora no lleva la persona.
   */
  private async cerrarCompra(o: Record<string, unknown>): Promise<Respuesta> {
    const compras = this.d.compras;
    if (!compras) return r(503, { motivo: "apagado", detalle: "config" });
    const { compra, usuario, ref } = o;
    const porNumero = compra !== undefined;
    if (porNumero === (usuario !== undefined) || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
    if (porNumero ? !entre(compra, 1, Number.MAX_SAFE_INTEGER) : typeof usuario !== "string" || !FORMA_USUARIO.test(usuario)) return r(400, { motivo: "cuerpo" });
    const antes = porNumero ? compras.porId(compra as number) : compras.activa(usuario as string, this.reloj());
    if (!antes) return r(404, { motivo: "compra" });
    const sinPagar = () => {
      const c = compras.porId(antes.id);
      return c !== null && c.cerrada === null && compras.ordenesSinPagarDe(c.id).length > 0;
    };
    const leido = sinPagar();
    if (leido && !(this.d.lector && (await this.d.lector.leer()).ok)) return r(502, { motivo: "red" });

    // Desde acá, sin await: mirar y anular es una sola jugada.
    const ahora = this.reloj();
    const res = this.d.cupos.transaccion(() => {
      // Una orden atada que nació mientras se esperaba no se leyó: que se pida otra vez.
      if (!leido && sinPagar()) return { ok: false as const, motivo: "red" as const };
      return compras.anular(antes.id, ahora, ref);
    });
    if (!res.ok) return res.motivo === "compra" ? r(404, { motivo: "compra" }) : res.motivo === "red" ? r(502, { motivo: "red" }) : r(409, { motivo: res.motivo });
    const c = res.compra;
    if (!res.repetido) this.registrar("admin-compra", { accion: "anulada", producto: c.producto, cargada: c.cargada !== null ? 1 : 0, reemplazadas: res.reemplazadas });
    return r(200, { ok: true, repetido: res.repetido, compra: c.id, producto: c.producto, motivo: c.motivo, cargada: c.cargada !== null, reemplazadas: res.reemplazadas });
  }

  /**
   * `POST /v1/admin/compras/soltar` `{ref}`: suelta de una vez todas las compras con QR sin cargar (`ComprasQr.soltarSinCargar`),
   * así su reserva vuelve enseguida para los canjes. Las cargadas no se tocan. Anda con la venta cerrada. Otra vez no
   * cambia nada (`soltadas: 0`). La bitácora lleva solo las cifras.
   */
  private soltarCompras(o: Record<string, unknown>): Respuesta {
    const compras = this.d.compras;
    if (!compras) return r(503, { motivo: "apagado", detalle: "config" });
    if (typeof o.ref !== "string" || !FORMA_REF.test(o.ref)) return r(400, { motivo: "cuerpo" });
    const ahora = this.reloj();
    const res = this.d.cupos.transaccion(() => compras.soltarSinCargar(ahora));
    if (res.soltadas > 0) this.registrar("admin-compra", { accion: "soltadas", soltadas: res.soltadas, reserva: res.reserva });
    return r(200, { ok: true, soltadas: res.soltadas, reserva: res.reserva });
  }

  /** Los códigos llegan en claro: se normalizan, se convierten en huella y recién ahí se escriben, todos o ninguno. */
  private async crear(o: Record<string, unknown>): Promise<Respuesta> {
    const secreto = this.secreto();
    if (!secreto) return r(503, { motivo: "apagado", detalle: "config" });
    const { codigos } = o;
    if (!Array.isArray(codigos) || codigos.length < 1 || codigos.length > MAX_CODIGOS_POR_PEDIDO) return r(400, { motivo: "cuerpo" });
    const normales = codigos.map((c) => normalizar(c));
    if (normales.some((c) => c === null)) return r(400, { motivo: "cuerpo", detalle: "codigo" });
    const usos = o.usos === undefined ? 1 : o.usos;
    if (typeof o.lote !== "string" || typeof o.sorteos !== "number" || typeof o.dias !== "number" || typeof o.vence !== "number" || typeof usos !== "number") return r(400, { motivo: "cuerpo" });
    const huellas = await Promise.all((normales as string[]).map((c) => huella(c, secreto)));
    const res = this.d.altas.crearCupones({ lote: o.lote, huellas, sorteos: o.sorteos, dias: o.dias, vence: o.vence, usos }, this.reloj());
    if (!res.ok) return r(400, { motivo: res.motivo });
    this.registrar("admin-cupones", { lote: o.lote, creados: res.creados, repetidos: res.repetidos });
    return r(200, { creados: res.creados, repetidos: res.repetidos });
  }

  private estadoDelLote(o: Record<string, unknown>): Respuesta {
    if (typeof o.lote !== "string" || !FORMA_LOTE.test(o.lote)) return r(400, { motivo: "cuerpo" });
    const e = this.d.altas.estadoDelLote(o.lote);
    return e ? r(200, { ...e }) : r(404, { motivo: "lote" });
  }

  private async anular(o: Record<string, unknown>): Promise<Respuesta> {
    const porLote = o.lote !== undefined;
    if (porLote === (o.codigo !== undefined)) return r(400, { motivo: "cuerpo" });
    if (porLote) {
      if (typeof o.lote !== "string" || !FORMA_LOTE.test(o.lote)) return r(400, { motivo: "cuerpo" });
      const { anulados } = this.d.altas.anular({ lote: o.lote });
      this.registrar("admin-anular", { por: "lote", lote: o.lote, anulados });
      return r(200, { anulados });
    }
    const secreto = this.secreto();
    if (!secreto) return r(503, { motivo: "apagado", detalle: "config" });
    const codigo = normalizar(o.codigo);
    if (!codigo) return r(400, { motivo: "forma" });
    const { anulados } = this.d.altas.anular({ huella: await huella(codigo, secreto) });
    this.registrar("admin-anular", { por: "codigo", anulados });
    return r(200, { anulados });
  }

  /**
   * Admite una cuenta que ya existe (la de quien mantiene el proyecto, una venta por QR): la mete en el libro y le da
   * sus sorteos con `ref` `admin:<ref>`. Primero se espera a la red (si la cuenta ya existe) y después se escribe todo de
   * una vez, sin `await` en el medio.
   */
  private async admitir(o: Record<string, unknown>): Promise<Respuesta> {
    const { cuenta, sorteos, dias, ref } = o;
    if (typeof cuenta !== "string" || !StrKey.isValidEd25519PublicKey(cuenta)) return r(400, { motivo: "cuerpo" });
    if (!entre(sorteos, 1, TECHO_SORTEOS_DIA) || !entre(dias, 1, 3650) || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
    let abierta = false;
    try {
      abierta = (await this.d.red.leerCuenta(cuenta)) !== null;
    } catch {
      // Sin red se toma como que no existe: lo peor es contarla de más en el piso.
      abierta = false;
    }
    const ahora = this.reloj();
    const res = this.d.altas.admitirAMano({ cuenta, sorteos, dias, ref, abierta, techoAltas: TECHO_ALTAS_DIA, techoSorteos: TECHO_SORTEOS_DIA }, ahora);
    if (!res.ok) return res.motivo === "ref-usado" ? r(409, { motivo: "ref-usado" }) : r(400, { motivo: "techo", que: res.motivo === "techo-altas" ? "altas" : "sorteos" });
    if (!res.repetido) this.registrar("admin-alta", { sorteos, dias, altaNueva: res.altaNueva ? 1 : 0 });
    // De una cuenta de antes unida, la bolsa de su persona: el mismo número que ve ella (#570).
    const q = this.d.cupos.quedanDeLaCuenta(cuenta, ahora);
    return r(200, { ok: true, repetido: res.repetido, altaNueva: res.altaNueva, sorteos: { quedan: q.quedan, proximoVence: q.proximoVence } });
  }

  /**
   * Sorteos a mano para una cuenta que ya está en el libro (`cupones.mjs dar`), con `ref` `admin:<ref>` y el techo de
   * sorteos dados a mano del día.
   */
  private dar(o: Record<string, unknown>): Respuesta {
    const { cuenta, sorteos, dias, ref } = o;
    if (typeof cuenta !== "string" || !StrKey.isValidEd25519PublicKey(cuenta)) return r(400, { motivo: "cuerpo" });
    if (!entre(sorteos, 1, TECHO_SORTEOS_DIA) || !entre(dias, 1, 3650) || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
    const ahora = this.reloj();
    const res = this.d.altas.darAMano({ cuenta, sorteos, dias, ref, techoSorteos: TECHO_SORTEOS_DIA }, ahora);
    if (!res.ok) return res.motivo === "techo-sorteos" ? r(400, { motivo: "techo", que: "sorteos" }) : r(409, { motivo: res.motivo });
    if (!res.repetido) this.registrar("admin-derechos", { sorteos, dias });
    // De una cuenta de antes unida, la bolsa de su persona: el mismo número que ve ella (#570).
    const q = this.d.cupos.quedanDeLaCuenta(cuenta, ahora);
    return r(200, { ok: true, repetido: res.repetido, sorteos: { quedan: q.quedan, proximoVence: q.proximoVence } });
  }

  /**
   * La inscripción de una campaña que se va a devolver (`scripts/devolver-inscripcion.mjs`): quita los sorteos sin usar que dio
   * su acceso, deja el evento sin volver a dar acceso, y dice cuántos se dieron y cuántos se usaron, para descontarlos de lo que
   * se devuelve. Repetirlo no cambia nada.
   */
  private devolverCampana(o: Record<string, unknown>): Respuesta {
    const { cuenta, evento, ref } = o;
    if (typeof cuenta !== "string" || !StrKey.isValidEd25519PublicKey(cuenta)) return r(400, { motivo: "cuerpo" });
    if (typeof evento !== "string" || !FORMA_EVENTO.test(evento) || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
    const res = this.d.altas.devolverOrganizadora({ cuenta, evento, ref }, this.reloj());
    if (!res.ok) return r(409, { motivo: res.motivo });
    if (!res.repetido) this.registrar("admin-campana-devuelta", { dados: res.dados, usados: res.usados });
    return r(200, { ok: true, repetido: res.repetido, dados: res.dados, usados: res.usados, quitados: res.quitados });
  }

  /**
   * `GET /v1/admin/sueltos`: primero lee los pagos nuevos (nadie tiene que haber tocado «Ya pagué»), y después los pagos
   * sueltos sin resolver y, si hay, las órdenes pagadas a medias (`parciales`, vencidas o no, sin la persona), que no
   * están en los sueltos porque lo que llegó ya está atado a su orden. Si Horizon no contestó, `horizon: false` y lo que
   * ya se sabía.
   */
  private async sueltosLista(): Promise<Respuesta> {
    const cobros = this.d.cobros;
    if (!cobros) return r(503, { motivo: "apagado", detalle: "config" });
    const lectura = this.d.lector ? await this.d.lector.leer() : { ok: true };
    const parciales = cobros.parciales(this.reloj());
    return r(200, { sueltos: cobros.sueltos(), ...(parciales.length ? { parciales } : {}), ...(lectura.ok ? {} : { horizon: false }) });
  }

  /**
   * `POST /v1/admin/ordenes/cerrar`: cierra una orden pagada a medias para devolver lo recibido, y dice qué devolver y a
   * quién. Primero lee los pagos nuevos: si la orden ya se completó no se cierra (`409 orden-pagada`), y con Horizon caído
   * tampoco (`502 red`): no se cierra a ciegas una orden que pudo quedar pagada. Lo que llegue después va a los sueltos.
   */
  private async cerrarOrden(o: Record<string, unknown>): Promise<Respuesta> {
    const cobros = this.d.cobros;
    if (!cobros) return r(503, { motivo: "apagado", detalle: "config" });
    const orden = normalizarOrden(o.orden);
    const { ref } = o;
    if (!orden || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
    if (this.d.lector && !(await this.d.lector.leer()).ok) return r(502, { motivo: "red" });
    const res = cobros.cerrar({ orden, ref });
    if (!res.ok) return res.motivo === "orden" ? r(404, { motivo: "orden" }) : r(409, { motivo: res.motivo });
    if (!res.repetido) this.registrar("admin-cerrada", { producto: cobros.orden(orden)?.producto ?? "?" });
    return r(200, { ok: true, repetido: res.repetido, recibido: usdcTexto(res.recibido), devolver: res.devolver.map((p) => ({ operacion: p.operacion, de: p.de, cantidad: usdcTexto(p.monto), tx: p.tx })) });
  }

  /**
   * `POST /v1/admin/packs/quitar` `{orden, ref}`: quita un pack sin usar para devolver lo pagado, dentro de los 7 días. Va antes de mandar la
   * plata, que la manda una persona. Contesta cuánto y en qué moneda, y `a` qué cuenta si se pagó con lo que esa persona ya tenía en la suya. Otra vez es `repetido`. `404 orden`, `409 sin-pack` (no se pagó, o no es un
   * pack), `409 usado` (ya se hizo un sorteo con él), `409 fuera-de-plazo` y `409 sin-cobrar`: se pagó con el QR y se dio antes de cobrarlo, así que
   * todavía no hay nada que devolver.
   */
  private quitarPack(o: Record<string, unknown>): Respuesta {
    const cobros = this.d.cobros;
    if (!cobros) return r(503, { motivo: "apagado", detalle: "config" });
    const id = normalizarOrden(o.orden);
    const { ref } = o;
    if (!id || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
    const orden = cobros.orden(id);
    if (!orden) return r(404, { motivo: "orden" });
    const conQr = this.d.compraConQr?.(id) ?? null;
    if (conQr && !conQr.cobrada && this.d.cupos.packs.deLaOrden(id) !== null) return r(409, { motivo: "sin-cobrar" });
    const res = this.d.cupos.transaccion(() => this.d.cupos.packs.quitar(id, ref, this.reloj()));
    if (!res.ok) return r(409, { motivo: res.motivo });
    if (!res.repetido) this.registrar("admin-pack", { accion: "quitado", producto: orden.producto });
    const enDolares = cobros.recibido(id);
    return r(200, { ok: true, repetido: res.repetido, ...(conQr?.usdc ? { devolver: conQr.usdc.monto, moneda: "USDC", a: conQr.usdc.a } : conQr ? { devolver: conQr.bs, moneda: "BOB" } : { devolver: enDolares > 0 ? usdcTexto(enDolares) : null, moneda: "USDC" }) });
  }

  /** Las órdenes pagadas por fuera, los pagos sueltos y la venta pausada. */
  private pagos(accion: AccionAdmin, o: Record<string, unknown>): Respuesta {
    const cobros = this.d.cobros;
    if (!cobros) return r(503, { motivo: "apagado", detalle: "config" });
    const ahora = this.reloj();
    switch (accion) {
      case "ordenes-pagada": {
        const orden = normalizarOrden(o.orden);
        const { metodo, ref } = o;
        if (!orden || (metodo !== "a-mano" && metodo !== "qr-bs") || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
        const res = cobros.marcarPagadaAMano({ orden, metodo, ref, techoAltas: TECHO_ALTAS_DIA, techoSorteos: TECHO_SORTEOS_DIA }, ahora);
        if (!res.ok) return res.motivo === "orden" ? r(404, { motivo: "orden" }) : res.motivo === "orden-cerrada" ? r(409, { motivo: "orden-cerrada" }) : r(400, { motivo: "techo", que: res.motivo === "techo-altas" ? "altas" : "sorteos" });
        if (!res.repetido) this.registrar("admin-pagada", { metodo, producto: cobros.orden(orden)?.producto ?? "?" });
        return r(200, { ok: true, repetido: res.repetido });
      }
      case "sueltos-asignar": {
        const { operacion, orden, devuelto, ref } = o;
        if (typeof operacion !== "string" || !OPERACION.test(operacion)) return r(400, { motivo: "cuerpo" });
        if (devuelto === true) {
          if (orden !== undefined || typeof ref !== "string" || !FORMA_REF.test(ref)) return r(400, { motivo: "cuerpo" });
          const res = cobros.devolver({ operacion, ref });
          if (!res.ok) return res.motivo === "suelto" ? r(404, { motivo: "suelto" }) : r(409, { motivo: "ya-resuelto", estado: res.estado });
          if (!res.repetido) this.registrar("admin-suelto", { accion: "devuelto" });
          return r(200, { ok: true, repetido: res.repetido });
        }
        const id = normalizarOrden(orden);
        if (devuelto !== undefined || !id) return r(400, { motivo: "cuerpo" });
        const res = cobros.asignar({ operacion, orden: id }, ahora);
        if (!res.ok) return res.motivo === "ya-resuelto" ? r(409, { motivo: "ya-resuelto", estado: res.estado }) : res.motivo === "suelto" || res.motivo === "orden" ? r(404, { motivo: res.motivo }) : r(409, { motivo: res.motivo });
        this.registrar("admin-suelto", { accion: "asignado", pagada: res.pagada ? 1 : 0 });
        return r(200, { ok: true, pagada: res.pagada, sobrante: usdcTexto(res.sobrante) });
      }
      case "ventas-pausar":
      case "ventas-reanudar": {
        const ventaPausada = accion === "ventas-pausar";
        this.d.cupos.fijarAjuste(AJUSTE_VENTA_PAUSADA, ventaPausada ? "1" : "0", ahora);
        this.registrar("venta-pausa", { pausada: ventaPausada ? 1 : 0 });
        return r(200, { ventaPausada });
      }
      default:
        return r(404, { motivo: "accion" });
    }
  }

  /**
   * Para `/v1/patrocinio/estado`: altas de las últimas 24 horas y cupones canjeados y creados hoy (UTC). Con los pagos,
   * también cuántos pagos sueltos quedan sin resolver y si la venta está pausada. Sin cuentas.
   */
  resumen(): Record<string, number | boolean> {
    if (!this.prendida()) return {};
    const base = this.d.altas.resumen(this.reloj());
    const cobros = this.d.cobros;
    return cobros ? { ...base, pagosSueltos: cobros.sueltosSinResolver(), ventaPausada: this.d.cupos.ajuste(AJUSTE_VENTA_PAUSADA) === "1" } : base;
  }
}

/** Si `dado` es `secreto`, comparando las huellas de los dos byte por byte sin cortar antes. */
export async function claveIgual(dado: string, secreto: string): Promise<boolean> {
  if (!dado || secreto.length < CLAVE_MINIMA) return false;
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([h(dado), h(secreto)]);
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= (a[i] as number) ^ (b[i] as number);
  return diferencia === 0;
}

/** `soloConLlave`: la ruta existe solo con la llave de quien organiza prendida. Apagada, contesta como una que no existe. */
const RUTAS: Record<string, { clave: "cupones" | "operar"; metodos: Partial<Record<string, AccionAdmin>>; soloConLlave?: true }> = {
  "/v1/admin/cupones": { clave: "cupones", metodos: { POST: "cupones-crear", GET: "cupones-estado" } },
  "/v1/admin/cupones/anular": { clave: "cupones", metodos: { POST: "cupones-anular" } },
  "/v1/admin/altas": { clave: "cupones", metodos: { POST: "altas-admitir" } },
  "/v1/admin/altas/pausar": { clave: "operar", metodos: { POST: "altas-pausar" } },
  "/v1/admin/altas/reanudar": { clave: "operar", metodos: { POST: "altas-reanudar" } },
  "/v1/admin/derechos": { clave: "cupones", metodos: { POST: "derechos-dar" } },
  "/v1/admin/campanas/devolver": { clave: "cupones", metodos: { POST: "campanas-devolver" } },
  "/v1/admin/ordenes/pagada": { clave: "cupones", metodos: { POST: "ordenes-pagada" } },
  "/v1/admin/ordenes/cerrar": { clave: "cupones", metodos: { POST: "ordenes-cerrar" } },
  "/v1/admin/packs/quitar": { clave: "cupones", metodos: { POST: "packs-quitar" } },
  "/v1/admin/sueltos": { clave: "cupones", metodos: { GET: "sueltos-lista" } },
  "/v1/admin/sueltos/asignar": { clave: "cupones", metodos: { POST: "sueltos-asignar" } },
  "/v1/admin/ventas/pausar": { clave: "operar", metodos: { POST: "ventas-pausar" } },
  "/v1/admin/ventas/reanudar": { clave: "operar", metodos: { POST: "ventas-reanudar" } },
  "/v1/admin/compras/piloto": { clave: "cupones", metodos: { POST: "piloto-cambiar", GET: "piloto-lista" } },
  "/v1/admin/compras/cerrar": { clave: "operar", metodos: { POST: "compras-cerrar" } },
  "/v1/admin/compras/soltar": { clave: "operar", metodos: { POST: "compras-soltar" } },
  "/v1/admin/pagos/pausar": { clave: "operar", metodos: { POST: "pagos-pausar" } },
  "/v1/admin/pagos/reanudar": { clave: "operar", metodos: { POST: "pagos-reanudar" } },
  "/v1/admin/pagos/tope": { clave: "operar", metodos: { POST: "pagos-tope" } },
  // El relleno de las huellas de los regalos de antes, para la llave de quien organiza (`llave/relleno-huellas.ts`): lo atiende el
  // objeto con el proveedor y el secreto del correo, no `Administracion`.
  "/v1/admin/regalos/huellas": { clave: "operar", metodos: { POST: "regalos-huellas" } },
  // Un sello tardío con la llave que no volvió solo (`llave/devolver-a-mano.ts`): también lo atiende el objeto.
  "/v1/admin/llave/devolver": { clave: "operar", metodos: { POST: "llave-devolver" }, soloConLlave: true },
  // Un aparato perdido que su dueña no puede marcar (`llave/perdida-a-mano.ts`). Las dos por POST: el correo no va en la dirección.
  "/v1/admin/llave/cuentas": { clave: "operar", metodos: { POST: "llave-cuentas" }, soloConLlave: true },
  "/v1/admin/llave/perdida": { clave: "operar", metodos: { POST: "llave-perdida" }, soloConLlave: true },
  // Las cuentas de antes (18-dic): el relleno del libro, que se corre antes de unir (`llave/relleno-libro.ts`), y unir o deshacer
  // a mano para quien escribe desde su correo (`llave/uniones-a-mano.ts`). Los atiende el objeto.
  "/v1/admin/libro/huellas": { clave: "operar", metodos: { POST: "libro-huellas" } },
  "/v1/admin/llave/unir": { clave: "operar", metodos: { POST: "llave-unir" }, soloConLlave: true },
  "/v1/admin/llave/desunir": { clave: "operar", metodos: { POST: "llave-desunir" }, soloConLlave: true },
  // Con qué se entra a la cuenta de un correo, y deshacer una unión equivocada (`llave/formas-a-mano.ts`). Lo atiende el objeto.
  "/v1/admin/llave/formas": { clave: "operar", metodos: { POST: "llave-formas" }, soloConLlave: true },
  "/v1/admin/llave/soltar": { clave: "operar", metodos: { POST: "llave-soltar" }, soloConLlave: true },
  // El nombre cifrado de quien entra con la huella (`llave/quien-entra.ts`), si pide que se borre.
  "/v1/admin/llave/borrar-nombre": { clave: "operar", metodos: { POST: "llave-borrar-nombre" }, soloConLlave: true },
};

/**
 * La puerta del Worker para `/v1/admin/*`: solo en mainnet (fuera de mainnet, o fuera de `/v1/admin/`, devuelve null y
 * la ruta sigue sin existir). Mira la clave de la ruta, el método y el cuerpo, y le pasa el pedido al objeto con
 * `llamar`. Sin CORS: no se llama desde el navegador.
 */
export async function atenderAdmin(
  request: Request,
  env: { ADMIN_TOKEN?: string | undefined; CUPONES_TOKEN?: string | undefined },
  cfg: Config,
  llamar: (accion: AccionAdmin, datos: unknown) => Promise<Respuesta>,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (cfg.red !== "mainnet" || !url.pathname.startsWith("/v1/admin/")) return null;
  const ruta = RUTAS[url.pathname];
  if (!ruta || (ruta.soloConLlave && !cfg.llave.activa)) return json({ motivo: "no-existe" }, 404);
  const operar = env.ADMIN_TOKEN ?? "";
  const cupones = env.CUPONES_TOKEN ?? "";
  const secreto = ruta.clave === "cupones" ? cupones : operar;
  if (secreto.length < CLAVE_MINIMA) return json({ motivo: "no-existe" }, 404);
  const dado = /^Bearer (\S{1,512})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  if (!(await claveIgual(dado, secreto))) return json({ motivo: "clave" }, 401);
  // Dos claves iguales son una sola: la de operar daría sorteos. Lo de cupones no se atiende hasta separarlas.
  if (ruta.clave === "cupones" && cupones === operar) return json({ motivo: "apagado", detalle: "claves-iguales" }, 503);
  const accion = ruta.metodos[request.method];
  if (!accion) return json({ motivo: "metodo" }, 405);

  let datos: unknown = {};
  if (request.method === "GET") datos = { lote: url.searchParams.get("lote") };
  else {
    if ((largoDeclarado(request) ?? 0) > MAX_CUERPO) return json({ motivo: "cuerpo" }, 400);
    // De a pedazos y con tope: sin `Content-Length`, o con uno que no es un número, tampoco se lee de más.
    const texto = await leerCuerpoConTope(request, MAX_CUERPO);
    if (texto === null) return json({ motivo: "cuerpo" }, 400);
    if (texto.trim()) {
      try {
        datos = JSON.parse(texto);
      } catch {
        return json({ motivo: "cuerpo" }, 400);
      }
    }
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) return json({ motivo: "cuerpo" }, 400);
  }
  try {
    const res = await llamar(accion, datos);
    return json(res.cuerpo, res.estado);
  } catch {
    // Sin el error: podría llevar algo del pedido (un código). El objeto anota lo suyo.
    return json({ motivo: "interno" }, 500);
  }
}
