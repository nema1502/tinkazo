import { describe, expect, it } from "vitest";
import { costoParaElEnvio } from "./costo-vigente";

/** Con qué costo se manda un premio de una campaña mientras se aceptan dos. Los números son un ejemplo. */
const D = 10_000_000n;
const NUEVO = 12_000_000n;
const ANTES = 5_000_000n;
const LOS_DOS = [NUEVO, ANTES];

describe("el costo de un premio de campaña mientras dura un cambio", () => {
  it("con lo que pedía la página de antes salen todos los premios, uno detrás del otro, con el costo de antes", () => {
    let saldo = 120n * D + 3n * ANTES;
    for (let cuantos = 3; cuantos > 0; cuantos--) {
      const costo = costoParaElEnvio(LOS_DOS, { saldo, llega: 40n * D, quedan: { total: 40n * D * BigInt(cuantos), cuantos } });
      expect(costo, String(cuantos)).toBe(ANTES);
      saldo -= 40n * D + (costo ?? 0n);
    }
    expect(saldo).toBe(0n);
  });

  it("con lo que pide la página de ahora, salen con el de ahora", () => {
    expect(costoParaElEnvio(LOS_DOS, { saldo: 120n * D + 3n * NUEVO, llega: 40n * D, quedan: { total: 120n * D, cuantos: 3 } })).toBe(NUEVO);
    expect(costoParaElEnvio(LOS_DOS, { saldo: 40n * D + NUEVO, llega: 40n * D })).toBe(NUEVO);
  });

  it("una campaña armada antes del precio fijo paga el costo que vio quien la organizó, aunque le sobre saldo", () => {
    const quedan = { total: 120n * D, cuantos: 3 };
    for (const saldo of [120n * D + 3n * ANTES, 5_000n * D]) expect(costoParaElEnvio(LOS_DOS, { saldo, llega: 40n * D, quedan: { ...quedan, deAntes: true } }), String(saldo)).toBe(ANTES);
    expect(costoParaElEnvio(LOS_DOS, { saldo: 5_000n * D, llega: 40n * D, quedan })).toBe(NUEVO);
    // Terminado el cambio hay uno solo.
    expect(costoParaElEnvio([NUEVO], { saldo: 5_000n * D, llega: 40n * D, quedan: { ...quedan, deAntes: true } })).toBe(NUEVO);
  });

  it("con uno que ya salió y todavía se cuenta como pendiente, los que siguen van con el menor y alcanza para todos", () => {
    // Tres premios cargados con el costo de antes. El primero ya se pagó, pero la sala todavía lo da en camino.
    const quedan = { total: 120n * D, cuantos: 3 };
    let saldo = 80n * D + 2n * ANTES;
    for (const vez of [1, 2]) {
      const costo = costoParaElEnvio(LOS_DOS, { saldo, llega: 40n * D, quedan });
      expect(costo, String(vez)).toBe(ANTES);
      saldo -= 40n * D + (costo ?? 0n);
    }
    expect(saldo).toBe(0n);
  });

  it("si no alcanza con ninguno, lo que falta se dice con el menor, y sin costos no hay ninguno", () => {
    expect(costoParaElEnvio(LOS_DOS, { saldo: 39n * D, llega: 40n * D })).toBe(ANTES);
    expect(costoParaElEnvio([ANTES, NUEVO], { saldo: 39n * D, llega: 40n * D })).toBe(ANTES);
    expect(costoParaElEnvio([NUEVO], { saldo: 0n, llega: 40n * D })).toBe(NUEVO);
    expect(costoParaElEnvio([], { saldo: 40n * D, llega: 40n * D })).toBeUndefined();
  });
});
