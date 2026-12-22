import { type Diagnostico, RESERVA_BASE_XLM, nivelYCaso } from "../stellar/chequeo-red";

/**
 * Que la cuenta de Prueba tenga con qué sellar y grabar el sorteo, antes del toque (#625).
 *
 * En un evento de prueba del 19 de diciembre de 2026 el sexto premio se selló y nunca se grabó: quien pagaba no cubrió
 * la grabación y la cuenta, con 0 XLM, no tenía con qué. Cargarla en ese momento ya era tarde (desde el toque de Sellar
 * hasta el resultado en grande no aparece nada nuevo, docs/ux.md, principio 9), y además el grifo no carga una cuenta
 * que ya existe (`recarga-de-prueba.ts`).
 *
 * Esto mira el saldo con la revisión de la red de antes de sellar (`red.ts`) y, en la red de prueba con el grifo
 * prendido, la carga sola si no alcanza: aparte de la revisión, con tope y una a la vez (`crearRecargador`), nunca
 * después del toque. Lo que decide vive acá, sin pantalla ni red: `red.ts` lo conecta.
 */

export { RESERVA_BASE_XLM };

/** Lo que se supone que cuesta un sello cuando la revisión no lo pudo medir, en la red de prueba. */
export const COSTO_SUPUESTO_XLM = 1;

/**
 * Lo que tiene que tener la cuenta para el sello y la grabación de su sorteo, más la reserva. La grabación cuesta menos
 * que el sello (54.251 stroops medidos el 2 de noviembre de 2026, contra un sello que vale varias veces eso), así que se
 * cuenta como otro sello: es la misma vara de la revisión de la red (`margenDeSaldo`, el doble del sello), con la reserva.
 */
export function saldoParaSellarYGrabar(costoSelloXlm: number | null): number {
  const costo = costoSelloXlm !== null && Number.isFinite(costoSelloXlm) && costoSelloXlm > 0 ? costoSelloXlm : COSTO_SUPUESTO_XLM;
  return 2 * costo + RESERVA_BASE_XLM;
}

/** Lo que toca la red, inyectado. */
export interface RecargaDePrueba {
  /** XLM de la cuenta; `-1` si no se sabe. */
  saldo(): Promise<number>;
  /**
   * Le pone saldo de prueba (`fundWithFriendbot`). Lanza si no pudo. Si termina sin lanzar, la carga salió o puede estar
   * en camino (un pago sin respuesta a tiempo): no se la da por hecha hasta ver el saldo.
   */
  recargar(): Promise<void>;
  /** Espera a que el saldo llegue a `necesario`, leyéndolo de nuevo. Devuelve si llegó. */
  esperarSaldo(necesario: number): Promise<boolean>;
  /**
   * Si la cuenta ya existe (`null` si no se sabe). Con una cuenta de Google o de correo: la crea Pollar, y el grifo no
   * tiene que ganarle de mano. Sin esto, no se pregunta.
   */
  existe?(): Promise<boolean | null>;
}

/**
 * Cómo terminó una carga:
 * - `alcanza`: no hacía falta. `recargada`: llegó, y el saldo ya se ve en la cuenta.
 * - `en-camino`: se mandó y la red todavía no muestra el saldo, o pasó el tope de la espera y la carga sigue de fondo (cómo
 *   termina lo dice `final`). No se da por hecha: mientras pueda llegar no se manda otra, y el aviso de saldo sigue.
 * - `no-se-pudo`: el grifo falló. `no-se-sabe`: no se supo el saldo, y no se le pidió nada al grifo.
 */
export type ResultadoDeRecarga = "alcanza" | "recargada" | "en-camino" | "no-se-pudo" | "no-se-sabe";

/**
 * Si el saldo no alcanza, carga la cuenta y espera a verlo. El saldo se lee siempre en el momento: nunca se decide una
 * carga con un saldo medido antes (podía ser de antes de otra carga). Nunca lanza: si no se sabe el saldo, no se toca nada.
 */
