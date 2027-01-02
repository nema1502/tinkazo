import { $ } from "../dom";
import { getLang, onLangChange, t } from "../i18n";
import { enStand, sinGrabar } from "../ensayo-modo";
import { app } from "../state";
import { type DetalleDelPatrocinio, type Diagnostico, type FuentesDelChequeo, chequearRed, conElTopeDelPortero, crearChequeo, grabaLaCuentaPorCosto, llamarRpc, simularConRpc, sinInternetConLaCaja, umbralesDe } from "../stellar/chequeo-red";
import { network } from "../stellar/config";
import { esNoQueBloquea } from "../stellar/errores";
import { comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";
import { ahoraEnLaRed, anotarLaHora, elRelojSalto, seSabeLaHora, simularConLaHora } from "../stellar/hora-de-la-red";
import { grifoDisponible } from "../stellar/grifo";
import { type EstadoDelPatrocinio, estadoDelPatrocinio, ultimoEstado } from "../stellar/patrocinador";
import { conCuandoVuelve } from "../evento-cuando";
import { fondosDeLaCuenta } from "../stellar/reserva-de-la-cuenta";
import {
  PAUSA_SIN_SABER_MS,
  quedoCargada,
  recargaDeLaCuenta,
  recargasDePrueba,
  type ResultadoDeRecarga,
  saldoParaSellarYGrabar,
  sinSaldoParaGrabar,
} from "./saldo-de-prueba";
import { cobroPorUso, redPrincipalConPollar } from "../stellar/cobro-oficial";
import { anotar, anotarChequeo, leerRegistro, registroParaCopiar, saturacionReciente } from "../stellar/registro-red";
import { limpiarDetalle } from "./anchor";
import { ponerDetalle } from "./detalle-error";
import { filaDeDireccion } from "./fila-de-direccion";
import { pintarTeclaDeRecargar } from "./tecla-de-recargar";
import { type AccionRed, type ContextoDelPanel, NOMBRE_DE_ACCION, type Panel, TEXTO_DE_ACCION, loQueFalta, panelDe, patrocinioQueFrena, respuestaDelBoton } from "./red-acciones";
import { verError } from "./siguiente";
import { amigoRepetidoEnElCuadro, ordenNoCabe } from "./turnos";
import { canAnchor, claveDeSellar, currentSession } from "./wallet-ui";
import { CUENTA_TAPADA, laCuentaEstaTapada } from "./cuenta-tapada";
import { pintarLaTeclaCerrada } from "./tecla-cerrada";
import { AVISO_ALCANZAN, diceLoQueFalta, textoDeLaTecla } from "./boton-de-sellar";
import { ingresoPropioEn } from "../ingreso/tecla";
import { seTocoSellar } from "./logo-a-tiempo";
import { avisarError } from "../errores/aviso";
import { VIDA_DEL_TOQUE_MS } from "./sello-sin-internet";
import { marcarQueEsperaALaRed } from "./toque-que-espera";
import { seAbreEnVentana } from "../stellar/billeteras/en-el-toque";
import { salaDeCampanaActiva } from "../campana/en-curso";
import { practicarEnPrueba } from "./modo-ui";

/**
 * La red, a la vista antes de sellar.
 *
 * Esta es la pantalla de `chequeo-red.ts`: mira la red cuando hay cuenta y dos nombres
 * o más, después cada 60 s con la pestaña a la vista, al volver a ella y al cortarse o
 * volver la conexión, otra vez al apretar "Sellar la lista" si lo medido ya no está al
 * día, y cuando se toca "¿La red está bien?". Si todo está bien no dice nada. Si anda lenta, avisa en una
 * frase y deja sellar. Si no se puede sellar, la acción del caso **reemplaza** a
 * "Sellar la lista" (una sola acción principal, docs/ux.md), con lo demás en chiquito
 * y el detalle técnico plegado debajo.
 *
 * El orden de preferencia, siempre: volver a probar → sellar con otra fuente de comisión
 * → "Seguir sin sello", que pide confirmar y dice que ese sorteo no se podrá comprobar.
 *
 * Lo que decide qué mostrar vive en `red-acciones.ts` (con pruebas); acá solo se
 * dibuja y se conectan los botones.
 */

/** Cómo se sella desde acá: lo pone `main.ts`, para no importar `freeze.ts` en círculo. */
export interface OpcionesDeSellado {
  /** Seguir sin sello: modo libre con la ronda a 90 s, intentando sellar la misma ronda hasta el último momento. */
  sinSello?: boolean;
  /** Sin sello, la llave no toma el toque (`sellarConLlave` en `llave-sello.ts` devuelve null): va el modo libre de hoy. */
  sinLlave?: boolean;
  /** Con `sinSello`: esta cuenta sella con su llave, que pide a la persona. No hay con qué seguir intentando el sello solo (#593). */
  sellaConSuLlave?: boolean;
  /** Ya se miró la red: que el sellado no vuelva a frenar por lo mismo. */
  saltarChequeo?: boolean;
  /** La comisión la paga la cuenta de la persona, no el patrocinador. */
  pagarConMiCuenta?: boolean;
  /** Es el reintento de después de proteger la cuenta (`proteger-cuenta.ts`): el mismo intento de la persona, no otro. */
  protegida?: boolean;
  /** Volvió internet y sigue solo (`sello-sin-internet.ts`): cuándo fue el toque. Es el mismo intento de la persona, no otro. */
  trasElCorte?: number;
  /**
   * La caja de la red sigue sola: cuándo fue el toque, que vence contado desde ahí (`VIDA_DEL_TOQUE_MS`). Sin esto, si internet se cortaba
   * otra vez, el intento de la página contaba como un toque nuevo, y el sello podía salir muchos minutos después.
   */
  tocadoEn?: number;
  /** «Usar un cupón» de la caja de la red: si a la cuenta le falta el acceso, el paso abre en el campo del cupón. */
  conCupon?: boolean;
}

let sellarFn: ((o: OpcionesDeSellado) => Promise<void>) | null = null;
/** Para firmar no hace falta la persona: ni se aprueba a mano ni se abre una ventana aparte. Lo pone `main.ts`, con `sellarFn`. */
let firmaSola: () => boolean = () => true;
/** De la lista de ahora quedó un sello de la llave que no se sabe si entró. Lo pone `main.ts`, con `sellarFn`. */
let selloEnDuda: () => boolean = () => false;

/* ------------------------------------------------------------ el chequeo */

/** Un diagnóstico que no frena: el chequeo mismo no pudo correr. */
function diagnosticoRoto(e: unknown): Diagnostico {
  return {
    nivel: "verde",
    caso: null,
    casos: [],
    red: network.name,
    rpc: null,
    pagador: "propio",
    costoXlm: null,
    rojoXlm: umbralesDe(network.name).red.rojoXlm,
    ms: null,
    ledger: null,
    protocolo: null,
    inclusionP90: null,
    saldoXlm: null,
    restaurar: false,
    sinInternet: false,
    sinChequeo: true,
    motivo: `el chequeo no pudo correr: ${e instanceof Error ? e.message.slice(0, 60) : "?"}`,
    hora: Date.now(),
  };
}

/** Las fuentes de verdad: los RPC, la cuenta, el SDK para armar el sello de muestra. */
async function fuentes(): Promise<FuentesDelChequeo> {
  const [{ rpcRed }, lite, { submitsItself }, sdk] = await Promise.all([import("../stellar/rpc-red"), import("../stellar/wallet-lite"), import("../stellar/wallet-pollar"), import("./chequeo-red-sdk")]);
  const w = lite.activeWallet();
  const rpc = rpcRed();
  const vigente = rpc.actual();
  const propio = !submitsItself(w);
  const origen = w?.address ?? (await sdk.cuentaDeMuestra());
  const armar = async (ahoraS: number): Promise<string> => (await sdk.armarSelloDeMuestra({ origen, contractId: network.contractId ?? "", passphrase: network.networkPassphrase, ahoraS })).xdr;
  const muestra = await armar(Math.floor(ahoraEnLaRed()));
  const direccion = w?.address ?? null;
  // La hora del último ledger, contra el reloj del aparato: con ella se elige la ronda del sello (`hora-de-la-red.ts`).
  let horaLeida: Promise<unknown> = Promise.resolve();
  const leerElLedger = (url: string): Promise<Record<string, unknown>> => {
    const r = llamarRpc(url, "getLatestLedger").then(async (led) => {
      await anotarLaHora(Number(led.closeTime));
      return led;
    });
    horaLeida = r.catch(() => undefined);
    return r;
  };
  return {
    red: network.name,
    passphrase: network.networkPassphrase,
    rpcs: [vigente, ...rpc.lista().filter((u) => u !== vigente)],
    pagador: propio ? "propio" : "patrocinado",
    llamar: (url, metodo) => (metodo === "getLatestLedger" ? leerElLedger(url) : llamarRpc(url, metodo)),
    simular: (url) => simularConLaHora(muestra, { armar, simular: (xdr) => simularConRpc(url, xdr), horaLeida }),
    horaDeLaRed: () => ahoraEnLaRed() * 1000,
    ...(propio && direccion ? { fondos: () => fondosDeLaCuenta(direccion, lite.xlmBalance) } : {}),
    sinInternet: async () => typeof navigator !== "undefined" && navigator.onLine === false && sinSalida(await comoEstaInternet()),
    internet: comoEstaInternet,
    saturacionReciente: () => saturacionReciente(),
    elegir: (_url, motivo) => void rpc.cambiar(motivo),
  };
}

/** Se supo algo que cambia lo medido: se vuelve a mirar, con la página quieta. */
const otraMirada = (): void => {
  chequeo.olvidar();
  programar();
};

/**
 * Lo que el portero del patrocinio dice de esta cuenta, si la red está bien: sin cupo, apagado o sin respuesta, no se
 * puede sellar gratis y se dice antes de apretar (no después de armar y firmar). Cuando paga Pollar, o no hay portero
 * configurado, no se pregunta nada. Cerrado ante la duda: si no contesta, tampoco se paga.
 */
async function conElPatrocinio(d: Diagnostico): Promise<Diagnostico> {
  // La revisión no pudo correr y no va a frenar nada, pero el toque elige el margen de la ronda con quién regía (`pagaElPortero`
  // en `anchor.ts`) y no le pregunta al portero (#576): se le pregunta acá, con la página quieta y sin esperar la respuesta.
  const s = currentSession();
  if (s && d.sinChequeo && d.pagador === "patrocinado" && !enElMomento()) void estadoDelPatrocinio(s.address);
  // Una noche cara: un evento de empresa pagado cierra su lista igual, y lo demás se corta donde siempre. Sin poder saberlo, lo medido, y
  // si se sabe después, con la página quieta se vuelve a mirar.
  const medido = d;
  if (s && d.caso === "costo-alto") d = await import("../stellar/evento-pagado").then((m) => m.siLoPago(medido, s.address, enElMomento() ? undefined : otraMirada)).catch(() => medido);
  if (d.nivel === "rojo" || d.sinInternet || d.sinChequeo || d.pagador !== "patrocinado") return d;
  if (!s) return d;
  // Con el cobro por uso, lo que se supo hace un momento alcanza: las compuertas del sello y del sorteo preguntan de
  // nuevo antes de la firma, y el portero cuenta las consultas por dirección (un stand sale por una sola wifi).
  const conCobro = cobroPorUso();
  const estado = await estadoDelPatrocinio(s.address, { forzar: !conCobro });
  // Con la red de prueba llena (#716), el sello puede costar más de lo que paga el portero: la caja roja, antes del toque.
  const caro = conElTopeDelPortero(d, estado.rige === "portero");
  if (caro !== d) return caro;
  // El cero de una cuenta sin acceso o sin sorteos lo resuelve la compuerta del sello, que corre solo con el cobro por uso.
  const patrocinio: DetalleDelPatrocinio | null = patrocinioQueFrena(estado, conCobro);
  if (!patrocinio) return d;
  return { ...d, nivel: "rojo", caso: "sin-patrocinio", casos: [...d.casos, { caso: "sin-patrocinio", nivel: "rojo" }], patrocinio, motivo: `el patrocinio no cubre: ${patrocinio.motivo}` };
}

/**
 * La cuenta de Prueba, con con qué sellar y grabar el sorteo antes del toque (#625, `saldo-de-prueba.ts`). Solo en la red
 * de prueba con el grifo prendido (con `?grifo=0` quien prueba quiere ver la cuenta vacía tal cual).
 *
 * La recarga nunca corre dentro de la revisión: la revisión también se espera después del toque de Sellar
 * (`chequearAntesDeSellar`), y el grifo puede tardar o no contestar. La arrancan solo las miradas de antes del toque
 * (`programar` y `vigilar`, con `recargarAntes`), va aparte, una a la vez por cuenta, con tope y con una pausa después
 * de un fallo (`recargasDePrueba`), y al terminar se vuelve a mirar. Una carga que se mandó y no se ve queda en camino:
 * el aviso de saldo sigue, con la nota de que está en camino, y de fondo solo se lee el saldo cada pocos segundos
 * (`mirarLaCarga`) hasta que se ve o ya no puede llegar. Después de cada sello se olvida lo que se supo
 * (`limpiarRed`): antes del premio siguiente el saldo se vuelve a leer. Lo que da la carga no se pinta desde el toque de
 * Sellar hasta que termina (docs/ux.md, principio 9).
 *
 * - La cuenta paga por sí misma (Varial, la de prueba) y no le alcanza para sellar: mientras se carga, la tecla lo dice
 *   ("Cargando saldo de prueba…"). Si no se pudo, queda la línea de siempre con la acción de cargar saldo de prueba
 *   (`cargar-saldo`), antes del toque.
 * - Paga Pollar: la cuenta no debería pagar nada, pero si Pollar no cubre una grabación, la paga la cuenta. Se carga de
 *   fondo, sin decir nada ni frenar, y solo si la cuenta ya existe (la crea Pollar). Si no se pudo, o si todavía no se
 *   sabe (la cuenta no está en la red o la red no contestó), y el saldo no alcanza, la caja lo dice en amarillo con la
 *   acción de cargar (`conAvisoDeSaldo`), y sin saber se vuelve a probar a los pocos segundos. Con el portero no: lo que
 *   él no cubre no lo paga la cuenta, y su cupo lo mira `conElPatrocinio`.
 */
const recargador = recargasDePrueba;

/** Cuántas veces seguidas se vuelve a probar pronto una carga que no supo (con `PAUSA_SIN_SABER_MS`, unos dos minutos). */
const REINTENTOS_SIN_SABER = 12;
let sinSaberSeguidos = 0;

/** Lo que el toque espera, como mucho, a su propia lectura del saldo con una carga en camino. Pasado esto, sigue sin ella. */
export const LECTURA_EN_EL_TOQUE_MS = 3_000;

/** Una lectura de fondo de la carga en camino está en curso: no se arma otra encima. */
let mirandoLaCarga = false;

/** La cuenta a la que se le está cargando saldo con la tecla tomada ("Cargando saldo de prueba…"). */
let cargandoSola: string | null = null;

const enPruebaConGrifo = (d: Diagnostico): boolean => network.name === "testnet" && grifoDisponible() && !d.sinInternet && !d.sinChequeo;

/** Paga Pollar (no el portero): lo que Pollar no cubre lo paga la cuenta. */
function rigePollar(direccion: string): boolean {
  const estado = ultimoEstado(direccion);
  return !estado || estado.rige === "pollar";
}

/**
 * La caja ya decía que nadie contesta y ahora el navegador se enteró de que no hay internet: es el mismo corte. La caja se queda, sigue
 * probando, y el toque de Sellar que esperaba no sale sin internet.
 */
function sigueElCorte(d: Diagnostico): Diagnostico {
  const p = vista.tipo === "panel" || vista.tipo === "ocupado" ? vista.p : null;
  return d.sinInternet && p?.caso === "rpc-caido" && p.nivel === "rojo" ? sinInternetConLaCaja(d) : d;
}

/**
 * Lo que se sabe de la recarga, sobre lo medido: no carga nada ni pregunta a la red (usa el saldo que leyó la última
 * recarga). Con Pollar, si la última recarga no anduvo o no supo, y el saldo no alcanza para el sello y la grabación (o
 * no se sabe), el aviso amarillo de `sinSaldoParaGrabar`.
 */
function conAvisoDeSaldo(medido: Diagnostico): Diagnostico {
  const d = sigueElCorte(medido);
  if (!enPruebaConGrifo(d) || d.pagador !== "patrocinado" || d.nivel === "rojo") return d;
  const s = currentSession();
  if (!s || !rigePollar(s.address)) return d;
  const ultimo = recargador.ultimo(s.address);
  // Con una carga en camino el aviso no se apaga: el saldo todavía no se ve, y el pago puede no llegar nunca.
  const enCamino = recargador.enCamino(s.address);
  if (!enCamino && ultimo !== "no-se-pudo" && ultimo !== "no-se-sabe" && ultimo !== "en-camino") return d;
  const saldo = recargador.saldo(s.address);
  if (saldo !== null && saldo >= saldoParaSellarYGrabar(d.costoXlm)) return d;
  return sinSaldoParaGrabar(d, saldo);
}

/**
 * Lo mismo, con la página quieta y la lista para sellar: sin internet la caja lo dice antes del toque y vuelve a probar sola. El toque no
 * pasa por acá: si se corta justo ahí, lo dice la línea del sello (`sello-sin-internet.ts`).
 */
const antesDelToque = (medido: Diagnostico): Diagnostico => {
  const d = elSelloQuedoEnDuda && (medido.sinInternet || medido.sinSalida) ? { ...medido, nivel: "verde" as const, caso: null, casos: [] } : conAvisoDeSaldo(medido.sinInternet ? sinInternetConLaCaja(medido) : medido);
  return miraPorLaLlave() ? loDeLaRedParaLaLlave(d) : d;
};

/**
 * Desde el toque de Sellar hasta que termina no se pinta nada nuevo (docs/ux.md, principio 9). Desde el toque mismo, no desde
 * `marcarSellado`: antes de marcarlo el toque todavía revisa la cuenta, el acceso y la confirmación del primer sello.
 */
const enElMomento = (): boolean => sellando || !!app.frozen || seTocoSellar();

/** Sin saber si la cuenta tiene saldo, o con uno que todavía no se ve: se vuelve a mirar en unos segundos, antes del toque, con un tope. */
function volverAProbarPronto(): void {
  sinSaberSeguidos++;
  if (sinSaberSeguidos > REINTENTOS_SIN_SABER) return;
  setTimeout(() => {
    if (!enElMomento()) programar();
  }, PAUSA_SIN_SABER_MS);
}

/**
 * Lo que falta mirar después de una carga que no dio una respuesta: la que pasó el tope sigue de fondo, y cuando de verdad
 * termina se vuelve a mirar; la que se mandó y no se ve, y la que no supo, en unos segundos. Lo medido se olvida solo si la
 * cuenta paga por sí misma y la carga llegó: con Pollar el saldo no está en lo medido. Nunca en el momento del sorteo.
 */
function mirarDespuesDe(r: ResultadoDeRecarga, direccion: string, propio: boolean): void {
  if (r === "no-se-sabe") volverAProbarPronto();
  if (r !== "en-camino") return;
  const fin = recargador.final(direccion);
  if (!fin) {
    mirarEnUnosSegundos();
    return;
  }
  void fin.then((x) => {
    if (enElMomento() || currentSession()?.address !== direccion) return;
    if (x === "recargada" && propio) chequeo.olvidar();
    programar();
  });
}

/** La próxima lectura de una carga en camino, en unos segundos y antes del toque. */
function mirarEnUnosSegundos(): void {
  setTimeout(() => {
    if (!enElMomento()) programar();
  }, PAUSA_SIN_SABER_MS);
}

/**
 * Con una carga en camino, de fondo solo se lee el saldo: nunca se carga otra, y esta lectura no es una carga en curso (el
 * toque no la espera). Si llegó, se vuelve a mirar y el aviso se va (o, si no alcanza, la mirada siguiente carga lo que
 * falta). Si no, se lee de nuevo en unos segundos, hasta que ya no puede llegar.
 */
function mirarLaCarga(direccion: string, necesario: number, propio: boolean): void {
  if (mirandoLaCarga) return;
  mirandoLaCarga = true;
  void recargador.mirar(direccion, necesario, recargaDeLaCuenta(direccion, false)).then((r) => {
    mirandoLaCarga = false;
    if (enElMomento() || currentSession()?.address !== direccion) return;
    if (r === "en-camino" || r === "no-se-sabe") {
      mirarEnUnosSegundos();
      return;
    }
    if (propio) chequeo.olvidar();
    programar();
  });
}

/**
 * Lo que ve la caja de una cuenta con una carga en camino: el aviso de saldo sigue, y esta nota dice por qué. Con un grifo que no
 * contestó no se dice: por unos segundos no se manda otra por si llega tarde, pero lo que se sabe es que no se pudo.
 */
function cargaEnCamino(): boolean {
  const s = currentSession();
  return !!s && recargador.enCamino(s.address) && (recargador.final(s.address) !== null || recargador.ultimo(s.address) !== "no-se-pudo");
}

/**
 * Antes del toque: si a la cuenta no le alcanza, arranca la recarga aparte (`conAvisoDeSaldo` cuenta el resto). Devuelve
 * si tomó la tecla para decir que está cargando: la cuenta paga por sí misma y el saldo no le alcanzaba para sellar.
 */
async function recargarAntes(d: Diagnostico): Promise<boolean> {
  // Desde el toque de Sellar no arranca nada nuevo, y la cuenta que sella con su llave no carga saldo del camino de hoy.
  if (enElMomento() || enElCaminoDeLaLlave() || !enPruebaConGrifo(d)) return false;
  const s = currentSession();
  if (!s) return false;
  const direccion = s.address;
  const necesario = saldoParaSellarYGrabar(d.costoXlm, d.reservaXlm);
  const propio = d.pagador === "propio";
  if (propio ? d.saldoXlm === null || d.saldoXlm >= necesario : d.nivel === "rojo" || !rigePollar(direccion)) return false;
  // Una carga que todavía puede llegar: solo se lee el saldo, y la caja sigue diciendo que falta, con la nota.
  if (!recargador.final(direccion) && recargador.enCamino(direccion)) {
    mirarLaCarga(direccion, necesario, propio);
    return false;
  }
  const antes = recargador.ultimo(direccion);
  // El saldo se vuelve a leer al arrancar: lo medido podía ser de antes de la última carga.
  const enVuelo = recargador.pedir(direccion, necesario, recargaDeLaCuenta(direccion, !propio));
  if (!enVuelo) return false;
  const tomaLaTecla = propio && d.nivel === "rojo" && d.caso === "sin-saldo" && vista.tipo !== "confirmar";
  if (tomaLaTecla) {
    cargandoSola = direccion;
    ver({ tipo: "ocupado", texto: t("redCargando"), p: null });
  }
  void enVuelo.then((r) => {
    anotar({ red: network.name, paso: "cargar-saldo", accion: propio ? "recarga-sola" : "recarga-de-fondo", final: r });
    const teniaLaTecla = cargandoSola === direccion;
    if (teniaLaTecla) cargandoSola = null;
    if (r !== "no-se-sabe") sinSaberSeguidos = 0;
    // Desde el toque no se pinta nada nuevo: lo que dio la carga se ve en la mirada de después del resultado.
    if (enElMomento()) return;
    // Llegó: la tecla vuelve a ser la de sellar mientras se mira de nuevo. Si no (en camino, no se pudo), la línea de
    // siempre con su acción: la tecla no ofrece sellar con un saldo que no se ve.
    if (teniaLaTecla && vista.tipo === "ocupado") {
      if (r === "recargada") ver({ tipo: "nada" });
      else void mostrar(conAvisoDeSaldo(d), "panel");
    }
    // Alcanzaba, como la vez anterior: no hay nada nuevo que decir.
    if (r === "alcanza" && antes === "alcanza") return;
    // El saldo de quien paga por sí misma está en lo medido: ya no dice lo de ahora.
    if (r === "recargada" && propio) chequeo.olvidar();
    // Se vuelve a mirar, antes del toque: el aviso sale o se va. Sin saber, otra vez en unos segundos.
    programar();
    mirarDespuesDe(r, direccion, propio);
  });
  return tomaLaTecla;
}

/**
 * Después del toque, con una carga en camino y la cuenta que paga por sí misma sin saldo en lo medido: una lectura propia
 * del saldo, con un tope corto. Devuelve si ya alcanza para sellar y grabar. No espera ninguna carga ni la lectura de fondo,
 * y nunca carga nada.
 */
async function alcanzaEnElToque(direccion: string, d: Diagnostico): Promise<boolean> {
  const necesario = saldoParaSellarYGrabar(d.costoXlm, d.reservaXlm);
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const leido = recargador.mirar(direccion, necesario, recargaDeLaCuenta(direccion, false)).catch(() => null);
  const r = await Promise.race([leido, new Promise<null>((listo) => (reloj = setTimeout(() => listo(null), LECTURA_EN_EL_TOQUE_MS)))]);
  clearTimeout(reloj);
  const saldo = recargador.saldo(direccion);
  return r !== null && quedoCargada(r) && saldo !== null && saldo >= necesario;
}

/**
 * Un verde igual al último chequeo anotado no se vuelve a anotar: la vigilancia mide cada minuto, y el registro (50 entradas, el que
 * se copia para contar qué pasó) se llenaba de verdes que empujaban afuera los pasos de un fallo de antes.
 */
function repiteElVerde(d: Diagnostico): boolean {
  if (d.nivel !== "verde") return false;
  const ultimo = leerRegistro().find((e) => e.paso === "chequeo");
  return !!ultimo && ultimo.nivel === "verde" && ultimo.red === d.red && (ultimo.caso ?? "ninguno") === (d.caso ?? "ninguno") && !ultimo.final;
}

async function medirDeVerdad(): Promise<Diagnostico> {
  try {
    const d = await conElPatrocinio(await chequearRed(await fuentes()));
    if (!repiteElVerde(d)) anotarChequeo("chequeo", d);
    return d;
  } catch (e) {
    // Si el chequeo no puede ni armarse (el SDK no bajó, por ejemplo), no frena nada.
    const d = diagnosticoRoto(e);
    anotar({ red: network.name, paso: "chequeo", nivel: "verde", final: d.motivo });
    return d;
  }
}

const chequeo = crearChequeo(medirDeVerdad);

/**
 * Hasta cuándo vale para el toque de Sellar lo que se midió con la página quieta (#576). La red se vuelve a medir sola cada
 * minuto mientras hay lista para sellar y la pestaña está a la vista (`vigilar`): con un minuto y medio, una vuelta que se demora
 * no deja al toque sin medida, y una medida de antes de esconder la pestaña no llega al toque.
 */
export const VIDA_DE_LO_MEDIDO_MS = 90_000;

/* ------------------------------------------------------------- lo que se ve */

/** `con-un-toque`: no se reintenta solo, porque la billetera se abre en una ventana y eso pide un toque de la persona. */
type EstadoSinSello = "esperando" | "con-un-toque" | "intentando" | "entro" | "vencio";
type Vista =
  | { tipo: "nada" }
  | { tipo: "panel"; d: Diagnostico; p: Panel }
  | { tipo: "respuesta"; d: Diagnostico; p: Panel }
  | { tipo: "confirmar"; d: Diagnostico; p: Panel }
  | { tipo: "ocupado"; texto: string; p: Panel | null }
  | { tipo: "sin-sello"; estado: EstadoSinSello; reintentar?: () => void };

let vista: Vista = { tipo: "nada" };
/** La acción que lleva el botón de sellar mientras la del caso lo reemplaza. */
let alApretar: (() => void) | null = null;
/** Se está sellando de verdad: el botón es de `freeze.ts`. */
let sellando = false;
/** Quién pidió mirar: si fue "Sellar la lista" y la red vuelve, se sigue sellando. */
let origen: "sellar" | "chequeo" | "boton" = "chequeo";
/** Cuándo tocó. Pasado `VIDA_DEL_TOQUE_MS`, que la red vuelva ya no sella sola: la tecla vuelve a decir Sellar y decide la persona. */
let quisoSellarEn = -Infinity;
/** Cuántas vueltas seguidas nadie contestó con internet andando: a la tercera se avisa, con su código (`avisarElCaso`). */
let vueltasSinRegistro = 0;
const VUELTAS_ANTES_DE_AVISAR = 3;
/** Cuántas vueltas seguidas nadie contestó, por lo que sea: a la tercera se ofrece Seguir sin sello. */
let vueltasCaidas = 0;
/** La red anda, la haya mirado quien la haya mirado: el corte que venga después empieza de cero. */
const volvioLaRed = (): void => void (vueltasCaidas = vueltasSinRegistro = 0);
/** La lista que había cuando la red frenó el sello: si la persona la cambia mientras espera, no se sella otra a sus espaldas. */
let listaAlFrenar = "";
/** La lista de ahora, con la cuenta que la sellaría: el toque vale para las dos. */
const listaDeAhora = (): string => `${currentSession()?.address ?? ""} ${document.getElementById("names")?.textContent ?? ""}`;
/** El toque de Sellar venció esperando a la red: cuando la caja se vaya, se dice que la lista no se cerró. */
let elToqueVencio = false;
/** Se dejó de esperar a internet con un sello que quizá salió: la línea de la tecla ya lo cuenta, y la caja del corte sería decirlo dos veces. */
let elSelloQuedoEnDuda = false;
export const callarElCorte = (): void => void (elSelloQuedoEnDuda = true);
/**
 * El toque que espera a la red fue por el camino de hoy aunque el botón ya nombraba la llave: una lista de campaña, un sello del camino de hoy
 * en duda, o Ahora no al preparar el aparato (`sellarConLlave` en `llave-sello.ts` devuelve null). Sigue por ese mismo camino.
 */
let porElCaminoDeHoy = false;
/**
 * La lista y la cuenta de ese toque, también después de vencido: quien eligió sellar así y después toca Seguir sin sello sigue intentando con
 * esa misma cuenta. Se baja con otra cuenta, con el sello que entró y con un toque nuevo por la llave. Con otra lista no vale.
 */
let listaDelCaminoDeHoy: string | null = null;
/** La persona apretó "Sellar la lista" y la red no dejó: si vuelve, se sigue con esa lista. `tocadoEn`: cuándo, si no fue recién. Solo lo llama el camino de hoy. */
function queriaSellar(tocadoEn = Date.now()): void {
  origen = "sellar";
  porElCaminoDeHoy = enElCaminoDeLaLlave() && !esLaPropia();
  elToqueVencio = elSelloQuedoEnDuda = false;
  quisoSellarEn = tocadoEn;
  listaAlFrenar = listaDeAhora();
  listaDelCaminoDeHoy = porElCaminoDeHoy ? listaAlFrenar : null;
}
/**
 * Ese toque ya no vale: la persona dejó de esperar (acá o en la línea del sello, `freeze.ts`), o ya se le dijo que no se cerró. Sin esto
 * la caja podía sellar sola después de un No sortear ahora, y un sello no se deshace.
 */
export function soltarElToque(): void {
  if (origen === "sellar") origen = "chequeo";
  quisoSellarEn = -Infinity;
  elToqueVencio = false;
  marcarQueEsperaALaRed(false);
}
/** El caso rojo que ya se llevó a la pantalla: una cuenta atrás de reintentos no vuelve a mover la página cada vez. */
let ultimaRoja = "";
/**
 * Cuándo apareció la pregunta "¿Seguir igual?" y cuánto no responde: el botón queda en el mismo lugar que "Seguir sin
 * sello", y un doble toque nervioso la contestaba sin leerla (como los 700 ms de "Siguiente premio" en freeze.ts).
 */
let preguntadaEn = -Infinity;
/** Si lo que falla es la conexión de la persona se vuelve a probar antes: el registro está bien, y la próxima puede entrar. */
export const REINTENTO_CON_LENTO_S = 5;
export const GUARDA_DE_LA_PREGUNTA_MS = 800;
let reloj: ReturnType<typeof setInterval> | undefined;
let restan = 0;
let ocultar: ReturnType<typeof setTimeout> | undefined;
let vigilando: ReturnType<typeof setInterval> | undefined;
/** La vigilancia la pidió la persona (el botón de la red, Esperar a la red): sigue aunque la red ande bien. */
let vigilaPorPedido = false;
/** Mediciones en verde seguidas de la vigilancia sin que la página cambie (`programar` lo vuelve a cero). */
let verdesSeguidos = 0;
let pidiendo = false;

const botonDeSellar = (): HTMLButtonElement => $<HTMLButtonElement>("btn-freeze");

/** El texto de una clave del diccionario con sus huecos completados. */
const decir = (clave: string, huecos: Record<string, string> = {}): string => Object.entries(huecos).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t(clave));
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function detenerReloj(): void {
  if (reloj !== undefined) clearInterval(reloj);
  reloj = undefined;
}

