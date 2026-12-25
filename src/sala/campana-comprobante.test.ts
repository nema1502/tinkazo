import { deflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withMode } from "../modos/bandera";
import { listHash } from "../protocol/canonical";
import { type Proof, proofUrl } from "../protocol/proof";
import deployments from "../stellar/deployments.json";
import { caminoDelComprobante } from "../ui/campana-resultado";
import { listaDeLaCampana } from "../../workers/sala/src/campana";
import { comprobanteDePrueba, datosDelComprobante } from "./comprobante-de-prueba";
import { altaDe, campanaAbierta, montarMundo, personaDePrueba, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

const lectura = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => lectura.valor }));

/**
 * El enlace de Cómo se eligió que guarda la sala: solo a la página de comprobar, con la forma exacta que arma el sitio, y del sorteo que
 * la sala leyó del contrato.
 */
const AHORA = Date.UTC(2026, 10, 22, 15, 0, 0);
const SORTEO = "5150";

describe("el comprobante que guarda la sala", () => {
  let mundo: MundoDeSala;
  let sala: SalaDeCampana;
  const ruta = (r: string): string => `/v1/sala/${sala.id}/campana${r}`;
  const auth = (): Record<string, string> => ({ Authorization: `Bearer ${sala.token}` });
  const mandar = async (comprobante: unknown): Promise<[number, unknown]> => {
    const r = await mundo.pedir(ruta("/resultado"), { metodo: "PUT", cuerpo: { sorteo: SORTEO, comprobante }, cabeceras: auth() });
    return [r.status, r.status === 204 ? null : await r.json()];
  };
  const guardado = async (): Promise<unknown> => ((await (await mundo.pedir(ruta("/resultado"), {})).json()) as { comprobante?: unknown }).comprobante;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AHORA);
    mundo = await montarMundo();
    sala = await campanaAbierta(mundo, AHORA);
    const personas = [1, 2, 3].map((n) => personaDePrueba(mundo, n));
    for (const p of personas) expect((await altaDe(mundo, sala.id, p)).status).toBe(201);
    const orden = listaDeLaCampana(personas.map((p) => p.cuenta));
    const sello = { listHash: Buffer.from(listHash(orden)).toString("hex"), count: 3, numWinners: 2, sorteado: false, organizador: null, ronda: 40_000_000 };
    lectura.valor = { sello, ganadores: null };
    for (const cuerpo of [{ fase: "cerrada" }, { fase: "sellada", sorteo: SORTEO }]) {
      expect((await mundo.pedir(ruta("/fase"), { metodo: "PUT", cuerpo, cabeceras: auth() })).status).toBe(204);
    }
    lectura.valor = { sello: { ...sello, sorteado: true }, ganadores: [2, 0] };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("guarda el que arma el sitio, comprimido o no, y con el modo en que se hizo el sorteo", async () => {
    const proof = datosDelComprobante(SORTEO, { names: Array.from({ length: 40 }, (_, i) => `Persona ${i}`) }) as unknown as Proof;
    const largo = await proofUrl(proof, "https://tinkazo.app");
    expect(new URL(largo).hash).toMatch(/^#z/);
    vi.stubGlobal("CompressionStream", undefined);
    const crudo = await proofUrl(proof, "https://tinkazo.app");
    vi.unstubAllGlobals();
    expect(new URL(crudo).hash).toMatch(/^#r/);
    for (const enlace of [largo, crudo, withMode(largo, "turnos")]) {
      const camino = caminoDelComprobante(enlace);
      expect(await mandar(camino)).toEqual([204, null]);
      expect(await guardado()).toBe(camino);
    }
  });

  it("uno que no es la página de comprobar, o que no trae un comprobante que se pueda leer, da 400 y no se guarda", async () => {
    const bueno = comprobanteDePrueba(SORTEO), fragmento = bueno.slice(bueno.indexOf("#"));
    const enorme = deflateRawSync(Buffer.from(JSON.stringify(datosDelComprobante(SORTEO, { names: ["a".repeat(2_000_000)] })))).toString("base64url");
    expect(enorme.length).toBeLessThan(20_000);
    const malos = [
      `/verificar.html/../lista.html${fragmento}`,
      `/verificar.htmlx${fragmento}`,
      `/verificar.html/${fragmento}`,
      `//otro.example.org/verificar.html${fragmento}`,
      `https://tinkazo.app${bueno}`,
      "/verificar.html",
      "/verificar.html?demo=1",
      `/verificar.html?noche=0${fragmento}`,
      `/verificar.html?modo=turnos&noche=0${fragmento}`,
      "/verificar.html#",
      "/verificar.html#zAbC_-9",
      "/verificar.html#rbm8",
      `/verificar.html#x${fragmento.slice(2)}`,
      `${bueno}#otro`,
      `/verificar.html#z${enorme}`,
      "/c/Ab3dE6gH#AAAAAAAAAAAAAAAAAAAAAA",
      7,
    ];
    for (const malo of malos) expect(await mandar(malo), String(malo).slice(0, 60)).toEqual([400, { error: "forma" }]);
    expect(await guardado()).toBeUndefined();
  });

  it("el de otro sorteo, otra red u otro contrato no se guarda, ni reemplaza al que ya estaba", async () => {
    const otros = [
      comprobanteDePrueba("5151"),
      comprobanteDePrueba(SORTEO, { net: "mainnet" }),
      comprobanteDePrueba(SORTEO, { contract: deployments.testnet.anteriores[0]?.contractId }),
      comprobanteDePrueba(SORTEO, { net: undefined, contract: undefined, id: undefined }),
      comprobanteDePrueba(SORTEO, { id: Number(SORTEO) }),
    ];
    for (const otro of otros) expect(await mandar(otro)).toEqual([409, { error: "distinto" }]);
    expect(await guardado()).toBeUndefined();
    const bueno = comprobanteDePrueba(SORTEO);
    expect(await mandar(bueno)).toEqual([204, null]);
    for (const otro of otros) expect(await mandar(otro)).toEqual([409, { error: "distinto" }]);
    expect(await guardado()).toBe(bueno);
  });
});
