import { afterEach, describe, expect, it, vi } from "vitest";
import { nocheAlAzar } from "./noche-al-azar";

/**
 * Noches al azar con todos los cortes mezclados (`noche-al-azar.ts`): ni una tanda doble, ni una perdida, ni una espera por algo que ya
 * estaba decidido. Con las pruebas de siempre corre un grupo chico. Para correr miles, con otras semillas:
 *
 *   TINKAZO_NOCHES=2000 TINKAZO_DESDE=10000 pnpm exec vitest run src/evento-v3/mandar-al-azar.test.ts
 */

vi.mock("../protocol/v3/firma", async (original) => {
  const { esLaFirma } = await import("./numeros-de-mentira");
  return { ...(await original<object>()), checkSignature: esLaFirma };
});
afterEach(() => vi.unstubAllGlobals());

const NOCHES = Number(process.env.TINKAZO_NOCHES ?? 60);
const DESDE = Number(process.env.TINKAZO_DESDE ?? 500);

describe("noches al azar", () => {
  it(`${NOCHES} noches desde la ${DESDE}`, { timeout: Math.max(60_000, (NOCHES - 40) * 2_000) }, async () => {
    const veces = new Map<string, number>();
    const total = { tandas: 0, toques: 0, firmas: 0, peorEspera: 0, largas: 0 };
    const fallas: string[] = [];
    for (let i = DESDE; i < DESDE + NOCHES; i++) {
      try {
        const n = await nocheAlAzar(`noche-${i}`, (red) => vi.stubGlobal("fetch", red.fetch));
        total.tandas += n.tandas;
        total.toques += n.toques;
        total.firmas += n.firmas;
        total.peorEspera = Math.max(total.peorEspera, n.peorEspera);
        if (n.tandas === 20) total.largas++;
        for (const [que, cuantas] of n.veces) veces.set(que, (veces.get(que) ?? 0) + cuantas);
      } catch (e) {
        fallas.push(e instanceof Error ? e.message : String(e));
      }
    }
    if (process.env.TINKAZO_NOCHES) console.log(JSON.stringify({ ...total, veces: Object.fromEntries([...veces].sort()), fallas: fallas.slice(0, 20), cuantasFallas: fallas.length }, null, 1));
    expect(fallas).toEqual([]);
    // Que de verdad se hayan mezclado los cortes: si no, la prueba no prueba nada.
    for (const que of ["entro", "no-entro", "otro-aparato", "no se sabe", "se cerró la página", "dos aparatos a la vez", "la cuenta mandó otra cosa", "grabó otra cuenta", "grabando"]) expect(veces.get(que), que).toBeGreaterThan(0);
    expect(total.tandas).toBeGreaterThan(NOCHES);
  });

  it("la misma semilla da la misma noche", async () => {
    const jugar = () => nocheAlAzar("igual", (red) => vi.stubGlobal("fetch", red.fetch));
    expect(await jugar()).toEqual(await jugar());
  });
});
