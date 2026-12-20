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

export type ResultadoDeRecarga = "alcanza" | "recargada" | "no-se-pudo" | "no-se-sabe";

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
  return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "no-se-pudo";
}

/**
 * Lo que puede tardar una recarga entera (grifo, cuenta puente, pago y saldo a la vista): pasado esto, la espera
 * contesta que no se pudo, pero la carga sigue de fondo y el registro lo corrige cuando termina. Con una cuenta que ya
 * existe la carga va por la cuenta puente (el grifo dos veces, Horizon y el pago): 15 s no alcanzaban.
 */
export const TOPE_DE_LA_RECARGA_MS = 45_000;
/** Después de una recarga que no anduvo, cuánto se espera para volver a pedirle al grifo sin que nadie lo pida. */
export const PAUSA_TRAS_FALLO_MS = 2 * 60_000;
/**
 * Después de no saber (la cuenta de Google todavía no está en la red, la crea Pollar en 5 a 62 s, o la red no contestó):
 * se vuelve a mirar enseguida, no a los dos minutos.
 */
export const PAUSA_SIN_SABER_MS = 10_000;

/**
 * Las recargas de cada cuenta: una sola a la vez, con tope, y una pausa después de un fallo o de no saber. Después de
 * una que anduvo, o de ver que alcanzaba, no hay pausa: la próxima mirada vuelve a leer el saldo (es una sola pregunta)
 * y solo le pide al grifo si ya no alcanza. Es el registro de todas las cargas de saldo de prueba de la página: la
 * revisión de la red (`red.ts`), su acción Cargar saldo de prueba y la caja de fondos (`wallet-ui.ts`).
 */
