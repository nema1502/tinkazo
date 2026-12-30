import { esc } from "../dom";
import { getLang } from "../i18n";
import { firmoOtra } from "../stellar/billeteras/comparar";
import { apartarEnElToque, soltarLoApartado } from "../stellar/billeteras/en-el-toque";
import { type NetworkName, network } from "../stellar/config";
import { type ModoDeRampa, modoDeRampa, votoPorContenido } from "../stellar/cuenta-config";
import { esDeRed } from "../stellar/errores";
import { passphraseDe } from "../stellar/oficiales";
import type { PremioDeCampana } from "../stellar/pago-portero";
import { esDireccionG } from "../stellar/pagos";
import { mandarPago } from "../stellar/pagos-envio";
import {
  type CostoDelRetiro,
  type MotivoDeLaRegla,
  NOTA_DEL_RETIRO,
  type PedidoDelRetiro,
  VIDA_DEL_PAGO_S,
  leerPagoArmado,
  motivoContraElRetiro,
  notaParecidaAUnaOrden,
} from "../stellar/pagos-regla";
import { type LoQueCuesta, type PremiosQueQuedan, costoParaElEnvio, costoQueAtiende } from "../stellar/costo-vigente";
import { costoDeAntes, costosDelBuild, hayCostoDelPremio } from "../stellar/costos-config";
import { LLEGA_MINIMO_DEL_RETIRO, cuentaDelRetiro, minimoDelRetiro, montoEnTexto } from "../stellar/retiro-config";
import { type CuentaMirada, type LecturaDeCuenta, mirarCuenta, usdcDeLaRed } from "../stellar/usdc-cuenta";
import { entornoDelBuild } from "../stellar/venta-piloto";
import type { SubmittingWallet } from "../stellar/wallet-pollar";
import { AVISO_DE_QUIEN_GANO } from "./aviso-de-quien-gano";
import { abrirDialogo, botonPrincipal, lineaDeEstado } from "./dialogo";
import { textoDelEnvio as t } from "./mandar-usdc-textos";
import { con } from "./monedas-vista";
import { avisarError } from "../errores/aviso";
import type { CuentaDejada, PremioParaMandar } from "./campana-premios";
import type { Apartado } from "../sala/campana-premios";
import type { LecturaDeMandados, MandadoBuscado } from "../stellar/pagos-mandados";

/**
 * Mandar mis dólares digitales: de la cuenta de la persona a otra cuenta de Stellar (otra suya, o una app que los
 * cambie a bolivianos).
 *
 * La dirección y la nota se pegan (vienen de la otra app: es lo único que no es un botón) y el monto se elige con
 * botones: Todo, La mitad, y de a 1 dólar. Antes de dejar mandar se mira la cuenta de destino: si no puede recibir el
 * USDC de Circle, no se manda nada. El pago lo arma la página (un pago clásico, como el de un premio) y, con una cuenta
 * de Google o de correo, va por `signAndSubmit`, que la puerta de firmas confirma porque es la transacción que la
 * página acaba de armar. Con una billetera propia la firma la billetera y la página la manda. Tinkazo no cobra ni
 * guarda nada.
 *
 * Con `VITE_RAMPA=premios` Mandar no existe: la función que prepara el envío, la que lo manda y la que abre la ventana
 * se niegan (`mandarPermitido`), no solo se esconde el botón. Mandar vuelve con el voto por contenido
 * (`VITE_VOTO_POR_CONTENIDO=1`), y con una cuenta de Google solo si el kit de verdad vota a mano.
 *
 * Con el voto a mano, una cuenta de Google no manda por el proveedor de cuentas: el envío es un retiro de la billetera
 * (`retirar` de `wallet-pollar.ts`), que lo pasa por su regla, lo firma con el voto por contenido y lo manda al servicio de
 * comisiones de Tinkazo. Lo que vuelve es un resultado con su forma, nunca un texto que se interprete: una negativa de la
 * regla dice que no se mandó nada, y la duda dice que no se mande de nuevo.
 *
 * Con el costo del retiro configurado (`stellar/retiro-config.ts`) y una cuenta de Google, Mandar es un retiro: una sola
 * transacción con dos pagos de la misma moneda, primero lo que llega al destino (lo que sale de la cuenta menos el costo) y
 * después el costo exacto a la cuenta del costo. La persona elige cuánto sale de su cuenta y ve tres números antes de
 * confirmar: lo que sale, el costo y lo que llega. Lo que llega es siempre 1 dólar digital o más, también con Todo y con La
 * mitad, y si el saldo no alcanza no se arma nada y la pantalla lo dice. Antes de firmar, la transacción armada pasa por
 * `motivoContraElRetiro` y, si no es exactamente la pedida, no se manda. Un retiro con costo va solo por `retirar`: sin
 * el voto a mano no se pide nada, nunca va por `signAndSubmit`. Los montos son siempre enteros en stroops
 * (siete decimales), nunca decimales de coma flotante. Sin el costo configurado, o con otra cuenta que no sea de Google,
 * Mandar es el de siempre: un solo pago y los mismos textos.
 *
 * Con el premio puesto (`llega` en `abrirMandar`), quien organiza una campaña de personas le manda su premio a cada persona
 * que gana, una detrás de otra. Ahí el monto no se elige: sale lo que hace falta para que el premio llegue entero, que es el
 * premio más el costo que rija: el de mandar un premio (`VITE_PREMIO_COSTO`), que sin uno propio es el del retiro. Si el saldo no
 * alcanza no se baja el monto: no se arma nada y la ventana dice cuánto falta. La
 * ventana dice de quién es el premio (`para`), porque tapa la lista de donde se abrió. Y antes de preparar un envío mira que
 * no haya otro en camino: la billetera lleva una sola marca de retiro por navegador y, con el anterior todavía en duda,
 * contestaría por ese y no por este. Sin `llega` nada de esto corre y la ventana es la de siempre.
 */

const STROOPS = 10_000_000n;
const UN_DOLAR = STROOPS;
/** El máximo de una nota numérica de Stellar (un entero sin signo de 64 bits). */
const MAX_NOTA_ID = 18_446_744_073_709_551_615n;
/** Lo que cabe en una nota de texto, en bytes. */
const NOTA_MAX_BYTES = 28;
const COMISION = "1000";
const VALE_S = 600;

/* ------------------------------------------------------------------ lo puro */

/** La nota que pidió la app que recibe: ninguna, un número (como la piden muchos exchanges) o un texto corto. */
export type Nota = { tipo: "ninguna" } | { tipo: "id"; valor: string } | { tipo: "texto"; valor: string };

/** Lo pegado como nota, o `null` si no entra en una nota de Stellar. */
export function leerNota(crudo: string): Nota | null {
  const s = crudo.trim();
  if (s === "") return { tipo: "ninguna" };
  if (/^\d{1,20}$/.test(s) && BigInt(s) <= MAX_NOTA_ID) return { tipo: "id", valor: s };
  if (new TextEncoder().encode(s).length <= NOTA_MAX_BYTES) return { tipo: "texto", valor: s };
  return null;
}

/**
 * La cuenta de Stellar (una `G…` con su control) que se pegó: sola, o en el mensaje entero que manda quien ganó, que es de Tinkazo y no trae
 * nada más. De cualquier otro texto no se saca, y da `null`: puede traer la nota que pide otra app, y mandar sin ella es perder el envío.
 */
export function leerDireccion(crudo: string): string | null {
  const texto = crudo.trim().replace(/\s+/g, " ");
  for (const forma of ["{cuenta}", ...Object.values(AVISO_DE_QUIEN_GANO)]) {
    const [antes = "", despues = ""] = forma.split("{cuenta}");
    const cuenta = texto.slice(antes.length, texto.length - despues.length);
    if (texto === antes + cuenta + despues && esDireccionG(cuenta)) return cuenta;
  }
  return null;
}

/** La mitad de lo que hay, sin pasarse. */
export const mitadDe = (saldo: bigint): bigint => saldo / 2n;

/** Sumar o restar 1 dólar: nunca más que todo, ni menos que 1 dólar (o todo, si hay menos de 1). */
export function deAUnDolar(monto: bigint, signo: 1 | -1, saldo: bigint): bigint {
  const piso = saldo < UN_DOLAR ? saldo : UN_DOLAR;
  const siguiente = monto + BigInt(signo) * UN_DOLAR;
  if (siguiente > saldo) return saldo;
  if (siguiente < piso) return piso;
  return siguiente;
}

/* ------------------------------------------------------------ los montos de un retiro con costo */

/** Lo menos que tiene que llegar con un retiro con costo (1 dólar digital): el de `stellar/retiro-config.ts`, que dicen también los textos. */
const LLEGA_MINIMO = LLEGA_MINIMO_DEL_RETIRO;

/** Lo menos que tiene que salir de la cuenta para retirar con costo: el dólar que llega más el costo. */
export const minimoParaRetirar = minimoDelRetiro;