export async function asegurarSaldo(necesario: number, r: RecargaDePrueba, forzar = false): Promise<ResultadoDeRecarga> {
  const saldo = await r.saldo().catch(() => -1);
  // Con `forzar` (la persona tocó Cargar saldo de prueba), un saldo que no se pudo leer no frena: se intenta igual.
  if (!Number.isFinite(saldo) || saldo < 0) {
    if (!forzar) return "no-se-sabe";
  } else if (saldo >= necesario) {
    return "alcanza";
  }
  // Una cuenta que todavía no existe (o que no se sabe si existe) no se carga: se mira en la próxima revisión.
  if (!forzar && r.existe && (await r.existe().catch(() => null)) !== true) return "no-se-sabe";
  try {
    await r.recargar();
  } catch {
    return "no-se-pudo";
  }
  return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "en-camino";
}

/**
 * Lo que se espera a una recarga entera (grifo, cuenta puente, pago y saldo a la vista): pasado esto, la espera contesta
 * que la carga sigue en camino y la carga sigue de fondo. Con una cuenta que ya existe la carga va por la cuenta puente (el
 * grifo dos veces, Horizon y el pago): 15 s no alcanzaban.
 */
export const TOPE_DE_LA_RECARGA_MS = 45_000;
/** Después de una recarga que no anduvo, cuánto se espera para volver a pedirle al grifo sin que nadie lo pida. */
export const PAUSA_TRAS_FALLO_MS = 2 * 60_000;
/**
 * Después de no saber (la cuenta de Google todavía no está en la red, la crea Pollar en 5 a 62 s, o la red no contestó), o
 * con una carga en camino: se vuelve a leer el saldo a los pocos segundos, no a los dos minutos.
 */
export const PAUSA_SIN_SABER_MS = 10_000;
/**
 * Hasta cuándo puede llegar una carga mandada, contado desde que salió: lo que vale el pago de la cuenta puente
 * (`VIDA_DEL_PAGO_S` en `recarga-de-prueba.ts`, que no se importa porque trae el SDK de Stellar), más un minuto por lo que
 * tarda en armarse y salir. Mientras tanto no se manda otra.
 */
export const CARGA_EN_CAMINO_MS = 6 * 60_000;

/**
 * Lo que se frena la carga siguiente si la página se recargó con una saliendo, contado desde que la página nueva lo ve. Una
 * carga que no llegó a salir se cortó con la página de antes, y un pago que salió justo antes se ve en unos segundos.
 */
export const SALIENDO_MS = 30_000;

/**
 * Lo mínimo que suma una carga entera: lo que manda la cuenta puente (`MONTO_DE_RECARGA_XLM` en `recarga-de-prueba.ts`, que no
 * se importa porque trae el SDK de Stellar). El grifo, a una cuenta nueva, le pone más.
 */
export const MONTO_DE_LA_CARGA_XLM = 5_000;

/** Lo que se guarda de una carga mandada que todavía no se vio. */
interface CargaEnCamino {
  /** Cuándo salió (o cuándo empezó, si todavía no terminó de salir). */
  desde: number;
  /** El saldo de antes de mandarla, si se supo: contra él se mira si llegó. */
  saldoAntes: number | null;
  /** Todavía está saliendo: si la página se recarga, no se sabe si salió. */
  saliendo?: true;
}

/** Donde se guarda la carga en camino de cada cuenta: la memoria de la pestaña, así recargar la página no la olvida. */
export type AlmacenDeCargas = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Las recargas de cada cuenta. Es el registro de las cargas de saldo de prueba de antes del toque: la revisión de la red
 * (`red.ts`), su acción Cargar saldo de prueba y la caja de fondos (`wallet-ui.ts`). Tres reglas:
 *
 * - Una carga nunca se da por hecha sin ver el saldo. Si después de mandarla no se ve, queda `en-camino`.
 * - Mientras una carga pueda llegar (`CARGA_EN_CAMINO_MS` desde que salió), no se manda otra, ni sola ni con un toque. La
 *   única excepción: una lectura del saldo muestra que llegó entera y todavía no alcanza para lo de ahora.
 * - De fondo, con una carga en camino, solo se lee el saldo (`mirar`): esa lectura no es una carga en curso.
 */
