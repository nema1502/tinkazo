/**
 * El toque de Sellar con la llave (`alTocarSellar`), sin ninguna espera de red antes del desbloqueo (decisión 6 del diseño):
 *
 * 1. Sin esperar nada: si la lectura del ledger venció, no pide nada y el botón vuelve a Revisando. Si no, fija la ronda (con
 *    la hora de la red y el margen de este aparato), el nonce al azar y el vencimiento, arma la entrada y calcula el resumen.
 * 2. Primera instrucción que espera algo: `navigator.credentials.get` (`pedirDesbloqueo`), con tope duro. Si tarda más de
 *    20 s, salga bien o mal, queda anotado y el próximo toque usa el margen lento.
 * 3. Con el desbloqueo: firma la entrada y la comprueba entera (`comprobarFirma`). Si algo no cierra, la firma no sale.
 * 4. Si a la ronda le quedan menos de 55 s, no manda nada (fallo F6).
 * 5. Manda al portero (`mandarSello`). Lo único que se repite solo es reenviar la MISMA entrada firmada mientras queden 55 s:
 *    cuando el portero contesta ocupado, o cuando una respuesta incierta se preguntó por la ruta 9 y el sello sigue sin
 *    recibirse con la firma viva. Otra ronda es otra firma y otro toque: eso nunca se hace solo.
 */
import type { xdr } from "@stellar/stellar-sdk/base";
import { DESBLOQUEO_LENTO_MS, anotarDesbloqueo, ultimoDesbloqueoLento, type AlmacenLocal } from "./estado";
import { ErrorDeCeremonia, pedirDesbloqueo, type CodigoDeCeremonia, type Credenciales, type DesbloqueoLeido } from "./ceremonia";
import type { Motivo, Salida } from "./contrato-portero";
import { armarSello, margenDelSello, nonceAlAzar, quedaParaMandar, rondaDelSello, tiempoDelDesbloqueoMs, vencimientoDeLaFirma, lecturaVigente, type SelloArmado } from "./entrada";
import { comprobarFirma, firmarEntrada, resumenDeEntrada } from "./firma";
import { resolverSelloIncierto, type ClientePortero } from "./portero-llave";
import type { SelloPreparado } from "./revision";
import { leerUltimoLedger, type LlamadorRpc } from "./rpc-llave";

/** Lo que se sella: la lista ya cerrada. La cuenta y la ronda las pone el toque. */
export interface ListaParaSellar {
  huella: Uint8Array;
  cantidad: number;
  ganadores: number;
  meta: string;
  /** El evento de empresa de esta lista: el servicio la paga con su permiso. */
  evento?: string;
}

/** Una entrada firmada y comprobada, lista para mandar (y para volver a mandar igual mientras queden 55 s). */
export interface SelloFirmado {
  cuenta: string;
  /** La HostFunction `seal`, XDR en base64. */
  func: string;
  /** La entrada firmada, XDR en base64. */
  auth: string;
  nonce: string;
  /** El ledger hasta el que vale la firma. */
  vence: number;
  ronda: number;
  /** El evento de empresa de esa lista, si es de uno. */
  evento?: string;
}

