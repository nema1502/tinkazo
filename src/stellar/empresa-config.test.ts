import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { variablesDelPorteroEnElToml } from "./comision-config";
import { leerPaquete, losPrecios, problemasDelPrecioConLosServicios, productoDe, VARIABLES_DE_LA_SALA_DEL_PRECIO, VARIABLES_DEL_PORTERO_DEL_PRECIO, YA_ESTA } from "./empresa-config";

/** Son números de prueba, no los de producción. */
const SITIO = {
  VITE_SITIO_NUEVO: "1", VITE_PRECIO_EMPRESA: "1", VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180", VITE_COSTO_PREMIO: "1.10", VITE_PREMIO_MINIMO: "3",
  VITE_PREMIO_COSTO: "1.10", VITE_RETIRO_COSTO: "0.30", VITE_RETIRO_CUENTA: cuentaDePrueba(1), VITE_PRECIOS: "sorteo:0.70:1:365",
};
const CON_PLANES = { ...SITIO, VITE_PLANES: "1", VITE_PRECIOS: "sorteo:0.70:1:365,mes:6.20:25:30", VITE_PLAN_EMPRESA: "21.5:12:30" };
const PORTERO = { PRECIOS: "sorteo:0.7:1:365", COSTO_PREMIO: "1.1", COSTO_RETIRO: "0.30" };
const SALA = { PRECIO_EMPRESA: "1", EVENTO_EMPRESA_PRECIO: "8.25", EVENTO_EMPRESA_PERSONAS: "180", COSTO_PREMIO: "1.10", PREMIO_MINIMO: "3.00", COSTO_RETIRO: "0.3" };
const DE_LOS_PLANES = { PLANES: "1", PLAN_EMPRESA: "21.50:12:30" };
const PORTERO_CON_PLANES = { ...PORTERO, ...DE_LOS_PLANES, PRECIOS: "sorteo:0.70:1:365, mes:6.2:25:30" }, SALA_CON_PLANES = { ...SALA, ...DE_LOS_PLANES };
/** Con todo lo de `YA_ESTA` hecho: lo que queda por mirar son los números. */
const HECHO = { losServiciosCobranAsi: true, losPlanesSeVenden: true, losTextosDicenLoMismo: true };
const problemasDeLosNumeros = (...a: Parameters<typeof problemasDelPrecioConLosServicios>): string[] => problemasDelPrecioConLosServicios(a[0], a[1], a[2], HECHO);
const enProduccion = <T extends object>(env: T) => ({ VITE_GRATIS_MES: "1", ...env, VERCEL_ENV: "production" });

describe("los precios de los eventos, leídos del armado", () => {
  it("se leen en la unidad más chica, sin redondear", () => {
    expect(losPrecios(SITIO)).toEqual({ evento: 82_500_000n, personas: 180, costoPremio: 11_000_000n, premioMinimo: 30_000_000n, retiro: 3_000_000n, suelto: { precio: 7_000_000n, eventos: 1, dias: 365 }, planes: null });
    expect(losPrecios(CON_PLANES)?.planes).toEqual({ gente: { precio: 62_000_000n, eventos: 25, dias: 30 }, empresa: { precio: 215_000_000n, eventos: 12, dias: 30 } });
  });

  it("la llave prende solo con el 1 exacto, y los planes también", () => {
    for (const v of [undefined, "", "0", " 1", "1 ", "true", "si"]) {
      expect(losPrecios({ ...SITIO, VITE_PRECIO_EMPRESA: v }), String(v)).toBeNull();
      expect(losPrecios({ ...CON_PLANES, VITE_PLANES: v })?.planes, String(v)).toBeNull();
    }
  });

  it("si falta un número o está mal escrito no hay página nueva, y sin los planes bien escritos no se dicen", () => {
    for (const k of ["VITE_EVENTO_EMPRESA_PRECIO", "VITE_EVENTO_EMPRESA_PERSONAS", "VITE_COSTO_PREMIO", "VITE_PREMIO_MINIMO", "VITE_RETIRO_COSTO", "VITE_RETIRO_CUENTA"]) {
      for (const v of [undefined, "", "0", "-1", "8,25", "mucho"]) expect(losPrecios({ ...SITIO, [k]: v }), `${k} ${v}`).toBeNull();
    }
    for (const mal of [{ VITE_PLAN_EMPRESA: "" }, { VITE_PLAN_EMPRESA: "21.5:12" }, { VITE_PRECIOS: SITIO.VITE_PRECIOS }]) expect(losPrecios({ ...CON_PLANES, ...mal })?.planes).toBeNull();
    expect(losPrecios({ ...SITIO, VITE_PRECIOS: "" })?.suelto).toBeNull();
    expect(losPrecios({ ...SITIO, VITE_PRECIOS: "sorteo:0.70:3:365" })?.suelto).toBeNull();
  });

  it("el premio más chico siempre alcanza para retirarlo: con menos no hay página, y producción se frena", () => {
    // El retiro de prueba cuesta 0,30 y tiene que llegar 1.
    expect(losPrecios({ ...SITIO, VITE_PREMIO_MINIMO: "1.30" })?.premioMinimo).toBe(13_000_000n);
    for (const poco of ["1", "1.29"]) {
      expect(losPrecios({ ...SITIO, VITE_PREMIO_MINIMO: poco }), poco).toBeNull();
      expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_PREMIO_MINIMO: poco }), PORTERO, { ...SALA, PREMIO_MINIMO: poco }).join()).toContain("VITE_PREMIO_MINIMO");
    }
  });

  it("un producto se lee por su nombre, y repetido no vale", () => {
    expect(productoDe("sorteo:1:1:30,mes:4:9:30", "mes")).toEqual({ precio: 40_000_000n, eventos: 9, dias: 30 });
    expect(productoDe("mes:4:9:30,mes:5:9:30", "mes")).toBeNull();
    for (const mal of ["", "1:2", "1:2:3:4", "0:1:1", "1:0:1", "1:1:0", "1:1:4000", "1.234:1:1", null]) expect(leerPaquete(mal), String(mal)).toBeNull();
  });
});

