import { describe, expect, it } from "vitest";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { REDES_DE_DEPOSITO } from "../../../../src/cuenta-para-pagar/redes";
import { correr as correrElGuion } from "../../../../scripts/ensayo-deposito.mjs";
import { CUESTA_UNA_RED, REDES_DEL_ENSAYO, ensayar } from "./ensayo-prueba";
import { cuentaDeLaLlave } from "./firma-cobro";
import { cuentaDelFondo } from "./fondo";
import { MundoPolygon } from "./mundo-polygon";
import { COBROS } from "./redes-cobro";

/** El guion del ensayo, contra las redes de prueba de mentira: lo que se corre a mano antes de prender tiene que andar solo. */

const [COBRA, PAGA] = ["0c".repeat(32), "0d".repeat(32)];
const [cobra, paga] = [cuentaDeLaLlave(COBRA) as string, cuentaDeLaLlave(PAGA) as string];
const fondo = cuentaDelFondo(cobra);

function mundos(conPlata = true, conFondo = true) {
  let ms = Date.UTC(2027, 0, 5, 15);
  const redes = REDES_DEL_ENSAYO.map((r) => new MundoPolygon(() => ms, ms, COBROS[r]));
  for (const r of redes) {
    r.otrosTurnos.set(paga, 3);
    if (conFondo) r.entrar(fondo, 2_000_000);
    if (conPlata) r.entrar(paga, CUESTA_UNA_RED);
  }
  const hablo: string[] = [];
  const lineas: string[] = [];
  const correr = (llaves: [string, string] = [COBRA, PAGA]) =>
    ensayar({
      llaveCobro: llaves[0],
      llavePaga: llaves[1],
      ahora: () => ms,
      esperar: async (x) => void (ms += x),
      decir: (x) => void lineas.push(x),
      pedir: async (u, i) => {
        hablo.push(u);
        const red = redes.find((r) => r.red.rpc.includes(u));
        if (!red) throw new Error(`a dónde va: ${new URL(u).host}`);
        return red.fetch(u, i);
      },
    });
  /** El guion, como se escribe en la consola. */
  const guion = (args: string[], entorno: Record<string, string> = { ENSAYO_LLAVE_COBRO: COBRA, ENSAYO_LLAVE_PAGA: PAGA }) =>
    correrElGuion({ cuentaDeLaLlave, cuentaDelFondo, REDES_DEL_ENSAYO, ensayar }, {
      args,
      entorno,
      decir: (x: string) => void lineas.push(x),
      ahora: () => ms,
      esperar: async (x: number) => void (ms += x),
      pedir: async (u: string, i?: RequestInit) => (redes.find((r) => r.red.rpc.includes(u)) as MundoPolygon).fetch(u, i),
    });
  return { redes, hablo, lineas, correr, guion };
}

describe("el ensayo en las redes de prueba", () => {
  it("corre entero en las dos: justo, de menos, la mitad, de más y dos veces", async () => {
    const m = mundos();
    expect(await m.correr(), m.lineas.join("\n")).toEqual([]);
    expect(m.redes.map((r) => [Number(r.saldo(CAJA)), Number(r.saldo(fondo)), Number(r.saldo(paga))])).toEqual([[5_000_000, 1_800_000, 0], [5_000_000, 1_800_000, 0]]);
  }, 30_000);

  it("nunca le habla a una red con dinero de verdad", async () => {
    const m = mundos();
    await m.correr();
    const deVerdad = REDES_DE_DEPOSITO.flatMap((r) => COBROS[r].rpc);
    expect(m.hablo.length).toBeGreaterThan(50);
    expect(m.hablo.filter((u) => deVerdad.includes(u))).toEqual([]);
  }, 30_000);

  it("el guion: sin llaves dice qué falta, con --cuentas no toca nada, y con --red corre esa sola", async () => {
    const m = mundos();
    expect([await m.guion([], {}), await m.guion(["--red", "ethereum"]), await m.guion(["--cuentas"])]).toEqual([2, 2, 0]);
    expect([m.lineas.slice(-3), m.redes.map((r) => r.preguntas.length)]).toEqual([[`Cobra: ${cobra}`, `Fondo: ${fondo}`, `Paga:  ${paga}`], [0, 0]]);
    expect([await m.guion(["--red", "polygon"]), m.lineas.at(-1), ...m.redes.map((r) => Number(r.saldo(CAJA)))]).toEqual([0, "Todo bien.", 0, 5_000_000]);
  }, 30_000);

  it("sin dólares de prueba, o sin dos llaves, dice qué falta", async () => {
    const m = mundos(false);
    expect((await m.correr()).join()).toContain("USDC de prueba en Base de prueba");
    expect((await mundos(true, false).correr()).join()).toContain("el fondo (0x");
    expect(await m.correr([COBRA, COBRA])).toEqual(["hacen falta dos llaves distintas y bien escritas"]);
  });
});
