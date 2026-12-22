import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import vectores from "../../docs/vectors-v3.json";
import { listHash } from "../protocol/canonical";
import { huellaDeMentira } from "./ayuda-de-pruebas";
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

  it("elige lo mismo que los casos del protocolo, y la posición lleva a la misma línea", () => {
    for (const c of vectores.eligible_select) {
      const afuera = [...c.out].sort((a, b) => a - b);
      expect(elegir(c.randomness, { huella: c.commitment, cantidad: c.count, afuera, lugares: c.places })).toEqual(c.selected);
      const lineas = lineasQueEntran(c.count, afuera);
      expect(lineas).toHaveLength(c.eligible);
      expect(c.positions.map((p) => lineas[p])).toEqual(c.selected);
    }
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
