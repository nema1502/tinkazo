import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import vectores from "../../docs/vectors-v3.json";
import { listHash } from "../protocol/canonical";
import { FLAG_DURABLE_KEY, eventId } from "../protocol/v3";
import { bytes32, huellaDeMentira } from "./ayuda-de-pruebas";
import { elegir, huellaDeLaTanda, lineaDePosicion, lineasQueEntran, posicionDeLinea } from "./lineas";

describe("de la posición del show a la línea de la lista", () => {
  it("numera de nuevo solo a quienes pueden salir", () => {
    const afuera = [0, 3, 4];
    const lineas = lineasQueEntran(8, afuera);
    expect(lineas).toEqual([1, 2, 5, 6, 7]);
    lineas.forEach((linea, p) => {
      expect(lineaDePosicion(p, afuera)).toBe(linea);
      expect(posicionDeLinea(linea, afuera)).toBe(p);
    });
    for (const f of afuera) expect(posicionDeLinea(f, afuera)).toBeNull();
  });

  it("en los casos del protocolo, la posición lleva a la misma línea", () => {
    for (const c of vectores.eligible_select) {
      const lineas = lineasQueEntran(c.count, c.out);
      expect(lineas).toHaveLength(c.eligible);
      expect(c.positions.map((p) => lineas[p])).toEqual(c.selected);
    }
  });
});

describe("las líneas elegidas", () => {
  /** Un paso de los eventos enteros del documento, con lo que hace falta para elegir. */
  interface Paso {
    readonly open?: { readonly organizer: string; readonly key: string; readonly flags: number };
    readonly seal?: { readonly batch: number; readonly prizes: number; readonly alternates: number };
    readonly randomness?: string;
    readonly expect: { readonly ok?: boolean; readonly count?: number; readonly commitment?: string; readonly out?: readonly number[]; readonly selected?: readonly number[] };
  }

  it("son las de cada tanda de los eventos enteros del protocolo", () => {
    let tandas = 0;
    for (const { name, steps } of vectores.events as unknown as { name: string; steps: readonly Paso[] }[]) {
      const abre = steps.find((s) => s.open && s.expect.ok)?.open;
      for (const { seal, randomness, expect: da } of steps) {
        if (!abre || !seal || randomness === undefined) continue;
        const evento = eventId(abre.organizer, abre.key, (abre.flags & FLAG_DURABLE_KEY) !== 0);
        const t = { evento, tanda: seal.batch, huella: da.commitment ?? "", cantidad: da.count ?? 0, afuera: da.out ?? [], lugares: seal.prizes + seal.alternates };
        expect(elegir(randomness, t), `${name}, tanda ${seal.batch}`).toEqual(da.selected);
        tandas++;
      }
    }
    expect(tandas).toBeGreaterThan(80);
  });

  it("la misma lista con la misma semilla da otras en otro evento y en otra tanda", () => {
    const t = { evento: bytes32(1), tanda: 1, huella: bytes32(7), cantidad: 2_000, afuera: [], lugares: 5 };
    const salen = [t, { ...t, evento: bytes32(2) }, { ...t, tanda: 2 }].map((x) => elegir(bytes32(9), x).join());
    expect(new Set(salen).size).toBe(3);
    expect(elegir(bytes32(9), t).join()).toBe(salen[0]);
  });
});

describe("la huella de cada tanda", () => {
  it("encadena como los casos del protocolo", () => {
    for (const c of vectores.commitment) {
      let anterior: { huella: string; cantidad: number; tanda: number } | null = null;
      c.batches.forEach((b, i) => {
        const desde = b.count - b.added;
        const h = huellaDeLaTanda(anterior, c.final_list.slice(desde, b.count), () => hexToBytes(b.add_hash));
        expect(h).toEqual({ sumados: b.add_hash, huella: b.commitment, cantidad: b.count });
        anterior = { huella: h.huella, cantidad: h.cantidad, tanda: i + 1 };
      });
    }
  });

  it("la primera es la de la lista entera, y desde la segunda usa la que lleva el secreto de esa tanda", () => {
    const lista = ["Ana", "Beto", "Nora"];
    const primera = huellaDeLaTanda(null, lista, () => {
      throw new Error("la primera no la pide");
    });
    expect(primera.sumados).toBe(bytesToHex(listHash(lista)));
    const pedidas: number[] = [];
    const segunda = huellaDeLaTanda({ ...primera, tanda: 1 }, ["Luz"], (l, tanda) => {
      pedidas.push(tanda);
      return huellaDeMentira(l, tanda);
    });
    expect(pedidas).toEqual([2]);
    expect(segunda.sumados).not.toBe(bytesToHex(listHash(["Luz"])));
    expect(segunda.cantidad).toBe(4);
  });
});
