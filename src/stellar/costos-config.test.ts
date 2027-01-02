import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { comisionDelBuild } from "./comision-config";
import { costoDeAntes, costoDelPremio, costosDelBuild, costosDelPortero, hayCostoDelPremio, montoConMoneda, problemasDeLosDosCostos } from "./costos-config";

/** Los dos costos del sitio y lo que exige el build. Los números son un ejemplo. */
const HOY = { VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: cuentaDePrueba(1) };
const NUEVO = { VITE_RETIRO_COSTO: "0.30", VITE_RETIRO_CUENTA: cuentaDePrueba(1), VITE_PREMIO_COSTO: "1.20", VITE_RETIRO_COSTO_ANTES: "0.50" };
const VACIAS = [undefined, "", " "];

describe("los costos del sitio", () => {
  it("con las dos nuevas sin definir, vacías o con un espacio, mandar un premio cuesta lo que retirar y hay uno solo", () => {
    for (const v of VACIAS) {
      const env = { ...HOY, VITE_PREMIO_COSTO: v, VITE_RETIRO_COSTO_ANTES: v };
      expect(hayCostoDelPremio(env)).toBe(false);
      expect(costoDelPremio(env)).toBe(5_000_000n);
      expect(costoDeAntes(env)).toBeNull();
      for (const forma of ["premio", "retiro"] as const) expect(costosDelBuild(env, forma)).toEqual([5_000_000n]);
    }
  });

  it("con las dos, cada forma tiene el suyo y después el de antes", () => {
    expect(costosDelBuild(NUEVO, "premio")).toEqual([12_000_000n, 5_000_000n]);
    expect(costosDelBuild(NUEVO, "retiro")).toEqual([3_000_000n, 5_000_000n]);
    expect(costosDelBuild({ ...NUEVO, VITE_RETIRO_COSTO_ANTES: "0.30" }, "retiro")).toEqual([3_000_000n]);
  });

  it("sin la cuenta o sin el costo del retiro no se cobra nada, y un costo del premio mal escrito no cobra otro", () => {
    for (const env of [{ ...NUEVO, VITE_RETIRO_CUENTA: "" }, { ...NUEVO, VITE_RETIRO_COSTO: "" }]) {
      expect(costosDelBuild(env, "premio")).toEqual([]);
      expect(costosDelBuild(env, "retiro")).toEqual([]);
      expect(hayCostoDelPremio(env)).toBe(false);
    }
    for (const mal of ["1,20", "0", "6", "x"]) expect(costosDelBuild({ ...NUEVO, VITE_PREMIO_COSTO: mal }, "premio"), mal).toEqual([]);
  });

  it("el cobro de una campaña lleva las dos claves nuevas solo si cambian algo", () => {
    const comision = { VITE_EVENTO_EMPRESA_PRECIO: "7", VITE_EVENTO_EMPRESA_PERSONAS: "250", VITE_COMISION_CUENTA: cuentaDePrueba(2) };
    expect(comisionDelBuild({ ...HOY, ...comision })).toEqual({ precio: 70_000_000n, personas: 250, cuenta: cuentaDePrueba(2), costo: 5_000_000n, cobros: cuentaDePrueba(1) });
    expect(comisionDelBuild({ ...NUEVO, ...comision })).toMatchObject({ costo: 3_000_000n, costoPremio: 12_000_000n, costoAntes: 5_000_000n, costoPremioAntes: 5_000_000n });
    // Cambia uno solo: el costo de antes queda anotado donde de verdad cambió.
    const soloPremio = comisionDelBuild({ ...NUEVO, ...comision, VITE_RETIRO_COSTO: "0.50" });
    expect([soloPremio?.costoAntes, soloPremio?.costoPremioAntes]).toEqual([undefined, 5_000_000n]);
    const soloRetiro = comisionDelBuild({ ...NUEVO, ...comision, VITE_PREMIO_COSTO: "0.50" });
    expect([soloRetiro?.costoAntes, soloRetiro?.costoPremioAntes]).toEqual([5_000_000n, undefined]);
  });

  it("el monto se dice con su moneda, con coma en español y punto en inglés", () => {
    expect(montoConMoneda(12_000_000n, "es")).toBe("US$ 1,20");
    expect(montoConMoneda(3_000_000n, "en")).toBe("US$ 0.30");
  });
});