export interface Recargador {
  /**
   * La carga de fondo de `cuenta` (`asegurarSaldo` con tope). `null` si ya hay una en curso, si hay una en camino (se mira
   * con `mirar`) o si todavía no pasó la pausa de un fallo. La promesa nunca lanza: al pasar el tope, `en-camino`.
   */
  pedir(cuenta: string, necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga> | null;
  /**
   * La carga que pide la persona con un toque: no espera la pausa. Si ya hay una en curso para esa cuenta, espera esa misma
   * (o contesta `en-camino` si ya pasó su tope), salvo que haya terminado sin pedirle nada al grifo: recién ahí, la suya. Con
   * una en camino, lee el saldo y solo carga otra si la anterior llegó y no alcanza.
   */
  cargar(cuenta: string, necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga>;
  /**
   * Con una carga en camino, lee el saldo una vez: `recargada` si llegó, `alcanza` si ya alcanzaba, y si no, `en-camino`.
   * Nunca carga nada ni cuenta como carga en curso. Sin una carga en camino, contesta lo último que se supo.
   */
  mirar(cuenta: string, necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga>;
  /**
   * Si hay una carga que salió (o está saliendo) y todavía puede llegar. Leer el saldo antes de cargar no cuenta: ahí todavía
   * no salió nada.
   */
  enCamino(cuenta: string): boolean;
  /** La recarga en curso de esa cuenta, con el tope de la espera. `null` si no hay, o si ya lo pasó. */
  enVuelo(cuenta: string): Promise<ResultadoDeRecarga> | null;
  /** La recarga en curso de esa cuenta, sin tope: contesta cuando de verdad termina. `null` si no hay. */
  final(cuenta: string): Promise<ResultadoDeRecarga> | null;
  /** Lo que se sabe de la última recarga de esa cuenta. */
  ultimo(cuenta: string): ResultadoDeRecarga | null;
  /** El último saldo que se supo de esa cuenta, o `null` si no se sabe. */
  saldo(cuenta: string): number | null;
  /**
   * Olvida lo que se supo de la cuenta (y su pausa): después de un sello, el saldo se vuelve a mirar. No corta la que está
   * en curso ni olvida una carga que todavía puede llegar.
   */
  olvidar(cuenta: string): void;
}

interface EstadoDeLaCuenta {
  /** La espera de la carga en curso, con tope: la comparten todos los que llegan. */
  enVuelo: Promise<ResultadoDeRecarga> | null;
  /** La carga de verdad: sigue hasta que termina, aunque el tope corte la espera. Mientras esté, no arranca otra. */
  trabajo: Promise<ResultadoDeRecarga> | null;
  ultimo: ResultadoDeRecarga | null;
  terminoEn: number;
  saldo: number | null;
  /** La carga mandada que todavía no se vio. */
  camino: CargaEnCamino | null;
}

const CLAVE_DE_LA_CARGA = "tinkazo.recarga.";

/**
 * La carga en camino guardada para `cuenta`, o `null` si no hay o no se entiende. Una que estaba saliendo cuando se recargó la
 * página puede llegar solo unos segundos más (`SALIENDO_MS` desde `ahora`).
 */
function leerCamino(almacen: AlmacenDeCargas | undefined, cuenta: string, ahora: number): CargaEnCamino | null {
  try {
    const v = JSON.parse(almacen?.getItem(CLAVE_DE_LA_CARGA + cuenta) ?? "null") as Partial<CargaEnCamino> | null;
    if (!v || typeof v.desde !== "number" || !Number.isFinite(v.desde)) return null;
    const desde = v.saliendo ? Math.min(v.desde, ahora + SALIENDO_MS - CARGA_EN_CAMINO_MS) : v.desde;
    return { desde, saldoAntes: typeof v.saldoAntes === "number" ? v.saldoAntes : null };
  } catch {
    return null;
  }
}

export function crearRecargador(o: { ahora?: () => number; topeMs?: number; almacen?: AlmacenDeCargas } = {}): Recargador {
  const ahora = o.ahora ?? (() => Date.now());
  const topeMs = o.topeMs ?? TOPE_DE_LA_RECARGA_MS;
  const cuentas = new Map<string, EstadoDeLaCuenta>();
  const de = (cuenta: string): EstadoDeLaCuenta => {
    let c = cuentas.get(cuenta);
    if (!c) {
      const camino = leerCamino(o.almacen, cuenta, ahora());
      c = { enVuelo: null, trabajo: null, ultimo: camino ? "en-camino" : null, terminoEn: 0, saldo: null, camino };
      cuentas.set(cuenta, c);
      // Con su plazo ya puesto: recargar la página otra vez no lo estira.
      if (camino) anotarCamino(cuenta, c, camino);
    }
    return c;
  };
  /** Anota (y guarda en la pestaña) la carga en camino de la cuenta, o la borra con `null`. */
  const anotarCamino = (cuenta: string, c: EstadoDeLaCuenta, camino: CargaEnCamino | null): void => {
    c.camino = camino;
    try {
      if (camino) o.almacen?.setItem(CLAVE_DE_LA_CARGA + cuenta, JSON.stringify(camino));
      else o.almacen?.removeItem(CLAVE_DE_LA_CARGA + cuenta);
    } catch {
      /* sin almacenamiento, vale lo de la memoria */
    }
  };
  const puedeLlegar = (c: EstadoDeLaCuenta): boolean => c.camino !== null && ahora() - c.camino.desde < CARGA_EN_CAMINO_MS;
  /**
   * Una lectura del saldo con una carga en camino. Llegó, y se borra, si el saldo subió lo de una carga entera o si subió y ya
   * alcanza. Una subida chica es otra cosa (alguien le mandó algo): la carga sigue en camino. Nunca lanza.
   */
  const leerLaCarga = async (cuenta: string, c: EstadoDeLaCuenta, necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga> => {
    const s = await r.saldo().catch(() => -1);
    if (!Number.isFinite(s) || s < 0) return puedeLlegar(c) ? "en-camino" : "no-se-sabe";
    c.saldo = s;
    const camino = c.camino;
    // Con 1 XLM de margen, por lo que la cuenta pudo gastar mientras tanto.
    const entera = camino !== null && s - (camino.saldoAntes ?? 0) >= MONTO_DE_LA_CARGA_XLM - 1;
    const llego = camino !== null && (entera || (s >= necesario && (camino.saldoAntes === null || s > camino.saldoAntes)));
    if (llego) anotarCamino(cuenta, c, null);
    if (llego) return "recargada";
    if (s >= necesario) return "alcanza";
    return puedeLlegar(c) ? "en-camino" : "no-se-sabe";
  };
  /** La carga entera, sin tope. `laPidio`: la persona, con un toque. Nunca lanza. */
  const hacer = async (cuenta: string, c: EstadoDeLaCuenta, necesario: number, r: RecargaDePrueba, laPidio: boolean): Promise<ResultadoDeRecarga> => {
    // Con una carga que todavía puede llegar, se lee el saldo y no se manda otra, salvo que haya llegado y no alcance.
    if (puedeLlegar(c)) {
      const visto = await leerLaCarga(cuenta, c, necesario, r);
      if (visto !== "recargada" || (c.saldo ?? 0) >= necesario) return visto;
    }
    // Sin poder leer el saldo, el toque carga igual, salvo que lo último que se supo es que alcanzaba: no se carga a ciegas
    // una cuenta que ya estaba cargada.
    const yaAlcanzaba = c.saldo !== null && c.saldo >= necesario && c.ultimo !== null && quedoCargada(c.ultimo);
    let saldoAntes: number | null = null;
    const conRegistro: RecargaDePrueba = {
      ...r,
      saldo: async () => {
        const s = await r.saldo();
        c.saldo = Number.isFinite(s) && s >= 0 ? s : null;
        saldoAntes = c.saldo;
        return s;
      },
      // Desde que empieza a salir hasta que se ve, la carga está en camino. Si el grifo dijo que no, no salió nada.
      recargar: async () => {
        anotarCamino(cuenta, c, { desde: ahora(), saldoAntes, saliendo: true });
        try {
          await r.recargar();
        } catch (e) {
          anotarCamino(cuenta, c, null);
          throw e;
        }
        anotarCamino(cuenta, c, { desde: ahora(), saldoAntes });
      },
    };
    const resultado = await asegurarSaldo(necesario, conRegistro, laPidio && !yaAlcanzaba);
    if (resultado === "recargada") anotarCamino(cuenta, c, null);
    return resultado;
  };
  const arrancar = (cuenta: string, c: EstadoDeLaCuenta, necesario: number, r: RecargaDePrueba, laPidio: boolean): Promise<ResultadoDeRecarga> => {
    const trabajo = hacer(cuenta, c, necesario, r, laPidio).catch((): ResultadoDeRecarga => "no-se-pudo");
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tope = new Promise<ResultadoDeRecarga>((listo) => {
      reloj = setTimeout(() => {
        c.enVuelo = null;
        c.ultimo = "en-camino";
        listo("en-camino");
      }, topeMs);
    });
    // Se anota antes que nadie: quien esperaba la carga ya encuentra el registro al día.
    void trabajo.then((resultado) => {
      clearTimeout(reloj);
      c.trabajo = null;
      c.enVuelo = null;
      c.ultimo = resultado;
      c.terminoEn = ahora();
      if (resultado === "recargada") c.saldo = Math.max(c.saldo ?? 0, necesario);
    });
    const espera = Promise.race([trabajo, tope]);
    c.trabajo = trabajo;
    c.enVuelo = espera;
    return espera;
  };
  const cargar: Recargador["cargar"] = async (cuenta, necesario, r) => {
    const c = de(cuenta);
    if (!c.trabajo) return arrancar(cuenta, c, necesario, r, true);
    if (!c.enVuelo) return "en-camino";
    const resultado = await c.enVuelo;
    // La que corría no le pidió nada al grifo: no supo el saldo, o alcanzaba para menos de lo que hace falta acá. Ahora sí,
    // la que pidió la persona. Si fueron dos toques, el segundo encuentra la del primero y espera esa.
    const sinPedirNada = resultado === "no-se-sabe" || (resultado === "alcanza" && c.saldo !== null && c.saldo < necesario);
    return sinPedirNada ? cargar(cuenta, necesario, r) : resultado;
  };
  return {
    pedir(cuenta: string, necesario: number, r: RecargaDePrueba) {
      const c = de(cuenta);
      // Una en curso, o una mandada que todavía puede llegar: de fondo no se carga otra (la segunda se mira con `mirar`).
      if (c.trabajo || puedeLlegar(c)) return null;
      const pausa = c.ultimo === "no-se-pudo" ? PAUSA_TRAS_FALLO_MS : c.ultimo === "no-se-sabe" ? PAUSA_SIN_SABER_MS : 0;
      if (pausa > 0 && ahora() - c.terminoEn < pausa) return null;
      return arrancar(cuenta, c, necesario, r, false);
    },
    cargar,
    async mirar(cuenta, necesario, r) {
      const c = de(cuenta);
      if (!puedeLlegar(c)) return c.ultimo ?? "no-se-sabe";
      const visto = await leerLaCarga(cuenta, c, necesario, r);
      // Mientras tanto pudo arrancar una carga: lo que diga esa manda.
      if (!c.trabajo && visto !== "no-se-sabe") {
        c.ultimo = visto;
        c.terminoEn = ahora();
      }
      return visto;
    },
    enCamino: (cuenta) => puedeLlegar(de(cuenta)),
    enVuelo: (cuenta) => cuentas.get(cuenta)?.enVuelo ?? null,
    final: (cuenta) => cuentas.get(cuenta)?.trabajo ?? null,
    ultimo: (cuenta) => cuentas.get(cuenta)?.ultimo ?? null,
    saldo: (cuenta) => cuentas.get(cuenta)?.saldo ?? null,
    olvidar(cuenta) {
      const c = cuentas.get(cuenta);
      if (!c) return;
      c.ultimo = puedeLlegar(c) ? "en-camino" : null;
      c.terminoEn = 0;
      c.saldo = null;
    },
  };
}

/** La memoria de la pestaña, si el navegador la da. */
function memoriaDeLaPestana(): AlmacenDeCargas | undefined {
  try {
    return typeof sessionStorage === "undefined" ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}

/** Las cargas de saldo de prueba de esta página: una sola por cuenta, la pida quien la pida. */
export const recargasDePrueba = crearRecargador({ almacen: memoriaDeLaPestana() });

/** Lo que toca la red para cargar `direccion`, con los módulos que se bajan recién al usarlo. */
export function recargaDeLaCuenta(direccion: string, mirarSiExiste: boolean): RecargaDePrueba {
  const lite = () => import("../stellar/wallet-lite");
  return {
    saldo: async () => (await lite()).xlmBalance(direccion),
    recargar: async () => (await lite()).fundWithFriendbot(direccion),
    esperarSaldo: async (n) => {
      const [l, { esperarHasta }] = await Promise.all([lite(), import("./reintento")]);
      return esperarHasta(async () => (await l.xlmBalance(direccion)) >= n, { cadaMs: 700, hastaMs: 10_000 });
    },
    ...(mirarSiExiste ? { existe: async () => (await lite()).cuentaExiste(direccion) } : {}),
  };
}

/** La carga llegó: el saldo ya se ve en la cuenta (`recargada`), o ya alcanzaba. */
export const quedoCargada = (r: ResultadoDeRecarga): boolean => r === "recargada" || r === "alcanza";

/**
 * Con cuánto se da por cubierta una cuenta a la que la red ya le dijo que no le alcanza, en el rescate de dentro del sellado
 * (`conFondos` en `anchor.ts`). No es lo que cuesta un sello, que ahí no se sabe: es bastante más que el más caro que se vio
 * (69 XLM), y menos que una carga.
 */
export const SALDO_DEL_RESCATE_XLM = 1_000;

/**
 * La carga de dentro del sellado, por el mismo registro que la de antes del toque: si hay una en curso espera esa, y con una
 * mandada que todavía puede llegar no manda otra. Termina bien si el saldo ya se ve o si la carga está en camino (quien llama
 * espera el saldo), y lanza si no se pudo. Sin tope propio con una que ya pasó el suyo: lo pone quien llama.
 */
export async function cargarEnElRescate(cuenta: string, recargador: Recargador = recargasDePrueba, r: RecargaDePrueba = recargaDeLaCuenta(cuenta, false)): Promise<void> {
  let resultado = await recargador.cargar(cuenta, SALDO_DEL_RESCATE_XLM, r);
  const sigue = resultado === "en-camino" ? recargador.final(cuenta) : null;
  if (sigue) resultado = await sigue;
  if (!quedoCargada(resultado) && resultado !== "en-camino") throw new Error(`recarga: ${resultado}`);
}

/**
 * El diagnóstico de una cuenta de Google o de correo en Prueba a la que la recarga no le pudo poner saldo, que todavía
 * no se sabe si lo tiene, o con una carga que todavía no se ve: el sello lo cubre Pollar, pero si Pollar no cubre la
 * grabación, la paga la cuenta. Se avisa en amarillo, antes del toque, con la acción de cargar saldo de prueba
 * (`panelDe`). No frena. Si hay otro aviso amarillo (la red lenta, el sello caro), este manda: es el que deja un sorteo sin
 * guardar, y `panelDe` dice los dos en la misma caja.
 */
export function sinSaldoParaGrabar(d: Diagnostico, saldoXlm: number | null): Diagnostico {
  const casos = [...d.casos.filter((c) => c.caso !== "sin-saldo"), { caso: "sin-saldo" as const, nivel: "amarillo" as const }];
  const { nivel, caso } = nivelYCaso(casos);
  return { ...d, nivel, caso: nivel === "amarillo" ? "sin-saldo" : caso, casos, saldoXlm: saldoXlm ?? d.saldoXlm };
}