/** La acción del caso reemplaza a "Sellar la lista", o el botón vuelve a ser el de siempre. */
function aplicarAlBoton(): void {
  if (sellando || app.frozen) return;
  const btn = botonDeSellar();
  // Faltan nombres: lo dice el botón, apagado, y la red todavía no tiene nada que decir.
  if (diceLoQueFalta(btn)) return;
  // Mientras se mira la red o se carga saldo el botón lo dice, y no se toca.
  if (vista.tipo === "ocupado") {
    alApretar = null;
    btn.classList.add("red-accion");
    btn.textContent = vista.texto;
    btn.disabled = true;
    return;
  }
  let accion: AccionRed = "sellar";
  let clave: string | null = null;
  if (vista.tipo === "panel" || vista.tipo === "respuesta") {
    if (vista.p.bloquea) accion = vista.p.principal;
  } else if (vista.tipo === "confirmar") {
    // La grande de la pregunta es esperar: un sorteo que nadie va a poder comprobar se elige con el botón chico, a propósito.
    accion = "reintentar";
    clave = "redConfirmaNo";
  }
  // El número del paso (el mapa del tutorial) es de "Sellar la lista", no de la acción de la red.
  btn.classList.toggle("red-accion", accion !== "sellar");
  if (accion === "sellar") {
    alApretar = null;
    // Faltó una parte de la página al sellar: la red anda bien, y la tecla sigue siendo la de recargar.
    if (pintarTeclaDeRecargar(btn)) return;
    // La red nunca participa en una ronda de stand: al repintar, conserva su propia acción.
    btn.dataset.i = enStand() ? "standEmpezar" : claveDeSellar();
    btn.textContent = textoDeLaTecla(btn.dataset.i);
    // En el modo «Orden de turnos», con una lista que la red no admite, sellar sigue apagado (`turnos.ts`). Lo mismo en
    // un Amigo secreto con alguien dos veces: la línea de junto a Sellar dice por qué.
    btn.disabled = ordenNoCabe() || !!amigoRepetidoEnElCuadro();
    // Con la cuenta de quien ya salió en otra pestaña la tecla no dice Sellar, aunque la red ande bien: su toque guarda lo de antes (#718).
    if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") pintarLaTeclaCerrada(btn, currentSession()?.address, getLang() === "en" ? "en" : "es");
    return;
  }
  const texto = clave ?? TEXTO_DE_ACCION(accion, network.name);
  btn.dataset.i = texto;
  btn.textContent = t(texto);
  // En el modo «Orden de turnos», con una lista que la red no admite, «Seguir sin sello» tampoco se aprieta:
  // un orden incompleto no se sella de otra manera, ni un Amigo secreto donde alguien se puede regalar a sí mismo.
  btn.disabled = accion === "seguir-sin-sello" && (ordenNoCabe() || !!amigoRepetidoEnElCuadro());
  alApretar = () => hacer(accion);
}