/** ¿Alcanza `sale` para un retiro con costo? Lo que llega (`sale` menos el costo) tiene que ser 1 dólar o más. */
export const puedeRetirar = (sale: bigint, costo: bigint): boolean => sale >= minimoParaRetirar(costo);

/**
 * Por qué un saldo no alcanza para retirar: `costo` si ni siquiera cubre el costo (es igual o menor), `minimo` si lo
 * cubre pero lo que llegaría es menos de 1 dólar. `null` si alcanza.
 */
export function faltaParaRetirar(saldo: bigint, costo: bigint): "costo" | "minimo" | null {
  if (saldo <= costo) return "costo";
  return puedeRetirar(saldo, costo) ? null : "minimo";
}

/** Lo que llega con un retiro: lo que sale de la cuenta menos el costo, exacto en stroops. */
export const llegaDe = (sale: bigint, costo: bigint): bigint => sale - costo;

/** ¿Se ofrece La mitad? Solo si la mitad del saldo alcanza para retirar (lo que llega es 1 dólar o más). */
export const seOfreceLaMitad = (saldo: bigint, costo: bigint): boolean => puedeRetirar(mitadDe(saldo), costo);

/**
 * Sumar o restar 1 dólar a lo que sale de la cuenta, con costo: nunca más que todo el saldo ni menos de lo que hace falta
 * para que lleguen 1 dólar (el piso es el costo más 1 dólar, o todo el saldo si hay menos).
 */
export function deAUnDolarConCosto(monto: bigint, signo: 1 | -1, saldo: bigint, costo: bigint): bigint {
  const piso = minimoParaRetirar(costo);
  const siguiente = monto + BigInt(signo) * UN_DOLAR;
  if (siguiente > saldo) return saldo;
  if (siguiente < piso) return piso > saldo ? saldo : piso;
  return siguiente;
}

const siete = (s: bigint): string => `${s / STROOPS}.${(s % STROOPS).toString().padStart(7, "0")}`;

const stroopsDeHorizon = (m: string): bigint | null => {
  const x = /^(\d{1,13})(?:\.(\d{1,7}))?$/.exec(m);
  return x ? BigInt(x[1] as string) * STROOPS + BigInt((x[2] ?? "").padEnd(7, "0")) : null;
};

/** El USDC de Circle de la cuenta: saldo y lugar que le queda, o `null` si no tiene la línea autorizada. */
export function usdcDe(c: CuentaMirada, red: NetworkName): { saldo: bigint; lugar: bigint } | null {
  const usdc = usdcDeLaRed(red);
  const l = c.saldos.find((s) => s.code === usdc.code && s.issuer === usdc.issuer);
  if (!l || !l.autorizada) return null;
  const saldo = stroopsDeHorizon(l.saldo);
  const limite = stroopsDeHorizon(l.limite);
  if (saldo === null || limite === null) return null;
  return { saldo, lugar: limite - saldo };
}

/** ¿La cuenta de destino puede recibir este monto? */
export const puedeRecibir = (l: LecturaDeCuenta, red: NetworkName, monto: bigint): boolean => {
  if (typeof l !== "object") return false;
  const u = usdcDe(l, red);
  return u !== null && u.lugar >= monto;
};

export interface DatosDelEnvio {
  red: NetworkName;
  origen: string;
  destino: string;
  /**
   * En stroops (siete decimales). Es lo que sale de la cuenta: sin costo llega todo, y con costo llega lo que sale menos
   * el costo.
   */
  monto: bigint;
  nota: Nota;
  /**
   * El costo del retiro: cuánto y a qué cuenta común va. Sin él (ausente o `null`), un solo pago como siempre. Lo pone
   * `depsDelSitio` solo para una cuenta de Google en la red principal con el costo configurado, y nunca cuando el destino
   * es la propia cuenta del costo (pagar a Tinkazo no cobra costo).
   */
  costo?: CostoDelRetiro | null;
  /**
   * La huella del pago con que la sala apartó este premio (issue 584). Con ella el envío va solo por el retiro de la billetera, que
   * dice con certeza si no salió, y solo ese pago lo da por mandado.
   */
  apartado?: string;
  /** Es el premio de una campaña: su costo es el de mandar un premio, no el de un retiro. */
  envio?: true;
  /** De qué evento y de qué puesto es: el servicio de comisiones guardó con qué mandarlo, y con esto sabe cuál salió. */
  premio?: PremioDeCampana;
}

/** El premio puesto, para saber su costo: lo que tiene la cuenta, lo que tiene que llegar y los premios que faltan mandar. */
export interface EnvioDeUnPremio {
  saldo: bigint;
  llega: bigint;
  quedan?: PremiosQueQuedan | undefined;
}

/**
 * ¿Se puede mandar? En el modo `premios`, solo con el voto por contenido (`voto`, la variable del build): sin él la cuenta
 * solo ve su saldo y recibe. Con una cuenta de Google el envío pide además que el kit de verdad vote a mano (`enviar`).
 */
export const mandarPermitido = (modo: ModoDeRampa = modoDeRampa(), voto: boolean = votoPorContenido()): boolean => modo !== "premios" || voto;

/**
 * La nota que lleva el pago. Con costo y sin nota pedida, la fija del retiro (`tkz-retiro`): así ningún lector de órdenes
 * confunde el pago del costo con otra cosa. Sin costo, la que pegó la persona, tal cual.
 */
export function notaDelEnvio(d: Pick<DatosDelEnvio, "nota" | "costo">): Nota {
  return d.costo && d.nota.tipo === "ninguna" ? { tipo: "texto", valor: NOTA_DEL_RETIRO } : d.nota;
}

/** El costo tiene forma: un monto positivo, una cuenta común que no es la de quien manda ni su destino, y llega 1 dólar o más. */
function costoValido(d: DatosDelEnvio, costo: CostoDelRetiro): boolean {
  if (costo.stroops <= 0n || !esDireccionG(costo.destino) || costo.destino === d.origen || costo.destino === d.destino) return false;
  return llegaDe(d.monto, costo.stroops) >= LLEGA_MINIMO;
}

/**
 * Arma el pago sin firmarlo, con la secuencia de la cuenta. Sin costo, un `payment` de USDC de Circle con la nota pedida,
 * que vence a los 600 segundos. Con costo, dos `payment` de USDC de Circle en este orden fijo: lo que llega al destino y
 * después el costo exacto a la cuenta del costo, con la nota del retiro y vida de 240 segundos. En el modo `premios` se
 * niega: ningún camino arma un pago de esta cuenta, venga de donde venga la llamada.
 */
export async function armarEnvio(d: DatosDelEnvio, secuencia: string): Promise<string> {
  if (!mandarPermitido()) throw new Error("mandar: apagado");
  if (!esDireccionG(d.origen) || !esDireccionG(d.destino) || d.origen === d.destino || d.monto <= 0n) throw new Error("mandar: datos inválidos");
  const costo = d.costo ?? null;
  if (costo !== null && !costoValido(d, costo)) throw new Error("mandar: datos inválidos");
  const usdc = usdcDeLaRed(d.red);
  const { Account, Asset, Memo, Operation, TransactionBuilder } = await import("@stellar/stellar-sdk");
  const activo = new Asset(usdc.code, usdc.issuer);
  const b = new TransactionBuilder(new Account(d.origen, secuencia), { fee: COMISION, networkPassphrase: passphraseDe(d.red) }).addOperation(
    Operation.payment({ destination: d.destino, asset: activo, amount: siete(costo === null ? d.monto : llegaDe(d.monto, costo.stroops)) }),
  );
  if (costo !== null) b.addOperation(Operation.payment({ destination: costo.destino, asset: activo, amount: siete(costo.stroops) }));
  const nota = notaDelEnvio(d);
  if (nota.tipo === "id") b.addMemo(Memo.id(nota.valor));
  else if (nota.tipo === "texto") b.addMemo(Memo.text(nota.valor));
  return b.setTimeout(costo === null ? VALE_S : VIDA_DEL_PAGO_S).build().toXDR();
}

/** El retiro que se espera ver armado, con lo que llega y la nota que lleva. Es lo que pide la regla de los pagos. */
function pedidoDelRetiro(d: DatosDelEnvio, costo: CostoDelRetiro): PedidoDelRetiro {
  return { cuenta: d.origen, destino: d.destino, llega: llegaDe(d.monto, costo.stroops), nota: notaDelEnvio({ nota: d.nota, costo }), costo };
}

/**
 * ¿La transacción armada es exactamente el retiro pedido, y nada más? `null` si lo es o si no hay costo (un pago de los de
 * siempre no pasa por esta regla), y si no, el motivo en palabras fijas. Mira la hora de este equipo: la transacción
 * vence a los 240 segundos de armada y la regla acepta como mucho 300.
 */
export async function motivoContraElEnvio(xdr: string, d: DatosDelEnvio): Promise<MotivoDeLaRegla | null> {
  const costo = d.costo ?? null;
  if (costo === null) return null;
  const leido = await leerPagoArmado(xdr, passphraseDe(d.red));
  return motivoContraElRetiro(leido, pedidoDelRetiro(d, costo), { ahora: Math.floor(Date.now() / 1000) });
}

