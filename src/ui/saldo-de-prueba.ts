import { type Diagnostico, nivelDelCosto, nivelYCaso } from "../stellar/chequeo-red";

/**
 * Que la cuenta de Prueba tenga con qué sellar y grabar el sorteo, antes del toque (#625).
 *
 * En un evento de prueba del 19 de diciembre de 2026 el sexto premio se selló y nunca se grabó: quien pagaba no cubrió
 * la grabación y la cuenta, con 0 XLM, no tenía con qué. Cargarla en ese momento ya era tarde (desde el toque de Sellar
 * hasta el resultado en grande no aparece nada nuevo, docs/ux.md, principio 9), y además el grifo no carga una cuenta
 * que ya existe (`recarga-de-prueba.ts`).
 *
 * Esto mira el saldo con la revisión de la red de antes de sellar (`red.ts`) y, en la red de prueba con el grifo
 * prendido, la carga sola si no alcanza. Lo que decide vive acá, sin pantalla ni red: `red.ts` lo conecta.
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
  try {
    await r.recargar();
  } catch {
    return "no-se-pudo";
  }
  return (await r.esperarSaldo(necesario).catch(() => false)) ? "recargada" : "no-se-pudo";
}

/**
 * El diagnóstico de una cuenta que paga por sí misma, ya cargada: deja de faltarle saldo. Si lo que la frenaba era el
 * saldo, queda lo que diga el costo, como en la revisión de una cuenta con saldo (`chequearRed`).
 */
export function conSaldoRepuesto(d: Diagnostico, saldoXlm: number | null): Diagnostico {
  const faltaba = d.casos.some((c) => c.caso === "sin-saldo");
  const casos = d.casos.filter((c) => c.caso !== "sin-saldo");
  if (faltaba && d.costoXlm !== null && !casos.some((c) => c.caso === "costo-alto")) {
    const porCosto = nivelDelCosto(d.costoXlm, d.pagador, d.red);
    if (porCosto !== "verde") casos.push({ caso: "costo-alto", nivel: porCosto });
  }
  return { ...d, ...nivelYCaso(casos), casos, saldoXlm };
}