describe("el armado de producción se frena si los servicios no dicen los mismos números", () => {
  it("con los mismos números sale, aunque estén escritos con otros ceros", () => {
    expect(problemasDeLosNumeros(enProduccion(SITIO), PORTERO, SALA)).toEqual([]);
    expect(problemasDeLosNumeros(enProduccion(CON_PLANES), PORTERO_CON_PLANES, SALA_CON_PLANES)).toEqual([]);
  });

  it("fuera de producción y con la llave apagada nunca frena", () => {
    expect(problemasDeLosNumeros(SITIO, null, null)).toEqual([]);
    expect(problemasDeLosNumeros({ ...SITIO, VERCEL_ENV: "preview" }, null, null)).toEqual([]);
    for (const v of [undefined, "", "0", " 1"]) expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_PRECIO_EMPRESA: v }), null, null)).toEqual([]);
  });

  it("cada número distinto, vacío o que falta frena y nombra cuál, sin escribir su valor", () => {
    const casos = [
      ...Object.keys(PORTERO_CON_PLANES).map((k) => [k, "workers/patrocinio", { ...PORTERO_CON_PLANES, [k]: undefined }, SALA_CON_PLANES] as const),
      ...Object.keys(SALA_CON_PLANES).map((k) => [k, "workers/sala", PORTERO_CON_PLANES, { ...SALA_CON_PLANES, [k]: undefined }] as const),
    ];
    expect(casos).toHaveLength(13);
    for (const [k, donde, portero, sala] of casos) {
      for (const valor of [undefined, "", "9.99", "9.99:1:1"]) {
        const con = (t: object): Record<string, string> => Object.fromEntries(Object.entries(t).map(([n, v]) => [n, v ?? valor]).filter(([, v]) => v !== undefined)) as Record<string, string>;
        const problemas = problemasDeLosNumeros(enProduccion(CON_PLANES), con(portero), con(sala));
        expect(problemas, `${donde} ${k} ${valor}`).toHaveLength(1);
        expect(problemas[0]).toContain(`${k} de `);
        expect(problemas[0]).toContain(donde);
        expect(problemas[0]).not.toMatch(/\d[.,]\d/);
      }
    }
  });

  it("frena también si no se puede leer un servicio, si falta un número del sitio o si la cara nueva está apagada", () => {
    expect(problemasDeLosNumeros(enProduccion(SITIO), null, SALA)).toHaveLength(1);
    expect(problemasDeLosNumeros(enProduccion(SITIO), PORTERO, null)).toHaveLength(1);
    expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_COSTO_PREMIO: "" }), PORTERO, SALA)).toHaveLength(1);
    expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_SITIO_NUEVO: "0" }), PORTERO, SALA)).toHaveLength(1);
    expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_GRATIS_MES: "" }), PORTERO, SALA)).toHaveLength(1);
    expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_PRECIOS: "" }), PORTERO, SALA).join()).toContain("VITE_PRECIOS");
    expect(problemasDeLosNumeros(enProduccion({ ...CON_PLANES, VITE_PLAN_EMPRESA: "" }), PORTERO_CON_PLANES, SALA_CON_PLANES).join()).toContain("VITE_PLAN_EMPRESA");
  });

  it("frena si la página dice un costo de mandar un premio y el sitio cobra otro", () => {
    for (const v of [undefined, "", "1.20", "0.30", "x"]) {
      const problemas = problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_PREMIO_COSTO: v }), PORTERO, SALA);
      expect(problemas, String(v)).toHaveLength(1);
      expect(problemas[0]).toContain("VITE_PREMIO_COSTO");
      expect(problemas[0]).not.toMatch(/\d[.,]\d/);
    }
    expect(problemasDeLosNumeros(enProduccion({ ...SITIO, VITE_PREMIO_COSTO: "1.1" }), PORTERO, SALA)).toEqual([]);
  });

  it("lee cada archivo en su sección: el portero en la de la red principal y la sala en la suya", () => {
    const portero = readFileSync(resolve("workers/patrocinio/wrangler.toml"), "utf8"), sala = readFileSync(resolve("workers/sala/wrangler.toml"), "utf8");
    expect(variablesDelPorteroEnElToml(portero, VARIABLES_DEL_PORTERO_DEL_PRECIO)).toMatchObject({ PRECIOS: expect.stringMatching(/^sorteo:/), COSTO_RETIRO: expect.any(String) });
    expect(variablesDelPorteroEnElToml(sala, VARIABLES_DE_LA_SALA_DEL_PRECIO, "vars")).toMatchObject({ COSTO_RETIRO: expect.any(String) });
    expect(variablesDelPorteroEnElToml('[vars]\nA = "1"\n[otra]\nA = "2"', ["A"], "vars")).toEqual({ A: "1" });
  });
});