export type Preparado =
  | { ok: true; xdr: string }
  | { ok: false; motivo: "no-recibe" | "sin-saldo" | "sin-red" | "datos" | "apagado" | "sin-retiro" | "regla" };

/**
 * Mira las cuentas y arma el pago si va a entrar entero. No firma ni manda nada. El modo sale de `VITE_RAMPA`, no de quien
 * llama. Con costo mira también la cuenta del costo (si no puede recibirlo, `sin-retiro` y no se arma nada) y, ya armada,
 * pasa la transacción por la regla del retiro (si no es exactamente la pedida, `regla`).
 */
export async function prepararEnvio(d: DatosDelEnvio, mirar: (cuenta: string) => Promise<LecturaDeCuenta>): Promise<Preparado> {
  if (!mandarPermitido()) return { ok: false, motivo: "apagado" };
  if (!esDireccionG(d.origen) || !esDireccionG(d.destino) || d.origen === d.destino || d.monto <= 0n) return { ok: false, motivo: "datos" };
  const costo = d.costo ?? null;
  if (costo !== null && !costoValido(d, costo)) return { ok: false, motivo: "datos" };
  const [origen, destino, cobros] = await Promise.all([
    mirar(d.origen),
    mirar(d.destino),
    costo === null ? Promise.resolve(null) : mirar(costo.destino),
  ]);
  if (origen === "sin-red" || destino === "sin-red" || cobros === "sin-red") return { ok: false, motivo: "sin-red" };
  const suyo = typeof origen === "object" ? usdcDe(origen, d.red) : null;
  if (!suyo || suyo.saldo < d.monto || typeof origen !== "object") return { ok: false, motivo: "sin-saldo" };
  if (!puedeRecibir(destino, d.red, costo === null ? d.monto : llegaDe(d.monto, costo.stroops))) return { ok: false, motivo: "no-recibe" };
  if (costo !== null && (cobros === null || !puedeRecibir(cobros, d.red, costo.stroops))) return { ok: false, motivo: "sin-retiro" };
  try {
    const xdr = await armarEnvio(d, origen.secuencia);
    if ((await motivoContraElEnvio(xdr, d)) !== null) return { ok: false, motivo: "regla" };
    return { ok: true, xdr };
  } catch {
    return { ok: false, motivo: "datos" };
  }
}

/**
 * Cómo terminó: mandado, se está mandando (no se sabe todavía), no lo aprobó en su billetera, firmó con otra cuenta, no salió, o no se mandó nada
 * porque no se pudo comprobar que fuera el envío preparado (`no-coincide`, y `no-coincide-tope` cuando ya no se vuelve a
 * intentar desde esta pestaña).
 */
export type ResultadoDelEnvio = "listo" | "en-curso" | "no-aprobado" | "firmo-otra" | "no-salio" | "no-coincide" | "no-coincide-tope";

/** La billetera de Google, vista desde Mandar: lo que hace falta para retirar por el servicio de comisiones. */
type BilleteraQueRetira = Pick<SubmittingWallet, "retirar">;

/**
 * El envío de una cuenta de Google con el voto a mano: un retiro de la billetera (`retirar`), con lo que la persona
 * eligió. La billetera pone el costo de la configuración y revisa lo armado. Lo que vuelve se traduce por su forma: salió
 * es listo, incierto es en curso (no se manda de nuevo), la negativa de la regla es que no se mandó nada, y cortarlo es
 * que no se aprobó. Sin los datos del envío, o de otra cuenta, no se pide nada.
 */
async function retirarCon(w: BilleteraQueRetira, xdr: string, origen: string, datos: DatosDelEnvio | undefined): Promise<ResultadoDelEnvio> {
  if (!datos || datos.origen !== origen || typeof w.retirar !== "function") return "no-salio";
  const r = await w.retirar(xdr, { destino: datos.destino, sale: datos.monto, nota: datos.nota, ...(datos.envio ? { envio: true as const } : {}), ...(datos.premio ? { premio: datos.premio } : {}) }).catch((): null => null);
  if (r === null || r.estado === "incierto") return "en-curso";
  // La billetera puede contestar por otro envío suyo que seguía en camino: ese no dice nada de este premio.
  if (r.estado === "salio" && datos.apartado !== undefined && r.hash !== datos.apartado) return "en-curso";
  if (r.estado === "salio") return "listo";
  if (r.motivo === "no-coincide" || r.motivo === "no-coincide-tope") return r.motivo;
  return r.motivo === "cancelado" ? "no-aprobado" : "no-salio";
}

/* ------------------------------------------------------------------ la ventana */

export interface DepsDeMandar {
  red: NetworkName;
  mirar(cuenta: string): Promise<LecturaDeCuenta>;
  /** Lo que hay en el portapapeles, o `null` si el navegador no deja leerlo. */
  pegar(): Promise<string | null>;
  /** Mira las cuentas y arma el pago (`prepararEnvio`). */
  preparar(d: DatosDelEnvio): Promise<Preparado>;
  /**
   * Firma y manda lo armado. Con el costo configurado, o con datos que traen un costo, antes de firmar vuelve a comprobar
   * que el costo de los datos es el que rige según la configuración y que lo armado es exactamente ese retiro.
   */
  enviar(xdr: string, origen: string, datos?: DatosDelEnvio): Promise<ResultadoDelEnvio>;
  /**
   * El costo del retiro de esta cuenta, o `null` si no se cobra. Sin esta función no hay costo. El del sitio devuelve el
   * costo solo para una cuenta de Google en la red principal con el costo configurado. Con `premio` es el de mandar ese premio.
   */
  costo?(origen: string, premio?: EnvioDeUnPremio): Promise<CostoDelRetiro | null>;
  /**
   * Mientras dura un cambio de costos, el de antes si es menor que ese, o `null`. Es para una sala que todavía no conoce el nuevo: el
   * premio no se queda sin salir, y la ventana muestra el costo menor antes de volver a ofrecer Mandar.
   */
  costoMenorDeAntes?(costo: CostoDelRetiro): CostoDelRetiro | null;
  /**
   * Si hay otro envío de esta cuenta que todavía puede entrar. Solo se pregunta con el premio puesto, antes de preparar
   * nada: con otro en camino no se manda. El del sitio mira la marca del retiro que deja la billetera.
   */
  ocupada?(): Promise<boolean>;
  /** La huella de lo armado, la que tiene el pago en la red, o `null` si no se puede leer: con ella se aparta un premio en la sala. */
  huella?(xdr: string): Promise<string | null>;
  /** Si de esta cuenta ya salió, por fuera de la sala, un pago que puede ser el de este premio (`stellar/pagos-mandados.ts`). */
  yaMandado?(b: Omit<MandadoBuscado, "red">): Promise<LecturaDeMandados>;
}

/** Lo que hay que preguntarle a quien organiza antes de mandar un premio que quizás ya pagó por fuera de la sala. */
type PagoPrevio = Exclude<LecturaDeMandados, "ninguno" | "red">;

/**
 * Los envíos que Mandar pidió en esta pestaña y todavía no terminaron. La billetera deja su marca recién al pedir la firma:
 * hasta entonces, un envío que sigue su camino con la ventana ya cerrada solo se ve acá.
 */
let enviosSinTerminar = 0;

/**
 * El costo de un retiro o de mandar un premio (`que`) que rige para la cuenta `origen`, sacado de la configuración del build y nunca de la pantalla: solo
 * para una cuenta de Google con sesión en la red principal y con el costo configurado. Si no, `null`. Mientras dura un cambio la
 * configuración trae dos y `elegir` dice cuál: al abrir la ventana, el que acepta el servicio, y al mandar, el que ya se mostró.
 */