export type ResultadoDelEnvio =
  /** El portero lo mandó: se sigue por el hash de la interna. */
  | { tipo: "enviado"; hash: string; sello: SelloFirmado }
  /** Ya entró, con el número del sorteo. */
  | { tipo: "sellado"; sorteo: string; hash?: string; sello: SelloFirmado }
  /** La misma lista ya se está sellando con otra firma (otro toque o otra pestaña): se sigue por esa. */
  | { tipo: "en-curso"; nonce: string; hash: string; sello: SelloFirmado }
  /**
   * El nonce ya se usó por fuera del portero: la lista quedó sellada por otro envío con esta misma firma. Si el portero leyó
   * el número del sorteo en el contrato, viene en `sorteo` (contrato de rutas, 9-dic, vueltas 2 y 3 del paquete D). Si no,
   * lo busca el sitio por la cuenta, la lista y la ronda. Si nadie lo encuentra, la pantalla dice que pudo quedar sellada y
   * que, si no, el sorteo oficial vuelve en 24 horas.
   */
  | { tipo: "ajeno"; sello: SelloFirmado; sorteo?: string }
  /**
   * No se selló: el portero dijo que no, o entró y falló. La lista sigue igual. `regalo`: se quedó sin sorteos oficiales y el
   * portero dice que los gratis están para pedir. `reintentarEn` (`ip`): hasta cuándo el portero frena los intentos seguidos, en ms.
   * `liberaEn` (`cupo-mes`): cuándo vuelve el tope de sellos de la persona, en ms.
   */
  | { tipo: "rechazado"; motivo: Motivo | "fallo" | "devuelto"; salida: Salida; sello: SelloFirmado; regalo?: true; reintentarEn?: number; liberaEn?: number; /** De `evento`: por qué esa lista no se paga. */ razon?: string }
  /** No entró ni puede entrar (la firma venció sin que el portero la recibiera). La lista sigue igual. */
  | { tipo: "no-entro"; sello: SelloFirmado }
  /** A la ronda le quedan menos de 55 s: no se manda nada más (F6). */
  | { tipo: "tiempo"; sello: SelloFirmado }
  /** No se pudo saber. Se pregunta después por la ruta 9 (`resolverSelloIncierto`), nunca se firma otra cosa a ciegas. */
  | { tipo: "incierto"; sello: SelloFirmado };

export type ResultadoDelToque =
  /** La lectura del ledger venció: el botón vuelve a Revisando, sin pedir nada. */
  | { tipo: "revisando" }
  /** No se desbloqueó (F1), o el aparato no pudo (F2b). Nada salió de la página. */
  | { tipo: "no-se-desbloqueo"; codigo: CodigoDeCeremonia }
  /** Lo firmado no pasó la comprobación: la firma no sale de la página (F5). */
  | { tipo: "no-se-comprobo"; motivo: string }
  /** Iba con el permiso por horas (issue 850) y no alcanzó. Nada salió: la tecla pasa a avisar la huella, y la pide el toque siguiente. */
  | { tipo: "otro-toque" }
  | ResultadoDelEnvio;

export interface DependenciasDelToque {
  cliente: ClientePortero;
  /** Para leer el ledger cuando haya que preguntar por un sello incierto: después del desbloqueo, nunca antes. */
  rpc?: LlamadorRpc;
  credenciales?: Credenciales;
  azar?: Pick<Crypto, "getRandomValues">;
  subtle?: SubtleCrypto;
  almacen?: AlmacenLocal | null;
  ahora?: () => number;
  /** Lo que hay que sumarle a ese reloj, en milisegundos, para tener la hora de la red (`hora-de-la-red.ts`). Cero con un reloj sano. */
  correccionMs?: () => number;
  dormir?: (ms: number) => Promise<void>;
  /**
   * El desbloqueo ya se pidió, en este mismo turno del toque: lo llama `alTocarSellar` justo después de pedirlo (sin esperar
   * nada), así lo que necesita el gesto y no puede ir antes (la pantalla completa, que lo gasta) va enseguida. Si lanza, no
   * cambia nada del sello.
   */
  alPedirDesbloqueo?: () => void;
  /** La persona ya desbloqueó (antes de firmar y mandar): la pantalla pasa de esperar la huella a lo de siempre. */
  alDesbloquear?: () => void;
  /**
   * La entrada firmada y comprobada, justo antes de mandarla por primera vez: la pantalla la guarda (`pendiente.ts`) para que
   * el toque siguiente de esa lista pregunte antes de firmar otra. Si lanza, no se manda nada.
   */
  antesDeMandar?: (sello: SelloFirmado) => void;
}

/** Cuántas veces se manda la misma entrada como mucho. */
export const MAX_ENVIOS_DE_LA_MISMA = 3;

/**
 * Lo que lanza `antesDeMandar` cuando otra pestaña llegó primero con esta misma lista (tiene su candado, o ya guardó su sello):
 * la firma de este toque no sale de la página, y todavía no se sabe en qué queda (incierto, que pregunta por el de la otra).
 */
export const OTRA_PESTANA = "otra-pestana";

/**
 * Lo que lanza `antesDeMandar` cuando la página se fue en el medio (`pagehide`) y el desbloqueo terminó después (la página volvió
 * de la memoria del navegador al ir atrás): la firma no sale y no quedó nada guardado. No es incierto: no se selló (F1).
 */