/** Lo de `errAnchor.porteroSinLugar`, sin mandar a Prueba. */
const SIN_LUGAR_DEL_EVENTO = {
  es: "Hoy ya hubo muchos sorteos y ahora no entra otro. Probá más tarde.",
  en: "There were many draws today and there is no room for another one now. Try again later.",
} as const;

/**
 * Con la lista de un evento de empresa ya cerrada, la caja no ofrece Prueba: el evento está pagado y pasar de modo lo saca de la vista. Lo
 * que queda es volver a probar. Solo detrás del literal de `VITE_PRECIO_EMPRESA`.
 */
const sinPruebaEnUnEvento = (p: Panel): Panel =>
  p.principal === "en-prueba" && salaDeCampanaActiva(network.name)?.fase === "cerrada" ? { ...p, principal: "reintentar", secundarias: [] } : p;

/** Una frase con sus huecos: cuándo vuelve el cupo y cuánto saldo falta. */
const conHuecos = (clave: string, p: Panel): string => {
  if (import.meta.env.VITE_PRECIO_EMPRESA === "1" && clave === "errAnchor.porteroSinLugar" && p.principal === "reintentar") return SIN_LUGAR_DEL_EVENTO[getLang() === "en" ? "en" : "es"];
  return conCuandoVuelve(
    decir(clave, p.faltan !== undefined ? { n: p.faltan.toLocaleString(getLang() === "en" ? "en-US" : "es-BO", { minimumFractionDigits: 1 }) } : {}),
    p.liberaEn,
    getLang(),
    t("errAnchor.cupoPronto"),
  );
};

