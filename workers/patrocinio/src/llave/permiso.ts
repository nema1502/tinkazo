/**
 * El permiso por horas de la cuenta de sellar (issue 850, ruta 15). Nace apagado (`LLAVE_PERMISO`): sin él, la ruta no existe.
 *
 *   POST /v1/llave/permiso  {cuenta, func, auth}, con la sesión de la persona
 *     200 {estado:"abierto", hash?} (ya está en la cuenta) | {estado:"enviado", hash} (la red lo tomó y todavía no entró)
 *     400 forma | no-permitida {razon} | vencimiento | firma {razon}   401 sesion   402 sin-sorteos {vencieron}   403 ajena |
 *     llave-desconocida | llave-perdida | bloqueada   409 cuenta-alterada | firma-vieja   429 tope-persona | ip
 *     502 red {detalle} | fallo-en-red   503 bolsa | ocupado | archivado | apagado pausa
 *
 * Lo que se acepta es una sola cosa: que la persona de la sesión, con la huella de su cuenta, abra o renueve el permiso que arma
 * `llamadaDelPermiso`, byte a byte: solo para el contrato oficial del sorteo, con un solo firmante Ed25519 del verificador publicado
 * y con un vencimiento de unas doce horas como mucho. Ninguna otra llamada a la cuenta se firma ni se paga.
 *
 * El orden, de lo más barato a lo más caro:
 *  a. Los interruptores y el freno de pedidos por conexión, en memoria.
 *  b. La forma y la lista blanca, sin red (`leerPedidoDePermiso`).
 *  c. La sesión, la cuenta (activa y de esa persona) y la firma de la passkey, sin red.
 *  d. Que la persona tenga sorteos para usar, su tope del día y que no haya otro permiso suyo en el aire, con la base.
 *  e. El último ledger: el vencimiento de la firma y el del permiso.
 *  f. El control en vivo de la cuenta. Si la llave ya tiene un permiso que dura lo pedido, se contesta sin mandar ni pagar nada.
 *  g. Con una selladora: la simulación con la autorización exigida, los recursos con tope, la interna revisada entera, y la reserva
 *     en su propia bolsa de 24 horas, en un solo tramo que vuelve a mirar lo de antes.
 *  h. El envío y hasta diez segundos de espera. Lo que no se sabe queda en el aire: lo cierra la espera, o la vuelta de siempre de
 *     lo que está en `uso`. El sitio no necesita saberlo de acá: mira los permisos en la cuenta.
 *
 * Nada de lo que se anota lleva la persona, la cuenta, la llave ni un hash: solo motivos fijos.
 */
import type { Transaction, xdr } from "@stellar/stellar-sdk/base";
import { xdr as XDR } from "@stellar/stellar-sdk/base";
import { ERRORES, type Motivo, type PedidoPermiso, SIN_SABER, deBase64url } from "../../../../src/llave/contrato-portero";
import { credencialesDe, leerFirma } from "../../../../src/llave/firma";
import {
  HOLGURA_DEL_PERMISO_LEDGERS,
  MAX_PERMISOS_ABIERTOS,
  MINIMO_DEL_PERMISO_LEDGERS,
  type FilaDelPermiso,
  type PedidoDePermisoLeido,
  type PermisoEnLaCuenta,
  VIDA_DEL_PERMISO_LEDGERS,
  leerLlamadaDePermiso,
} from "../../../../src/llave/permiso";
import { DIA_MS } from "../config";
import { ErrorDeRed } from "../red";
import type { Respuesta } from "../servicio";
import { controlEnVivo } from "./control-vivo";
import { anotarCopia } from "./copia-de-la-llave";
import { CONFIRMAR_CADA_MS, CONFIRMAR_EN_EL_PEDIDO, hashesDelSobre } from "./crear";
import { comprobarFirmaDelSello } from "./firma-webauthn";
import { FrenoPorIp } from "./freno-por-hora";
import type { ContextoLlave, ManejadorLlave } from "./index-llave";
import { CODIGO_DEL_VERIFICADOR } from "./lista-blanca-crear";
import { TOPE_RESTAURAR_PROPIA, contratoDe, huellaDentroDe, leerCanonico, recursosDelSello, revisarInternaCon, separarArchivadas } from "./lista-blanca-sello";
import { anotarConfirmado } from "./permisos-confirmados";
import { CODIGO_DEL_VERIFICADOR_DEL_PERMISO, TOPE_RECURSOS_DEL_PERMISO, permisoSeAtiende } from "./permiso-prendido";
import { Personas } from "./personas";
import type { ConsultaLlave, EnvioLlave, SimulacionLlave } from "./red-llave";
import { redDelPortero } from "./redes";
import { personaVigente, sesionDe } from "./rutas-identidad";
import {
  type DependenciasDeSellar,
  ESPERA_ENTRE_CONSULTAS_MS,
  FIRMA_VIEJA_LEDGERS,
  REINTENTAR_EN_MS,
  VENCIMIENTO_MAX_LEDGERS,
  armarInterna,
  conRecursos,
  cuentaDeSello,
  rechazoDeLaCuenta,
  ultimaSecuenciaUsada,
} from "./sellar";
import { MARGEN_SELLADORA_S, type Selladora, anotarPendiente, soltarPendiente } from "./selladoras";
import { limitesDeTitular, permisosPorPersonaDia, sellarPorHora, topeDeBolsa } from "./topes-llave";

