/**
 * Los números de drand quicknet, de verdad. Una ronda que todavía no nació se espera. Cada firma se comprueba acá con la referencia
 * antes de mandarla, y lo que se manda es el punto entero, de 96 bytes, como lo pide el contrato.
 */
import { hastaQue } from "./util.mjs";

export function crearDrand(S, { pedir = (...a) => fetch(...a), ahora = Date.now } = {}) {
  const pedidas = new Map();
  /** Cuánto tardó cada ronda en estar publicada desde que nació, en milisegundos: solo de las que se esperaron. */
  const demoras = [];

  async function traer(ronda, tope) {
    const nace = Number(S.roundTimeOf(BigInt(ronda))) * 1000;
    const habiaNacido = ahora() > nace + 2_000;
    let vuelta = 0;
    const firma = await hastaQue(
      `que drand publicara la ronda ${ronda}`,
      async () => {
        if (ahora() < nace) return null;
        const desde = S.QUICKNET.relays[vuelta++ % S.QUICKNET.relays.length];
        const r = await pedir(new URL(`/${S.QUICKNET.chainHash}/public/${ronda}`, desde), { signal: AbortSignal.timeout(10_000) });
        if (!r.ok) throw new Error(`drand contestó HTTP ${r.status}`);
        const { round, signature } = await r.json();
        if (round !== ronda) throw new Error(`drand contestó la ronda ${round}`);
        return S.uncompressG1(Uint8Array.from(Buffer.from(signature, "hex")));
      },
      { tope: Math.max(0, nace - ahora()) + tope, pausa: 400 },
    );
    if (S.checkSignature(ronda, firma).status !== "valid") throw new Error(`la firma de la ronda ${ronda} que dio drand no vale`);
    if (!habiaNacido) demoras.push(ahora() - nace);
    return firma;
  }

  return {
    demoras,
    /** La firma de una ronda, de 96 bytes. La misma ronda se pide una sola vez. */
    firma(ronda, { tope = 60_000 } = {}) {
      const n = Number(ronda);
      if (!pedidas.has(n)) {
        const p = traer(n, tope);
        pedidas.set(n, p);
        p.catch(() => pedidas.delete(n));
      }
      return pedidas.get(n);
    },
  };
}