/** La caja de fondos ya está a la vista, con la misma dirección (`wallet-ui.ts`). */
const seVeLaCajaDeFondos = (): boolean => {
  const caja = document.getElementById("fund-box");
  return !!caja && caja.style.display !== "none";
};

/** Lo que dice la caja de arriba del botón: la frase del panel, con su segunda frase si la hay. */
function frase(p: Panel, d: Diagnostico, modo: "panel" | "respuesta"): string {
  if (modo === "respuesta") {
    const r = respuestaDelBoton(d, p);
    const base = r.clave === "redRoja" ? decir("redRoja", { motivo: fraseDelCaso(p) }) : conHuecos(r.clave, p);
    return r.aparte ? `${base} ${t(r.aparte)}` : base;
  }
  return `${fraseDelCaso(p)}${p.aparte ? ` ${t(p.aparte)}` : ""}`;
}
/** Mientras el toque esperaba, el botón pasó a la llave: sellar con ella pide un desbloqueo, y eso pide otro toque. */
const pasoALaLlave = (): boolean => enElCaminoDeLaLlave() && !porElCaminoDeHoy;
/** Apenas la red vuelva se sella sin otro toque: con esa lista, dentro de lo que vale el toque, y si para firmar no hace falta la persona. */
const vaASeguirSola = (): boolean => origen === "sellar" && siguePidiendoSellar() && firmaSola() && !pasoALaLlave() && listaDeAhora() === listaAlFrenar;
/** La caja dice que sigue sola. Si deja de ser verdad, se vuelve a dibujar. */
let diceQueSigue = false;

/** No sortear ahora: la caja se queda, porque la red sigue igual, y ya no sella sola. */
function noSortearAhora(): void {
  soltarElToque();
  pintar();
  botonDeSellar().focus({ preventScroll: true });
}

/** La red volvió, pero el toque había vencido: la lista no se cerró, y la tecla queda para tocarla. */
function decirQueNoSeCerro(): void {
  if (!elToqueVencio) return;
  elToqueVencio = false;
  const linea = document.getElementById("seal-status");
  if (!linea || sellando || app.frozen) return;
  linea.style.display = "block";
  linea.className = "txstatus bad";
  linea.textContent = t("redNoSeCerro");
}

/** Las frases que dicen en cuánto se vuelve a probar. */
const cuentaAtras = (p: Panel): boolean => p.frase === "redSinRpc" || p.frase === "redConexionLenta" || p.frase === "redSinInternet" || p.frase === "redInternetMudo";
/** Con un toque esperando, en cuánto se vuelve a probar no le sirve a nadie: qué pasa, y que sigue sola. */
const fraseDeEspera = (p: Panel): string => `${t(p.frase).split(". ")[0]}. ${t("redSigoSolo")}`;
function fraseDelCaso(p: Panel): string {
  // El mismo texto cuenta atrás cuando la app vuelve a probar sola.
  return cuentaAtras(p) ? decir(p.frase, { t: mmss(restan) }) : conHuecos(p.frase, p);
}

const ICONO = { verde: "✓", amarillo: "!", rojo: "✕" } as const;

/**
 * La cuenta atrás ("0:14") en su propio `<span role="timer">`: la caja es una región viva (`role="status"`) y,
 * con la frase entera reescrita cada segundo, un lector de pantalla la repetiría hasta el cansancio. El texto
 * que se lee no cambia.
 */
function ponerCuenta(texto: HTMLElement): void {
  const cuenta = mmss(restan);
  const todo = texto.textContent ?? "";
  const i = todo.lastIndexOf(cuenta);
  if (i < 0) return;
  const span = document.createElement("span");
  span.className = "red-cuenta";
  span.setAttribute("role", "timer");
  span.textContent = cuenta;
  texto.replaceChildren(todo.slice(0, i), span, todo.slice(i + cuenta.length));
}

/**
 * En rojo no se puede sellar: si la causa es nuestra o de la red, lleva su código. Que el registro no conteste, recién a la tercera vuelta. Mientras
 * espera para seguir sola se avisa igual, y el código no se ve: no hay nada que hacer con él, y era otro renglón encima de la gente.
 */
const avisarElCaso = (p: Panel, texto: HTMLElement): void =>
  avisarError(p.frase === "redSinRpc" && vueltasSinRegistro >= VUELTAS_ANTES_DE_AVISAR ? "rpcDown" : p.frase.replace("errAnchor.", ""), "sellar", undefined, diceQueSigue ? null : texto);

function pintar(): void {
  const caja = document.getElementById("red-estado");
  if (!caja) return;
  limpiarDetalle("red-estado");
  diceQueSigue = vista.tipo === "panel" && vista.p.reintentaSola && vaASeguirSola();
  // Prometió seguir sola: la persona espera su sorteo, y la página no le ofrece otra cosa. Tampoco mientras vuelve a mirar por su toque, ni en la pregunta de Seguir sin sello.
  marcarQueEsperaALaRed(diceQueSigue || ((vista.tipo === "ocupado" || vista.tipo === "confirmar") && vaASeguirSola()));
  if (vista.tipo === "nada") {
    caja.style.display = "none";
    caja.replaceChildren();
    aplicarAlBoton();
    return;
  }
  caja.replaceChildren();
  caja.style.display = "block";

  const linea = document.createElement("p");
  linea.className = "red-frase";
  const ico = document.createElement("span");
  ico.className = "red-ico";
  ico.setAttribute("aria-hidden", "true");
  const texto = document.createElement("span");
  texto.className = "red-texto";
  linea.append(ico, texto);
  caja.append(linea);
  const fila = document.createElement("div");
  fila.className = "row red-sub";
  /** Con la cuenta que sella con su llave, antes del toque: una frase, y Seguir sin sello al lado. En otra fila la caja crecía encima de la gente. */
  const antesDeLaLlave = vista.tipo === "panel" && origen !== "sellar" && enElCaminoDeLaLlave();

  const sub = (a: AccionRed, clave?: string): void => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost mini";
    b.dataset.i = clave ?? TEXTO_DE_ACCION(a, network.name);
    b.textContent = t(b.dataset.i);
    b.addEventListener("click", () => hacer(a));
    // Un orden incompleto, o un Amigo secreto donde alguien se puede regalar a sí mismo, tampoco se sigue sin sello.
    b.disabled = a === "seguir-sin-sello" && (ordenNoCabe() || !!amigoRepetidoEnElCuadro());
    (antesDeLaLlave ? linea : fila).append(b);
  };

  let nivel: "verde" | "amarillo" | "rojo" = "amarillo";
  switch (vista.tipo) {
    case "panel":
    case "respuesta": {
      nivel = vista.p.nivel === "verde" ? "verde" : vista.p.nivel;
      texto.textContent = diceQueSigue ? fraseDeEspera(vista.p) : vista.p.nivel === "verde" && vista.tipo === "respuesta" ? t("redVerde") : frase(vista.p, vista.d, vista.tipo);
      // Falta saldo y hay una carga en camino: el aviso sigue, y dice que la carga viene.
      if (vista.p.caso === "sin-saldo" && cargaEnCamino()) texto.append(` ${t("redCargaSigue")}`);
      // Ya se tocó Sortear: que va a salir solo se dice, y se ofrece dejarlo. En un celular, con más que eso la caja tapaba a la gente.
      if (diceQueSigue) {
        const no = document.createElement("button");
        no.type = "button";
        no.className = "ghost mini";
        no.dataset.i = "selloNoAhora";
        no.textContent = t("selloNoAhora");
        no.addEventListener("click", noSortearAhora);
        fila.append(no);
      }
      if (cuentaAtras(vista.p) && !diceQueSigue) ponerCuenta(texto);
      // Repintar no repite el aviso.
      if (vista.p.nivel === "rojo") avisarElCaso(vista.p, texto);
      // Falta saldo en Oficial: la dirección a la vista, para cargarla desde donde la persona lo tenga.
      const direccion = vista.p.faltan !== undefined && !laCuentaEstaTapada() ? currentSession()?.address : undefined;
      if (direccion && !seVeLaCajaDeFondos()) caja.append(filaDeDireccion(direccion, true));
      // Lo secundario va en chiquito. "Seguir sin sello" nunca es la principal si hay otra cosa que hacer.
      // Con un toque esperando va igual, desde la tercera vuelta: si el registro no vuelve, es la única manera de que el evento siga, y
      // detrás de No sortear ahora nadie la busca. Las dos entran en un renglón.
      for (const a of vista.p.secundarias) if (!diceQueSigue || a === "seguir-sin-sello") sub(a);
      break;
    }
    case "confirmar": {
      nivel = "rojo";
      texto.textContent = t("redConfirma");
      sub("seguir-sin-sello", "redConfirmaSi");
      break;
    }
    case "ocupado": {
      nivel = "amarillo";
      texto.textContent = vista.texto;
      break;
    }
    case "sin-sello": {
      nivel = vista.estado === "entro" ? "verde" : "amarillo";
      texto.textContent = t(vista.estado === "entro" ? "redSinSelloEntro" : vista.estado === "vencio" ? "redSinSelloNoEntro" : vista.estado === "con-un-toque" ? "redSinSelloConToque" : "redSinSelloEspera");
      if (vista.estado === "esperando" || vista.estado === "con-un-toque" || vista.estado === "intentando") {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ghost mini";
        b.dataset.i = vista.estado === "intentando" ? "redSinSelloIntentando" : "redSinSelloReintento";
        b.textContent = t(b.dataset.i);
        b.disabled = vista.estado === "intentando";
        const intentar = vista.reintentar;
        b.addEventListener("click", () => intentar?.());
        // Al lado de la frase, en un renglón: en la espera la caja queda encima de la gente, frente a la sala y más de un minuto.
        linea.append(b);
      }
      break;
    }
  }
  caja.className = `red-estado ${nivel}`;
  // Qué caso se está diciendo: la línea del cupo se calla cuando el panel ya dice lo mismo.
  const caso = vista.tipo === "panel" || vista.tipo === "respuesta" || vista.tipo === "confirmar" ? (vista.p.caso ?? "") : "";
  if (caso) caja.dataset.caso = caso;
  else delete caja.dataset.caso;
  ico.textContent = ICONO[nivel];
  if (fila.childElementCount) caja.append(fila);
  // El detalle técnico plegado: para quien tenga que contar qué pasó.
  // (en la pregunta de "¿Seguir igual?" sobra: compite con la decisión. Mientras espera para seguir sola, también. Y sin internet no hay
  // nada que contar: era un segundo botón encima de la gente. Con la cuenta que sella con su llave, igual: antes del toque la caja es una frase)
  const deInternet = "p" in vista && (vista.p?.frase === "redSinInternet" || vista.p?.frase === "redInternetMudo");
  if (!diceQueSigue && !deInternet && !antesDeLaLlave && vista.tipo !== "sin-sello" && vista.tipo !== "confirmar" && nivel !== "verde") ponerDetalle(caja, registroParaCopiar(8) || "—");
  aplicarAlBoton();
}

