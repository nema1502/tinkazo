import { describe, expect, it } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import vectores from "../../docs/vectors-v3.json";
import { listHash } from "../protocol/canonical";
import { FLAG_DURABLE_KEY, eventId } from "../protocol/v3";
import { bytes32, eventoDePrueba, planear, sellar, sortear } from "./ayuda-de-pruebas";
import { ganadoresDeLaTanda, listaDeLaTanda } from "./en-pantalla";
import { leerCuadro, quienesPueden, resultadoDe, salioElNumero, type EventoV3 } from "./estado";
import { cuantasPersonas } from "./personas";

const PREMIOS = ["Bici", "Termo", "Taza", "Libro", "Gorra", "Polera"];
/** Una lista con nombres inventados: cada persona con entre una y tres participaciones. */
const listaRepartida = (personas: number, vuelta: number): string[] =>
  Array.from({ length: personas }, (_, p) => {
    const k = 1 + ((p * 7 + vuelta) % 3);
    return k === 1 ? [`Persona ${p}`] : Array.from({ length: k }, (_, j) => `Persona ${p} (${j + 1}/${k})`);
  }).flat();

/** Los nombres de quienes se llevan cada premio según el evento, que es lo que se graba y se declara. Null: quedó sin dueño. */
const duenos = (e: EventoV3, tanda: number): (string | null)[] => (resultadoDe(e, tanda)?.duenos ?? []).map((l) => (l === null ? null : (e.lista[l]?.nombre ?? "")));
/** Lo mismo, según lo que va a mostrar la pantalla. */
const enLaPantalla = (e: EventoV3, tanda: number, randomness: string): (string | null)[] => {
  const f = listaDeLaTanda(e, tanda);
  const r = ganadoresDeLaTanda(f, { randomness });
  const salen: (string | null)[] = f.v3.premios === 0 ? [] : Array.from({ length: f.v3.premios }, () => null);
  r.premios.forEach((premio, i) => (salen[premio] = f.names[r.ganadores[i] as number] ?? ""));
  return salen;
};

describe("quiénes ganan en una tanda, con los nombres que van a la pantalla", () => {
  /** Un paso de los eventos enteros del protocolo. */
  interface Paso {
    readonly open?: { readonly organizer: string; readonly key: string; readonly flags: number };
    readonly seal?: { readonly batch: number; readonly prizes: number; readonly alternates: number };
    readonly randomness?: string;
    readonly expect: { readonly ok?: boolean; readonly count?: number; readonly commitment?: string; readonly out?: readonly number[]; readonly eligible?: number; readonly positions?: readonly number[] };
  }

  it("son las posiciones de cada tanda de los eventos enteros del protocolo", () => {
    let tandas = 0;
    for (const { name, steps } of vectores.events as unknown as { name: string; steps: readonly Paso[] }[]) {
      const abre = steps.find((s) => s.open && s.expect.ok)?.open;
      for (const { seal, randomness, expect: da } of steps) {
        if (!abre || !seal || randomness === undefined || da.positions === undefined) continue;
        // Los casos del borde de los números enteros tienen miles de millones de líneas: ninguna pantalla lleva esos nombres.
        if ((da.eligible ?? 0) > 5_000) continue;
        const f = {
          // Solo quienes pueden salir, con un nombre distinto cada uno: la regla de participaciones no cambia a nadie.
          names: Array.from({ length: da.eligible ?? 0 }, (_, i) => `Persona ${i}`),
          listHash: da.commitment ?? "",
          v3: {
            evento: eventId(abre.organizer, abre.key, (abre.flags & FLAG_DURABLE_KEY) !== 0),
            tanda: seal.batch,
            cantidad: da.count ?? 0,
            afuera: da.out ?? [],
            premios: seal.prizes,
            suplentes: seal.alternates,
          },
        };
        const r = ganadoresDeLaTanda(f, { randomness });
        expect(r.ganadores, `${name}, tanda ${seal.batch}`).toEqual(da.positions.slice(0, seal.prizes));
        expect(r.premios).toEqual(r.ganadores.map((_, i) => i));
        tandas++;
      }
    }
    expect(tandas).toBeGreaterThan(80);
  });

  it("en noches al azar, con participaciones, retiros y gente que llega, dicen lo mismo que el evento", () => {
    let conSalto = 0;
    let sinDueno = 0;
    for (let vuelta = 0; vuelta < 60; vuelta++) {
      // Cada tanto son pocas personas y quien llega trae casi toda la lista: los suplentes salen suyos y falta un dueño.
      const pocas = vuelta % 3 === 2;
      const personas = pocas ? 4 : 3 + (vuelta % 9);
      const lista = listaRepartida(personas, vuelta);
      let e = leerCuadro(eventoDePrueba(PREMIOS, false, bytes32(5_000 + vuelta)), lista.join("\n")).evento;
      const deLaVez = vuelta % 2 ? [1, 2] : [1];
      e = sortear(e, { premios: deLaVez, ...(vuelta % 3 ? {} : { suplentes: 1 }) });
      // Se va alguien y llegan dos.
      const trae = pocas ? 10 : 2;
      const llegan = ["Recién llegada", ...Array.from({ length: trae }, (_, j) => `Recién llegado (${j + 1}/${trae})`)];
      const sigue = [...lista.filter((_, i) => i !== vuelta % lista.length), ...llegan];
      e = leerCuadro(e, sigue.join("\n")).evento;
      const quedan = cuantasPersonas(sigue) - 2;
      // Con pocas personas se piden solo dos suplentes: con los de siempre, casi ninguna noche deja un premio sin dueño.
      e = sellar(e, planear(e, { premios: quedan >= 3 ? [3, 4, 5] : [3], ...(pocas ? { suplentes: 2 } : {}) }));
      const semilla = bytes32(900 + vuelta * 31);
      e = salioElNumero(e, 2, semilla);
      expect(enLaPantalla(e, 1, e.tandas[0]?.semilla ?? "")).toEqual(duenos(e, 1));
      expect(enLaPantalla(e, 2, semilla)).toEqual(duenos(e, 2));
      // Nadie se lleva dos premios de la misma tanda, aunque salga con dos de sus participaciones.
      const conPremio = duenos(e, 2).filter((n): n is string => n !== null);
      expect(cuantasPersonas(conPremio)).toBe(conPremio.length);
      const primeras = (e.tandas[1]?.elegidas ?? []).slice(0, e.tandas[1]?.premios.length);
      if (primeras.join() !== (resultadoDe(e, 2)?.duenos ?? []).join()) conSalto++;
      if (duenos(e, 2).includes(null)) sinDueno++;
    }
    // Las noches de arriba pasan por los dos casos que la v2 no tiene.
    expect(conSalto).toBeGreaterThan(5);
    expect(sinDueno).toBeGreaterThan(0);
  });
});