export const PAGINA_SE_FUE = "pagina-se-fue";
/** Lo más que se espera entre un envío y el siguiente de la misma entrada. */
const MAX_ESPERA_MS = 8000;

const dormirDeVerdad = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * El toque. No es una función asíncrona a propósito: hace todo lo síncrono, llama a `navigator.credentials.get` y recién ahí
 * devuelve la promesa. Entre el clic y el pedido del desbloqueo no hay ningún pedido de red ni ninguna espera.
 */
export function alTocarSellar(p: SelloPreparado, lista: ListaParaSellar, deps: DependenciasDelToque): Promise<ResultadoDelToque> {
  const ahora = deps.ahora ?? Date.now;
  const t0 = ahora();
  if (!lecturaVigente(p.lectura, t0)) return Promise.resolve({ tipo: "revisando" });
  let armado: SelloArmado;
  let vence: number;
  let ronda: number;
  let margen: number;
  let resumen: Uint8Array;
  try {
    margen = margenDelSello(ultimoDesbloqueoLento(p.fila.nombre, deps.almacen));
    ronda = rondaDelSello(t0 + (deps.correccionMs?.() ?? 0), margen);
    vence = vencimientoDeLaFirma(p.lectura, t0);
    armado = armarSello(p.fila, { cuenta: p.cuenta.cuenta, ...lista, ronda }, nonceAlAzar(deps.azar));
    resumen = resumenDeEntrada(armado.entrada, vence, p.fila.passphrase).resumen;
  } catch {
    return Promise.resolve({ tipo: "no-se-comprobo", motivo: "armado" });
  }
  // La primera instrucción que espera algo.
  const desbloqueo = pedirDesbloqueo({ rpId: p.rp.rpId, permitidas: [p.credencial], desafio: resumen, tiempoMs: tiempoDelDesbloqueoMs(margen), ...(deps.credenciales ? { credenciales: deps.credenciales } : {}) });
  try {
    deps.alPedirDesbloqueo?.();
  } catch {
    /* lo de la pantalla no toca el sello */
  }
  return despuesDelDesbloqueo(desbloqueo, p, armado, vence, ronda, t0, deps, lista.evento);
}

async function despuesDelDesbloqueo(
  desbloqueo: Promise<DesbloqueoLeido>,
  p: SelloPreparado,
  armado: SelloArmado,
  vence: number,
  ronda: number,
  t0: number,
  deps: DependenciasDelToque,
  evento?: string,
): Promise<ResultadoDelToque> {
  const ahora = deps.ahora ?? Date.now;
  let d: DesbloqueoLeido;
  try {
    d = await desbloqueo;
  } catch (e) {
    // Un intento que falló o se cortó (también en el tope duro) después de pasar los 20 s cuenta como lento: el próximo
    // toque usa el margen lento. Uno rápido no se anota, para no borrar lo lento. Nunca se pide otra firma sola.
    const tardo = ahora() - t0;
    if (tardo > DESBLOQUEO_LENTO_MS) anotarDesbloqueo(p.fila.nombre, tardo, deps.almacen);
    return { tipo: "no-se-desbloqueo", codigo: e instanceof ErrorDeCeremonia ? e.codigo : "desbloqueo" };
  }
  // Solo el tiempo que tardó el desbloqueo: si pasó de 20 s, la próxima ronda en este aparato suma margen.
  anotarDesbloqueo(p.fila.nombre, ahora() - t0, deps.almacen);
  deps.alDesbloquear?.();
  let firmada: xdr.SorobanAuthorizationEntry;
  try {
    firmada = firmarEntrada(armado.entrada, vence, { verificador: p.fila.verificador, llave: p.llave, credencial: p.credencial, authenticatorData: d.authenticatorData, clientDataJSON: d.clientDataJSON, der: d.der });
  } catch {
    return { tipo: "no-se-comprobo", motivo: "firma" };
  }
  const comprobada = await comprobarFirma(
    firmada,
    { armada: armado.entrada, vence, passphrase: p.fila.passphrase, verificador: p.fila.verificador, llave: p.llave, credencial: p.credencial, rpId: p.rp.rpId, origenes: p.rp.origenes },
    deps.subtle,
  );
  if (!comprobada.ok) return { tipo: "no-se-comprobo", motivo: comprobada.motivo };
  const sello: SelloFirmado = { cuenta: p.cuenta.cuenta, func: armado.func.toXdr("base64"), auth: firmada.toXdr("base64"), nonce: String(armado.nonce), vence, ronda, ...(evento === undefined ? {} : { evento }) };
  return guardarYMandar(sello, deps);
}

