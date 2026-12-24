import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { EJEMPLO_DE_ANTES, HUELLAS_DE_EJEMPLO, SAMPLE } from "./ejemplo";
import { elegirMuneco } from "./games/tres/gente/a-medida";
import { clave, type Clave } from "./personajes/clave";
import { canonicalList, listHash } from "./protocol/canonical";
import { bytesToHex } from "./protocol/quicknet";

const NUEVOS = ["Mariel Valdivia", "Yalile Valdivia"];
const huella = (nombres: readonly string[]): string => bytesToHex(listHash(canonicalList(nombres.join("\n"))));
const leer = (ruta: string): string => readFileSync(new URL(ruta, import.meta.url), "utf8");

describe("la lista de ejemplo", () => {
  it("son dieciocho sin repetir, con los dos nombres nuevos entre los primeros seis", () => {
    expect(new Set(SAMPLE).size).toBe(18);
    for (const n of NUEVOS) expect(SAMPLE.slice(0, 6), n).toContain(n);
    // Lo demás es la lista de antes, cada uno en su lugar.
    expect(SAMPLE.filter((n, i) => n !== EJEMPLO_DE_ANTES[i])).toEqual(NUEVOS);
    const apellidos = SAMPLE.filter((n) => !NUEVOS.includes(n)).map((n) => n.split(" ")[1]);
    expect(new Set([...apellidos, "Valdivia"]).size).toBe(17);
  });

  it("a los dos nombres nuevos les toca su muñeco a medida, cada uno el suyo, y a los otros dieciséis no", () => {
    expect(SAMPLE.filter((n) => elegirMuneco(clave(n) as Clave).hecho)).toEqual(NUEVOS);
    const [una, otra] = NUEVOS.map((n) => elegirMuneco(clave(n) as Clave));
    expect(una?.cuerpo).toBe("remera vestido");
    expect(otra?.cuerpo).toBe("remera perlitas");
  });

  it("el sitio usa esta misma lista", async () => {
    // `state.ts` lee la dirección de la página al cargarse.
    vi.stubGlobal("location", { search: "" });
    try {
      expect((await import("./state")).SAMPLE).toBe(SAMPLE);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("un ejemplo se reconoce por la huella de su lista", () => {
  it("vale el de ahora y también el de antes, que es el de los enlaces y los sellos que ya andan afuera", () => {
    expect(EJEMPLO_DE_ANTES).toEqual(JSON.parse(leer("../docs/vectors.json")).list);
    expect(HUELLAS_DE_EJEMPLO.has(huella(SAMPLE))).toBe(true);
    expect(HUELLAS_DE_EJEMPLO.has(huella(EJEMPLO_DE_ANTES))).toBe(true);
    expect(HUELLAS_DE_EJEMPLO.size).toBe(2);
    expect(HUELLAS_DE_EJEMPLO.has(huella(SAMPLE.slice(1)))).toBe(false);
  });

  it("Comprobar y la página del evento miran las dos, y ninguna arma la suya", () => {
    for (const [pagina, veces] of [["./evento.ts", 2], ["./verify.ts", 3]] as const) {
      const codigo = leer(pagina);
      expect(codigo.split("HUELLAS_DE_EJEMPLO").length - 1, pagina).toBe(veces + 1);
      expect(codigo, pagina).not.toContain("SAMPLE");
    }
  });

  it("los números públicos descuentan las dos, y no más", () => {
    const { listasDeEjemplo } = JSON.parse(leer("../docs/cuentas-internas.json")) as { listasDeEjemplo: { listHash: string }[] };
    expect(listasDeEjemplo.map((l) => l.listHash).sort()).toEqual([...HUELLAS_DE_EJEMPLO].sort());
  });
});

describe("las copias de la lista", () => {
  it("los guiones que la necesitan la leen del sitio", () => {
    for (const g of ["audit-game", "audit-pantalla", "check-verificacion"]) {
      const codigo = leer(`../scripts/${g}.mjs`);
      expect(codigo, g).toContain('from "../src/ejemplo.ts"');
      expect(codigo, g).not.toContain("María Quispe");
    }
  });

  it("los nombres nuevos no están escritos en ningún guion: una copia se separaría sola", () => {
    const guiones = readdirSync(new URL("../scripts/", import.meta.url), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".mjs"));
    expect(guiones.length).toBeGreaterThan(50);
    expect(guiones.filter((f) => NUEVOS.some((n) => leer(`../scripts/${f.replaceAll("\\", "/")}`).includes(n)))).toEqual([]);
  });
});