/** Cuánto vale la interna, desde el cierre del último ledger. */
export const VENTANA_DEL_PERMISO_S = 60;

/** Los pedidos de permiso por conexión en una hora, en la memoria del objeto: con el mismo tope que las firmas que fallan. */
const pedidosPorIp = new FrenoPorIp();
/** Solo para las pruebas. */
export const reiniciarFrenoDelPermiso = (): void => pedidosPorIp.reiniciar();

type RazonDePermiso = "funcion" | "raiz" | "subllamadas" | "credencial" | "huella" | "recursos" | "regla" | "lleno";
const error = (motivo: Motivo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });
const noPermitida = (razon: string): Respuesta => error("no-permitida", { razon });
const anotar = (c: Pick<ContextoLlave, "registrar">, datos: Record<string, string | number>): void => c.registrar?.("llave-permiso", datos);
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

class Rechazo extends Error {
  constructor(readonly respuesta: Respuesta) {
    super("rechazo");
    this.name = "Rechazo";
  }
}

// ---------- b. la lista blanca ----------

/** Un pedido de permiso leído: la llamada y la entrada recibidas tal cual, lo que pide y el vencimiento de la firma. */
export interface PermisoLeido {
  func: xdr.HostFunction;
  entrada: xdr.SorobanAuthorizationEntry;
  que: PedidoDePermisoLeido;
  vence: number;
}

/**
 * El pedido leído y mirado sin red: los dos XDR en su forma, la llamada exacta de abrir o renovar en ESA cuenta (`funcion`: otra
 * función, otro contrato, otro firmante, una política, otro nombre u otro orden), y una entrada de esa cuenta cuya raíz es la misma
 * llamada, sin subllamadas.
 */
export function leerPedidoDePermiso(p: PedidoPermiso, fila: FilaDelPermiso): { ok: true; permiso: PermisoLeido } | { ok: false; motivo: "forma" } | { ok: false; motivo: "no-permitida"; razon: RazonDePermiso } {
  const no = (razon: RazonDePermiso) => ({ ok: false as const, motivo: "no-permitida" as const, razon });
  const func = leerCanonico(p.func, (t) => XDR.HostFunction.fromXdr(t, "base64"));
  const entrada = leerCanonico(p.auth, (t) => XDR.SorobanAuthorizationEntry.fromXdr(t, "base64"));
  if (!func || !entrada) return { ok: false, motivo: "forma" };
  const que = func.type === "hostFunctionTypeInvokeContract" ? leerLlamadaDePermiso(fila, p.cuenta, func.invokeContract) : null;
  if (func.type !== "hostFunctionTypeInvokeContract" || !que) return no("funcion");
  const c = credencialesDe(entrada);
  if (!c || contratoDe(c.credenciales.address) !== p.cuenta) return no("credencial");
  const raiz = entrada.rootInvocation;
  if (raiz.function.type !== "sorobanAuthorizedFunctionTypeContractFn" || !iguales(raiz.function.contractFn.toXdr(), func.invokeContract.toXdr())) return no("raiz");
  if (raiz.subInvocations.length !== 0) return no("subllamadas");
  return { ok: true, permiso: { func, entrada, que, vence: c.credenciales.signatureExpirationLedger } };
}

