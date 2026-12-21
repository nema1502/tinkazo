import { type Diagnostico, nivelYCaso } from "../stellar/chequeo-red";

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

/** Lo mínimo que una cuenta común no puede gastar: dos reservas base de 0,5 XLM. */
export const RESERVA_BASE_XLM = 1;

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
  /** Le pone saldo de prueba (`fundWithFriendbot`). Lanza si no pudo. */
  recargar(): Promise<void>;
  /** Espera a que el saldo llegue a `necesario`. Devuelve si llegó. */
  esperarSaldo(necesario: number): Promise<boolean>;
  /**
   * Si la cuenta ya existe (`null` si no se sabe). Con una cuenta de Google o de correo: la crea Pollar, y el grifo no
   * tiene que ganarle de mano. Sin esto, no se pregunta.
   */
  existe?(): Promise<boolean | null>;
}

/**
 * Cómo terminó una carga:
 * - `alcanza`: no hacía falta. `recargada`: cargó, y el saldo ya se ve en la cuenta.
 * - `cargada-sin-ver`: cargó, pero la red todavía no muestra el saldo. No es un fallo: el pago puede estar en camino.
 * - `sigue-cargando`: pasó el tope de la espera y la carga sigue de fondo. Cómo termina lo dice `final`.
 * - `no-se-pudo`: el grifo falló. `no-se-sabe`: no se supo el saldo, y no se le pidió nada al grifo.
 */
export type ResultadoDeRecarga = "alcanza" | "recargada" | "cargada-sin-ver" | "sigue-cargando" | "no-se-pudo" | "no-se-sabe";

/**
 * Si el saldo no alcanza, carga la cuenta y espera a verlo. `saldoConocido` es el que ya leyó la revisión de la red (no
 * se pregunta otra vez). Nunca lanza: si no se sabe el saldo, no se toca nada.
 */
export async function asegurarSaldo(necesario: number, r: RecargaDePrueba, saldoConocido?: number | null, forzar = false): Promise<ResultadoDeRecarga> {
  const saldo = saldoConocido ?? (await r.saldo().catch(() => -1));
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
  return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "cargada-sin-ver";
}

/**
 * Lo que se espera a una recarga entera (grifo, cuenta puente, pago y saldo a la vista): pasado esto, la espera contesta
 * que sigue cargando y la carga sigue de fondo. Con una cuenta que ya existe la carga va por la cuenta puente (el grifo
 * dos veces, Horizon y el pago): 15 s no alcanzaban.
 */
export const TOPE_DE_LA_RECARGA_MS = 45_000;
/** Después de una recarga que no anduvo, cuánto se espera para volver a pedirle al grifo sin que nadie lo pida. */
export const PAUSA_TRAS_FALLO_MS = 2 * 60_000;
/**
 * Después de no saber (la cuenta de Google todavía no está en la red, la crea Pollar en 5 a 62 s, o la red no contestó), o
 * de una carga que todavía no se ve: se vuelve a mirar enseguida, no a los dos minutos.
 */
export const PAUSA_SIN_SABER_MS = 10_000;
/**
 * Hasta cuándo puede llegar una carga que salió bien y no se vio: lo que vale el pago de la cuenta puente
 * (`VIDA_DEL_PAGO_S` en `recarga-de-prueba.ts`, que no se importa porque trae el SDK de Stellar). Hasta ahí, la página no
 * la repite sola.
 */
export const CARGA_EN_CAMINO_MS = 5 * 60_000;

/**
 * Las recargas de cada cuenta: una sola a la vez, con tope, y una pausa después de un fallo o de no saber. Después de
 * una que anduvo, o de ver que alcanzaba, no hay pausa: la próxima mirada vuelve a leer el saldo (es una sola pregunta)
 * y solo le pide al grifo si ya no alcanza. Es el registro de las cargas de saldo de prueba de antes del toque: la revisión
 * de la red (`red.ts`), su acción Cargar saldo de prueba y la caja de fondos (`wallet-ui.ts`).
 *
 * Ninguna carga se repite mientras la anterior pueda llegar: si salió bien y el saldo todavía no se ve, se lo vuelve a
 * mirar (también si la persona toca Cargar otra vez) hasta que el pago ya no puede entrar (`CARGA_EN_CAMINO_MS`). Recién
 * ahí se carga de nuevo: una cuenta nunca recibe dos cargas por un saldo que tardaba en verse.
 */