describe("la página nueva no sale en producción antes de que lo que dice sea verdad", () => {
  const faltan = (ya: Partial<typeof HECHO>, env: object = CON_PLANES): string[] => problemasDelPrecioConLosServicios(enProduccion(env), PORTERO_CON_PLANES, SALA_CON_PLANES, { ...HECHO, ...ya });

  it("con los mismos números en los archivos igual se frena, si los servicios no los cobran, los planes no se venden o los términos dicen otra cosa", () => {
    expect(faltan({})).toEqual([]);
    for (const k of Object.keys(HECHO) as (keyof typeof HECHO)[]) {
      expect(faltan({ [k]: false }), k).toHaveLength(1);
      expect(faltan({ [k]: false })[0]).toContain(`YA_ESTA.${k}`);
    }
    // Lo de los planes frena solo con los planes prendidos.
    expect(problemasDelPrecioConLosServicios(enProduccion(SITIO), PORTERO, SALA, { ...HECHO, losPlanesSeVenden: false })).toEqual([]);
    // Sin decir otra cosa, manda lo que hay hecho de verdad.
    const hoy = Object.entries(YA_ESTA).filter(([, si]) => !si).map(([k]) => k), dichos = problemasDelPrecioConLosServicios(enProduccion(CON_PLANES), PORTERO_CON_PLANES, SALA_CON_PLANES);
    expect(dichos).toHaveLength(hoy.length);
    for (const k of hoy) expect(dichos.join()).toContain(k);
  });

  it("los servicios cobran así recién cuando leen cada variable que se compara", () => {
    const fuente = (servicio: string): string => {
      const donde = resolve("workers", servicio, "src");
      return readdirSync(donde, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(join(donde, f), "utf8")).join("\n");
    };
    const deLosPlanes = ["PLANES", "PLAN_EMPRESA"];
    const sinLeer = ([["patrocinio", VARIABLES_DEL_PORTERO_DEL_PRECIO], ["sala", VARIABLES_DE_LA_SALA_DEL_PRECIO]] as const).flatMap(([s, nombres]) => {
      const codigo = fuente(s);
      return nombres.filter((n) => !new RegExp(`\\.${n}\\b`).test(codigo));
    });
    if (YA_ESTA.losServiciosCobranAsi) expect(sinLeer.filter((n) => !deLosPlanes.includes(n))).toEqual([]);
    if (YA_ESTA.losPlanesSeVenden) expect(sinLeer.filter((n) => deLosPlanes.includes(n))).toEqual([]);
    // Lo que ya leen se encuentra: la búsqueda busca de verdad.
    expect(sinLeer).not.toContain("COSTO_RETIRO");
    expect(sinLeer).not.toContain("PRECIOS");
  });
});