/** Un sello firmado y comprobado: se guarda antes de mandarlo y recién ahí sale. Lo usa también el permiso por horas (`permiso-sello.ts`). */
export async function guardarYMandar(sello: SelloFirmado, deps: DependenciasDelToque): Promise<ResultadoDelToque> {
  // Guardada antes de mandar: si la pestaña muere en el medio, el toque siguiente pregunta antes de firmar otra.
  try {
    deps.antesDeMandar?.(sello);
  } catch (e) {
    // Otra pestaña llegó primero: esta firma no sale, y no se sabe todavía en qué quedó la de la otra.
    if (e instanceof Error && e.message === OTRA_PESTANA) return { tipo: "incierto", sello };
    // La página se fue en el medio: no salió nada ni quedó guardado. Es como un desbloqueo que no terminó.
    if (e instanceof Error && e.message === PAGINA_SE_FUE) return { tipo: "no-se-desbloqueo", codigo: "cancelada" };
    return { tipo: "no-se-comprobo", motivo: "sin-almacen" };
  }
  return mandarSello(sello, deps);
}

/**
 * Manda una entrada ya firmada y comprobada. Sirve también para Probar de nuevo con la MISMA firma (nunca arma otra). Antes de
 * cada envío mira que a la ronda le queden 55 s. Ante una respuesta que pudo haber salido, pregunta por la ruta 9 antes de
 * hacer nada más.
 *
 * Sin tiempo para la ronda, `tiempo` (F6) es que no salió nada: solo si esta entrada nunca pudo haber salido. Si un envío
 * anterior pudo haber llegado al portero (una respuesta cortada que la ruta 9 dio por reenviable), o si la entrada viene de un
 * sello guardado que ya se mandó (`yaPudoSalir`), es `incierto`: el sello guardado se conserva y el toque siguiente pregunta
 * por la ruta 9, que dice que no entró recién cuando la firma venció. Nunca dos firmas distintas para el mismo sello.
 */