// ---------- d. la base ----------

/** El rechazo por el tope del día de la persona o por otro permiso de esa cuenta en el aire, o null. Solo lee. */
function mirarEnLaBase(c: ContextoLlave, persona: string, cuenta: string): Respuesta | null {
  const ahora = c.reloj();
  const tope = permisosPorPersonaDia((k) => c.cupos.ajuste(k));
  const delDia = c.sql.exec("SELECT creado FROM uso WHERE titular = ? AND metodo = 'permiso' AND estado <> 'devuelto' AND creado > ? ORDER BY creado", persona, ahora - DIA_MS).toArray();
  const enElAire = c.sql.exec("SELECT 1 AS n FROM uso WHERE cuenta = ? AND metodo = 'permiso' AND estado IN ('reservado','enviado') LIMIT 1", cuenta).toArray().length > 0;
  if (enElAire) return error("ocupado", { reintentarEn: ahora + REINTENTAR_EN_MS });
  if (delDia.length >= tope) return error("tope-persona", { que: "dia", liberaEn: Number(delDia[delDia.length - tope]?.creado ?? ahora) + DIA_MS });
  return null;
}

/** Cierra la fila de un permiso con lo que dijo la red y suelta la selladora. Entró, bien o mal: su secuencia quedó usada. */
function cerrar(c: Pick<ContextoLlave, "sql" | "cupos" | "reloj">, d: DependenciasDeSellar, x: { hash: string; selladora: string; secuencia: bigint }, q: ConsultaLlave): "ok" | "fallo" {
  const estado = q.status === "SUCCESS" ? "ok" : "fallo";
  d.selladoras.anotarUsada(x.selladora, x.secuencia);
  c.sql.transaccion(() => {
    c.cupos.cerrar(x.hash, estado, q.feeCharged ?? null);
    soltarPendiente(c.sql, x.hash, c.reloj());
  });
  return estado;
}

// ---------- la ruta ----------

interface Permiso {
  c: ContextoLlave;
  d: DependenciasDeSellar;
  cuenta: string;
  persona: string;
  permiso: PermisoLeido;
  /** La llave del navegador a la que se le da, y a qué hora se comprobó la sesión de quien lo pide. */
  llave: Uint8Array;
  confirmado: number;
  maxTime: number;
}

