import { Account, Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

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

export interface OpcionesDeRecarga {
  friendbotUrl: string;
  horizonUrl: string;
  passphrase: string;
  fetchFn?: typeof fetch;
  dormir?: (ms: number) => Promise<void>;
  /** Cuántas veces se pregunta por la cuenta puente antes de rendirse (6). */
  intentos?: number;
  /** El par de llaves de la puente (las pruebas); si no, uno nuevo al azar. */
  par?: Keypair;
}

const dormirDeVerdad = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const conTope = (ms: number): { signal?: AbortSignal } => (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? { signal: AbortSignal.timeout(ms) } : {});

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
  let secuencia: string | null = null;
  for (let i = 0; i < intentos && secuencia === null; i++) {
    if (i > 0) await dormir(700);
    try {
      const r = await fetchFn(`${o.horizonUrl}/accounts/${encodeURIComponent(puente)}`, conTope(10_000));
      if (r.ok) {
        const cuerpo = (await r.json()) as { sequence?: unknown };
        if (typeof cuerpo.sequence === "string" && /^\d+$/.test(cuerpo.sequence)) secuencia = cuerpo.sequence;
      }
    } catch {
      /* se vuelve a preguntar */
    }
  }
  if (secuencia === null) throw new Error("recarga: la cuenta puente no aparece");

  // 3. El pago de la puente a la cuenta, firmado con la llave de la puente. Horizon contesta cuando ya entró. Con un 504,
  // o sin respuesta a tiempo, el pago no entró todavía pero sigue en camino: no se lo da por perdido, y quien llama
  // espera a ver el saldo (`esperarSaldo` en `saldo-de-prueba.ts`, la espera de `conFondos` en `anchor.ts`).
  const tx = new TransactionBuilder(new Account(puente, secuencia), { fee: COMISION_DEL_PAGO, networkPassphrase: o.passphrase })
    .addOperation(Operation.payment({ destination: destino, asset: Asset.native(), amount: MONTO_DE_RECARGA_XLM }))
    .setTimeout(120)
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