/** Lo que se ve es el motivo de un sello que no entró, que la red no explica: sin quien pague, sin saldo o costo alto. */
const esMotivoDelSello = (): boolean =>
  (vista.tipo === "panel" || vista.tipo === "respuesta") &&
  (vista.p.caso === "sin-patrocinio" || vista.p.caso === "sin-saldo" || vista.p.caso === "costo-alto") &&
  // El aviso amarillo de la cuenta sin saldo para guardar el sorteo es de la revisión: se vuelve a mirar y se va solo.
  !(vista.p.nivel === "amarillo" && vista.p.frase === "redSinSaldoGrabar") &&
  // El costo por encima del tope del portero también (#716): cambia en minutos, y si baja la caja se va sola.
  !vista.d.porElTopeDelPortero &&
  !esElSaldoPropioDeOficial(vista.d);

/**
 * En Oficial, el saldo que le falta a la cuenta que paga por sí misma lo midió la revisión: la persona lo carga desde su
 * billetera, y la caja se tiene que ir sola cuando ya está.
 */
const esElSaldoPropioDeOficial = (d: Diagnostico): boolean => d.red === "mainnet" && d.pagador === "propio" && d.nivel === "rojo" && d.caso === "sin-saldo";

/** Qué se está viendo ahora (después de un `await`, otra parte pudo haberlo cambiado). */
const tipoDeVista = (): Vista["tipo"] => vista.tipo;

/** Cambia lo que se ve. Todo pasa por acá: una sola cosa a la vez. */
function ver(v: Vista): void {
  vista = v;
  if (v.tipo === "nada") ultimaRoja = "";
  if (ocultar !== undefined) clearTimeout(ocultar);
  ocultar = undefined;
  // Un "está bien" no se queda: se va solo.
  if (v.tipo === "respuesta" && v.p.nivel === "verde") ocultar = setTimeout(() => ver({ tipo: "nada" }), 8000);
  pintar();
}

/* ------------------------------------------------------------- las acciones */