describe("lo que acepta el portero", () => {
  it("lee sus tres variables con la misma regla", () => {
    expect(costosDelPortero({ COSTO_RETIRO: "0.50" })).toEqual({ retiro: [5_000_000n], premio: [5_000_000n] });
    expect(costosDelPortero({ COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", COSTO_RETIRO_ANTES: "0.50" })).toEqual({ retiro: [3_000_000n, 5_000_000n], premio: [12_000_000n, 5_000_000n] });
    expect(costosDelPortero({ COSTO_RETIRO: "0.30", COSTO_PREMIO: "1,20" })).toEqual({ retiro: [3_000_000n], premio: [] });
  });
});

describe("el build", () => {
  const PORTERO_DE_HOY = { COSTO_RETIRO: "0.50", COSTO_PREMIO: "", COSTO_RETIRO_ANTES: "" };
  const EN_EL_CAMBIO = { COSTO_RETIRO: "0.30", COSTO_PREMIO: "1.20", COSTO_RETIRO_ANTES: "0.50" };
  const TERMINADO = { ...EN_EL_CAMBIO, COSTO_RETIRO_ANTES: "" };

  it("con todo vacío no mira nada, tampoco un portero que no se pudo leer", () => {
    for (const v of VACIAS) {
      const env = { VITE_PREMIO_COSTO: v, VITE_RETIRO_COSTO_ANTES: v };
      expect(problemasDeLosDosCostos({ ...HOY, ...env }, PORTERO_DE_HOY)).toEqual([]);
      expect(problemasDeLosDosCostos({ ...HOY, ...env }, null)).toEqual([]);
      expect(problemasDeLosDosCostos({ ...HOY, VITE_RETIRO_COSTO: "0.70", ...env }, PORTERO_DE_HOY)).toEqual([]);
    }
  });

  it("en el cambio salen el sitio de antes y el nuevo", () => {
    expect(problemasDeLosDosCostos(HOY, EN_EL_CAMBIO)).toEqual([]);
    expect(problemasDeLosDosCostos(NUEVO, EN_EL_CAMBIO)).toEqual([]);
    expect(problemasDeLosDosCostos({ ...NUEVO, VITE_RETIRO_COSTO_ANTES: "" }, TERMINADO)).toEqual([]);
  });

  it("si el sitio nuevo sale sin el costo de antes con el portero en pleno cambio, no sale: es un olvido", () => {
    for (const v of VACIAS) {
      const cambios = [{}, { VITE_PREMIO_COSTO: "0.50" }, { VITE_RETIRO_COSTO: "0.50" }];
      for (const [i, cambia] of cambios.entries()) {
        const portero = { ...EN_EL_CAMBIO, ...(i === 1 ? { COSTO_PREMIO: "0.50" } : i === 2 ? { COSTO_RETIRO: "0.50" } : {}) };
        const p = problemasDeLosDosCostos({ ...NUEVO, ...cambia, VITE_RETIRO_COSTO_ANTES: v }, portero);
        expect(p, `${JSON.stringify(v)} ${i}`).toHaveLength(1);
        expect(p[0]).toContain("Falta VITE_RETIRO_COSTO_ANTES");
        expect(p[0]).not.toMatch(/0\.50|0\.30|1\.20/);
      }
    }
  });

  it("para terminar el cambio se dice con un 0: sale con el portero como esté, y vale un solo costo", () => {
    for (const cero of ["0", "0.00", " 0 "]) {
      const env = { ...NUEVO, VITE_RETIRO_COSTO_ANTES: cero };
      expect(problemasDeLosDosCostos(env, EN_EL_CAMBIO), cero).toEqual([]);
      expect(problemasDeLosDosCostos(env, TERMINADO), cero).toEqual([]);
      expect(costoDeAntes(env), cero).toBeNull();
      expect(costosDelBuild(env, "premio"), cero).toEqual([12_000_000n]);
    }
    // Un 0 no tapa otra cosa: un portero que no acepta lo que cobra el sitio lo frena igual.
    expect(problemasDeLosDosCostos({ ...NUEVO, VITE_RETIRO_COSTO_ANTES: "0" }, PORTERO_DE_HOY)).toHaveLength(2);
    // Y con nada más prendido es como no ponerla.
    expect(problemasDeLosDosCostos({ ...HOY, VITE_RETIRO_COSTO_ANTES: "0" }, null)).toEqual([]);
  });

  it("no sale un sitio nuevo sin su portero, ni uno de antes cuando el portero ya sacó ese costo", () => {
    expect(problemasDeLosDosCostos(NUEVO, PORTERO_DE_HOY)).toHaveLength(2);
    expect(problemasDeLosDosCostos(HOY, TERMINADO)).toHaveLength(2);
    expect(problemasDeLosDosCostos(NUEVO, null)).toHaveLength(1);
  });

  it("el costo de antes del sitio tiene que ser el mismo del portero: otro, aunque esté bien escrito, o ninguno no sale", () => {
    for (const antes of ["0.05", "0.51", "5", ""]) {
      const p = problemasDeLosDosCostos(NUEVO, { ...EN_EL_CAMBIO, COSTO_RETIRO_ANTES: antes });
      expect(p, antes).toHaveLength(1);
      expect(p[0]).toContain("VITE_RETIRO_COSTO_ANTES");
    }
    expect(problemasDeLosDosCostos({ ...NUEVO, VITE_RETIRO_COSTO_ANTES: "0.05" }, EN_EL_CAMBIO)).toHaveLength(1);
    // El mismo monto escrito de otra forma es el mismo.
    expect(problemasDeLosDosCostos({ ...NUEVO, VITE_RETIRO_COSTO_ANTES: "0.5" }, EN_EL_CAMBIO)).toEqual([]);
  });

  it("frena una mal escrita, o puesta sin el costo del retiro, y nunca escribe los valores", () => {
    const todos = [
      problemasDeLosDosCostos({ ...NUEVO, VITE_PREMIO_COSTO: "1,20" }, EN_EL_CAMBIO),
      problemasDeLosDosCostos({ ...NUEVO, VITE_RETIRO_COSTO_ANTES: "9" }, EN_EL_CAMBIO),
      problemasDeLosDosCostos({ ...NUEVO, VITE_RETIRO_CUENTA: "" }, EN_EL_CAMBIO),
    ];
    for (const p of todos) expect(p).toHaveLength(1);
    expect(todos.flat().join(" ")).not.toMatch(/1,20|1\.20|0\.50|\b9\b|G[A-Z0-9]{55}/);
  });
});