async function costoQueRige(origen: string, que: LoQueCuesta, elegir: (costos: readonly bigint[]) => Promise<bigint | null>): Promise<CostoDelRetiro | null> {
  // Sin costo configurado, o fuera de la red principal, no se cobra nada y ni se miran las billeteras.
  if (network.name !== "mainnet") return null;
  const entorno = entornoDelBuild();
  const costos = costosDelBuild(entorno, que === "retiro" ? "retiro" : "premio");
  const cuenta = cuentaDelRetiro(entorno);
  if (costos.length === 0 || cuenta === null) return null;
  const [{ activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
  const w = activeWallet();
  // Con una billetera propia, nunca costo: el retiro de esa billetera no pasa por Tinkazo.
  if (w?.address !== origen || !submitsItself(w)) return null;
  const stroops = await elegir(costos);
  return stroops === null ? null : { stroops, destino: cuenta };
}

/** ¿Dos costos son el mismo? Los dos ninguno, o el mismo monto a la misma cuenta. */
const mismoCosto = (a: CostoDelRetiro | null, b: CostoDelRetiro | null): boolean =>
  a === null || b === null ? a === b : a.stroops === b.stroops && a.destino === b.destino;

/** Lo que usa la ventana en el sitio. Se exporta para probar que `enviar` se niega aunque se lo llame directo. */
export function depsDelSitio(): DepsDeMandar {
  const mirar = (cuenta: string): Promise<LecturaDeCuenta> => mirarCuenta(network.name, cuenta);
  return {
    red: network.name,
    mirar,
    preparar: (d) => prepararEnvio(d, mirar),
    costo: (origen, premio) => {
      const que = premio === undefined ? "retiro" : "envio";
      const elegir = premio === undefined ? undefined : (costos: readonly bigint[]) => costoParaElEnvio(costos, premio);
      return costoQueRige(origen, que, () => costoQueAtiende(entornoDelBuild(), que, origen, elegir));
    },
    costoMenorDeAntes: (costo) => {
      const antes = costoDeAntes(entornoDelBuild());
      return antes !== null && antes < costo.stroops ? { ...costo, stroops: antes } : null;
    },
    huella: async (xdr) => (await (await import("../stellar/cofirma-regla")).leerLaArmada(xdr, passphraseDe(network.name)))?.hash ?? null,
    yaMandado: async (b) => (await import("../stellar/pagos-mandados")).buscarMandado({ red: network.name, ...b }),
    async ocupada() {
      // La marca guarda hasta cuándo puede entrar el último retiro (segundos Unix). Vencida o sin marca, no hay nada en camino.
      const { MARCA_DEL_RETIRO, leerMarcaDeLaCuenta } = await import("../stellar/wallet-pollar");
      const hasta = leerMarcaDeLaCuenta(MARCA_DEL_RETIRO);
      return hasta !== null && hasta * 1000 > Date.now();
    },
    async pegar() {
      try {
        return await navigator.clipboard.readText();
      } catch {
        return null;
      }
    },
    async enviar(xdr, origen, datos) {
      if (!mandarPermitido()) return "no-salio";
      const [{ activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
      const w = activeWallet();
      if (!w?.address || w.address !== origen) return "no-salio";
      // El costo que vale es el de la configuración, no el que diga la ventana: unos datos sin costo, con otro costo o
      // con costo para una billetera propia no se firman. Pagar a la propia cuenta del costo no lo cobra. Con costo, lo
      // armado tiene que ser exactamente el retiro pedido: si no, no se firma.
      const rige = await costoQueRige(origen, datos?.envio ? "envio" : "retiro", async (costos) => costos.find((c) => c === datos?.costo?.stroops) ?? costos[0] ?? null);
      if (rige !== null || datos?.costo) {
        if (!datos || datos.origen !== origen) return "no-salio";
        const costo = rige !== null && datos.destino !== rige.destino ? rige : null;
        if (!mismoCosto(datos.costo ?? null, costo)) return "no-salio";
        if (costo !== null && (await motivoContraElEnvio(xdr, datos)) !== null) return "no-salio";
      }
      if (submitsItself(w)) {
        // Con el voto a mano, una cuenta de Google retira por el servicio de comisiones, nunca por el proveedor. En el modo
        // premios, sin el voto a mano de verdad no se pide nada: la cuenta guarda dinero y su firma sería por hash.
        const aMano = w.votaPorContenido?.() === true;
        if (aMano) return retirarCon(w, xdr, origen, datos);
        // Un premio que la sala apartó sale solo por ese camino: los demás no saben decir con certeza que un pago no salió.
        if (datos?.apartado !== undefined) return "no-salio";
        if (modoDeRampa() === "premios") return "no-salio";
        // Un retiro con su costo tampoco: va solo por el servicio de comisiones, nunca por el proveedor (decisión 22). Acá
        // `datos.costo` ya es el que rige por configuración.
        if (datos?.costo) return "no-salio";
        try {
          await w.signAndSubmit(xdr);
          return "listo";
        } catch (e) {
          // Una co-firma pendiente o un corte: no se sabe todavía, y no se manda de nuevo.
          return e instanceof Error && e.message === "pollar-pending" ? "en-curso" : esDeRed(e) ? "en-curso" : "no-salio";
        }
      }
      if (datos?.apartado !== undefined) return "no-salio";
      let firmado: string;
      try {
        firmado = (await w.signTransaction(xdr, { networkPassphrase: passphraseDe(network.name), address: origen })).signedTxXdr;
      } catch (e) {
        return firmoOtra(e) ? "firmo-otra" : "no-aprobado";
      }
      const env = await mandarPago(network.name, firmado);
      if (env.ok) return "listo";
      return env.rechazo === "sin-respuesta" ? "en-curso" : "no-salio";
    },
  };
}

const formato = (s: bigint): string => new Intl.NumberFormat(getLang(), { minimumFractionDigits: 2, maximumFractionDigits: 7 }).format(Number(s) / 1e7);
const corta = (g: string): string => `${g.slice(0, 4)}…${g.slice(-4)}`;
/** Un monto de un retiro con su unidad y siempre con dos decimales como mínimo (`0,50 dólares digitales`), exacto desde los stroops. */
const dolares = (s: bigint): string => con(t("saldoMonto"), { n: montoEnTexto(s, getLang()) });

/** Por qué no se pudo preparar el envío. */
type NoSePudo = Extract<Preparado, { ok: false }>["motivo"];

/** La clave del texto que dice por qué no se pudo preparar el envío. */
function claveDeQueNoSePudo(motivo: NoSePudo): "saldoMandarNoRecibe" | "saldoError" | "saldoRetiroNoDisponible" | "saldoMandarNoSalio" {
  if (motivo === "no-recibe") return "saldoMandarNoRecibe";
  if (motivo === "sin-red") return "saldoError";
  return motivo === "sin-retiro" ? "saldoRetiroNoDisponible" : "saldoMandarNoSalio";
}

/** Lo que dice la ventana cuando salió: lo mandado, y con costo también cuánto llega y a quién. */
function textoDeListo(datos: DatosDelEnvio): string {
  const costo = datos.costo ?? null;
  if (costo === null) return con(t("saldoMandarListo"), { n: formato(datos.monto) });
  return con(t("saldoRetiroListo"), { n: dolares(datos.monto), m: dolares(llegaDe(datos.monto, costo.stroops)), corta: corta(datos.destino) });
}

/**
 * Abre Mandar mis dólares digitales para la cuenta `address`, con `saldo` en stroops (lo que la ventana de los dólares
 * acaba de leer). `deps` reemplaza lo del sitio (en las pruebas).
 *
 * Con `llega` (stroops) la ventana abre con el premio puesto: es lo que tiene que llegar al destino, y el monto ya no se
 * elige. `para` es de quién es ese premio, y solo se dice con `llega`. `quedan` son los premios que faltan mandar, con este: solo mira si
 * el saldo alcanza para todos mientras cambian los costos. Sin `llega` la ventana es la de siempre.
 *
 * Con `enSala` (issue 584) el premio es de una campaña que lo lleva en su sala. Si quien ganó dejó su cuenta, la ventana abre con ella
 * puesta y Usar otra dirección queda de apoyo. La sala solo sabe de los pagos que apartó, así que con el pago ya armado se mira en la red
 * si de esta cuenta ya salió uno que pueda ser el de este premio: si lo hay se pregunta, y si no se puede saber no se manda. Justo antes
 * de firmar el premio se aparta para ese pago, y sin un sí no se firma. Después se le dice a la sala que salió o, solo cuando se sabe, que no salió. Con cualquier duda no se le dice nada: queda en
 * camino y no se manda de nuevo.
 *
 * Quien ganó puede cambiar su cuenta mientras el premio esté libre. Por eso apartar lleva la cuenta que esta ventana muestra: si ya no
 * es esa, no se manda nada y la ventana muestra la nueva. Debajo de la cuenta dice de dónde vino y con qué letras compararla, y
 * Descartar esta cuenta la saca, para que quien ganó deje otra.
 *
 * `alSoltar` avisa una vez que esta ventana ya no usa la cuenta: al cerrarse o, si se cerró con un envío saliendo, cuando ese envío termina.
 */
export function abrirMandar(
  o: { address: string; saldo: bigint; llega?: bigint; para?: string; quedan?: PremiosQueQuedan; enSala?: PremioParaMandar; premio?: PremioDeCampana; alSoltar?: () => void },
  parcial: Partial<DepsDeMandar> = {},
): void {
  if (!mandarPermitido()) return;
  const deps: DepsDeMandar = { ...depsDelSitio(), ...parcial };
  /** El premio puesto: lo que tiene que llegar al destino. `null` es la ventana de siempre, donde el monto se elige. */
  const premio = o.llega ?? null;
  /** De quién es el premio, para decirlo arriba. Vacío si no hay premio puesto o no se sabe el nombre. */
  const deQuien = premio === null ? "" : (o.para ?? "").trim();
  const estado = {
    destino: null as string | null,
    lectura: null as LecturaDeCuenta | null,
    nota: { tipo: "ninguna" } as Nota,
    // Todo el saldo o, con el premio puesto, el premio: el costo todavía no se sabe y se suma cuando se conoce.
    monto: premio ?? o.saldo,
    fin: false,
    /** Mandando: hasta saber cómo terminó no se cambia nada. */
    enviando: false,
    abierta: true,
    pegarAMano: false,
    /** El costo del retiro de esta cuenta, o `null` si no se cobra. Hasta saber cuál es (`costoMirado`), no se manda. */
    costo: null as CostoDelRetiro | null,
    costoMirado: deps.costo === undefined,
    /** No se pudo saber si hay costo: no se manda nada y la ventana lo dice. */
    costoFallo: false,
    /** Quien organiza eligió pegar otra dirección en lugar de la cuenta que dejó quien ganó. */
    otra: false,
    /** Un pago hecho por fuera de la sala que puede ser el de este premio: hasta que se conteste no se manda nada. */
    previo: null as PagoPrevio | null,
    /** Los pagos que quien organiza dijo que no eran este premio, y si lo dijo sin que se pudieran mirar todos. */
    noEran: [] as string[],
    noFueNinguno: false,
  };
  /** La cuenta que dejó quien ganó según la sala, o `null`, y la línea que dice de dónde vino. */
  let dejada = o.enSala?.destino ?? null;
  let deDonde = o.enSala?.deDonde ?? "";
  /** Un envío que todavía necesita la cuenta de la página. */
  let mandando = false;
  const d = abrirDialogo({
    titulo: t("saldoMandarBtn"),
    onCerrar: () => {
      estado.abierta = false;
      if (!mandando) o.alSoltar?.();
    },
  });
  const linea = lineaDeEstado();
  const boton = botonPrincipal(t("saldoMandarOk"));
  d.pie.append(linea, boton);
  // La ventana de Mandar lleva su propia clase: en laptop es más ancha y en el celular va abajo, al alcance del pulgar.
  d.card.classList.add("dlg-mandar");

  /** Lo que dice la línea de estado. Un error se pinta aparte para que no se lea como un texto común. */
  const decir = (texto: string, mala = false): void => {
    linea.textContent = texto;
    linea.classList.toggle("bad", mala);
  };

  /** El costo que rige ahora: el configurado, salvo que el destino sea la propia cuenta del costo (eso no es un retiro). */
  const costoVigente = (): CostoDelRetiro | null => (estado.costo !== null && estado.destino !== estado.costo.destino ? estado.costo : null);
  /**
   * A lo que vuelve el monto cuando cambia si hay costo: todo el saldo o, con el premio puesto, lo que hace falta para que
   * llegue entero (el premio más el costo que rija).
   */
  const montoDePartida = (): bigint => (premio === null ? o.saldo : premio + (costoVigente()?.stroops ?? 0n));
  /** Con el premio puesto, cuánto le falta al saldo para mandarlo entero, o `null` si alcanza. El monto nunca se baja para que alcance. */
  const faltaParaElPremio = (): bigint | null => (premio !== null && !estado.fin && estado.monto > o.saldo ? estado.monto - o.saldo : null);
  /**
   * Con el premio puesto y el costo del envío, un premio menor a lo menos que llega con un retiro (1 dólar digital) no se puede
   * mandar. El panel y la sala no activan una campaña así, pero si llega una, la ventana lo dice en lugar de dejar Mandar apagado
   * sin decir por qué.
   */
  const premioChico = (): boolean => premio !== null && !estado.fin && costoVigente() !== null && premio < LLEGA_MINIMO;
  /** Lo que llega al destino con el monto elegido: lo mismo sin costo, y el monto menos el costo con costo. */
  const llegaAhora = (): bigint => {
    const costo = costoVigente();
    return costo === null ? estado.monto : llegaDe(estado.monto, costo.stroops);
  };
  /** Con costo, una nota de texto que se lee como una orden de compra no se manda: el costo se mezclaría con una orden. */
  const notaBloqueada = (): boolean => costoVigente() !== null && estado.nota.tipo === "texto" && notaParecidaAUnaOrden(estado.nota.valor);
  /** Con costo, por qué el saldo no alcanza para retirar, o `null` si alcanza. */
  const faltaSaldo = (): "costo" | "minimo" | null => {
    const costo = costoVigente();
    return costo === null || estado.fin ? null : faltaParaRetirar(o.saldo, costo.stroops);
  };

  const listo = (): boolean => {
    if (!estado.costoMirado || estado.destino === null || estado.lectura === null || estado.monto <= 0n) return false;
    if (faltaParaElPremio() !== null) return false;
    const costo = costoVigente();
    if (costo !== null && (!puedeRetirar(estado.monto, costo.stroops) || notaBloqueada())) return false;
    return puedeRecibir(estado.lectura, deps.red, llegaAhora());
  };

  /** Lo que se dice cuando el saldo no alcanza para retirar: no se arma nada. */
  function textoDeQueNoAlcanza(falta: "costo" | "minimo", costo: bigint): string {
    const tiene = dolares(o.saldo);
    const cuesta = montoEnTexto(costo, getLang());
    if (falta === "costo") return con(t("saldoRetiroNoAlcanza"), { c: cuesta, n: tiene });
    return con(t("saldoRetiroMinimo"), { m: montoEnTexto(minimoParaRetirar(costo), getLang()), c: cuesta, n: tiene });
  }

  /** Los botones de monto: Todo, La mitad (si alcanza con costo) y de a un dólar. */
  function botonesDeMonto(quieto: string): string {
    const costo = costoVigente();
    const mitad = costo === null || seOfreceLaMitad(o.saldo, costo.stroops);
    const eligioTodo = estado.monto === o.saldo;
    const eligioLaMitad = estado.monto === mitadDe(o.saldo) && !eligioTodo;
    return (
      `<button type="button" class="mini" data-mandar="todo" aria-pressed="${eligioTodo}"${quieto}>${esc(t("saldoMandarTodo"))}</button>` +
      (mitad
        ? `<button type="button" class="mini" data-mandar="mitad" aria-pressed="${eligioLaMitad}"${quieto}>${esc(t("saldoMandarMitad"))}</button>`
        : "") +
      `<button type="button" class="mini" data-mandar="menos" aria-label="${esc(t("saldoMandarMenos"))}"${quieto}>-1</button>` +
      `<button type="button" class="mini" data-mandar="mas" aria-label="${esc(t("saldoMandarMas"))}"${quieto}>+1</button>`
    );
  }

  /**
   * La fila de cuánto: sin costo, el monto y sus botones. Con costo, los tres números: lo que sale, el costo y lo que llega.
   * Con el premio puesto no hay botones: el monto no se elige.
   */
  function filaDeCuanto(quieto: string): string {
    const costo = costoVigente();
    const montos = premio === null ? `<dd class="saldo-montos">${botonesDeMonto(quieto)}</dd>` : "";
    if (costo === null) {
      const monto = esc(con(t("saldoMonto"), { n: formato(estado.monto) }));
      return `<div class="saldo-dato"><dt>${esc(t("saldoMandarCuanto"))}</dt><dd><b data-mandar="monto">${monto}</b></dd>${montos}</div>`;
    }
    return (
      `<div class="saldo-dato"><dt>${esc(t("saldoRetiroSale"))}</dt><dd><b data-mandar="sale">${esc(dolares(estado.monto))}</b></dd>${montos}</div>` +
      `<div class="saldo-dato"><dt>${esc(t(premio !== null && hayCostoDelPremio(entornoDelBuild()) ? "saldoEnvioCosto" : "saldoRetiroCosto"))}</dt><dd><span data-mandar="costo">${esc(dolares(costo.stroops))}</span></dd></div>` +
      `<div class="saldo-dato"><dt>${esc(t("saldoRetiroLlega"))}</dt><dd><b data-mandar="llega">${esc(dolares(llegaAhora()))}</b></dd></div>`
    );
  }

  /** Lo que dice la línea de estado cuando ya se puede mandar: cuánto y a quién. */
  function resumenDe(destino: string): string {
    const costo = costoVigente();
    if (costo === null) return con(t("saldoMandarResumen"), { n: formato(estado.monto), corta: corta(destino) });
    return con(t("saldoRetiroResumen"), { n: dolares(estado.monto), c: dolares(costo.stroops), m: dolares(llegaAhora()), corta: corta(destino) });
  }

  /** Pinta la ventana. Con `resumen`, la línea de estado dice cuánto y a quién (si ya se puede mandar). */
  function pintar(resumen = false): void {
    if (!estado.abierta) return;
    const nota = estado.nota.tipo === "ninguna" ? t("saldoMandarSinNota") : estado.nota.valor;
    // Mandando, mandado o en camino: lo elegido queda a la vista, pero ya no se cambia.
    const quieto = estado.fin || estado.enviando ? " disabled" : "";
    const campo = (cual: "dir" | "nota", etiqueta: string): string =>
      estado.pegarAMano && !quieto
        ? `<input class="saldo-bs" data-mandar="campo-${cual}" type="text" autocomplete="off" spellcheck="false" aria-label="${esc(etiqueta)}" placeholder="${esc(etiqueta)}">`
        : "";
    const total = estado.fin ? "" : `<p class="saldo-total">${esc(con(t("saldoTenes"), { n: formato(o.saldo) }))}</p>`;
    // De quién es el premio, arriba de todo y en cada estado de la ventana: también cuando el saldo no alcanza y ya mandado.
    const paraQuien = deQuien === "" ? "" : `<h3 class="saldo-titulo" data-mandar="para">${esc(con(t("saldoMandarPremioDe"), { nombre: deQuien }))}</h3>`;
    // Con la pregunta a la vista no hay otra acción: Mandar vuelve cuando se contesta.
    d.pie.style.display = estado.previo === null ? "" : "none";
    if (estado.previo !== null) {
      preguntarPorElPrevio(estado.previo, paraQuien);
      return;
    }
    if (premioChico()) {
      // Un premio que con el costo del envío no se puede mandar: no se arma nada y la pantalla dice por qué, antes que cuánto falta.
      d.cuerpo.innerHTML = paraQuien + total;
      boton.disabled = true;
      linea.classList.remove("ok");
      decir(t("saldoMandarPremioChico"), true);
      return;
    }
    const faltaPremio = faltaParaElPremio();
    if (faltaPremio !== null) {
      // Con el premio puesto y el saldo corto no se baja el monto ni se arma nada: la pantalla dice cuánto falta.
      d.cuerpo.innerHTML = paraQuien + total;
      boton.disabled = true;
      linea.classList.remove("ok");
      decir(con(t("saldoMandarFaltaPremio"), { n: montoEnTexto(faltaPremio, getLang()) }));
      return;
    }
    const falta = faltaSaldo();
    const costoDeAhora = costoVigente();
    if (falta !== null && costoDeAhora !== null) {
      // El saldo no alcanza para un retiro: sin montos ni botón activo, y la pantalla dice por qué. No se arma nada.
      d.cuerpo.innerHTML = paraQuien + total;
      boton.disabled = true;
      linea.classList.remove("ok");
      decir(textoDeQueNoAlcanza(falta, costoDeAhora.stroops));
      return;
    }
    // Con la cuenta que dejó quien ganó no hay nada que pegar. Usar otra dirección, de apoyo, trae los botones de siempre.
    const conLaDejada = dejada !== null && !estado.otra;
    const cambiar = (cual: "otra" | "dejada" | "mirar" | "descartar", clave: string): string =>
      `<button type="button" class="mini ghost" data-mandar="${cual}"${quieto}>${esc(t(clave))}</button>`;
    const botonesDeDireccion = conLaDejada
      ? (estado.lectura !== null && !puedeRecibir(estado.lectura, deps.red, llegaAhora()) ? cambiar("mirar", "saldoMandarMirarDeNuevo") : "") +
        cambiar("otra", "saldoMandarOtra") +
        cambiar("descartar", "saldoMandarDescartar")
      : `<button type="button" class="mini" data-mandar="pegar-dir"${quieto}>${esc(t("saldoMandarPegar"))}</button>${campo("dir", t("saldoMandarPegar"))}` +
        (dejada === null ? "" : cambiar("dejada", "saldoMandarLaDejada"));
    // De dónde vino la cuenta y con qué letras compararla. Con otra dirección puesta, que no es la que dejó quien ganó.
    const pistaDeLaCuenta = conLaDejada ? deDonde : dejada !== null && estado.destino !== null && estado.destino !== dejada ? t("saldoMandarNoEsLaSuya") : "";
    d.cuerpo.innerHTML =
      paraQuien +
      // El saldo de antes de mandar: después de mandado ya no es el que hay.
      total +
      `<section class="saldo-paso">` +
      `<dl class="saldo-datos">` +
      `<div class="saldo-dato"><dt>${esc(t("saldoMandarA"))}</dt><dd>` +
      (estado.destino ? `<code class="saldo-dir" data-mandar="dir">${esc(estado.destino)}</code>` : "") +
      (pistaDeLaCuenta === "" ? "" : `<span class="saldo-pista" data-mandar="de-donde">${esc(pistaDeLaCuenta)}</span>`) +
      `${botonesDeDireccion}</dd></div>` +
      (conLaDejada
        ? ""
        : `<div class="saldo-dato"><dt>${esc(t("saldoNota"))}</dt><dd><span data-mandar="nota">${esc(nota)}</span>` +
          `<button type="button" class="mini" data-mandar="pegar-nota"${quieto}>${esc(t("saldoMandarNota"))}</button>${campo("nota", t("saldoMandarNota"))}</dd>` +
          `<dd class="saldo-pista">${esc(t("saldoMandarNotaAyuda"))}</dd></div>`) +
      filaDeCuanto(quieto) +
      `</dl></section>`;
    const en = (k: string, f: () => void): void => d.cuerpo.querySelector<HTMLElement>(`[data-mandar="${k}"]`)?.addEventListener("click", f);
    en("pegar-dir", () => void pegar("dir"));
    en("pegar-nota", () => void pegar("nota"));
    en("otra", () => elegir(true));
    en("dejada", () => elegir(false));
    en("descartar", () => void descartar());
    en("mirar", () => void usar("dir", dejada ?? ""));
    en("todo", () => cambiarMonto(o.saldo));
    en("mitad", () => cambiarMonto(mitadDe(o.saldo)));
    en("menos", () => cambiarMonto(otroDolar(-1)));
    en("mas", () => cambiarMonto(otroDolar(1)));
    for (const cual of ["dir", "nota"] as const) {
      d.cuerpo.querySelector<HTMLInputElement>(`[data-mandar="campo-${cual}"]`)?.addEventListener("change", (ev) => void usar(cual, (ev.target as HTMLInputElement).value));
    }
    // Mientras se manda, el botón queda apagado: un segundo toque no arma otro envío.
    boton.disabled = estado.fin ? false : estado.enviando || !listo();
    if (resumen && !estado.fin && listo() && estado.destino) decir(resumenDe(estado.destino));
    if (estado.costoFallo) {
      linea.classList.remove("ok");
      decir(t("saldoRetiroNoDisponible"), true);
    }
  }

  /** Pinta la pregunta: ya salió un pago que puede ser el de este premio. El foco va al sí, que no mueve plata, y el lector la dice. */
  function preguntarPorElPrevio(previo: PagoPrevio, paraQuien: string): void {
    const fecha = (s: number): string => new Intl.DateTimeFormat(getLang(), { dateStyle: "long", timeStyle: "short" }).format(s * 1000);
    const pregunta =
      previo === "muchos"
        ? t("saldoMandarPrevioMuchos")
        : con(t("saldoMandarPrevio"), { n: con(t("saldoMonto"), { n: formato(previo.monto) }), corta: corta(previo.a), cuando: fecha(previo.cuando) });
    d.cuerpo.innerHTML =
      `${paraQuien}<p id="mandar-previo" data-mandar="previo">${esc(pregunta)}</p>` +
      `<div class="saldo-montos"><button type="button" class="mini" data-mandar="previo-si" aria-describedby="mandar-previo">${esc(t("saldoMandarPrevioSi"))}</button>` +
      `<button type="button" class="mini ghost" data-mandar="previo-no" aria-describedby="mandar-previo">${esc(t("saldoMandarPrevioNo"))}</button></div>`;
    linea.classList.remove("ok");
    decir("");
    d.cuerpo.querySelector('[data-mandar="previo-si"]')?.addEventListener("click", () => {
      // Sin saber cuál fue se anota igual, sin la huella: ese premio no se vuelve a ofrecer.
      void anotarElPrevio(previo === "muchos" ? null : { destino: previo.a, tx: previo.tx });
    });
    d.cuerpo.querySelector('[data-mandar="previo-no"]')?.addEventListener("click", () => {
      if (previo === "muchos") estado.noFueNinguno = true;
      else estado.noEran.push(previo.tx);
      estado.previo = null;
      // Se vuelve a empezar entero, con la misma búsqueda: puede haber otro pago parecido. El botón tocado se va: el foco queda adentro.
      void mandar();
      d.card.focus({ preventScroll: true });
    });
    d.cuerpo.querySelector<HTMLElement>('[data-mandar="previo-si"]')?.focus({ preventScroll: true });
  }

  /** Quien organiza dijo que este premio ya lo pagó, con ese pago o sin saber cuál: la sala lo anota como mandado y no se manda nada. */
  async function anotarElPrevio(pago: { destino: string; tx: string } | null): Promise<void> {
    if (!o.enSala || estado.enviando) return;
    estado.previo = null;
    estado.enviando = true;
    pintar();
    const r = await o.enSala.yaEsta(pago).catch((): "red" => "red");
    estado.enviando = false;
    if (!estado.abierta) return;
    if (r === "ok") {
      cerrarElEnvio(t("saldoMandarPrevioListo"));
      linea.classList.add("ok");
    } else {
      // Ese pago ya es el de otro premio: al probar de nuevo no se pregunta otra vez por él.
      if (r === "de-otro" && pago !== null) estado.noEran.push(pago.tx);
      sinApartar(r);
    }
    pintar();
    // El botón que se tocó ya no está: el foco sigue en la ventana, en lo que queda por hacer.
    boton.focus({ preventScroll: true });
  }

  /**
   * Si se puede seguir con un premio de la sala porque nada indica que ya se haya pagado por fuera. Si no, ya se dijo por qué o quedó la
   * pregunta puesta.
   *
   * Se mira con el pago ya armado, nunca antes. Uno hecho recién desde otro aparato puede no verse todavía, pero gasta la misma
   * secuencia de la cuenta: si al armar tampoco se veía, de los dos la red acepta uno solo, y si ya se veía, esta mirada lo encuentra.
   */
  async function nadaMandadoPorFuera(sala: PremioParaMandar, destino: string, llega: bigint): Promise<boolean> {
    const b = { origen: o.address, destino, llega, desde: sala.desde, sabidos: [...sala.sabidos(), ...estado.noEran] };
    const r = await (deps.yaMandado?.(b) ?? Promise.resolve("ninguno" as const)).catch(() => "red" as const);
    if (!estado.abierta) return false;
    if (r === "ninguno" || (r === "muchos" && estado.noFueNinguno)) return true;
    if (r === "red") decir(t("saldoMandarSinSala"), true);
    else estado.previo = r;
    return false;
  }

  /** Un dólar más o menos de lo que sale de la cuenta, con el piso que corresponde si hay costo. */
  function otroDolar(signo: 1 | -1): bigint {
    const costo = costoVigente();
    return costo === null ? deAUnDolar(estado.monto, signo, o.saldo) : deAUnDolarConCosto(estado.monto, signo, o.saldo, costo.stroops);
  }

  function cambiarMonto(m: bigint): void {
    if (estado.fin || estado.enviando) return;
    estado.monto = m;
    linea.classList.remove("ok");
    const noRecibe = estado.destino && estado.lectura !== null && !puedeRecibir(estado.lectura, deps.red, llegaAhora());
    if (noRecibe) decir(t("saldoMandarNoRecibe"), true);
    pintar(true);
  }

  /**
   * Cambia el destino. Si con eso cambia si hay costo (pagar a la propia cuenta del costo no lo cobra), lo elegido vuelve a
   * Todo: un monto que servía sin costo puede no servir con costo. Con el premio puesto vuelve a lo que hace falta para que
   * el premio llegue entero.
   */
  function fijarDestino(dir: string | null): void {
    const habiaCosto = costoVigente() !== null;
    estado.destino = dir;
    if ((costoVigente() !== null) !== habiaCosto) estado.monto = montoDePartida();
  }

  /** Pegar otra dirección, o volver a la cuenta que dejó quien ganó. En los dos casos se empieza sin nota. */
  function elegir(otra: boolean): void {
    if (estado.fin || estado.enviando || dejada === null) return;
    estado.otra = otra;
    estado.nota = { tipo: "ninguna" };
    estado.lectura = null;
    fijarDestino(null);
    linea.classList.remove("ok");
    decir("");
    if (otra) pintar();
    else void usar("dir", dejada);
    d.cuerpo.querySelector<HTMLElement>(`[data-mandar="${otra ? "pegar-dir" : "otra"}"]`)?.focus();
  }

  /** Pone la cuenta que hay ahora en la sala y la mira. Sin ninguna queda la ventana de siempre, con Pegar dirección. */
  async function ponerLaDejada(x: CuentaDejada): Promise<void> {
    dejada = x.destino ?? null;
    deDonde = x.deDonde ?? "";
    estado.otra = false;
    estado.nota = { tipo: "ninguna" };
    estado.lectura = null;
    fijarDestino(null);
    if (dejada === null) pintar();
    else await usar("dir", dejada);
  }

  /** La cuenta de quien ganó cambió con la ventana abierta: no se mandó nada, y se muestra la que hay ahora. */
  async function mostrarElCambio(): Promise<void> {
    if (!o.enSala) return;
    estado.enviando = true;
    pintar();
    const x = await o.enSala.releer().catch((): "red" => "red");
    estado.enviando = false;
    if (!estado.abierta) return;
    if (x === "red" || x === "no-libre") {
      // La que se ve ya no vale: sin la nueva a la vista, Mandar vuelve a preguntarle a la sala, que no aparta con la de antes.
      sinApartar(x === "red" ? "red" : "en-camino");
      pintar();
      return;
    }
    await ponerLaDejada(x);
    if (!estado.abierta) return;
    // Si la nueva no puede recibir, ya se dijo qué hacer. Si puede, hay que mirarla antes de tocar Mandar.
    if (!linea.classList.contains("bad")) decir(t("saldoMandarCambio"), true);
    d.card.focus({ preventScroll: true });
  }

  /** Saca la cuenta que dejó quien ganó, para que deje otra desde su celular. No mueve plata y solo se puede con el premio libre. */
  async function descartar(): Promise<void> {
    if (!o.enSala || estado.fin || estado.enviando || dejada === null) return;
    estado.enviando = true;
    pintar();
    const r = await o.enSala.descartar(dejada).catch((): "red" => "red");
    estado.enviando = false;
    if (!estado.abierta) return;
    if (r === "cambio") return mostrarElCambio();
    if (r === "ok") {
      await ponerLaDejada({});
      decir(t("saldoMandarDescartada"));
    } else {
      sinApartar(r);
      pintar();
    }
    (d.cuerpo.querySelector<HTMLElement>('[data-mandar="pegar-dir"], [data-mandar="descartar"]:not(:disabled)') ?? boton).focus({ preventScroll: true });
  }

  async function pegar(cual: "dir" | "nota"): Promise<void> {
    if (estado.fin || estado.enviando) return;
    const texto = await deps.pegar();
    if (!estado.abierta) return;
    if (texto === null) {
      // El navegador no deja leer el portapapeles: un campo donde pegarlo.
      estado.pegarAMano = true;
      pintar();
      d.cuerpo.querySelector<HTMLInputElement>(`[data-mandar="campo-${cual}"]`)?.focus();
      return;
    }
    await usar(cual, texto);
  }

  async function usar(cual: "dir" | "nota", texto: string): Promise<void> {
    // Mandando, mandado o en camino: ya no se cambia nada.
    if (estado.fin || estado.enviando) return;
    linea.classList.remove("ok");
    if (cual === "nota") {
      const n = leerNota(texto);
      const sirve = n !== null && !(costoVigente() !== null && n.tipo === "texto" && notaParecidaAUnaOrden(n.valor));
      if (!sirve) decir(t("saldoMandarNotaMala"), true);
      else {
        estado.nota = n;
        decir("");
      }
      pintar(sirve);
      return;
    }
    const dir = leerDireccion(texto);
    estado.lectura = null;
    if (dir === null || dir === o.address) {
      fijarDestino(null);
      decir(t(dir !== null && dir === dejada ? "saldoMandarEsTuya" : "saldoMandarNoRecibe"), true);
      pintar();
      return;
    }
    fijarDestino(dir);
    decir(t("saldoMandarMirando"));
    pintar();
    const l = await deps.mirar(dir);
    if (!estado.abierta || estado.destino !== dir) return;
    estado.lectura = l;
    if (l === "sin-red") decir(t("saldoError"), true);
    else if (notaBloqueada()) decir(t("saldoMandarNotaMala"), true);
    else if (puedeRecibir(l, deps.red, llegaAhora())) decir("");
    else decir(t(noRecibeEsta()), true);
    pintar(true);
  }

  boton.addEventListener("click", () => {
    if (boton.disabled) return;
    if (estado.fin) {
      d.cerrar();
      return;
    }
    void mandar();
  });

  /**
   * Con el premio puesto: si hay otro envío que todavía puede entrar. Lo dicen los envíos de esta pestaña que no terminaron
   * y, si no hay ninguno, la marca de la billetera. `null` si no se pudo saber: entonces tampoco se manda.
   */
  async function otroEnCamino(): Promise<boolean | null> {
    if (enviosSinTerminar > 0) return true;
    if (deps.ocupada === undefined) return false;
    return deps.ocupada().catch((): null => null);
  }

  async function mandar(): Promise<void> {
    if (estado.enviando || !listo() || !estado.destino) return;
    boton.disabled = true;
    linea.classList.remove("ok");
    decir(t("saldoMandarEnCurso"));
    estado.enviando = true;
    pintar();
    const datos: DatosDelEnvio = { red: deps.red, origen: o.address, destino: estado.destino, monto: estado.monto, nota: estado.nota, ...(premio === null ? {} : { envio: true as const, ...(o.premio ? { premio: o.premio } : {}) }) };
    const costo = costoVigente();
    let cambio = false;
    mandando = true;
    // Una billetera que se abre en su ventana la aparta en el toque, antes de cualquier espera.
    const ventana = apartarEnElToque();
    try {
      // Con el premio puesto se mandan varios seguidos. Si el anterior todavía puede entrar, este no se prepara ni se manda:
      // así un premio nunca se da por mandado con el resultado de otro. El botón queda para probar más tarde.
      const otro = premio === null ? false : await otroEnCamino();
      if (otro === false) {
        cambio = (await enviarLoElegido(costo === null ? datos : { ...datos, costo })) === "cambio";
      } else if (estado.abierta) decir(t(otro === null ? "saldoMandarNoSalio" : "saldoMandarOcupado"), true);
    } finally {
      estado.enviando = false;
      mandando = false;
      soltarLoApartado(ventana);
      if (!estado.abierta) o.alSoltar?.();
    }
    if (cambio && estado.abierta) return mostrarElCambio();
    pintar();
  }

  /** Lo que se dice de un destino que no puede recibir: la cuenta que dejó quien ganó la arregla quien ganó. */
  const noRecibeEsta = (): "saldoMandarPedile" | "saldoMandarNoRecibe" => (dejada !== null && estado.destino === dejada ? "saldoMandarPedile" : "saldoMandarNoRecibe");

  /** Terminó: el botón cierra y no se ofrece mandar de nuevo. */
  function cerrarElEnvio(texto: string, mala = false): void {
    estado.fin = true;
    boton.textContent = t("acctClose");
    decir(texto, mala);
  }

  /**
   * La sala no dejó dar ese paso. Sin conexión, con un pago que ya es el de otro premio o con otro premio saliendo, se puede probar de
   * nuevo. Si ya se está mandando o ya salió, terminó. `sobre`: la sala leyó lo armado y para ella no es el pago de ese premio. Lo armó
   * esta misma página, así que son la sala y el sitio los que no están de acuerdo, por ejemplo en cuánto cuesta el envío: se arregla de
   * nuestro lado, y mientras tanto no se cierra nada.
   */
  function sinApartar(r: Exclude<Apartado, "ok">): void {
    if (r === "en-camino" || r === "mandado") cerrarElEnvio(t(r === "mandado" ? "saldoMandarYaSalio" : "saldoMandarEnCurso"), true);
    else decir(t(r === "de-otro" ? "saldoMandarDeOtro" : r === "ocupada" ? "saldoMandarOcupado" : r === "cambio" ? "saldoMandarCambio" : r === "reloj" ? "saldoMandarReloj" : r === "sobre" ? "saldoMandarServicio" : r === "falta-codigo" ? "saldoMandarFaltaCodigo" : "saldoMandarSinSala"), true);
    if (r === "sobre") avisarError("saldoMandarServicio", "premio", undefined, linea);
  }

  /**
   * La sala no reconoció el pago y hay un costo de antes, menor: puede ser una sala que todavía no conoce el nuevo. La ventana pasa a ese
   * costo, dice que todavía no se mandó, y mandar es otro toque: nunca se cobra un número que no se vio. `false` si no hay otro costo, o ya se probó con él.
   */
  function seguirConElDeAntes(datos: DatosDelEnvio): boolean {
    const otro = datos.costo ? (deps.costoMenorDeAntes?.(datos.costo) ?? null) : null;
    if (otro === null || !estado.abierta) return false;
    estado.costo = otro;
    estado.monto = montoDePartida();
    decir(con(t("saldoMandarOtroCosto"), { c: dolares(otro.stroops) }), true);
    return true;
  }

  /**
   * Manda un premio que lleva la sala. Se aparta para este pago antes de firmar. Sin un sí no se firma y ya se dijo por qué
   * (`nada`), o la cuenta de quien ganó cambió y hay que mostrar la nueva (`cambio`). Lo que terminó sin saberse, o lanzando un error,
   * queda en camino: a la sala no se le dice que no salió.
   */
  async function enviarElDeLaSala(sala: PremioParaMandar, xdr: string, datos: DatosDelEnvio): Promise<ResultadoDelEnvio | "nada" | "cambio"> {
    // Un premio sale siempre con su costo: sin él la billetera no lo manda, y lo armado viviría más de lo que la sala espera antes de
    // apartar otro (`VIDA_DE_UN_PAGO_MS`). No se aparta.
    if (!datos.costo) return "no-salio";
    const huella = await (deps.huella?.(xdr) ?? Promise.resolve(null)).catch(() => null);
    // Lo armado no se puede leer: no es la conexión y repetirlo da lo mismo. No se apartó ni se firmó nada.
    if (huella === null) return "no-coincide-tope";
    const apartado = await sala.apartar({ destino: datos.destino, tx: huella, cuenta: dejada, sobre: xdr }).catch((): "red" => "red");
    if (apartado === "cambio") return "cambio";
    if (apartado === "sobre" && seguirConElDeAntes(datos)) return "nada";
    if (apartado !== "ok") {
      if (estado.abierta) sinApartar(apartado);
      return "nada";
    }
    // Cerró la ventana mientras se apartaba: no se firma nada.
    if (!estado.abierta) {
      await sala.noSalio(huella);
      return "nada";
    }
    const r = await deps.enviar(xdr, o.address, { ...datos, apartado: huella }).catch(() => "en-curso" as const);
    // Que salió se dice sin esperar: si la sala no lo anota, la fila lo comprueba sola en la red por esta huella.
    if (r === "listo") void sala.salio(huella);
    else if (r !== "en-curso") await sala.noSalio(huella);
    return r;
  }

  async function enviarLoElegido(datos: DatosDelEnvio): Promise<"cambio" | void> {
    const p = await deps.preparar(datos).catch(() => ({ ok: false, motivo: "sin-red" }) as const);
    if (!estado.abierta) return;
    if (!p.ok) {
      // Si el destino ya no puede recibir, se vuelve a mirar: Mandar queda apagado hasta que pueda.
      if (p.motivo === "no-recibe") estado.lectura = await deps.mirar(datos.destino).catch(() => "sin-red" as const);
      if (!estado.abierta) return;
      const clave = p.motivo === "no-recibe" ? noRecibeEsta() : claveDeQueNoSePudo(p.motivo);
      decir(t(clave), true);
      avisarError(clave, "premio", p, linea);
      return;
    }
    if (o.enSala && !(await nadaMandadoPorFuera(o.enSala, datos.destino, llegaDe(datos.monto, datos.costo?.stroops ?? 0n)))) return;
    // El envío se cuenta mientras dura, también si la ventana se cierra antes de saber cómo terminó.
    let r: ResultadoDelEnvio | "nada" | "cambio";
    enviosSinTerminar++;
    try {
      r = o.enSala ? await enviarElDeLaSala(o.enSala, p.xdr, datos) : await deps.enviar(p.xdr, o.address, datos).catch(() => "no-salio" as const);
    } finally {
      enviosSinTerminar--;
    }
    if (r === "nada") return;
    if (r === "cambio") return r;
    if (!estado.abierta) return;
    if (r === "listo" || r === "en-curso") {
      // Mandado, o en camino: no se ofrece mandar de nuevo.
      estado.fin = true;
      boton.textContent = t("acctClose");
      decir(r === "listo" ? textoDeListo(datos) : t("saldoMandarEnCurso"));
      if (r === "listo") linea.classList.add("ok");
      return;
    }
    if (r === "no-coincide" || r === "no-coincide-tope") {
      // No se mandó nada. La primera vez se puede probar otra vez. Con el tope, desde esta pestaña ya no.
      if (r === "no-coincide-tope") {
        estado.fin = true;
        boton.textContent = t("acctClose");
      }
      decir(`${t("saldoMandarNoCoincide")} ${t(r === "no-coincide" ? "cofirmaOtraVez" : "cofirmaEscribinos")}`, true);
      avisarError("saldoMandarNoCoincide", "premio", undefined, linea);
      return;
    }
    const clave = r === "no-aprobado" ? "saldoActivarNoAprobado" : r === "firmo-otra" ? "errAnchor.walletOtra" : "saldoMandarNoSalio";
    decir(t(clave), true);
    avisarError(clave, "premio", undefined, linea);
  }

  pintar();
  if (dejada !== null) void usar("dir", dejada);
  // El costo del retiro de esta cuenta: hasta saberlo no se manda nada. Sin la función no hay costo. Si no se puede saber,
  // no se manda y se dice, porque mandar sin costo lo que tiene que llevarlo sería otro envío distinto del pedido.
  if (deps.costo !== undefined) {
    void deps.costo(o.address, premio === null ? undefined : { saldo: o.saldo, llega: premio, quedan: o.quedan }).then(
      (costo) => {
        if (!estado.abierta) return;
        estado.costo = costo;
        estado.costoMirado = true;
        if (costo === null && estado.destino === null) return;
        // Si el costo rige, lo elegido antes de saberlo vuelve a Todo: un monto que servía sin costo puede no servir con
        // costo. Con el premio puesto pasa a ser el premio más el costo. Una nota que no puede ir con costo se dice.
        if (costoVigente() !== null) estado.monto = montoDePartida();
        if (notaBloqueada()) decir(t("saldoMandarNotaMala"), true);
        pintar(true);
      },
      () => {
        estado.costoFallo = true;
        pintar();
      },
    );
  }
}