async function contextoDe(d: Diagnostico): Promise<ContextoDelPanel> {
  let saldoXlm = d.saldoXlm;
  let reservaXlm = d.reservaXlm;
  // Para decidir si "Sellar pagando con mi cuenta" es posible hace falta saber cuánto tiene la cuenta.
  if (saldoXlm === null && d.nivel === "rojo" && (d.caso === "costo-alto" || d.caso === "sin-saldo" || d.caso === "sin-patrocinio")) {
    const s = currentSession();
    if (s) {
      try {
        const { xlmBalance } = await import("../stellar/wallet-lite");
        const f = await Promise.race([fondosDeLaCuenta(s.address, xlmBalance), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
        saldoXlm = f && f.saldo >= 0 ? f.saldo : null;
        if (f && f.reserva >= 0) reservaXlm = f.reserva;
      } catch {
        saldoXlm = null;
      }
    }
  }
  return { red: network.name, insistio: vueltasCaidas >= VUELTAS_ANTES_DE_AVISAR, grifo: grifoDisponible(), saldoXlm, ...(reservaXlm !== undefined ? { reservaXlm } : {}), costoXlm: d.costoXlm ?? (network.name === "mainnet" ? 0.2 : 1), sinPagoPropio: redPrincipalConPollar(), cobroPorUso: cobroPorUso() };
}

/**
 * La red no tiene nada que decir. Con la cuenta que sella con su llave la tecla la escribe `freeze.ts` (puede decir Preparar esta compu,
 * Probar de nuevo o que va a pedir la huella): si la caja no estaba no se toca, y si estaba, la vuelve a escribir él.
 */
function sacarLaCaja(): void {
  if (!enElCaminoDeLaLlave()) return ver({ tipo: "nada" });
  if (vista.tipo === "nada") return;
  ver({ tipo: "nada" });
  if (!enElMomento()) document.dispatchEvent(new CustomEvent(AVISO_ALCANZAN));
}

/** Pone en pantalla lo que dice un diagnóstico y arma lo que sigue. */
async function mostrar(medido: Diagnostico, como: "panel" | "respuesta"): Promise<Panel> {
  detenerReloj();
  // Con la cuenta que sella con su llave, la revisión de antes del toque solo dice lo que es de la red (que no contesta): lo demás
  // que mide es del camino de hoy (el patrocinio, el saldo de la cuenta), y esa caja no es de esta cuenta (#593). La de un toque,
  // que cuenta algo que la persona espera, se queda.
  if (como === "panel" && miraPorLaLlave()) medido = loDeLaRedParaLaLlave(medido);
  const contexto = await contextoDe(medido);
  const deSiempre = panelDe(medido, contexto);
  const p = import.meta.env.VITE_PRECIO_EMPRESA === "1" ? sinPruebaEnUnEvento(deSiempre) : deSiempre;
  // Con la reserva que se leyó para decidir el panel: su acción de cargar saldo mide con la misma vara.
  const d = contexto.reservaXlm === undefined ? medido : { ...medido, reservaXlm: contexto.reservaXlm };
  if (p.nivel !== "rojo") {
    volvioLaRed();
    decirQueNoSeCerro();
  }
  if (p.nivel === "verde" && como === "panel") {
    sacarLaCaja();
    return p;
  }
  restan = d.conexionLenta || d.sinSalida ? REINTENTO_CON_LENTO_S : umbralesDe(network.name).comun.reintentarCadaS;
  // Sigue igual que en la vuelta de antes: solo vuelve la cuenta atrás. Volver a dibujar la caja le sacaría el foco a quien está en ella,
  // cerraría el detalle abierto y un lector de pantalla la leería entera cada vez.
  if (p.reintentaSola && como === "panel" && vista.tipo === "panel" && vista.p.frase === p.frase && diceQueSigue === vaASeguirSola() && vista.p.secundarias.length === p.secundarias.length) {
    vista = { tipo: "panel", d, p };
    const cuenta = document.querySelector("#red-estado .red-cuenta");
    if (cuenta) cuenta.textContent = mmss(restan);
    const texto = document.querySelector<HTMLElement>("#red-estado .red-texto");
    if (texto && vueltasSinRegistro === VUELTAS_ANTES_DE_AVISAR) avisarElCaso(p, texto);
    empezarReloj();
    return p;
  }
  const roja = p.nivel === "rojo" ? (p.caso ?? "rojo") : "";
  const nueva = roja !== "" && roja !== ultimaRoja;
  ultimaRoja = roja;
  // Apareció Seguir sin sello: quien estaba con el teclado en No sortear ahora sigue ahí.
  const enNo = (document.activeElement as HTMLElement | null)?.dataset?.i === "selloNoAhora";
  ver({ tipo: como, d, p });
  if (enNo) document.querySelector<HTMLElement>("#red-estado [data-i=selloNoAhora]")?.focus({ preventScroll: true });
  // La acción del caso reemplazó a "Sellar la lista": si la frase que la explica queda fuera de la pantalla (la barra de
  // "lo que sigue" muestra solo la acción), se la trae. Una vez por caso, no en cada reintento. Un corte de internet que nadie provocó no
  // mueve la página: quien está escribiendo su lista sigue donde estaba.
  if (nueva && !(d.sinSalida && origen === "chequeo")) llevarALaVista();
  if (p.reintentaSola) empezarReloj();
  return p;
}

/** La caja de la red a la pantalla, si no se ve (sin contar la cabecera fija ni la barra): lo mismo que un error del sello. */
function llevarALaVista(): void {
  const caja = document.getElementById("red-estado");
  if (caja) verError(caja);
}

/** "Vuelvo a probar en 0:15": cuenta atrás, y al llegar a cero mira de nuevo. */
function empezarReloj(): void {
  detenerReloj();
  reloj = setInterval(() => {
    restan = Math.max(0, restan - 1);
    const cuenta = document.querySelector("#red-estado .red-cuenta");
    if (cuenta && (vista.tipo === "panel" || vista.tipo === "respuesta") && cuentaAtras(vista.p)) cuenta.textContent = mmss(restan);
    if (restan <= 0) {
      detenerReloj();
      void volverAMirar("automatico");
    }
  }, 1000);
}

const siguePidiendoSellar = (): boolean => Date.now() - quisoSellarEn <= VIDA_DEL_TOQUE_MS;

/** Vuelve a mirar la red (de verdad, sin caché) y sigue según lo que encuentre. */
async function volverAMirar(como: "automatico" | "manual"): Promise<void> {
  detenerReloj();
  // Volver a tocar mientras el primer toque sigue valiendo es insistir con lo mismo.
  if (como === "manual" && origen === "sellar" && siguePidiendoSellar()) quisoSellarEn = Date.now();
  // La vuelta sola no cambia la tecla ni la caja: Probar ahora sigue ahí. Con un toque, la tecla dice que está mirando.
  const cuenta = document.querySelector("#red-estado .red-cuenta");
  if (como === "automatico") {
    if (cuenta) cuenta.textContent = t("redCuentaYa");
  } else ver({ tipo: "ocupado", texto: t("redBtnBusy"), p: vista.tipo === "panel" || vista.tipo === "respuesta" || vista.tipo === "confirmar" ? vista.p : null });
  const d = await chequeo.verificar({ forzar: true });
  // Mientras se miraba, la persona pasó a la pregunta de Seguir sin sello, o ya siguió: lo que ella está leyendo no se le cambia.
  if (como === "automatico" && (tipoDeVista() === "confirmar" || tipoDeVista() === "sin-sello" || app.frozen)) return;
  anotarChequeo("reintento", d, { accion: como === "automatico" ? "probar-solo" : "probar-ahora" });
  await seguirConLoMedido(como, d);
}

/** Hay un toque de Sellar esperando a que la red vuelva, con su caja a la vista. */
const hayToqueEsperando = (): boolean => origen === "sellar" && vista.tipo === "panel" && vista.p.reintentaSola;

/**
 * Lo que encontró una mirada con la página quieta. Si nadie contesta y no había un toque esperando, el de antes ya terminó de otra manera (un
 * sello que falló por otra cosa): esta caja no promete seguir sola, ni sella cuando vuelva.
 */
function mostrarLoDeAntes(d: Diagnostico): Promise<Panel> {
  if (origen === "sellar" && d.caso === "rpc-caido" && !hayToqueEsperando()) soltarElToque();
  return mostrar(d, "panel");
}

/**
 * Lo que se hace con una mirada cuando hay un toque de Sellar esperando, la haya pedido quien la haya pedido: el reloj de la caja, volver a
 * la pestaña, la lista que se vuelve a dibujar o la vigilancia de cada minuto. Con la red bien se sella, y si ya no corresponde se dice: la
 * caja que prometió seguir sola no se va callada.
 */
async function seguirConLoMedido(como: "automatico" | "manual", d: Diagnostico): Promise<void> {
  const visto = conAvisoDeSaldo(d), prometio = diceQueSigue;
  // Una vuelta que culpa a la conexión no suma ni borra: con una demora que va y viene, el registro caído no se avisaba nunca.
  if (!visto.conexionLenta) vueltasSinRegistro = visto.caso === "rpc-caido" && visto.nivel === "rojo" && !visto.sinSalida ? vueltasSinRegistro + 1 : 0;
  vueltasCaidas = visto.caso === "rpc-caido" && visto.nivel === "rojo" ? vueltasCaidas + 1 : 0;
  // El toque fue hace rato: la caja se va igual, y la tecla vuelve a decir Sellar.
  if (origen === "sellar" && !siguePidiendoSellar()) {
    soltarElToque();
    elToqueVencio = true;
  }
  const p = await mostrar(visto, "panel");
  // Volvió la red y la persona había apretado "Sellar la lista": se sigue sellando, sin otro toque.
  if (p.nivel !== "rojo" && origen === "sellar" && sellarFn) {
    origen = "chequeo";
    // Si firmar necesita a la persona (aprobar a mano, o una ventana que el navegador solo abre con un toque), la tecla queda para que la
    // toque: nada aparece solo frente a la sala. Quien tocó Probar ahora ya está ahí para aprobar. La llave pide el desbloqueo en Sortear.
    if (pasoALaLlave() || (como === "manual" ? seAbreEnVentana() : !firmaSola())) {
      // Volvió sola: la caja se va, y sin esto nadie se enteraba de que la lista no se cerró.
      if (como === "automatico") {
        elToqueVencio = true;
        decirQueNoSeCerro();
      }
      return;
    }
    // Si cambió la lista mientras se esperaba, la persona decide: no se sella otra a sus espaldas.
    if (listaDeAhora() === listaAlFrenar) return void sellarFn({ saltarChequeo: true, tocadoEn: quisoSellarEn, ...(porElCaminoDeHoy ? { sinLlave: true } : {}) });
    if (!prometio) return;
    elToqueVencio = true;
    decirQueNoSeCerro();
  }
}

/**
 * La carga que pide la persona con un toque. Pasa por el mismo registro que la de fondo (`recargasDePrueba`): si hay una
 * en curso se engancha a esa y tiene el mismo tope, y con una en camino solo lee el saldo. Devuelve `null` cuando el saldo
 * ya se ve en la cuenta, y si no, lo que se le dice: que no se pudo o que la carga sigue en camino.
 */
async function cargarSaldoDePrueba(d: Diagnostico | null): Promise<string | null> {
  const s = currentSession();
  if (!s) return t("friendbotFailed");
  ver({ tipo: "ocupado", texto: t("redCargando"), p: vista.tipo === "panel" || vista.tipo === "respuesta" ? vista.p : null });
  const necesario = saldoParaSellarYGrabar(d?.costoXlm ?? chequeo.ultimo()?.costoXlm ?? null, d?.reservaXlm ?? chequeo.ultimo()?.reservaXlm);
  // La persona lo pidió: se carga aunque no se sepa si la cuenta ya está en la red (el grifo la crea si hace falta).
  const r = await recargador.cargar(s.address, necesario, recargaDeLaCuenta(s.address, false));
  sinSaberSeguidos = 0;
  anotar({ red: network.name, paso: "cargar-saldo", accion: NOMBRE_DE_ACCION["cargar-saldo"], final: quedoCargada(r) ? "cargado" : r });
  if (quedoCargada(r)) return null;
  mirarDespuesDe(r, s.address, (d ?? chequeo.ultimo())?.pagador === "propio");
  return t(r === "en-camino" ? "redCargaSigue" : "friendbotFailed");
}

function hacer(a: AccionRed): void {
  // Lo que se estaba viendo cuando se tocó, antes de que cualquier acción cambie la pantalla.
  const actual = vista.tipo === "panel" || vista.tipo === "respuesta" || vista.tipo === "confirmar" ? vista : null;
  if (actual && actual.tipo !== "confirmar") {
    anotar({ red: network.name, paso: "boton", caso: actual.p.caso ?? "ninguno", nivel: actual.p.nivel, accion: NOMBRE_DE_ACCION[a] });
  }
  /** Vuelve a mostrar el panel de antes, con lo que no pudo salir. */
  const volver = (aviso: string): void => {
    if (actual) ver({ tipo: "panel", d: actual.d, p: actual.p });
    const texto = document.querySelector("#red-estado .red-texto");
    // La nota de la carga en camino ya la pone la caja: no se dice dos veces.
    if (texto && !texto.textContent?.includes(aviso)) texto.append(` ${aviso}`);
  };
  switch (a) {
    case "sellar":
      void sellarFn?.({ saltarChequeo: true });
      return;
    case "usar-cupon":
      // Lo mismo que «Sellar la lista», con el paso de la cuenta abierto en el cupón: la compuerta del sello vuelve a
      // preguntarle al portero y, sin acceso, lo abre (`sin-sorteos.ts`). No se pide ninguna firma sin acceso.
      ver({ tipo: "nada" });
      void sellarFn?.({ saltarChequeo: true, conCupon: true });
      return;
    case "reintentar":
      // Desde Esperar, la red queda vigilada: esperar es esperar.
      if (actual?.tipo === "confirmar") vigilar();
      void volverAMirar("manual");
      return;
    case "cargar-saldo":
      void (async () => {
        const falta = await cargarSaldoDePrueba(actual?.d ?? null);
        if (falta !== null) return volver(falta);
        // Cargar saldo no es sellar: al volver a mirar, la persona decide (a diferencia de volver a probar tras un corte).
        origen = "chequeo";
        await volverAMirar("manual");
      })();
      return;
    case "mirar-saldo":
      // La persona cargó su cuenta y quiere ver si llegó. Mirar el saldo no es sellar: si ya alcanza, la tecla vuelve a decir
      // Sellar la lista y decide ella.
      origen = "chequeo";
      void volverAMirar("manual");
      return;
    case "sellar-con-mi-cuenta":
      void (async () => {
        const falta = actual?.p.cargaPrevia ? await cargarSaldoDePrueba(actual.d) : null;
        if (falta !== null) return volver(falta);
        // Sin sorteos del mes, el portero no grabaría el sorteo de este sello: la grabación también la paga la cuenta, o
        // quedaría un sello que no se graba (`sortear-propio.ts`, que `draw.ts` lee al sortear). Vale solo para el sorteo
        // de este sello: si el sello no entró, la elección se apaga, y otro sello que el portero sí cubre no la hereda.
        // Lo mismo con el costo alto en Prueba (#716): el portero tampoco grabaría ese sorteo.
        const conLaGrabacion = actual?.d.patrocinio?.que === "sorteos" || (!!actual && grabaLaCuentaPorCosto(actual.d));
        const propio = conLaGrabacion ? await import("./sortear-propio") : null;
        propio?.elegirPagarConMiCuenta();
        anotar({ red: network.name, paso: "pagar-propio", accion: NOMBRE_DE_ACCION[a] });
        ver({ tipo: "nada" });
        try {
          await sellarFn?.({ saltarChequeo: true, pagarConMiCuenta: true });
        } finally {
          // Solo se apaga si el sello no llegó a entrar: si ya selló, la grabación de ese sorteo la paga la cuenta.
          if (propio && !app.frozen) propio.tomarLaEleccion();
        }
      })().catch((e: unknown) => {
        // Lo que falla al sellar lo cuenta el sellado. Lo que llega acá no lo esperaba nadie: queda en el registro que se copia, y
        // la tecla no se queda diciendo que carga.
        anotar({ red: network.name, paso: "pagar-propio", accion: NOMBRE_DE_ACCION[a], final: `error: ${e instanceof Error ? e.message.slice(0, 60) : "?"}` });
        if (tipoDeVista() === "ocupado") volver("");
      });
      return;
    case "en-prueba":
      // La lista viaja con la persona. Si justo ahora no se puede cambiar, se vuelve a mirar: el toque nunca queda mudo.
      if (!practicarEnPrueba()) void volverAMirar("manual");
      return;
    case "seguir-sin-sello":
      // Pide confirmar: sin sello, ese sorteo no se podrá comprobar. Nunca de un solo toque.
      if (actual && actual.tipo !== "confirmar") {
        detenerReloj();
        preguntadaEn = performance.now();
        ver({ tipo: "confirmar", d: actual.d, p: actual.p });
        botonDeSellar().focus({ preventScroll: true });
        llevarALaVista();
      } else if (actual && performance.now() - preguntadaEn >= GUARDA_DE_LA_PREGUNTA_MS) void seguirSinSello();
      return;
  }
}

/**
 * La caja le habla a quien sella con su llave, también si entró con la cuenta del proveedor. Un toque que fue por el camino de hoy no, aunque
 * ya haya vencido: ese sello es de la cuenta con que entró, y se puede seguir intentando con ella.
 */
const esDeSuLlave = (): boolean => document.getElementById("btn-freeze")?.dataset.llaveCamino === "llave" && listaDelCaminoDeHoy !== listaDeAhora();

async function seguirSinSello(): Promise<void> {
  // Se mira antes de sacar la caja: después el botón ya es de otra cosa.
  const sellaConSuLlave = (import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && esDeSuLlave();
  anotar({ red: network.name, paso: "sin-sello", accion: NOMBRE_DE_ACCION["seguir-sin-sello"], final: "confirmado" });
  ver({ tipo: "nada" });
  // `sinLlave`: seguir sin sello es el modo libre de hoy, también con la cuenta que sella con su llave. Sin esto, la llave tomaba
  // el toque y sellaba (o abría preparar el aparato) en vez de seguir sin sello.
  await sellarFn?.({ sinSello: true, saltarChequeo: true, sinLlave: true, ...(sellaConSuLlave ? { sellaConSuLlave } : {}) });
}

/* ------------------------------------------------- lo que usa el resto de la página */

/** Mientras haya una acción del caso en el botón de sellar, su clic es de ella. Devuelve si lo atendió. */
export function alApretarSellar(): boolean {
  if (!alApretar) return false;
  // Recién apareció la pregunta: el toque es del anterior, no una respuesta (se atiende, pero no se hace nada).
  if (vista.tipo === "confirmar" && performance.now() - preguntadaEn < GUARDA_DE_LA_PREGUNTA_MS) return true;
  const a = alApretar;
  a();
  return true;
}

/** El botón de sellar lleva la acción de un caso: `refreshFreezeLabel` no lo pisa. */
export const hayAccionDeRed = (): boolean => alApretar !== null || vista.tipo === "ocupado" || vista.tipo === "confirmar";

/**
 * La caja la puso la revisión previa, sola, sin que nadie tocara Sellar la lista. Con el camino de la llave esa caja sobra y se va:
 * habla de la comisión del camino de hoy. La excepción es la de la red que no contesta (#593): esa le dice a la cuenta que sella con
 * su llave lo mismo que le dice la tecla, y se queda con ella, también en su pregunta de Seguir sin sello. La que salió después de un toque (un sello que no entró, la red que
 * no dejó) cuenta algo que la persona está esperando saber, y se queda con su acción.
 */
export const cajaDeLaRevisionPrevia = (): boolean =>
  hayAccionDeRed() && origen === "chequeo" && !(enElCaminoDeLaLlave() && "p" in vista && vista.p?.caso === "rpc-caido" && !("d" in vista && vista.d.conexionLenta) && !selloEnDuda());

/** `freeze.ts` está sellando de verdad: el botón es suyo. Al terminar sin sellar (un error), vuelve a pintarse. `conLlave`: con la llave. */
export function marcarSellado(v: boolean, conLlave = false): void {
  sellando = v;
  if (conLlave) listaDelCaminoDeHoy = null;
  if (!v) pintar();
  else {
    detenerReloj();
    alApretar = null;
  }
}

/**
 * Antes de armar el sello. `true` si se puede seguir (verde o amarillo, que además se
 * dice en pantalla), `false` si la red no deja: ya se mostró el motivo y la acción.
 * Un chequeo que se rompe nunca frena.
 *
 * Con `conLoSabido` (el toque de Sellar, #576) no se mira la red ni se espera ninguna recarga si lo que se midió con la página
 * quieta está al día: tiene menos de `VIDA_DE_LO_MEDIDO_MS`, se conoce la hora de la red y, si es un rojo, la tecla lo estaba
 * mostrando, y no hay una recarga de saldo en camino. Con la lista lista para sellar y la pestaña a la vista, la red se vuelve a medir sola cada minuto (`vigilar`), al
 * volver a la pestaña y al cortarse o volver la conexión, así que en el uso normal lo medido está al día al tocar. Si no lo está
 * (nada medido, medido hace mucho, la hora de la red sin medir o el reloj del aparato que saltó, o un rojo que no se veía), se
 * mide en el toque como siempre: el toque nunca decide con algo viejo.
 */
export async function chequearAntesDeSellar(o: { conLoSabido?: boolean } = {}): Promise<boolean> {
  queriaSellar();
  let d: Diagnostico;
  const s = currentSession();
  const sabido = o.conLoSabido ? chequeo.ultimo() : null;
  // Un rojo que la tecla no decía (la caja se había ido) no es lo que la persona vio: se vuelve a medir.
  const rojoQueNoSeVeia = sabido !== null && sabido.nivel === "rojo" && vista.tipo === "nada";
  if (sabido && !rojoQueNoSeVeia && Date.now() - sabido.hora < VIDA_DE_LO_MEDIDO_MS && seSabeLaHora()) {
    d = sabido;
  } else {
    try {
      // Después del toque no se carga nada ni se espera ninguna carga. Lo medido hace menos de un minuto alcanza, salvo que el
      // reloj del aparato haya cambiado en el medio o que sea un rojo que ya no se veía. Una medición en curso se comparte.
      d = await chequeo.verificar({ forzar: elRelojSalto() || rojoQueNoSeVeia });
    } catch {
      return true;
    }
  }
  // Quien paga por sí misma, sin saldo en lo medido y con una carga en camino: si su propia lectura corta ya la ve, sigue.
  const sinSaldoPropio = d.nivel === "rojo" && d.caso === "sin-saldo" && d.pagador === "propio";
  if (s && sinSaldoPropio && recargador.enCamino(s.address) && (await alcanzaEnElToque(s.address, d))) return true;
  // Un aviso de saldo que no se vio antes del toque no aparece ahora: no frena, y desde el toque no aparece nada nuevo
  // (docs/ux.md, principio 9). Si ya se veía se queda tal cual, sin volver a pintarlo.
  d = conAvisoDeSaldo(d);
  if (d.nivel === "amarillo" && d.caso === "sin-saldo" && d.pagador === "patrocinado") return true;
  const p = await mostrar(d, "panel");
  if (p.nivel === "rojo") {
    sellando = false;
    pintar();
    const caja = document.getElementById("red-estado");
    if (caja) verError(caja);
    botonDeSellar().focus({ preventScroll: true });
    return false;
  }
  return true;
}

/**
 * Un sello falló porque el RPC no contestó, y lo último que se midió (hace menos de 60 s) decía que la red
 * andaba bien. Se mira de nuevo, sin caché: si de verdad está caída, la persona ve el caso 2 con su acción en
 * vez de un error genérico. Devuelve si lo mostró; si la red está bien, el error era otra cosa y se cuenta
 * como siempre. `tocadoEn`: cuándo fue el toque de ese sello, que pudo salir solo.
 */
export async function verLaRedTrasFallar(tocadoEn?: number): Promise<boolean> {
  queriaSellar(tocadoEn);
  chequeo.olvidar();
  let d: Diagnostico;
  try {
    d = await chequeo.verificar({ forzar: true });
  } catch {
    return false;
  }
  if (d.nivel !== "rojo") return false;
  sellando = false;
  await mostrar(d, "panel");
  const caja = document.getElementById("red-estado");
  if (caja) verError(caja);
  return true;
}

/** El sello de verdad devolvió un costo por encima de lo que el patrocinador paga. */
export async function mostrarCostoAlto(costoXlm: number, restaurar: boolean): Promise<void> {
  queriaSellar();
  chequeo.olvidar();
  const base = diagnosticoRoto(new Error("costo-alto"));
  const d: Diagnostico = { ...base, sinChequeo: false, nivel: "rojo", caso: "costo-alto", casos: [{ caso: "costo-alto", nivel: "rojo" }], pagador: "patrocinado", costoXlm, restaurar, motivo: "la simulación del sello de verdad" };
  anotarChequeo("sellar", d, { final: "costo por encima del tope" });
  sellando = false;
  await mostrar(d, "panel");
  const caja = document.getElementById("red-estado");
  if (caja) verError(caja);
}

/** Una cuenta que paga con el patrocinador se quedó sin con qué: el patrocinador no tiene saldo (mainnet, sin grifo). */
export async function mostrarSinSaldo(): Promise<void> {
  queriaSellar();
  chequeo.olvidar();
  const base = diagnosticoRoto(new Error("sin-saldo"));
  const d: Diagnostico = { ...base, sinChequeo: false, nivel: "rojo", caso: "sin-saldo", casos: [{ caso: "sin-saldo", nivel: "rojo" }], pagador: "patrocinado", costoXlm: chequeo.ultimo()?.costoXlm ?? null, motivo: "no alcanzó la comisión" };
  anotarChequeo("sellar", d, { final: "sin saldo" });
  sellando = false;
  await mostrar(d, "panel");
  const caja = document.getElementById("red-estado");
  if (caja) verError(caja);
}

/** Un no del portero que bloquea, como lo cuenta la pantalla; `null` si no es de los que bloquean. */
export function patrocinioDelError(e: unknown): DetalleDelPatrocinio | null {
  if (!esNoQueBloquea(e)) return null;
  const x = e as { motivo: string; que?: "sellos" | "sorteos"; liberaEn?: number };
  switch (x.motivo) {
    case "cupo-cuenta":
      return { motivo: "cupo-cuenta", ...(x.que ? { que: x.que } : {}), ...(x.liberaEn !== undefined ? { liberaEn: x.liberaEn } : {}) };
    case "fondo":
      return { motivo: "fondo" };
    case "no-permitida":
    case "cuenta-ajena":
    case "sin-alta":
      return { motivo: "ajena" };
    default:
      return { motivo: "cerrado" };
  }
}

/**
 * El sello no entró porque el portero del patrocinio dijo que no (se acabó el cupo de la cuenta, el servicio no
 * pagó o no contestó, o la cuenta no es de las que cubre): se explica con su única acción, como el costo alto.
 */
export async function mostrarSinPatrocinio(patrocinio: DetalleDelPatrocinio): Promise<void> {
  queriaSellar();
  chequeo.olvidar();
  const base = diagnosticoRoto(new Error("sin-patrocinio"));
  const d: Diagnostico = { ...base, sinChequeo: false, nivel: "rojo", caso: "sin-patrocinio", casos: [{ caso: "sin-patrocinio", nivel: "rojo" }], pagador: "patrocinado", costoXlm: chequeo.ultimo()?.costoXlm ?? null, patrocinio, motivo: `el patrocinio no cubre: ${patrocinio.motivo}` };
  anotarChequeo("sellar", d, { final: "el patrocinio no cubre" });
  sellando = false;
  await mostrar(d, "panel");
  const caja = document.getElementById("red-estado");
  if (caja) verError(caja);
}

/** Se selló (o se empezó otro sorteo): la caja de la red se va. */
export function limpiarRed(): void {
  detenerReloj();
  // Lo medido antes de este sello ya no vale para el próximo premio: el sello gastó cupo o saldo (#625). El saldo se
  // vuelve a leer antes del próximo toque, sin la pausa de la carga de antes.
  chequeo.olvidar();
  const s = currentSession();
  if (s) recargador.olvidar(s.address);
  sinSaberSeguidos = 0;
  volvioLaRed();
  elSelloQuedoEnDuda = false;
  soltarElToque();
  // Sin lista sellada, solo se fue una caja que sobraba: por dónde fue el toque sigue valiendo.
  if (app.frozen) listaDelCaminoDeHoy = null;
  origen = "chequeo";
  if (vista.tipo !== "sin-sello") ver({ tipo: "nada" });
  mostrarElBoton();
}

/** "Seguir sin sello": lo que se ve mientras se sigue intentando sellar la misma ronda. */
export function verSinSello(estado: EstadoSinSello, reintentar?: () => void): void {
  sellando = false;
  ver({ tipo: "sin-sello", estado, ...(reintentar ? { reintentar } : {}) });
  mostrarElBoton();
}

/* ----------------------------------------------------- cuándo se mira la red */

/** Hay con qué mirar: cuenta que sella, dos nombres o más, y nada sellado todavía. Ni la demo ni el ensayo graban: ahí la red no tiene nada que decir. */
const puedeMirar = (): boolean => canAnchor() && !sinGrabar() && !app.frozen && (document.getElementById("names")?.childElementCount ?? 0) >= 2;

function mostrarElBoton(): void {
  const fila = document.getElementById("red-fila");
  // Desde el 16 de diciembre de 2026 la red se mira sola al cambiar la lista y cada 60 s (`programar`, `vigilar`), y la caja
  // sale solo si algo falla. Quien quiera preguntarle tiene el cuadro Revisar la red en Más opciones: con cuenta y sin sellar.
  if (fila) fila.style.display = canAnchor() && !sinGrabar() && !app.frozen ? "" : "none";
}

/**
 * Con la llave de quien organiza (detrás de VITE_LLAVE): el botón de sellar va por la llave (`llave-sello.ts` lo marca con su
 * camino). Lo que mira esta caja es el camino de hoy (el patrocinio, el saldo de la cuenta): con la llave no aplica, y la caja no
 * toma el botón. La revisión de la llave mira lo suyo; lo único que esta caja le dice es que la red no contesta (#593).
 *
 * Con el ingreso propio, preparar el aparato no se ofrece en el toque (`sellarConLlave` en `llave-sello.ts` devuelve null): ese
 * toque sella por el camino de hoy, y la red se mira como siempre.
 */
const sellaConLaLlave = (): boolean => {
  const camino = document.getElementById("btn-freeze")?.dataset.llaveCamino;
  if (camino === "llave") return true;
  if (camino !== "pedir-aparato") return false;
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && ingresoPropioEn(network.name)) return false;
  return true;
};

/** La sesión propia de Tinkazo: no tiene otra cuenta con qué firmar. */
const esLaPropia = (): boolean => {
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return false;
  const s = currentSession();
  return s?.label === "Tinkazo" && s.address.startsWith("tk:");
};

/** La cuenta sella con su llave: la que el botón marca con su camino, o la sesión propia de Tinkazo (aunque lo de la llave no haya bajado). */
const enElCaminoDeLaLlave = (): boolean => {
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && sellaConLaLlave()) return true;
  return esLaPropia();
};

/**
 * Lo que se mide es para la cuenta que sella con su llave. Un toque que fue por el camino de hoy, mientras la lista sea la misma, no: su caja
 * cuenta algo que la persona espera saber, y la revisión de cada minuto no la borra con el problema todavía ahí.
 */
const miraPorLaLlave = (): boolean => enElCaminoDeLaLlave() && (origen !== "sellar" || listaDeAhora() !== listaAlFrenar);

/**
 * Lo que la revisión de la red le dice a la cuenta que sella con su llave: que la red no contesta. Si solo anda lenta (la red, o la conexión
 * de la persona) se puede sellar igual, y la caja sobra: le sacaba Sortear. Lo demás que mide es del camino de hoy (el patrocinio, el saldo de la cuenta), y no es de esta cuenta. Con un sello de esta lista en duda, nada:
 * la tecla ya lo cuenta y su toque pregunta por él. La caja sería un segundo aviso, y ofrecería Seguir sin sello con ese sello quizá adentro.
 */
const loDeLaRedParaLaLlave = (d: Diagnostico): Diagnostico => (d.caso === "rpc-caido" && d.nivel === "rojo" && !d.conexionLenta && !selloEnDuda() ? d : diagnosticoRoto(null));

let pendiente: ReturnType<typeof setTimeout> | undefined;
/** Algún llamado de los que se juntaron en el `pendiente` pidió medir aunque lo medido sea reciente: no se pierde. */
let forzarPendiente = false;
/**
 * Con la cuenta y la lista a la vista, se mira la red un momento después (cuando la pantalla se quedó quieta). Con `forzar`
 * (volvió la pestaña, se cortó o volvió la conexión) se mide aunque lo medido tenga menos de un minuto, aunque en ese momento
 * llegue otro llamado sin `forzar` (la lista que se vuelve a dibujar). Esa mirada no borra el motivo de un sello que no entró.
 */
function programar(forzar = false): void {
  mostrarElBoton();
  verdesSeguidos = 0;
  forzarPendiente ||= forzar;
  if (pendiente !== undefined) clearTimeout(pendiente);
  pendiente = setTimeout(() => {
    const forzarAhora = forzarPendiente;
    forzarPendiente = false;
    // Con un toque de Sellar en curso no se mide ni se pinta: el toque mira la red con lo suyo.
    if (sellando || seTocoSellar() || pidiendo || vista.tipo === "confirmar" || vista.tipo === "ocupado" || vista.tipo === "sin-sello") return;
    if (!puedeMirar()) {
      if (vista.tipo !== "nada") ver({ tipo: "nada" });
      return;
    }
    void (async () => {
      // Con un toque esperando, lo último medido es el corte: se mira de verdad.
      const d = await chequeo.verificar(forzarAhora || hayToqueEsperando() ? { forzar: true } : undefined);
      // Desde acá la red queda vigilada, también en verde: así el toque de Sellar encuentra una medida reciente (#576).
      vigilar(false);
      if (sellando || seTocoSellar() || pidiendo || !puedeMirar() || tipoDeVista() === "confirmar" || tipoDeVista() === "ocupado") return;
      // Volver a la pestaña o a la conexión no borra el motivo de un sello que no entró ni su acción: la persona lo está leyendo,
      // como en `vigilar`. Lo medido queda para el toque.
      if (forzarAhora && esMotivoDelSello()) return;
      // Con la cuenta que sella con su llave, la revisión también mira: `mostrar` deja pasar solo lo que es de la red (que no
      // contesta), así el corte se sabe antes de tocar Sortear (#593).
      // No pisa "sellar": al fallar el sello, la lista se vuelve a dibujar y este chequeo corre solo; la persona
      // sigue queriendo sellar, y si la red vuelve se sigue (`volverAMirar`).
      if (origen !== "sellar") origen = "chequeo";
      if (hayToqueEsperando() && antesDelToque(d).nivel !== "rojo") return seguirConLoMedido("automatico", d);
      // Antes del toque, la cuenta de Prueba se carga si no le alcanza. Si la tecla dice que está cargando, no se pisa.
      if (await recargarAntes(d)) return;
      // Si mientras tanto se tocó Sellar, no se pinta nada nuevo (docs/ux.md, principio 9).
      if (enElMomento()) return;
      const conAviso = antesDelToque(d);
      // Solo se muestra si no es verde; el "está bien" es del botón.
      if (conAviso.nivel === "verde" && tipoDeVista() === "respuesta") return volvioLaRed();
      await mostrarLoDeAntes(conAviso);
    })();
  }, 900);
}

/** Cuántas mediciones en verde seguidas hace la vigilancia que no pidió nadie, sin que la página cambie, antes de apagarse. */
export const VERDES_ANTES_DE_DESCANSAR = 10;

/**
 * La red vigilada: cada 60 s se vuelve a mirar, y si mejoró la caja se va sola. La piden el botón y "Esperar a la red" (`porPedido`),
 * y entonces sigue mientras la página esté abierta. La arranca también la primera mirada con la lista lista para sellar,
 * aunque la red esté en verde: así el toque de Sellar tiene una medida de hace menos de `VIDA_DE_LO_MEDIDO_MS`
 * y una red que se cae después de armar la lista se dice en la tecla antes del toque (#576). Esa se apaga sola después de
 * `VERDES_ANTES_DE_DESCANSAR` mediciones en verde sin que la página cambie (una herramienta abierta horas no pregunta cada minuto), y
 * la vuelve a armar la mirada siguiente (la lista que cambia, volver a la pestaña o a la conexión). Con la pestaña escondida, sin lista
 * o sin cuenta no pregunta nada.
 */
function vigilar(porPedido = true): void {
  if (porPedido) vigilaPorPedido = true;
  if (vigilando !== undefined) return;
  vigilando = setInterval(() => {
    if (document.visibilityState === "hidden" || !puedeMirar() || enElMomento() || vista.tipo === "ocupado" || vista.tipo === "confirmar" || vista.tipo === "sin-sello") return;
    // El motivo de un sello que no entró (sin quien pague, sin saldo, costo alto) y su acción se quedan: no son de la red.
    if (esMotivoDelSello()) return;
    // Con la cuenta que sella con su llave también se vigila: la red que no contesta se dice antes del toque (#593), y `mostrar`
    // deja pasar solo eso.
    void chequeo.verificar({ forzar: true }).then(async (medido) => {
      // Medir tarda: si mientras tanto se tocó Sellar, no se arranca ni se pinta nada nuevo (docs/ux.md, principio 9). Tampoco si la persona
      // pasó a la pregunta de Seguir sin sello: se le iba mientras la leía.
      if (enElMomento() || tipoDeVista() === "ocupado" || tipoDeVista() === "confirmar") return;
      if (hayToqueEsperando() && antesDelToque(medido).nivel !== "rojo") return seguirConLoMedido("automatico", medido);
      if (await recargarAntes(medido)) return;
      if (enElMomento()) return;
      const nuevo = antesDelToque(medido);
      if (nuevo.nivel !== "verde") {
        verdesSeguidos = 0;
        // Le sigue faltando lo mismo: la caja ya lo dice, y un lector de pantalla no lo repite cada minuto.
        if (vista.tipo === "panel" && esElSaldoPropioDeOficial(vista.d) && esElSaldoPropioDeOficial(nuevo) && vista.p.faltan === loQueFalta(nuevo.saldoXlm ?? 0, nuevo.costoXlm ?? 0, nuevo.reservaXlm)) return;
        void mostrarLoDeAntes(nuevo);
        return;
      }
      volvioLaRed();
      decirQueNoSeCerro();
      if (vista.tipo === "panel") sacarLaCaja();
      verdesSeguidos++;
      if (!vigilaPorPedido && verdesSeguidos >= VERDES_ANTES_DE_DESCANSAR && vigilando !== undefined) {
        clearInterval(vigilando);
        vigilando = undefined;
      }
    });
  }, umbralesDe(network.name).comun.repetirCadaS * 1000);
}

/** El botón de un toque: dice verde, amarillo o rojo, con la razón. Y deja la red vigilada cada 60 s. */
async function preguntar(): Promise<void> {
  if (pidiendo || sellando) return;
  pidiendo = true;
  origen = "boton";
  const boton = $<HTMLButtonElement>("btn-red");
  const texto = $("btn-red-txt");
  boton.disabled = true;
  texto.textContent = t("redBtnBusy");
  try {
    const d = await chequeo.verificar({ forzar: true });
    anotarChequeo("boton", d);
    await mostrar(conAvisoDeSaldo(d), "respuesta");
    // La persona apretó y espera ver la respuesta: si la caja quedó fuera de la pantalla, se la trae (verde, amarillo o rojo).
    llevarALaVista();
    // Con la red a la vista, se vuelve a mirar cada 60 s mientras se arma el evento.
    vigilar();
  } finally {
    pidiendo = false;
    boton.disabled = false;
    texto.textContent = t("redBtn");
  }
}

/** Se llama una vez, con la herramienta ya armada. */
export function iniciarRed(o: { sellar: (op: OpcionesDeSellado) => Promise<void>; firmaSola?: () => boolean; selloEnDuda?: () => boolean }): void {
  sellarFn = o.sellar;
  if (o.firmaSola) firmaSola = o.firmaSola;
  if (o.selloEnDuda) selloEnDuda = o.selloEnDuda;
  document.getElementById("btn-red")?.addEventListener("click", () => void preguntar());
  // Cambió la cuenta: lo medido era de otra.
  let cuenta: string | null | undefined;
  document.addEventListener("tinkazo:sesion", (e) => {
    const nueva = (e as CustomEvent<string | null>).detail;
    if (nueva !== cuenta) {
      cuenta = nueva;
      elSelloQuedoEnDuda = false;
      listaDelCaminoDeHoy = null;
      chequeo.olvidar();
      if (vista.tipo !== "sin-sello") ver({ tipo: "nada" });
    }
    programar();
  });
  // Con el cobro por uso, el acceso al modo Oficial o los sorteos de la cuenta cambiaron (se canjeó un cupón, se selló):
  // lo medido antes ya no vale, y una caja del portero de antes se va y se vuelve a mirar. La misma respuesta otra vez no
  // hace nada (cada chequeo la vuelve a avisar). Sin el bloque `oficial` (Prueba, Freighter), como siempre.
  let oficialVisto: string | undefined;
  document.addEventListener("tinkazo:patrocinio", (e) => {
    const detalle = (e as CustomEvent<{ cuenta?: string; estado?: EstadoDelPatrocinio } | null>).detail;
    const estado = detalle?.estado;
    const oficial = estado && estado.rige !== "cerrado" ? estado.oficial : undefined;
    if (!oficial) return;
    // El tope de sellos de la persona también frena, y el de los sorteos gratis se llena y se levanta sin que cambie nada más de esto.
    const llenoElTope = estado?.rige === "portero" && estado.cupo.sellos.quedan <= 0 && (oficial.sorteos?.quedan ?? 0) > 0;
    const firma = JSON.stringify([detalle?.cuenta ?? "", oficial.acceso, oficial.sorteos?.quedan ?? null, oficial.evento?.lugar ?? true, llenoElTope]);
    const antes = oficialVisto;
    oficialVisto = firma;
    if (antes === undefined || antes === firma) return;
    chequeo.olvidar();
    // El servicio se quedó sin lugar, o la persona llegó a su tope, con la página quieta: la caja lo dice antes del toque.
    if ((oficial.evento?.lugar === false || llenoElTope) && vista.tipo === "nada") programar();
    if ((vista.tipo === "panel" || vista.tipo === "respuesta") && vista.p.caso === "sin-patrocinio") {
      ver({ tipo: "nada" });
      programar();
    }
  });
  const names = document.getElementById("names");
  if (names) new MutationObserver(() => programar()).observe(names, { childList: true });
  // Con quien ganó a la vista, que quedó sin sello lo dice el resultado: esta caja sobra, y en un celular tapaba su nombre.
  const resultado = document.getElementById("winner-box");
  if (resultado) new MutationObserver(() => vista.tipo === "sin-sello" && app.drawn && ver({ tipo: "nada" })).observe(resultado, { attributes: true, attributeFilter: ["style"] });
  // Volver a la pestaña, o que la conexión se corte o vuelva: se mide enseguida, así la tecla lo dice antes del toque (#576).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") programar(true);
  });
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    // Lo medido es de antes del cambio: el toque que llegue antes de la mirada nueva mide, no usa lo de antes.
    const cambioLaConexion = (): void => {
      chequeo.olvidar();
      // Con un toque que espera a que la red vuelva, la mirada es la que lo sigue: la otra solo sacaría la caja.
      if (hayToqueEsperando()) void volverAMirar("automatico");
      else programar(true);
    };
    window.addEventListener("online", cambioLaConexion);
    window.addEventListener("offline", cambioLaConexion);
  }
  // Faltaron nombres y la tecla lo dijo (`participants.ts`), sin tocar lo de la red. Al volver los nombres, si la tecla seguía
  // siendo de la red, vuelve a decir su acción: su toque es de ella (`alApretarSellar`), y una tecla que dice Sellar y hace otra
  // cosa engaña. Si la red ya no tiene nada que decir, la tecla vuelve a ser la de sellar.
  document.addEventListener(AVISO_ALCANZAN, () => {
    if (hayAccionDeRed()) aplicarAlBoton();
  });
  // La cuenta de quien salió en otra pestaña se tapó: su dirección se va de la caja (#718).
  document.addEventListener(CUENTA_TAPADA, () => {
    if (vista.tipo !== "nada") pintar();
  });
  onLangChange(() => {
    if (vista.tipo !== "nada") pintar();
    const texto = document.getElementById("btn-red-txt");
    if (texto && !pidiendo) texto.textContent = t("redBtn");
  });
  mostrarElBoton();
}
