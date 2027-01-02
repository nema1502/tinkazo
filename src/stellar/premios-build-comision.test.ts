import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { comisionDelBuild, variablesDelPorteroEnElToml } from "./comision-config";
import { type OpcionesDeLaComision, VARIABLES_DE_LA_SALA_DEL_COBRO, problemasDeLaComision } from "./premios-build";

/**
 * Lo que frena el build con la comisión de las campañas a medio poner, armado como lo arma el build: el entorno y lo que dice
 * el archivo del portero. Todo con cuentas inventadas y sin red.
 */
const COBROS = cuentaDePrueba(1);
const RECIBE = cuentaDePrueba(2);
const PATROCINADORA = cuentaDePrueba(3);
const BIEN: Record<string, string> = {
  VITE_EVENTO_EMPRESA_PRECIO: "7",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: RECIBE,
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: COBROS,
  VITE_PAGAR_CON_GOOGLE: "1",
};
const PORTERO_BIEN: OpcionesDeLaComision = {
  cuentasDelPortero: [PATROCINADORA, COBROS],
  costoDelPortero: 5_000_000n,
  retirosDelPortero: true,
};
const con = (c: Record<string, string>): Record<string, string> => ({ ...BIEN, ...c });

describe("el control de lo que paga una empresa", () => {
  it("con todo en regla, sin problemas", () => {
    expect(problemasDeLaComision(BIEN, PORTERO_BIEN)).toEqual([]);
  });

  it("con las tres vacías no mira nada", () => {
    const sin = { VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: COBROS };
    expect(problemasDeLaComision(sin, { cuentasDelPortero: null, costoDelPortero: null, retirosDelPortero: null })).toEqual([]);
  });

  it("con una sola de las tres, no sale: van juntas", () => {
    const p = problemasDeLaComision({ ...BIEN, VITE_EVENTO_EMPRESA_PRECIO: "", VITE_EVENTO_EMPRESA_PERSONAS: "" }, PORTERO_BIEN);
    expect(p.some((x) => x.includes("juntas"))).toBe(true);
  });

  it("el precio, las personas o los bolivianos mal escritos, no sale", () => {
    const MAL: Record<string, string>[] = [{ VITE_EVENTO_EMPRESA_PRECIO: "6,99" }, { VITE_EVENTO_EMPRESA_PRECIO: "0" }, { VITE_EVENTO_EMPRESA_PERSONAS: "301" }, { VITE_EVENTO_EMPRESA_BS: "80,50" }];
    for (const mal of MAL) {
      expect(problemasDeLaComision(con(mal), PORTERO_BIEN).length, JSON.stringify(mal)).toBeGreaterThan(0);
    }
    expect(problemasDeLaComision(con({ VITE_EVENTO_EMPRESA_BS: "80" }), PORTERO_BIEN)).toEqual([]);
  });

  it("un precio que el camino del retiro no puede pagar, no sale", () => {
    const p = problemasDeLaComision(con({ VITE_EVENTO_EMPRESA_PRECIO: "1.49" }), PORTERO_BIEN);
    expect(p.some((x) => x.includes("camino del retiro"))).toBe(true);
  });

  it("con las variables del cobro de antes y sin las nuevas, no sale: nadie publica a medio cambiar", () => {
    const aMedias = { ...BIEN, VITE_EVENTO_EMPRESA_PRECIO: "", VITE_EVENTO_EMPRESA_PERSONAS: "", VITE_COMISION_PB: "200", VITE_COMISION_MINIMO: "1.50" };
    expect(problemasDeLaComision(aMedias, PORTERO_BIEN).some((x) => x.includes("juntas"))).toBe(true);
  });

  it("una cuenta que no es una dirección, no sale", () => {
    expect(problemasDeLaComision(con({ VITE_COMISION_CUENTA: "GNOESUNACUENTA" }), PORTERO_BIEN).length).toBeGreaterThan(0);
  });

  it("la cuenta igual a la de cobros del retiro, no sale", () => {
    expect(problemasDeLaComision(con({ VITE_COMISION_CUENTA: COBROS }), PORTERO_BIEN).length).toBeGreaterThan(0);
  });

  it("la cuenta igual a una del portero, no sale", () => {
    expect(problemasDeLaComision(con({ VITE_COMISION_CUENTA: PATROCINADORA }), PORTERO_BIEN).length).toBeGreaterThan(0);
  });

  it("sin poder leer el archivo del portero, no sale", () => {
    const sinLeer = { cuentasDelPortero: null, costoDelPortero: null, retirosDelPortero: null };
    expect(problemasDeLaComision(BIEN, sinLeer).length).toBeGreaterThan(0);
  });

  it("sin pagar con Google, no sale", () => {
    expect(problemasDeLaComision(con({ VITE_PAGAR_CON_GOOGLE: "" }), PORTERO_BIEN).length).toBeGreaterThan(0);
  });

  it("sin el costo del retiro cobrándose, no sale", () => {
    expect(problemasDeLaComision(con({ VITE_RETIRO_COSTO: "" }), PORTERO_BIEN).length).toBeGreaterThan(0);
  });

  it("un costo del sitio distinto del que exige el portero, no sale", () => {
    const p = problemasDeLaComision(BIEN, { ...PORTERO_BIEN, costoDelPortero: 7_000_000n });
    expect(p.some((x) => x.includes("COSTO_RETIRO"))).toBe(true);
  });

  it("con los retiros apagados en el portero, no sale", () => {
    const p = problemasDeLaComision(BIEN, { ...PORTERO_BIEN, retirosDelPortero: false });
    expect(p.some((x) => x.includes("RETIROS"))).toBe(true);
  });

  it("ningún mensaje escribe el valor de una variable", () => {
    const malo = con({ VITE_EVENTO_EMPRESA_PERSONAS: "9999", VITE_EVENTO_EMPRESA_PRECIO: "1.49", VITE_COMISION_CUENTA: COBROS });
    const texto = problemasDeLaComision(malo, { ...PORTERO_BIEN, costoDelPortero: 7_000_000n }).join("\n");
    for (const valor of [COBROS, RECIBE, "9999", "1.49", "7000000"]) expect(texto).not.toContain(valor);
  });

  it("toda configuración que pasa el control prende en el sitio", () => {
    const entornos = [
      BIEN,
      con({ VITE_EVENTO_EMPRESA_PERSONAS: "2" }),
      con({ VITE_EVENTO_EMPRESA_PRECIO: "1.50", VITE_RETIRO_COSTO: "0.50" }),
      con({ VITE_RETIRO_COSTO: "1", VITE_EVENTO_EMPRESA_PRECIO: "2" }),
      con({ VITE_RETIRO_COSTO: "1", VITE_EVENTO_EMPRESA_PRECIO: "1.99" }),
      con({ VITE_COMISION_CUENTA: cuentaDePrueba(9) }),
    ];
    for (const e of entornos) {
      const costo = e.VITE_RETIRO_COSTO === "1" ? 10_000_000n : 5_000_000n;
      const problemas = problemasDeLaComision(e, { ...PORTERO_BIEN, costoDelPortero: costo });
      if (problemas.length === 0) expect(comisionDelBuild(e), JSON.stringify(e)).not.toBeNull();
    }
  });
});