describe("la lista cerrada de una tanda", () => {
  const noche = (): EventoV3 => {
    const e = leerCuadro(eventoDePrueba(PREMIOS, false, bytes32(77)), listaRepartida(12, 1).join("\n")).evento;
    return sellar(sortear(e, { premios: [6] }), planear(sortear(e, { premios: [6] }), { premios: [1, 2, 3] }));
  };

  it("lleva solo a quienes pueden salir, y la huella que se selló", () => {
    const e = noche();
    const f = listaDeLaTanda(e, 2);
    expect(f.names).toEqual(quienesPueden(e, 2).nombres);
    expect(f.names.length).toBeLessThan(e.lista.length);
    expect(f.listHash).toBe(e.tandas[1]?.huella);
    // La de los nombres de la pantalla es otra: comparar con ella diría que la lista no coincide.
    expect(f.listHash).not.toBe(bytesToHex(listHash([...f.names])));
    expect(f).toMatchObject({ numWinners: 3, round: Number(e.tandas[1]?.ronda), sealTx: "sello-2" });
    expect(f.v3).toMatchObject({ tanda: 2, sala: 100_001n, cantidad: e.lista.length, premios: 3 });
    expect(f.raffleId).toBeUndefined();
  });

  it("con otra huella, otra tanda u otro evento salen otros: la cuenta usa lo sellado y no la lista de la pantalla", () => {
    const f = listaDeLaTanda(noche(), 2);
    const v3 = f.v3;
    const salen = [f, { ...f, listHash: bytesToHex(listHash([...f.names])) }, { ...f, v3: { ...v3, tanda: 3 } }, { ...f, v3: { ...v3, evento: bytes32(1) } }].map((x) =>
      Array.from({ length: 5 }, (_, i) => ganadoresDeLaTanda(x, { randomness: bytes32(i + 1) }).ganadores.join()).join(" "),
    );
    expect(new Set(salen).size).toBe(4);
  });

  it("si los nombres no son quienes pueden salir, no inventa un resultado", () => {
    const f = listaDeLaTanda(noche(), 2);
    expect(() => ganadoresDeLaTanda({ ...f, names: f.names.slice(1) }, { randomness: bytes32(1) })).toThrow(RangeError);
    expect(() => ganadoresDeLaTanda({ names: ["Ana", "Beto"], listHash: f.listHash }, { randomness: bytes32(1) })).toThrow();
    expect(() => listaDeLaTanda(noche(), 3)).toThrow(RangeError);
  });
});
