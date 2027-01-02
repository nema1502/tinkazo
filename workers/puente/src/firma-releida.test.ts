/** Si un día el que arma la transacción se equivoca, el que la relee no la deja salir. Acá se lo hace equivocar a propósito. */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import { FirmanteDeOrigen } from "./firma";
import { COBROS, LLAVE_DE_PRUEBA } from "./mundo-falso";

const OTRA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey();
const error = vi.hoisted(() => ({ cual: "" }));

vi.mock("./sobre", async (original) => {
  const s = await original<typeof import("./sobre")>();
  return {
    ...s,
    datosDelPase: (...[red, llegada, destino, monto]: Parameters<typeof s.datosDelPase>) => {
      const d = s.datosDelPase(red, llegada, error.cual === "destino" ? OTRA : destino, error.cual === "monto" ? monto + 1n : monto);
      // Las palabras 2 y 4 son quién recibe y quién llama: el reenviador, las dos.
      if (error.cual === "recibe") d.fill(0, 4 + 32 * 2, 4 + 32 * 3);
      if (error.cual === "llama") d.fill(0, 4 + 32 * 4, 4 + 32 * 5);
      return d;
    },
    datosDelPermiso: (...[red, monto]: Parameters<typeof s.datosDelPermiso>) => s.datosDelPermiso(error.cual === "permitido" ? { ...red, mensajero: red.dolar } : red, monto),
  };
});

describe("la segunda lectura, antes de dar por buena una firma", () => {
  const f = new FirmanteDeOrigen(LLAVE_DE_PRUEBA, "arc-de-prueba", COBROS, 400_000_000_000n);
  const c = { nonce: 1, propina: 1n, tope: 2n, gas: 3n };

  it.each([
    ["destino", "pase", "aviso"],
    ["monto", "pase", "monto"],
    ["recibe", "pase", "recibe"],
    ["llama", "pase", "llama"],
    ["permitido", "permiso", "permitido"],
  ] as const)("con otro %s en el %s no sale nada", (cual, que, palabra) => {
    error.cual = cual;
    expect(() => f.firmar({ que, monto: 5_000_000n }, c)).toThrow(`no-se-firma:releida-${palabra}`);
    error.cual = "";
    expect(f.firmar({ que, monto: 5_000_000n }, c).cruda).toMatch(/^0x02/);
  });
});