export const permiso: ManejadorLlave = async (p, c) => {
  if (!c.cfg.llave.permiso) return { estado: 404, cuerpo: { motivo: "no-existe" } };
  // a. Los interruptores y el freno.
  if (!permisoSeAtiende(c)) return error("apagado", { detalle: "pausa" });
  const d = c.sellar;
  if (!d) {
    c.registrar?.("error-config", { faltaLlave: "permiso" });
    return error("interno");
  }
  const ajuste = (k: string) => c.cupos.ajuste(k);
  const frenado = pedidosPorIp.toca(p.ip, sellarPorHora(ajuste).grupo, c.reloj());
  if (frenado !== null) return error("ip", { reintentarEn: frenado });
  // b. La forma y la lista blanca.
  const pedido = p.pedido as PedidoPermiso;
  const fila = redDelPortero(c.cfg.red);
  if (c.cfg.contractId !== fila.contrato) {
    c.registrar?.("error-config", { faltaLlave: "permiso-contrato" });
    return error("interno");
  }
  const l = leerPedidoDePermiso(pedido, fila);
  if (!l.ok) {
    anotar(c, { resultado: l.motivo === "forma" ? "forma" : `no-permitida-${l.razon}` });
    return l.motivo === "forma" ? error("forma") : noPermitida(l.razon);
  }
  // c. La sesión, la cuenta y la firma de la passkey.
  const leida = await sesionDe(p.sesion, c);
  if (!leida.ok) return leida.respuesta;
  const v = personaVigente(leida.carga, new Personas(c.sql, c.cupos), c.reloj());
  if (!v.ok) return v.respuesta;
  const confirmado = c.reloj();
  const persona = v.fila.persona;
  const cuenta = cuentaDeSello(c.sql, pedido.cuenta);
  if (cuenta && cuenta.persona !== persona) return error("ajena");
  const rechazo = rechazoDeLaCuenta(cuenta);
  if (rechazo || !cuenta) return rechazo ?? error("llave-desconocida");
  const llave = deBase64url(cuenta.pub);
  const credencial = deBase64url(cuenta.credencial);
  if (!llave || !credencial) {
    c.registrar?.("error-interno", { donde: "permiso-cuenta" });
    return error("interno");
  }
  const firma = await comprobarFirmaDelSello(
    l.permiso.entrada,
    { vence: l.permiso.vence, passphrase: c.cfg.passphrase, verificador: fila.verificador, llave, credencial, rpId: cuenta.rpId, origenes: c.cfg.llave.origenes },
    d.subtle,
  );
  if (!firma.ok) {
    anotar(c, { resultado: `firma-${firma.razon}`, motivo: firma.motivo });
    return error("firma", { razon: firma.razon });
  }
  // La huella es buena: de paso dice si hoy su llave se copia a los otros equipos de la persona.
  anotarCopia(c.sql, pedido.cuenta, leerFirma(l.permiso.entrada).partes.authenticatorData);
  // d. Lo que dice la base: un permiso es para sortear, así que sin sorteos no se paga.
  if (!c.cupos.leAlcanza({ cuenta: "", titular: persona, ganadores: 1 }, c.reloj(), limitesDeTitular(c.cfg, ajuste))) return error("sin-sorteos", { vencieron: c.cupos.quedanDeLaBolsa(persona, c.reloj()).vencieron });
  const mirada = mirarEnLaBase(c, persona, pedido.cuenta);
  if (mirada) {
    anotar(c, { resultado: String(mirada.cuerpo.motivo) });
    return mirada;
  }
  // e. El vencimiento de la firma y el del permiso, contra el último ledger.
  let ultimo;
  try {
    ultimo = await d.red.ultimoLedger();
  } catch (e) {
    return deRed(c, e, "ledger");
  }
  const { hasta } = l.permiso.que;
  const quedan = l.permiso.vence - ultimo.secuencia;
  if (quedan > VENCIMIENTO_MAX_LEDGERS || hasta < ultimo.secuencia + MINIMO_DEL_PERMISO_LEDGERS || hasta > ultimo.secuencia + VIDA_DEL_PERMISO_LEDGERS + HOLGURA_DEL_PERMISO_LEDGERS) {
    anotar(c, { resultado: "vencimiento" });
    return error("vencimiento");
  }
  if (quedan < FIRMA_VIEJA_LEDGERS) return error("firma-vieja");
  // f. El control en vivo.
  const control = await controlEnVivo(d.red, { cuenta: pedido.cuenta, passphrase: c.cfg.passphrase, codigoCuenta: fila.codigoCuenta, verificador: fila.verificador, contrato: fila.contrato, verificadorPermiso: fila.verificadorPermiso, otrosContratos: fila.otrosContratos, otrosVerificadoresPermiso: fila.otrosVerificadoresPermiso, llave, credencial });
  if (control.estado === "alterada") {
    c.sql.exec("UPDATE cuentas_llave SET estado = 'alterada', actualizada = ? WHERE cuenta = ? AND estado = 'activa'", c.reloj(), pedido.cuenta);
    c.registrar?.("llave-alterada", { motivo: control.motivo });
    return error("cuenta-alterada");
  }
  if (control.estado === "sin-respuesta") {
    anotar(c, { resultado: "red-control", detalle: control.detalle });
    return error("red", { detalle: "control" });
  }
  const { que } = l.permiso;
  const decidido = decidirPorLasReglas(que, control.permisos ?? []);
  if (decidido === "abierto") {
    anotar(c, { resultado: "ya-abierto" });
    return { estado: 200, cuerpo: { estado: "abierto" } };
  }
  if (decidido !== "seguir") {
    anotar(c, { resultado: `no-permitida-${decidido}` });
    return noPermitida(decidido);
  }
  const delNavegador = que.que === "abrir" ? que.llave : control.permisos?.find((x) => !x.deAntes && x.regla === que.regla)?.llave;
  if (!delNavegador) return noPermitida("regla");
  // g. Con una selladora libre.
  const x: Permiso = { c, d, cuenta: pedido.cuenta, persona, permiso: l.permiso, llave: delNavegador, confirmado, maxTime: (ultimo.cierreS ?? Math.floor(c.reloj() / 1000)) + VENTANA_DEL_PERMISO_S };
  const trabajo = d.selladoras.tomar(c.reloj(), (selladora, retener) => mandarCon(x, selladora, retener));
  if (trabajo) return trabajo;
  anotar(c, { resultado: "ocupado" });
  return error("ocupado", { reintentarEn: c.reloj() + REINTENTAR_EN_MS });
};

