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
export async function asegurarSaldo(necesario: number, r: RecargaDePrueba, saldoConocido?: number | null): Promise<ResultadoDeRecarga> {
  const saldo = saldoConocido ?? (await r.saldo().catch(() => -1));
  if (!Number.isFinite(saldo) || saldo < 0) return "no-se-sabe";
  if (saldo >= necesario) return "alcanza";
  // Una cuenta que todavía no existe (o que no se sabe si existe) no se carga: se mira en la próxima revisión.
  if (r.existe && (await r.existe().catch(() => null)) !== true) return "no-se-sabe";
  try {
    await r.recargar();
  } catch {
    return "no-se-pudo";
  }
  return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "no-se-pudo";
}

/** Lo que puede tardar una recarga entera (grifo, cuenta puente, pago y saldo a la vista): pasado esto, no se pudo. */
export const TOPE_DE_LA_RECARGA_MS = 45_000;
/** Después de una recarga que no anduvo (o de no saber el saldo), cuánto se espera para volver a intentar. */
export const PAUSA_TRAS_FALLO_MS = 2 * 60_000;
/** Después de una que anduvo (o de ver que alcanzaba), cuánto no se vuelve a mirar. */
export const ENTRE_RECARGAS_MS = 10 * 60_000;

/** Las recargas de cada cuenta: una sola a la vez, con tope, y una pausa entre intentos. */
export interface Recargador {
  /**
   * Arranca la recarga de `cuenta` (`asegurarSaldo` con tope). `null` si ya hay una en vuelo o si todavía no toca otra.
   * La promesa nunca lanza: al pasar el tope, `no-se-pudo`.
   */
  pedir(cuenta: string, necesario: number, r: RecargaDePrueba, saldoConocido?: number | null): Promise<ResultadoDeRecarga> | null;
  /** La recarga en vuelo de esa cuenta, si hay. */
  enVuelo(cuenta: string): Promise<ResultadoDeRecarga> | null;
  /** Lo que dio la última recarga terminada de esa cuenta. */
  ultimo(cuenta: string): ResultadoDeRecarga | null;
}

export function crearRecargador(o: { ahora?: () => number; topeMs?: number } = {}): Recargador {
  const ahora = o.ahora ?? Date.now;
  const topeMs = o.topeMs ?? TOPE_DE_LA_RECARGA_MS;
  const cuentas = new Map<string, { enVuelo: Promise<ResultadoDeRecarga> | null; ultimo: ResultadoDeRecarga | null; terminoEn: number }>();
  return {
    pedir(cuenta, necesario, r, saldoConocido) {
      const c = cuentas.get(cuenta) ?? { enVuelo: null, ultimo: null, terminoEn: 0 };
      cuentas.set(cuenta, c);
      if (c.enVuelo) return null;
      if (c.ultimo !== null) {
        const pausa = c.ultimo === "recargada" || c.ultimo === "alcanza" ? ENTRE_RECARGAS_MS : PAUSA_TRAS_FALLO_MS;
        if (ahora() - c.terminoEn < pausa) return null;
      }
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<ResultadoDeRecarga>((listo) => {
        reloj = setTimeout(() => listo("no-se-pudo"), topeMs);
      });
      const este = Promise.race([asegurarSaldo(necesario, r, saldoConocido), tope]).then((resultado) => {
        clearTimeout(reloj);
        c.ultimo = resultado;
        c.terminoEn = ahora();
        c.enVuelo = null;
        return resultado;
      });
      c.enVuelo = este;
      return este;
    },
    enVuelo: (cuenta) => cuentas.get(cuenta)?.enVuelo ?? null,
    ultimo: (cuenta) => cuentas.get(cuenta)?.ultimo ?? null,
  };
}

/**
 * El diagnóstico de una cuenta de Google o de correo en Prueba a la que la recarga no le pudo poner saldo: el sello lo
 * cubre Pollar, pero si Pollar no cubre la grabación, la paga la cuenta. Se avisa en amarillo, antes del toque, con la
 * acción de cargar saldo de prueba (`panelDe`). No frena.
 */
export function sinSaldoParaGrabar(d: Diagnostico, saldoXlm: number): Diagnostico {
  const casos = [...d.casos.filter((c) => c.caso !== "sin-saldo"), { caso: "sin-saldo" as const, nivel: "amarillo" as const }];
  return { ...d, ...nivelYCaso(casos), casos, saldoXlm };
}