export async function mandarSello(sello: SelloFirmado, deps: DependenciasDelToque, o: { yaPudoSalir?: boolean } = {}): Promise<ResultadoDelEnvio> {
  const ahora = deps.ahora ?? Date.now;
  const dormir = deps.dormir ?? dormirDeVerdad;
  // Lo último que se supo, por si se acaban los envíos: ocupado es que no salió; reenviable es que no se sabe.
  let alFinal: ResultadoDelEnvio = { tipo: "incierto", sello };
  let pudoSalir = o.yaPudoSalir === true;
  for (let envio = 0; envio < MAX_ENVIOS_DE_LA_MISMA; envio++) {
    if (!quedaParaMandar(sello.ronda, ahora() + (deps.correccionMs?.() ?? 0))) return pudoSalir ? { tipo: "incierto", sello } : { tipo: "tiempo", sello };
    const r = await deps.cliente.sellar({ cuenta: sello.cuenta, func: sello.func, auth: sello.auth, ...(sello.evento === undefined ? {} : { evento: sello.evento }) });
    if (r.tipo === "ok") {
      const c = r.cuerpo;
      // El portero devuelve el nonce de la entrada: si es otro, la respuesta no es de este sello.
      if (c.nonce !== sello.nonce) return preguntarYDecidir(sello, deps);
      if (c.estado === "ok") return c.sorteo !== undefined ? { tipo: "sellado", sorteo: c.sorteo, hash: c.hash, sello } : preguntarYDecidir(sello, deps);
      if (c.estado === "enviado" || c.estado === "reservado") return { tipo: "enviado", hash: c.hash, sello };
      // Con el número del sorteo, si el portero lo leyó en el contrato (lo usa la pantalla si viene, nunca lo exige).
      if (c.estado === "ajeno") return { tipo: "ajeno", sello, ...(c.sorteo !== undefined ? { sorteo: c.sorteo } : {}) };
      return { tipo: "rechazado", motivo: c.estado, salida: "reintentar", sello };
    }
    if (r.tipo === "error") {
      if (r.motivo === "en-curso") {
        const otro = r.cuerpo as { nonce?: unknown; hash?: unknown; estado?: unknown };
        // Una intención viva que quedó ajena trae un hash que no es de ninguna transacción: no se sigue en el RPC.
        if (otro.estado === "ajeno") return { tipo: "ajeno", sello };
        return { tipo: "en-curso", nonce: String(otro.nonce), hash: String(otro.hash), sello };
      }
      if (r.motivo === "ocupado") {
        alFinal = { tipo: "rechazado", motivo: "ocupado", salida: r.fila.salida, sello };
        // Después del último envío no se espera nada: el rechazo sale enseguida, y Probar de nuevo tiene la ventana entera.
        if (envio === MAX_ENVIOS_DE_LA_MISMA - 1) return alFinal;
        const hasta = Number((r.cuerpo as { reintentarEn?: unknown }).reintentarEn);
        await dormir(Math.min(MAX_ESPERA_MS, Math.max(500, Number.isFinite(hasta) ? hasta - ahora() - (deps.correccionMs?.() ?? 0) : 2000)));
        continue;
      }
      if (!r.pudoSalir) {
        const regalo = r.motivo === "sin-sorteos" && r.cuerpo.regalo === true ? { regalo: true as const } : {};
        const hasta = r.motivo === "ip" ? Number((r.cuerpo as { reintentarEn?: unknown }).reintentarEn) : Number.NaN;
        const razon = r.motivo === "evento" ? { razon: String((r.cuerpo as { razon?: unknown }).razon) } : {};
        const vuelve = r.motivo === "cupo-mes" ? Number((r.cuerpo as { liberaEn?: unknown }).liberaEn) : Number.NaN;
        return { tipo: "rechazado", motivo: r.motivo, salida: r.fila.salida, sello, ...regalo, ...razon, ...(Number.isFinite(hasta) ? { reintentarEn: hasta } : {}), ...(Number.isFinite(vuelve) ? { liberaEn: vuelve } : {}) };
      }
    }
    // Pudo haber salido (un corte, un 500, un 502 sin saber, una respuesta fuera del contrato): se pregunta antes de nada.
    pudoSalir = true;
    const decision = await preguntar(sello, deps);
    if (decision !== "reenviar") return decision;
    alFinal = { tipo: "incierto", sello };
    if (envio === MAX_ENVIOS_DE_LA_MISMA - 1) return alFinal;
    await dormir(Math.min(MAX_ESPERA_MS, 1500 * (envio + 1)));
  }
  return alFinal;
}

/** Pregunta por la ruta 9 y devuelve el desenlace, o `reenviar` si la misma entrada se puede mandar de nuevo. */
async function preguntar(sello: SelloFirmado, deps: DependenciasDelToque): Promise<ResultadoDelEnvio | "reenviar"> {
  // Con la lectura entera: para decir que no entró cuenta el menor de los nodos leídos (`resolverSelloIncierto`).
  const leido = deps.rpc ? await leerUltimoLedger(deps.rpc).catch(() => undefined) : undefined;
  const saber = await resolverSelloIncierto(deps.cliente, { cuenta: sello.cuenta, nonce: sello.nonce, vence: sello.vence }, leido);
  switch (saber.saber) {
    case "sellado":
      return { tipo: "sellado", sorteo: saber.sorteo, ...(saber.hash ? { hash: saber.hash } : {}), sello };
    case "en-curso":
      return saber.hash ? { tipo: "enviado", hash: saber.hash, sello } : { tipo: "incierto", sello };
    case "ajeno":
      return { tipo: "ajeno", sello, ...(saber.sorteo !== undefined ? { sorteo: saber.sorteo } : {}) };
    case "fallo":
      return { tipo: "rechazado", motivo: "fallo", salida: "reintentar", sello };
    case "no-entro":
      return { tipo: "no-entro", sello };
    case "reenviable":
      return "reenviar";
    case "sin-respuesta":
      return { tipo: "incierto", sello };
  }
}

async function preguntarYDecidir(sello: SelloFirmado, deps: DependenciasDelToque): Promise<ResultadoDelEnvio> {
  const d = await preguntar(sello, deps);
  return d === "reenviar" ? { tipo: "incierto", sello } : d;
}