/**
 * Qué hacer con lo pedido según los permisos que ya tiene la cuenta: `abierto` si ya está como se pide, `regla` si se renueva uno que
 * no está o se abre otro para una llave que ya tiene el suyo (eso es renovar), y `lleno` si la cuenta llegó a su tope de permisos. Uno
 * de antes (para otro contrato) no se renueva ni impide abrir el de ahora con la misma llave, y cuenta para el tope.
 */
export function decidirPorLasReglas(que: PedidoDePermisoLeido, permisos: readonly PermisoEnLaCuenta[]): "abierto" | "regla" | "lleno" | "seguir" {
  const suyo = permisos.find((p) => !p.deAntes && (que.que === "renovar" ? p.regla === que.regla : iguales(p.llave, que.llave)));
  if (suyo && suyo.vence >= que.hasta) return "abierto";
  if (que.que === "renovar") return suyo ? "seguir" : "regla";
  if (suyo) return "regla";
  return permisos.length >= MAX_PERMISOS_ABIERTOS ? "lleno" : "seguir";
}

function deRed(c: Pick<ContextoLlave, "registrar">, e: unknown, detalle: string): Respuesta {
  if (!(e instanceof ErrorDeRed)) throw e;
  anotar(c, { resultado: `red-${detalle}` });
  return error("red", { detalle });
}

