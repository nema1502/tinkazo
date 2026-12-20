import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { esDe, marcaPara } from "../llave/dueno";
import { ahoraNoVigente, anotarAhoraNo, claveDeLaMarca, claveDeLasCuentas, claveDeMisCuentas, hayAlgoSinResolver, hayCuentaGuardada, misCuentas, anotarMisCuentas } from "../llave/sin-resolver";
import { adoptarLoDeAntes, claveDeLoDeAntes, recordarLoDeAntes } from "./adoptar";
import { anotarLeida, loDeAntes, olvidarLoDeAntes } from "./las-de-antes";

/**
 * Quien ya tenía cuenta no pierde nada en este aparato (#557): lo que la página guardó a nombre de su cuenta de antes (la G de la
 * sesión del proveedor) sigue siendo suyo cuando entra con el ingreso propio (`tk:`), sin copiar, mover ni borrar nada.
 */

const RED = "mainnet";
const TK = `tk:${"a".repeat(64)}`;
const OTRA_TK = `tk:${"b".repeat(64)}`;
const G = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const G_DE_OTRA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const C = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
const C2 = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";

function almacen(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

/** Lo que este aparato guardó antes de la bandera, con la sesión del proveedor (`G`): su cuenta de sellar y Ahora no. */
function loDeLaCuentaDeAntes(a: Storage, dueno: string, cuenta = C): void {
  a.setItem(claveDeLasCuentas(RED), JSON.stringify([{ cuenta, dueno: marcaPara(dueno) }]));
  anotarAhoraNo(RED, Date.now(), dueno, a);
}

beforeEach(() => {
  olvidarLoDeAntes();
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  olvidarLoDeAntes();
});

describe("lo de antes con el ingreso propio", () => {
  it("sin saber sus cuentas de antes, lo guardado a nombre de la G no es de la clave nueva", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    expect(hayCuentaGuardada(RED, a, TK)).toBe(false);
    expect(ahoraNoVigente(RED, Date.now(), TK, a)).toBe(false);
  });

  it("cuando el estado dice su cuenta de antes, la llave, Ahora no y sus otras cuentas vuelven a ser suyas", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    anotarMisCuentas(RED, G, [C2], a);
    expect(adoptarLoDeAntes(RED, TK, { cuentas: [G], llaves: [] }, a)).toBe(true);
    expect(hayCuentaGuardada(RED, a, TK)).toBe(true);
    expect(ahoraNoVigente(RED, Date.now(), TK, a)).toBe(true);
    expect(misCuentas(RED, TK, a).cuentas).toEqual(expect.arrayContaining([C, C2]));
  });

  it("nada se borra ni se reescribe: lo de antes sigue siendo de la G, para la vuelta atrás", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    const antes = a.getItem(claveDeLasCuentas(RED));
    adoptarLoDeAntes(RED, TK, { cuentas: [G], llaves: [] }, a);
    expect(a.getItem(claveDeLasCuentas(RED))).toBe(antes);
    expect(hayCuentaGuardada(RED, a, G)).toBe(true);
  });

  it("sin su cuenta de antes unida, la cuenta de sellar que el servicio lista entre sus llaves también es suya", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    adoptarLoDeAntes(RED, TK, { cuentas: [], llaves: [C] }, a);
    expect(hayCuentaGuardada(RED, a, TK)).toBe(true);
    // Solo esa marca: Ahora no, que es otra marca de la misma G, no.
    expect(ahoraNoVigente(RED, Date.now(), TK, a)).toBe(false);
  });

  it("lo de otra persona del mismo navegador no se toca", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G_DE_OTRA, C2);
    adoptarLoDeAntes(RED, TK, { cuentas: [G], llaves: [C] }, a);
    expect(hayCuentaGuardada(RED, a, TK)).toBe(false);
    expect(hayCuentaGuardada(RED, a, OTRA_TK)).toBe(false);
    expect(hayCuentaGuardada(RED, a, G_DE_OTRA)).toBe(true);
  });

  it("queda anotado a nombre de la persona, sin la clave a la vista, y vuelve al retomar en otra visita", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    adoptarLoDeAntes(RED, TK, { cuentas: [G], llaves: [] }, a);
    expect(a.getItem(claveDeLoDeAntes(RED)) ?? "").not.toContain(TK);
    olvidarLoDeAntes();
    expect(hayCuentaGuardada(RED, a, TK)).toBe(false);
    recordarLoDeAntes(RED, TK, a);
    expect(loDeAntes(TK).cuentas).toEqual([G]);
    expect(hayCuentaGuardada(RED, a, TK)).toBe(true);
    // Otra persona que retoma en el mismo navegador no recibe lo de antes de esta.
    recordarLoDeAntes(RED, OTRA_TK, a);
    expect(loDeAntes(OTRA_TK).cuentas).toEqual([]);
  });

  it("solo suma: una lectura que no trae las cuentas de antes no olvida las que ya se supieron", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    adoptarLoDeAntes(RED, TK, { cuentas: [G], llaves: [] }, a);
    expect(adoptarLoDeAntes(RED, TK, { cuentas: [], llaves: [] }, a)).toBe(false);
    expect(hayCuentaGuardada(RED, a, TK)).toBe(true);
  });

  it("anotar Ahora no o Mis cuentas con la clave nueva deja las filas de cada G de antes, y suma las de todas", () => {
    // La misma persona con dos cuentas de antes (una de Google y otra de correo), cada una con lo suyo en este navegador.
    const C3 = "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR";
    const a = almacen();
    anotarMisCuentas(RED, G, [C], a);
    anotarMisCuentas(RED, G_DE_OTRA, [C2], a);
    anotarAhoraNo(RED, Date.now(), G, a);
    adoptarLoDeAntes(RED, TK, { cuentas: [G, G_DE_OTRA], llaves: [] }, a);
    // Las cuentas de sellar de las dos.
    expect(misCuentas(RED, TK, a).cuentas).toEqual(expect.arrayContaining([C, C2]));
    anotarMisCuentas(RED, TK, [C3], a);
    anotarAhoraNo(RED, Date.now(), TK, a);
    expect(misCuentas(RED, TK, a).cuentas).toEqual(expect.arrayContaining([C, C2, C3]));
    // La vuelta atrás: lo de cada G sigue como estaba.
    olvidarLoDeAntes();
    expect(misCuentas(RED, G, a).cuentas).toEqual([C]);
    expect(misCuentas(RED, G_DE_OTRA, a).cuentas).toEqual([C2]);
    expect(ahoraNoVigente(RED, Date.now(), G, a)).toBe(true);
    expect(misCuentas(RED, TK, a).cuentas).toEqual([C3]);
  });

  it("las filas de sus cuentas de antes no le quitan el lugar a otras personas de este navegador (el tope de 12)", () => {
    const a = almacen();
    // Las dos cuentas de antes de la persona, con lo suyo, ya estaban.
    anotarAhoraNo(RED, Date.now(), G, a);
    anotarAhoraNo(RED, Date.now(), G_DE_OTRA, a);
    anotarMisCuentas(RED, G, [C], a);
    anotarMisCuentas(RED, G_DE_OTRA, [C], a);
    // Diez personas más en este navegador (un celular compartido en un evento), cada una con su Ahora no y sus cuentas: el tope justo.
    const otras = Array.from({ length: 10 }, (_, i) => `tk:${String(i).padStart(2, "0").repeat(32)}`);
    for (const o of otras) {
      anotarAhoraNo(RED, Date.now(), o, a);
      anotarMisCuentas(RED, o, [C2], a);
    }
    adoptarLoDeAntes(RED, TK, { cuentas: [G, G_DE_OTRA], llaves: [] }, a);
    anotarAhoraNo(RED, Date.now(), TK, a);
    anotarMisCuentas(RED, TK, [C], a);
    olvidarLoDeAntes();
    // Las diez siguen con su Ahora no y sus cuentas, y lo de cada cuenta de antes sigue como estaba.
    expect(misCuentas(RED, G, a).cuentas).toEqual([C]);
    expect(ahoraNoVigente(RED, Date.now(), G, a)).toBe(true);
    for (const o of otras) {
      expect(ahoraNoVigente(RED, Date.now(), o, a)).toBe(true);
      expect(misCuentas(RED, o, a).cuentas).toEqual([C2]);
    }
    expect(ahoraNoVigente(RED, Date.now(), TK, a)).toBe(true);
  });

  it("mientras el estado no contestó, un sello sin resolver de una cuenta de antes frena igual el segundo sello de la lista", () => {
    const a = almacen();
    const huella = "ab".repeat(32);
    a.setItem(claveDeLaMarca(RED), JSON.stringify([{ cuenta: C, huella, desde: Date.now(), pestana: "otra-pestana", dueno: marcaPara(G) }]));
    expect(hayAlgoSinResolver(RED, huella, Date.now(), a, null, TK)).toBe(true);
    // El estado contestó y esa cuenta no es suya: es de otra persona de este navegador, y no la frena.
    anotarLeida(TK);
    expect(hayAlgoSinResolver(RED, huella, Date.now(), a, null, TK)).toBe(false);
    // Con la bandera apagada, como siempre: de otra persona.
    olvidarLoDeAntes();
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    expect(hayAlgoSinResolver(RED, huella, Date.now(), a, null, TK)).toBe(false);
  });

  it("con la bandera apagada, la marca es solo de quien la hizo", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    adoptarLoDeAntes(RED, TK, { cuentas: [G], llaves: [C] }, a);
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    expect(hayCuentaGuardada(RED, a, TK)).toBe(false);
    expect(esDe(marcaPara(G), TK)).toBe(false);
  });
});

describe("la fila de Mis cuentas guarda las de este aparato, como siempre", () => {
  /** Las cuentas que quedaron escritas en la fila de `persona`, sin leer las de este aparato. */
  const enLaFila = (a: Storage, persona: string): unknown => (JSON.parse(a.getItem(claveDeMisCuentas(RED)) ?? "[]") as { dueno: unknown; cuentas: unknown }[]).find((x) => esDe(x.dueno, persona))?.cuentas;

  it("con la bandera prendida, una cuenta del proveedor (una G) sigue sumando a su fila las cuentas de sellar de este aparato", () => {
    const a = almacen();
    loDeLaCuentaDeAntes(a, G);
    anotarMisCuentas(RED, G, [C2], a);
    expect(enLaFila(a, G)).toEqual([C, C2]);
  });

  it("con la sesión propia, también suma a su fila las de este aparato que son suyas", () => {
    const a = almacen();
    a.setItem(claveDeLasCuentas(RED), JSON.stringify([{ cuenta: C, dueno: marcaPara(TK) }]));
    anotarMisCuentas(RED, TK, [C2], a);
    expect(enLaFila(a, TK)).toEqual([C, C2]);
  });
});