describe("la publicación de producción y la sala", () => {
  const SALA = { EVENTO_EMPRESA_PRECIO: "7.00", EVENTO_EMPRESA_PERSONAS: "250", COSTO_PREMIO: "1.20", COSTO_RETIRO: "0.50" };
  const publicar = con({ VERCEL_ENV: "production", VITE_PREMIO_COSTO: "1.20" });

  it("sale solo si la sala del repositorio dice los mismos números, escritos como sea", () => {
    expect(problemasDeLaComision(publicar, { ...PORTERO_BIEN, sala: SALA })).toEqual([]);
    expect(problemasDeLaComision(con({ VERCEL_ENV: "production" }), { ...PORTERO_BIEN, sala: { ...SALA, COSTO_PREMIO: "" } })).toEqual([]);
  });

  it.each([
    ["VITE_EVENTO_EMPRESA_PRECIO", { EVENTO_EMPRESA_PRECIO: "8" }],
    ["VITE_EVENTO_EMPRESA_PERSONAS", { EVENTO_EMPRESA_PERSONAS: "300" }],
    ["VITE_PREMIO_COSTO", { COSTO_PREMIO: "1.30" }],
  ])("con otro %s no sale, y lo nombra", (cual, cambio) => {
    const p = problemasDeLaComision(publicar, { ...PORTERO_BIEN, sala: { ...SALA, ...cambio } });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain(cual);
  });

  it("sin poder leer la sala no sale, y fuera de producción no se mira", () => {
    expect(problemasDeLaComision(publicar, { ...PORTERO_BIEN, sala: null })).toHaveLength(1);
    expect(problemasDeLaComision({ ...publicar, VERCEL_ENV: "preview" }, { ...PORTERO_BIEN, sala: null })).toEqual([]);
  });

  it("los números de la sala del repositorio y los del portero son los mismos, y mandar un premio no cuesta lo que retirar", () => {
    const toml = (donde: string): string => readFileSync(new URL(`../../workers/${donde}/wrangler.toml`, import.meta.url), "utf8");
    const sala = variablesDelPorteroEnElToml(toml("sala"), [...VARIABLES_DE_LA_SALA_DEL_COBRO, "COSTO_RETIRO_ANTES"], "vars");
    const portero = variablesDelPorteroEnElToml(toml("patrocinio"), ["COSTO_PREMIO", "COSTO_RETIRO", "COSTO_RETIRO_ANTES"]);
    expect(sala).toMatchObject({ EVENTO_EMPRESA_PRECIO: "6.99", EVENTO_EMPRESA_PERSONAS: "250", ...portero });
    expect(portero).toMatchObject({ COSTO_PREMIO: "1.99", COSTO_RETIRO: "0.50" });
  });
});

describe("vite.config.ts y .env.example", () => {
  const config = readFileSync(new URL("../../vite.config.ts", import.meta.url), "utf8");
  const control = config.slice(config.indexOf("function validarComision"), config.indexOf("Las páginas de lectura se adelantan"));

  it("el control está en la lista y solo lee los archivos del portero y de la sala", () => {
    expect(config).toMatch(/import \{[^}]*\bproblemasDeLaComision\b[^}]*\} from "\.\/src\/stellar\/premios-build";/);
    expect(config).toContain("validarComision(),");
    expect(control).toContain("problemasDeLaComision(env");
    expect(control).toContain('apply: "build"');
    expect(control).not.toContain("writeFileSync");
  });

  it("el build deja comision.json con los datos públicos", () => {
    expect(control).toContain('fileName: "comision.json"');
  });

  it("las tres variables están vacías en .env.example, cada una con su comentario", () => {
    const lineas = readFileSync(new URL("../../.env.example", import.meta.url), "utf8").split(/\r?\n/);
    for (const nombre of ["VITE_EVENTO_EMPRESA_PRECIO", "VITE_EVENTO_EMPRESA_PERSONAS", "VITE_EVENTO_EMPRESA_BS", "VITE_COMISION_CUENTA"]) {
      const i = lineas.indexOf(`${nombre}=`);
      expect(i, nombre).toBeGreaterThan(0);
      expect(lineas[i - 1], nombre).toMatch(/^#/);
    }
  });
});