export interface Recargador {
  /**
   * Arranca la recarga de `cuenta` (`asegurarSaldo` con tope). `null` si ya hay una en curso o si todavía no toca otra.
   * La promesa nunca lanza: al pasar el tope, `sigue-cargando`.
   */
  pedir(cuenta: string, necesario: number, r: RecargaDePrueba, saldoConocido?: number | null): Promise<ResultadoDeRecarga> | null;
  /**
   * La carga que pide la persona con un toque: no espera la pausa y lee el saldo de ahora. Si ya hay una en curso para esa
   * cuenta, espera esa misma y no arranca otra, salvo que haya terminado sin pedirle nada al grifo: recién ahí, la suya. Si
   * la que corre ya pasó su tope, contesta enseguida que sigue cargando. Si una anterior cargó y todavía no se ve, la mira.
   */
  cargar(cuenta: string, necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga>;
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
   * en curso ni olvida una carga que todavía no se vio.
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
  /** Cuándo cargó la última que todavía no se vio en la cuenta. */
  cargoSinVerse: number | null;
}

export function crearRecargador(o: { ahora?: () => number; topeMs?: number } = {}): Recargador {
  const ahora = o.ahora ?? (() => Date.now());
  const topeMs = o.topeMs ?? TOPE_DE_LA_RECARGA_MS;
  const cuentas = new Map<string, EstadoDeLaCuenta>();
  const de = (cuenta: string): EstadoDeLaCuenta => {
    const c = cuentas.get(cuenta) ?? { enVuelo: null, trabajo: null, ultimo: null, terminoEn: 0, saldo: null, cargoSinVerse: null };
    cuentas.set(cuenta, c);
    return c;
  };
  /** La carga entera, sin tope. `laPidio`: la persona, con un toque. Nunca lanza. */
  const hacer = async (
    c: EstadoDeLaCuenta,
    necesario: number,
    r: RecargaDePrueba,
    laPidio: boolean,
    saldoConocido?: number | null,
  ): Promise<ResultadoDeRecarga> => {
    // La anterior cargó y todavía no se ve: mientras el pago pueda entrar, se mira, y no se carga otra encima.
    if (c.cargoSinVerse !== null && ahora() - c.cargoSinVerse < CARGA_EN_CAMINO_MS) {
      return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "cargada-sin-ver";
    }
    const leyendo: RecargaDePrueba = {
      ...r,
      saldo: async () => {
        const s = await r.saldo();
        c.saldo = Number.isFinite(s) && s >= 0 ? s : null;
        return s;
      },
    };
    const resultado = await asegurarSaldo(necesario, leyendo, saldoConocido, laPidio);
    if (resultado === "cargada-sin-ver") c.cargoSinVerse = ahora();
    return resultado;
  };
  const arrancar = (
    c: EstadoDeLaCuenta,
    necesario: number,
    r: RecargaDePrueba,
    laPidio: boolean,
    saldoConocido?: number | null,
  ): Promise<ResultadoDeRecarga> => {
    if (saldoConocido !== undefined && saldoConocido !== null) c.saldo = saldoConocido;
    const trabajo = hacer(c, necesario, r, laPidio, saldoConocido).catch((): ResultadoDeRecarga => "no-se-pudo");
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tope = new Promise<ResultadoDeRecarga>((listo) => {
      reloj = setTimeout(() => {
        c.enVuelo = null;
        c.ultimo = "sigue-cargando";
        listo("sigue-cargando");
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
      if (quedoCargada(resultado)) c.cargoSinVerse = null;
    });
    const espera = Promise.race([trabajo, tope]);
    c.trabajo = trabajo;
    c.enVuelo = espera;
    return espera;
  };
  const cargar: Recargador["cargar"] = async (cuenta, necesario, r) => {
    const c = de(cuenta);
    if (!c.trabajo) return arrancar(c, necesario, r, true);
    if (!c.enVuelo) return "sigue-cargando";
    const resultado = await c.enVuelo;
    // La que corría no le pidió nada al grifo: no supo el saldo, o alcanzaba para menos de lo que hace falta acá. Ahora sí,
    // la que pidió la persona. Si fueron dos toques, el segundo encuentra la del primero y espera esa.
    const sinPedirNada = resultado === "no-se-sabe" || (resultado === "alcanza" && c.saldo !== null && c.saldo < necesario);
    return sinPedirNada ? cargar(cuenta, necesario, r) : resultado;
  };
  return {
    pedir(cuenta, necesario, r, saldoConocido) {
      const c = de(cuenta);
      if (c.trabajo) return null;
      const porMirar = c.ultimo === "no-se-sabe" || c.ultimo === "cargada-sin-ver";
      const pausa = c.ultimo === "no-se-pudo" ? PAUSA_TRAS_FALLO_MS : porMirar ? PAUSA_SIN_SABER_MS : 0;
      if (pausa > 0 && ahora() - c.terminoEn < pausa) return null;
      return arrancar(c, necesario, r, false, saldoConocido);
    },
    cargar,
    enVuelo: (cuenta) => cuentas.get(cuenta)?.enVuelo ?? null,
    final: (cuenta) => cuentas.get(cuenta)?.trabajo ?? null,
    ultimo: (cuenta) => cuentas.get(cuenta)?.ultimo ?? null,
    saldo: (cuenta) => cuentas.get(cuenta)?.saldo ?? null,
    olvidar(cuenta) {
      const c = cuentas.get(cuenta);
      if (!c) return;
      c.ultimo = null;
      c.terminoEn = 0;
      c.saldo = null;
    },
  };
}

/** Las cargas de saldo de prueba de esta página: una sola por cuenta, la pida quien la pida. */
export const recargasDePrueba = crearRecargador();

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
 * El diagnóstico de una cuenta de Google o de correo en Prueba a la que la recarga no le pudo poner saldo, o que todavía
 * no se sabe si lo tiene: el sello lo cubre Pollar, pero si Pollar no cubre la grabación, la paga la cuenta. Se avisa en
 * amarillo, antes del toque, con la acción de cargar saldo de prueba (`panelDe`). No frena. Si hay otro aviso amarillo (la
 * red lenta, el sello caro), este manda: es el que deja un sorteo sin guardar, y `panelDe` dice los dos en la misma caja.
 */
export function sinSaldoParaGrabar(d: Diagnostico, saldoXlm: number | null): Diagnostico {
  const casos = [...d.casos.filter((c) => c.caso !== "sin-saldo"), { caso: "sin-saldo" as const, nivel: "amarillo" as const }];
  const { nivel, caso } = nivelYCaso(casos);
  return { ...d, nivel, caso: nivel === "amarillo" ? "sin-saldo" : caso, casos, saldoXlm: saldoXlm ?? d.saldoXlm };
}