/** g y h, con la selladora tomada. */
async function mandarCon(x: Permiso, selladora: Selladora, retener: (p: Promise<unknown>) => void): Promise<Respuesta> {
  const { c, d, permiso: leido, maxTime } = x;
  const passphrase = c.cfg.passphrase;
  const fila = redDelPortero(c.cfg.red);
  let actual: bigint | null;
  try {
    actual = await d.red.secuencia(selladora.cuenta);
  } catch (e) {
    return deRed(c, e, "secuencia");
  }
  if (actual === null) {
    c.registrar?.("error-config", { faltaLlave: "selladora-sin-cuenta" });
    return error("red", { detalle: "selladora" });
  }
  // La mayor entre la que dice la red, la del último sello que entró y la del último permiso: un RPC atrasado no la hace repetir.
  const delSello = ultimaSecuenciaUsada(c.sql, selladora.cuenta);
  if (delSello !== null && delSello > actual) actual = delSello;
  actual = d.selladoras.alDia(selladora.cuenta, actual);
  const comun = { passphrase, selladora: selladora.cuenta, actual, func: leido.func, entrada: leido.entrada, maxTime };
  let sim: SimulacionLlave;
  try {
    sim = await d.red.simular(armarInterna({ ...comun, datos: null }).toXDR(), "enforce");
  } catch (e) {
    return deRed(c, e, "simulacion");
  }
  if (!sim.ok) {
    if (sim.motivo === "restaurar") return archivado(c);
    // La red corrió la cuenta y no lo aceptó: la firma, el verificador o la cuenta misma.
    const deLaCuenta = /Error\((Auth|Contract), /.test(sim.detalle);
    anotar(c, { resultado: deLaCuenta ? "firma-simulacion" : "red-simulacion" });
    return deLaCuenta ? error("firma", { razon: "simulacion" }) : error("red", { detalle: "simulacion" });
  }
  let archivadas: string[];
  try {
    archivadas = d.red.archivadasDe(sim.datos);
  } catch {
    return error("red", { detalle: "simulacion" });
  }
  // Como en el sello: lo compartido archivado lo restaura la guardia, y lo de la cuenta lo restaura esta misma transacción, con un poco
  // más de tope y de la bolsa del permiso. Un sello solo toca las reglas con las que se firma: esperar a que él las restaure dejaría un
  // permiso archivado sin renovar nunca.
  const { propias, compartidas } = separarArchivadas(archivadas, x.cuenta);
  if (compartidas.length > 0) return archivado(c);
  const tope = TOPE_RECURSOS_DEL_PERMISO + (propias.length > 0 ? TOPE_RESTAURAR_PROPIA : 0);
  if (sim.minResourceFee > tope) {
    anotar(c, { resultado: "recursos-altos", minimo: sim.minResourceFee });
    return noPermitida("recursos");
  }
  const recursos = recursosDelSello(sim.minResourceFee);
  let interna: Transaction;
  try {
    interna = armarInterna({ ...comun, datos: conRecursos(sim.datos, recursos) });
  } catch {
    return error("red", { detalle: "simulacion" });
  }
  const secuencia = actual + 1n;
  const revisada = revisarInternaCon(
    interna,
    { selladora: selladora.cuenta, secuencia: secuencia.toString(), maxTime, func: leido.func, entrada: leido.entrada, recursos, topeRecursos: recursosDelSello(tope) },
    // Solo la cuenta se escribe. El contrato del sorteo no aparece: abrir un permiso no lo llama.
    (h) =>
      huellaDentroDe(h, {
        escribe: [{ contrato: x.cuenta, codigo: fila.codigoCuenta }],
        lee: [
          { contrato: fila.verificador, codigo: CODIGO_DEL_VERIFICADOR },
          { contrato: fila.verificadorPermiso, codigo: CODIGO_DEL_VERIFICADOR_DEL_PERMISO },
        ],
      }),
  );
  if (!revisada.ok) {
    c.registrar?.("error-lista-blanca-permiso", { razon: revisada.razon });
    return noPermitida(revisada.razon);
  }
  const firmada = await selladora.firmar(interna);
  const sobre = await d.envolver(firmada.xdr);
  const hashes = hashesDelSobre(sobre, passphrase);
  if (!hashes || hashes.interno !== firmada.hash) {
    c.registrar?.("error-interno", { donde: "permiso-sobre" });
    return error("interno");
  }
  // Un solo tramo sin esperas, que vuelve a mirar lo que pudo cambiar mientras tanto.
  const ahora = c.reloj();
  try {
    c.sql.transaccion(() => {
      const cuenta = cuentaDeSello(c.sql, x.cuenta);
      const r = rechazoDeLaCuenta(cuenta);
      if (r) throw new Rechazo(r);
      if (cuenta?.persona !== x.persona) throw new Rechazo(error("ajena"));
      if ((new Personas(c.sql, c.cupos).leer(x.persona)?.bloqueada ?? 0) !== 0) throw new Rechazo(error("bloqueada"));
      if (!permisoSeAtiende(c)) throw new Rechazo(error("apagado", { detalle: "pausa" }));
      const m = mirarEnLaBase(c, x.persona, x.cuenta);
      if (m) throw new Rechazo(m);
      const g = c.cupos.reservarGasto(
        { hash: firmada.hash, cuenta: x.cuenta, titular: x.persona, metodo: "permiso", estimado: recursos + 2 * c.cfg.inclusionBump, vence: maxTime },
        ahora,
        topeDeBolsa("permiso", (k) => c.cupos.ajuste(k)),
      );
      if (!g.ok) throw new Rechazo(error("bolsa"));
      try {
        anotarConfirmado(c.sql, { cuenta: x.cuenta, llave: x.llave, hash: firmada.hash, creado: x.confirmado });
      } catch (e) {
        // Sin la tabla (opcional) el permiso se da igual. Después de un corte de sesiones no va a servir: se sella con la huella.
        c.registrar?.("error-interno", { donde: "permiso-confirmado", error: e instanceof Error ? e.name : "desconocido" });
      }
      anotarPendiente(c.sql, selladora.cuenta, firmada.hash, maxTime, ahora);
    });
  } catch (e) {
    if (!(e instanceof Rechazo)) throw e;
    anotar(c, { resultado: String(e.respuesta.cuerpo.motivo) });
    return e.respuesta;
  }
  d.alQuedarEnElAire?.();
  // h. Mandar.
  const mandado = { hash: firmada.hash, selladora: selladora.cuenta, secuencia, maxTime };
  const esperar = d.esperar ?? dormir;
  const sinSaber = (motivo: string): Respuesta => {
    retener(esperarPermiso(x, mandado));
    anotar(c, { resultado: "sin-saber", motivo });
    return error("red", { detalle: SIN_SABER });
  };
  const porLaRed = (q: ConsultaLlave): Respuesta => {
    const estado = cerrar(c, d, mandado, q);
    anotar(c, { resultado: estado === "ok" ? "abierto" : "fallo-en-red", costo: q.feeCharged ?? 0 });
    return estado === "ok" ? { estado: 200, cuerpo: { estado: "abierto", hash: firmada.hash } } : error("fallo-en-red");
  };
  let envio: EnvioLlave;
  try {
    envio = await d.red.enviar(sobre);
  } catch (e) {
    if (e instanceof ErrorDeRed) return sinSaber("corte");
    retener(esperarPermiso(x, mandado));
    throw e;
  }
  if (envio.status === "PENDING" || envio.status === "DUPLICATE") {
    c.cupos.marcarEnviado(firmada.hash);
    for (let i = 0; i < CONFIRMAR_EN_EL_PEDIDO; i++) {
      await esperar(CONFIRMAR_CADA_MS);
      let q: ConsultaLlave;
      try {
        q = await d.red.consultar(firmada.hash);
      } catch {
        continue;
      }
      if (q.status !== "NOT_FOUND") return porLaRed(q);
    }
    retener(esperarPermiso(x, mandado));
    anotar(c, { resultado: "enviado" });
    return { estado: 200, cuerpo: { estado: "enviado", hash: firmada.hash } };
  }
  // Un rechazo prueba que no entró con la misma regla que el sello y la creación, y antes de deshacer se le pregunta a todos.
  const limpio = !envio.incierto && (envio.status === "TRY_AGAIN_LATER" || (envio.status === "ERROR" && !!envio.codigo && !/txBadSeq/.test(envio.codigo)));
  if (!limpio) return sinSaber(envio.incierto ? "incierto" : (envio.codigo ?? envio.status));
  let q: ConsultaLlave;
  try {
    q = await d.red.consultar(firmada.hash);
  } catch {
    return sinSaber("consulta");
  }
  if (q.status !== "NOT_FOUND") return porLaRed(q);
  if (!q.completa) return sinSaber("consulta-incompleta");
  c.sql.transaccion(() => {
    c.cupos.devolver(firmada.hash, c.reloj());
    soltarPendiente(c.sql, firmada.hash, c.reloj());
  });
  anotar(c, { resultado: "rechazada-por-la-red", codigo: envio.codigo ?? envio.status });
  if (envio.codigo && /InsufficientBalance/.test(envio.codigo)) return error("bolsa");
  return error("red", { detalle: "rechazada" });
}

function archivado(c: Pick<ContextoLlave, "registrar">): Respuesta {
  c.registrar?.("error-archivado", { donde: "permiso" });
  return error("archivado", { que: "compartido" });
}

/** La espera de uno mandado que todavía no entró, con la selladora retenida. Nunca lanza: lo que no termine acá lo cierra la vuelta de `uso`. */
async function esperarPermiso(x: Permiso, m: { hash: string; selladora: string; secuencia: bigint; maxTime: number }): Promise<void> {
  const { c, d } = x;
  const esperar = d.esperar ?? dormir;
  const vueltas = Math.ceil(((VENTANA_DEL_PERMISO_S + MARGEN_SELLADORA_S) * 1000) / ESPERA_ENTRE_CONSULTAS_MS) + 1;
  try {
    for (let i = 0; i < vueltas; i++) {
      await esperar(ESPERA_ENTRE_CONSULTAS_MS);
      if (Math.floor(c.reloj() / 1000) > m.maxTime + MARGEN_SELLADORA_S) return;
      let q: ConsultaLlave;
      try {
        q = await d.red.consultar(m.hash);
      } catch {
        continue;
      }
      if (q.status === "NOT_FOUND") continue;
      cerrar(c, d, m, q);
      return;
    }
  } catch (e) {
    c.registrar?.("error-interno", { donde: "permiso-espera", error: e instanceof Error ? e.name : "desconocido" });
  }
}