export interface Recargador {
  /**
   * Arranca la recarga de `cuenta` (`asegurarSaldo` con tope). `null` si ya hay una en vuelo o si todavía no toca otra.
   * La promesa nunca lanza: al pasar el tope, `no-se-pudo`.
   */
  pedir(cuenta: string, necesario: number, r: RecargaDePrueba, saldoConocido?: number | null): Promise<ResultadoDeRecarga> | null;
  /**
   * La carga que pide la persona con un toque: no espera la pausa. Si ya hay una en curso para esa cuenta, se engancha a
   * esa y no arranca otra (un segundo toque no carga dos veces). Si la que corre no era forzada y no cargó, la misma
   * cadena sigue con la forzada antes de resolverse.
   */
  cargar(cuenta: string, necesario: number, r: RecargaDePrueba, saldoConocido?: number | null): Promise<ResultadoDeRecarga>;
  /**
   * La recarga del rescate dentro del sellado: no lee el saldo para decidir y siempre llama al grifo. Se engancha a la
   * cadena de la cuenta como `cargar`; si la que corre termina sin cargar, la misma cadena sigue con esta recarga.
   */
  recargar(cuenta: string, necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga>;
  /** La recarga en vuelo de esa cuenta, si hay. */
  enVuelo(cuenta: string): Promise<ResultadoDeRecarga> | null;
  /** Si la carga de esa cuenta sigue en camino, aunque el tope ya haya cortado la espera. */
  sigueCargando(cuenta: string): boolean;
  /** Lo que dio la última recarga terminada de esa cuenta. */
  ultimo(cuenta: string): ResultadoDeRecarga | null;
  /** El último saldo que se supo de esa cuenta, o `null` si no se sabe. */
  saldo(cuenta: string): number | null;
  /** Olvida lo que se supo de la cuenta (y su pausa): después de un sello, el saldo se vuelve a mirar. No corta la que está en vuelo. */
  olvidar(cuenta: string): void;
}

type ModoDeCarga = "normal" | "forzar" | "recargar";

/** Lo que pidió la cadena mientras corría y todavía no se hizo. */
interface PedidoPendiente {
  modo: "forzar" | "recargar";
  necesario: number;
  r: RecargaDePrueba;
  saldoConocido?: number | null;
}

interface EstadoDeLaCuenta {
  /** La promesa pública de la cadena en curso, con tope. Todos los que llegan se enganchan a esta. */
  enVuelo: Promise<ResultadoDeRecarga> | null;
  /** La cadena de verdad: sigue hasta que termina la carga, aunque el tope corte la espera. */
  trabajo: Promise<ResultadoDeRecarga> | null;
  /** El modo de la parte que está corriendo. */
  modo: ModoDeCarga;
  /** Lo que pidió la cadena mientras corría y se hace al terminar la parte actual, si no cargó. */
  pendiente: PedidoPendiente | null;
  ultimo: ResultadoDeRecarga | null;
  terminoEn: number;
  saldo: number | null;
}

/** Pide el grifo sin leer el saldo para decidir: lo usa el rescate dentro del sellado. */
async function recargarSinComparar(necesario: number, r: RecargaDePrueba): Promise<ResultadoDeRecarga> {
  try {
    await r.recargar();
  } catch {
    return "no-se-pudo";
  }
  return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "no-se-pudo";
}

export function crearRecargador(o: { ahora?: () => number; topeMs?: number } = {}): Recargador {
  const ahora = o.ahora ?? (() => Date.now());
  const topeMs = o.topeMs ?? TOPE_DE_LA_RECARGA_MS;
  const cuentas = new Map<string, EstadoDeLaCuenta>();
  const de = (cuenta: string): EstadoDeLaCuenta => {
    const c = cuentas.get(cuenta) ?? { enVuelo: null, trabajo: null, modo: "normal", pendiente: null, ultimo: null, terminoEn: 0, saldo: null };
    cuentas.set(cuenta, c);
    return c;
  };
  /** Ejecuta una parte de la cadena con el saldo que lea anotado en el registro. */
  const ejecutar = (
    c: EstadoDeLaCuenta,
    modo: ModoDeCarga,
    necesario: number,
    r: RecargaDePrueba,
    saldoConocido?: number | null,
  ): Promise<ResultadoDeRecarga> => {
    if (saldoConocido !== undefined && saldoConocido !== null) c.saldo = saldoConocido;
    const leyendo: RecargaDePrueba = {
      ...r,
      saldo: async () => {
        const s = await r.saldo();
        c.saldo = Number.isFinite(s) && s >= 0 ? s : null;
        return s;
      },
    };
    if (modo === "recargar") return recargarSinComparar(necesario, leyendo);
    return asegurarSaldo(necesario, leyendo, saldoConocido, modo === "forzar");
  };
  /** Espera `trabajo` con el tope del registro y deja anotado lo que dio. */
  const enganchar = (
    c: EstadoDeLaCuenta,
    trabajo: Promise<ResultadoDeRecarga>,
    necesario: number,
  ): Promise<ResultadoDeRecarga> => {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tope = new Promise<ResultadoDeRecarga>((listo) => {
      reloj = setTimeout(() => listo("no-se-pudo"), topeMs);
    });
    const este = Promise.race([trabajo, tope]).then((resultado) => {
      clearTimeout(reloj);
      c.ultimo = resultado;
      c.terminoEn = ahora();
      if (c.enVuelo === este) c.enVuelo = null;
      if (resultado === "recargada") c.saldo = Math.max(c.saldo ?? 0, necesario);
      return resultado;
    });
    c.enVuelo = este;
    return este;
  };
  const arrancar = (
    c: EstadoDeLaCuenta,
    necesario: number,
    r: RecargaDePrueba,
    saldoConocido: number | null | undefined,
    modo: ModoDeCarga,
  ): Promise<ResultadoDeRecarga> => {
    c.modo = modo;
    c.pendiente = null;
    let ultimoNecesario = necesario;
    const cadena = (async () => {
      let resultado = await ejecutar(c, modo, necesario, r, saldoConocido);
      // Si mientras corría llegó un pedido que quiere forzar o recargar sin comparar, la misma cadena sigue con eso
      // antes de resolverse: todos los que esperan reciben el mismo resultado final y nunca hay dos cargas a la vez.
      while (c.pendiente) {
        const siguiente = c.pendiente;
        const yaEstaba = siguiente.modo === "recargar" ? resultado === "recargada" : quedoCargada(resultado);
        if (yaEstaba) {
          c.pendiente = null;
          break;
        }
        c.pendiente = null;
        c.modo = siguiente.modo;
        ultimoNecesario = siguiente.necesario;
        resultado = await ejecutar(c, siguiente.modo, siguiente.necesario, siguiente.r, siguiente.saldoConocido);
      }
      return resultado;
    })();
    // El tope corta la espera, no la carga: mientras siga de fondo no se arranca otra para la misma cuenta.
    c.trabajo = cadena;
    void cadena.then(
      (resultado) => {
        if (c.trabajo === cadena) {
          c.trabajo = null;
          c.pendiente = null;
        }
        // Si la espera ya había contestado que no se pudo por el tope y la carga termina bien, se corrige el registro.
        if (resultado === "recargada" || resultado === "alcanza") {
          c.ultimo = resultado;
          c.terminoEn = ahora();
          if (resultado === "recargada") c.saldo = Math.max(c.saldo ?? 0, ultimoNecesario);
        }
      },
      () => {
        if (c.trabajo === cadena) {
          c.trabajo = null;
          c.pendiente = null;
        }
      },
    );
    return enganchar(c, cadena, necesario);
  };
  return {
    pedir(cuenta, necesario, r, saldoConocido) {
      const c = de(cuenta);
      if (c.enVuelo || c.trabajo) return null;
      const pausa = c.ultimo === "no-se-pudo" ? PAUSA_TRAS_FALLO_MS : c.ultimo === "no-se-sabe" ? PAUSA_SIN_SABER_MS : 0;
      if (pausa > 0 && ahora() - c.terminoEn < pausa) return null;
      return arrancar(c, necesario, r, saldoConocido, "normal");
    },
    cargar(cuenta, necesario, r, saldoConocido) {
      const c = de(cuenta);
      if (c.trabajo) {
        if (c.modo === "normal" && c.pendiente?.modo !== "recargar") c.pendiente = { modo: "forzar", necesario, r, saldoConocido };
        return c.enVuelo ?? enganchar(c, c.trabajo, necesario);
      }
      return arrancar(c, necesario, r, saldoConocido, "forzar");
    },
    recargar(cuenta, necesario, r) {
      const c = de(cuenta);
      if (c.trabajo) {
        if (c.modo !== "recargar" && c.pendiente?.modo !== "recargar") c.pendiente = { modo: "recargar", necesario, r };
        return c.enVuelo ?? enganchar(c, c.trabajo, necesario);
      }
      return arrancar(c, necesario, r, undefined, "recargar");
    },
    sigueCargando: (cuenta) => {
      const c = cuentas.get(cuenta);
      return !!c && (!!c.enVuelo || !!c.trabajo);
    },
    enVuelo: (cuenta) => cuentas.get(cuenta)?.enVuelo ?? null,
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
