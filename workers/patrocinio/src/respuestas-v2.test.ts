import { afterEach, describe, expect, it, vi } from "vitest";
import { OTRO_CONTRATO, type RedDeLaPrueba, contar } from "./respuestas-v2-prueba";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const modulo = await import("./index");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/**
 * Los archivos de `respuestas-v2/` se escribieron con el servicio de antes de los eventos del contrato v3. Si un cambio a la v2 los
 * cambia a propósito, se escriben de nuevo con `pnpm exec vitest run workers/patrocinio/src/respuestas-v2.test.ts -u` y se mira la
 * diferencia.
 */
describe.each<RedDeLaPrueba>(["testnet", "mainnet"])("lo que contesta el servicio en %s", (red) => {
  it.each([
    ["sin la variable", {}],
    ["con la variable en 0", { CONTRATO_V3: "0", CONTRATO_V3_PRUEBA: OTRO_CONTRATO }],
    ["con cualquier otra cosa que no sea 1", { CONTRATO_V3: "si", CONTRATO_V3_PRUEBA: OTRO_CONTRATO }],
  ])("%s, es byte por byte lo de antes de los eventos del contrato v3, también si le preguntan por ellos", async (_, env) => {
    const { deHoy, alPreguntar } = await contar(modulo, red, env);
    await expect(`${deHoy}\n`).toMatchFileSnapshot(`./respuestas-v2/${red}.txt`);
    await expect(`${alPreguntar}\n`).toMatchFileSnapshot(`./respuestas-v2/${red}-al-preguntar.txt`);
  });

  it("con los eventos prendidos, lo de la v2 es byte por byte lo mismo", async () => {
    const { deHoy } = await contar(modulo, red, { CONTRATO_V3: "1", CONTRATO_V3_PRUEBA: OTRO_CONTRATO });
    await expect(`${deHoy}\n`).toMatchFileSnapshot(`./respuestas-v2/${red}.txt`);
  });
});
