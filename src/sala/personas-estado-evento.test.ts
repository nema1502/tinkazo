import { describe, expect, it } from "vitest";
import { estadoDePersonas, leerElEventoDeLaSala, personasListas } from "./personas-estado";

/**
 * Lo que la sala dice que cobra por el evento, en la misma pregunta de las personas. Bien formado, se lee. Mal formado, cuenta
 * como sin respuesta y no se cobra. Ausente, la sala no lo cobra. `personasListas` contesta lo mismo que siempre con una
 * respuesta sin el campo, y también con él. Los precios de estas pruebas (7 y 12) son números de ejemplo de la configuración.
 */
const SERVICIO = "https://s.test";
const CLIENTE = "1234567890-ejemplo.apps.googleusercontent.com";
const delSitio = (): string => CLIENTE;
const EVENTO = { en_mano: true, con_dolares: false, chico: "70000000", grande: "120000000" };
const COBRO = { enMano: true, conDolares: false, precios: { 150: 70_000_000n, 300: 120_000_000n } };

function conRespuesta(estado: number, cuerpo?: unknown): { fetch: typeof fetch; pedidos: number } {
  const x = { pedidos: 0, fetch: undefined as unknown as typeof fetch };
  x.fetch = (async () => {
    x.pedidos++;
    const texto = cuerpo === undefined ? null : typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo);
    return new Response(texto, { status: estado });
  }) as unknown as typeof fetch;
  return x;
}

describe("el campo del evento", () => {
  it("bien formado se lee, con los precios en stroops", () => {
    expect(leerElEventoDeLaSala(EVENTO)).toEqual(COBRO);
    expect(leerElEventoDeLaSala({ ...EVENTO, en_mano: false, con_dolares: true })).toEqual({ ...COBRO, enMano: false, conDolares: true });
  });

  it("ausente es que la sala no cobra el evento", () => {
    expect(leerElEventoDeLaSala(undefined)).toBeNull();
  });

  it("con otra forma es mal", () => {
    const malos: unknown[] = [
      null,
      "evento",
      [],
      {},
      { ...EVENTO, en_mano: "true" },
      { ...EVENTO, con_dolares: 1 },
      { ...EVENTO, chico: 70000000 },
      { ...EVENTO, grande: "12.00" },
      { ...EVENTO, chico: "-7" },
      { ...EVENTO, chico: "0" },
      { ...EVENTO, grande: "" },
      { en_mano: true, con_dolares: false, chico: "70000000" },
    ];
    for (const malo of malos) expect(leerElEventoDeLaSala(malo), JSON.stringify(malo)).toBe("mal");
  });
});

describe("la pregunta con el evento", () => {
  it("sin el campo, las personas como siempre y sin evento", async () => {
    const x = conRespuesta(200, { prendido: true, cliente: CLIENTE });
    expect(await estadoDePersonas({ fetch: x.fetch, cliente: delSitio }, SERVICIO)).toEqual({ listas: true, evento: null });
    expect(x.pedidos).toBe(1);
  });

  it("con el campo bien formado, lo que cobra la sala", async () => {
    const x = conRespuesta(200, { prendido: true, cliente: CLIENTE, evento: EVENTO });
    expect(await estadoDePersonas({ fetch: x.fetch, cliente: delSitio }, SERVICIO)).toEqual({ listas: true, evento: COBRO });
  });

  it("con el campo mal formado, sin respuesta", async () => {
    const x = conRespuesta(200, { prendido: true, cliente: CLIENTE, evento: { ...EVENTO, chico: 7 } });
    expect(await estadoDePersonas({ fetch: x.fetch, cliente: delSitio }, SERVICIO)).toBeNull();
  });

  it("con las personas apagadas o con otro identificador, no listas, con el evento que diga", async () => {
    const apagada = conRespuesta(200, { prendido: false, cliente: CLIENTE, evento: EVENTO });
    expect(await estadoDePersonas({ fetch: apagada.fetch, cliente: delSitio }, SERVICIO)).toEqual({ listas: false, evento: COBRO });
    const otra = conRespuesta(200, { prendido: true, cliente: "otro.apps.googleusercontent.com" });
    expect(await estadoDePersonas({ fetch: otra.fetch, cliente: delSitio }, SERVICIO)).toEqual({ listas: false, evento: null });
  });

  it("sin respuesta, con otro estado o con algo que no se lee, null", async () => {
    for (const [estado, cuerpo] of [[503, { prendido: true, cliente: CLIENTE }], [404, undefined], [200, "no es json"]] as const) {
      const x = conRespuesta(estado, cuerpo);
      expect(await estadoDePersonas({ fetch: x.fetch, cliente: delSitio }, SERVICIO), String(estado)).toBeNull();
    }
    const corte = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await estadoDePersonas({ fetch: corte, cliente: delSitio }, SERVICIO)).toBeNull();
  });

  it("un sitio sin identificador no pregunta: las personas no están listas", async () => {
    const x = conRespuesta(200, { prendido: true, cliente: CLIENTE, evento: EVENTO });
    expect(await estadoDePersonas({ fetch: x.fetch, cliente: () => null }, SERVICIO)).toEqual({ listas: false, evento: null });
    expect(x.pedidos).toBe(0);
  });
});

describe("personasListas no cambia", () => {
  const casos: [string, number, unknown, boolean][] = [
    ["prendida y con el mismo identificador", 200, { prendido: true, cliente: CLIENTE }, true],
    ["con el evento bien formado", 200, { prendido: true, cliente: CLIENTE, evento: EVENTO }, true],
    ["con el evento mal formado", 200, { prendido: true, cliente: CLIENTE, evento: "raro" }, true],
    ["apagada", 200, { prendido: false, cliente: CLIENTE }, false],
    ["con otro identificador", 200, { prendido: true, cliente: "otro" }, false],
    ["sin respuesta", 503, undefined, false],
    ["con algo que no se lee", 200, "no es json", false],
  ];
  for (const [nombre, estado, cuerpo, esperado] of casos) {
    it(nombre, async () => {
      const x = conRespuesta(estado, cuerpo);
      expect(await personasListas({ fetch: x.fetch, cliente: delSitio }, SERVICIO)).toBe(esperado);
    });
  }
});
