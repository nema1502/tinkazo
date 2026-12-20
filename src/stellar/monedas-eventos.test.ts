import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Las monedas se cuentan a nombre de una cuenta. Con el ingreso propio (#557), quien entró con el Google de Tinkazo se nombra con su
 * clave (`tk:`), que no es una cuenta: no se manda al servicio de las monedas, que la rechazaría.
 */

const h = vi.hoisted(() => ({ pedidos: [] as string[] }));
vi.mock("./cuenta-config", () => ({ urlDeCuenta: () => "https://cuenta.example.org" }));
vi.mock("./cuenta-api", () => ({ pedirEvento: async (_base: string, cuenta: string) => void h.pedidos.push(cuenta) }));

const G = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const TK = `tk:${"a".repeat(64)}`;

beforeEach(() => {
  vi.resetModules();
  h.pedidos = [];
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("el primer sorteo suma monedas", () => {
  it("a una cuenta, como siempre", async () => {
    const { acreditarEnSegundoPlano } = await import("./monedas-eventos");
    acreditarEnSegundoPlano(G, "primer_sorteo");
    expect(h.pedidos).toEqual([G]);
  });

  it("nunca a la clave de la sesión propia", async () => {
    const { acreditarEnSegundoPlano } = await import("./monedas-eventos");
    acreditarEnSegundoPlano(TK, "primer_sorteo");
    expect(h.pedidos).toEqual([]);
  });
});

describe("el primer sorteo de quien entró con el ingreso propio", () => {
  it("se acredita a su cuenta de antes, una sola, si la tiene", async () => {
    const OTRA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G, OTRA], marcas: [] });
    const { acreditarEnSegundoPlano } = await import("./monedas-eventos");
    acreditarEnSegundoPlano(TK, "primer_sorteo");
    expect(h.pedidos).toEqual([G]);
  });

  it("con la bandera apagada, la clave va como siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    (await import("../ingreso/las-de-antes")).ponerLoDeAntes(TK, { cuentas: [G], marcas: [] });
    const { acreditarEnSegundoPlano } = await import("./monedas-eventos");
    acreditarEnSegundoPlano(TK, "primer_sorteo");
    expect(h.pedidos).toEqual([TK]);
  });
});
