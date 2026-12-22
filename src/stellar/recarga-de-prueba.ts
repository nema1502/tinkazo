import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { senalConPlazo } from "../senal-con-plazo";
import { ahoraEnLaRed } from "./hora-de-la-red";

/**
 * Cargar saldo de prueba a una cuenta que ya existe en la red de prueba.
 *
 * El grifo de la red de prueba (friendbot) solo crea cuentas: a una cuenta que ya existe le contesta 400 y no le pone
 * nada. Una cuenta de Pollar existe desde que se entra, con su reserva pagada por Pollar y 0 XLM, así que pedirle al grifo
 * por ella no la carga nunca. Antes de este archivo ese 400 se tomaba como "ya está" y la cuenta seguía en cero (#625).
 *
 * El camino que sí anda: el navegador crea una cuenta puente de un solo uso, el grifo la crea con su saldo de prueba y la
 * puente le manda a la cuenta de la persona `MONTO_DE_RECARGA_XLM`. La llave de la puente vive solo en memoria y se
 * pierde al terminar. Sin servidor nuestro ni llaves nuestras. Solo existe en la red de prueba: quien llama lo asegura.
 *
 * Todo lo que toca la red entra por `OpcionesDeRecarga`, así se prueba sin red.
 */

/** Lo que se le pasa a la cuenta: sobra para muchos sellos y sorteos aun con la red cara (un sello llegó a 69 XLM). */
export const MONTO_DE_RECARGA_XLM = "5000";

/** La comisión que ofrece el pago de la puente, en stroops: cien veces la base, para que entre aunque la red esté llena. */
const COMISION_DEL_PAGO = "10000";

/** Cuánto vale el pago de la puente, contado desde la hora de la red en que el grifo la creó. */
export const VIDA_DEL_PAGO_S = 300;

export interface OpcionesDeRecarga {
  friendbotUrl: string;
  horizonUrl: string;
  passphrase: string;
  fetchFn?: typeof fetch;
  dormir?: (ms: number) => Promise<void>;
  /** Cuántas veces se pregunta por la cuenta puente antes de rendirse (6). */
  intentos?: number;
  /** La hora en segundos, si Horizon no dice cuándo se creó la puente ni cuándo cerró el último ledger: la de la red si ya se midió, y si no la del aparato. */
  ahoraS?: () => number;
  /** El par de llaves de la puente (las pruebas); si no, uno nuevo al azar. */
  par?: Keypair;
}

const dormirDeVerdad = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Con tope y con el respaldo para los Safari viejos (`senal-con-plazo.ts`). */
const conTope = (ms: number): { signal: AbortSignal } => ({ signal: senalConPlazo(ms) });

/** Una hora ISO de Horizon, en segundos; `null` si no es una hora. */
function segundosDe(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : null;
}

/** Cuándo cerró el último ledger, en segundos: la hora de la red, sin pasar por el reloj del aparato. `null` si no contestó. */
async function horaDelUltimoLedger(horizonUrl: string, fetchFn: typeof fetch): Promise<number | null> {
  try {
    const r = await fetchFn(`${horizonUrl}/ledgers?order=desc&limit=1`, conTope(5_000));
    if (!r.ok) return null;
    const cuerpo = (await r.json()) as { _embedded?: { records?: { closed_at?: unknown }[] } };
    return segundosDe(cuerpo._embedded?.records?.[0]?.closed_at);
  } catch {
    return null;
  }
}

/** Carga `MONTO_DE_RECARGA_XLM` a `destino` desde una cuenta puente que crea el grifo. Lanza si algo no salió. */
export async function recargarCuentaExistente(destino: string, o: OpcionesDeRecarga): Promise<void> {
  const fetchFn = o.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const dormir = o.dormir ?? dormirDeVerdad;
  const intentos = o.intentos ?? 6;
  const par = o.par ?? Keypair.random();
  const puente = par.publicKey();

  // 1. El grifo crea la puente. Acá un 400 no vale: la puente es nueva, y si ya existía no se sabe con qué saldo.
  const grifo = await fetchFn(`${o.friendbotUrl}/?addr=${encodeURIComponent(puente)}`, conTope(20_000));
  if (!grifo.ok) throw new Error(`recarga: el grifo contestó ${grifo.status}`);

  // 2. La secuencia de la puente, que Horizon puede tardar un instante en mostrar.
  // De paso, la hora de la red en que se creó la puente (`last_modified_time`): con ella vence el pago, no con el reloj
  // del aparato, que puede estar corrido.
  let secuencia: string | null = null;
  let horaDeLaRed: number | null = null;
  for (let i = 0; i < intentos && secuencia === null; i++) {
    if (i > 0) await dormir(700);
    try {
      const r = await fetchFn(`${o.horizonUrl}/accounts/${encodeURIComponent(puente)}`, conTope(10_000));
      if (r.ok) {
        const cuerpo = (await r.json()) as { sequence?: unknown; last_modified_time?: unknown };
        if (typeof cuerpo.sequence === "string" && /^\d+$/.test(cuerpo.sequence)) {
          secuencia = cuerpo.sequence;
          horaDeLaRed = segundosDe(cuerpo.last_modified_time);
        }
      }
    } catch {
      /* se vuelve a preguntar */
    }
  }
  if (secuencia === null) throw new Error("recarga: la cuenta puente no aparece");

  // 3. El pago de la puente a la cuenta, firmado con la llave de la puente. Horizon contesta cuando ya entró. Con un 504,
  // o sin respuesta a tiempo, el pago no entró todavía pero sigue en camino: no se lo da por perdido, y quien llama
  // espera a ver el saldo (`esperarSaldo` en `saldo-de-prueba.ts`, la espera de `conFondos` en `anchor.ts`).
  // El vencimiento sale de la hora de la red: la de la puente o, si Horizon no la dijo, la del último ledger. Recién sin ninguna
  // de las dos, la que ya midió la revisión de la red o la del aparato, que atrasado haría nacer vencido el pago. Siempre vence: un
  // pago que pudiera entrar en cualquier momento llegaría después de que la página lo dio por perdido y mandó otro.
  const hora = horaDeLaRed ?? (await horaDelUltimoLedger(o.horizonUrl, fetchFn)) ?? Math.floor((o.ahoraS ?? ahoraEnLaRed)());
  const tx = new TransactionBuilder(new Account(puente, secuencia), { fee: COMISION_DEL_PAGO, networkPassphrase: o.passphrase })
    .addOperation(Operation.payment({ destination: destino, asset: Asset.native(), amount: MONTO_DE_RECARGA_XLM }))
    .setTimebounds(0, hora + VIDA_DEL_PAGO_S)
    .build();
  tx.sign(par);
  const envio = await fetchFn(`${o.horizonUrl}/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ tx: tx.toXDR() }).toString(),
    ...conTope(30_000),
  }).catch(() => null);
  if (envio === null) return;
  if (!envio.ok && envio.status !== 504) throw new Error(`recarga: el pago no entró (${envio.status})`);
}
