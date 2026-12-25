import { describe, expect, it } from "vitest";
import { esDeUnRato, preguntador, preguntar, quePasa } from "./fuente-caida.mjs";

const URL_ = "https://ejemplo.org/nota";
/** Contesta en orden lo que le digan: un número es un estado, un texto es el código de una conexión que no salió. */
const sitio = (...respuestas) => {
  const pedidos = [], esperas = [];
  return {
    pedidos, esperas,
    opciones: {
      pedir: async (url) => {
        const r = respuestas[Math.min(pedidos.length, respuestas.length - 1)];
        pedidos.push(url);
        if (typeof r === "string") throw Object.assign(new TypeError("fetch failed"), { cause: { code: r } });
        return { ok: r >= 200 && r < 300, status: r };
      },
      esperar: async (ms) => void esperas.push(ms),
    },
  };
};

describe("una fuente caída por un rato no frena un cambio que no tiene nada que ver", () => {
  it("contesta 503 una vez y después anda: está viva, y se le preguntó dos veces", async () => {
    const s = sitio(503, 200), r = await preguntar(URL_, s.opciones);
    expect(r.ok).toBe(true);
    expect(s.pedidos).toHaveLength(2);
  });

  it("sigue en 503 después de las tres veces: se avisa y no falla", async () => {
    const s = sitio(503), r = await preguntar(URL_, s.opciones);
    expect(s.pedidos).toHaveLength(3);
    expect(s.esperas).toHaveLength(2);
    expect(quePasa({ url: URL_, ...r })).toEqual({ aviso: expect.stringContaining("caído por ahora"), sinComprobar: true });
  });

  it("la conexión se corta una vez: se vuelve a preguntar", async () => {
    const s = sitio("ECONNRESET", 200);
    expect((await preguntar(URL_, s.opciones)).ok).toBe(true);
  });
});

describe("una cita rota sigue frenando", () => {
  it.each([404, 410])("%i falla a la primera, sin esperar nada", async (estado) => {
    const s = sitio(estado), r = await preguntar(URL_, s.opciones);
    expect(s.pedidos).toHaveLength(1);
    expect(quePasa({ url: URL_, ...r })).toEqual({ falla: `${URL_} respondió ${estado}` });
  });

  it("un dominio que ya no existe falla a la primera", async () => {
    const s = sitio("ENOTFOUND"), r = await preguntar(URL_, s.opciones);
    expect(s.pedidos).toHaveLength(1);
    expect(quePasa({ url: URL_, ...r })).toEqual({ falla: `${URL_} no respondió (ENOTFOUND)` });
  });

  it.each([500, 501, 521, 523, 526, 530])("un %i que no se va no se arregla esperando: se insiste, y frena", async (estado) => {
    const s = sitio(estado), r = await preguntar(URL_, s.opciones);
    expect(s.pedidos).toHaveLength(3);
    expect(quePasa({ url: URL_, ...r })).toEqual({ falla: `${URL_} respondió ${estado}` });
  });

  it("un sitio que nunca contesta falla después de las tres veces", async () => {
    const s = sitio("UND_ERR_CONNECT_TIMEOUT"), r = await preguntar(URL_, s.opciones);
    expect(s.pedidos).toHaveLength(3);
    expect(quePasa({ url: URL_, ...r }).falla).toContain("no respondió");
  });
});

describe("un sitio colgado no se lleva media hora", () => {
  it("a las demás páginas del mismo sitio se les pregunta una sola vez, y a los otros sitios, todas", async () => {
    const s = sitio(503), pregunta = preguntador(s.opciones);
    await pregunta("https://caido.example/1");
    expect(s.pedidos).toHaveLength(3);
    await pregunta("https://caido.example/2");
    expect(s.pedidos).toHaveLength(4);
    await pregunta("https://otro.example/1");
    expect(s.pedidos).toHaveLength(7);
  });

  it("por la misma página no se pregunta dos veces", async () => {
    const s = sitio(200), pregunta = preguntador(s.opciones);
    expect((await pregunta(URL_)).ok).toBe(true);
    expect((await pregunta(URL_)).ok).toBe(true);
    expect(s.pedidos).toHaveLength(1);
  });

  it("una cita rota no da por caído a todo el sitio", async () => {
    const s = sitio(404, 503), pregunta = preguntador(s.opciones);
    await pregunta("https://vivo.example/rota");
    await pregunta("https://vivo.example/otra");
    expect(s.pedidos).toHaveLength(4);
  });
});

describe("lo que ya no frenaba sigue igual", () => {
  it("con copia en un archivo de la web, se avisa dónde está", () => {
    expect(quePasa({ url: URL_, estado: 404, motivo: "respondió 404", copia: "https://copia.example/1" }).aviso).toContain("hay copia");
  });

  it.each([401, 403, 429])("%i es un sitio que no deja pasar robots: se avisa, y no se le insiste", async (estado) => {
    const s = sitio(estado), r = await preguntar(URL_, s.opciones);
    expect(s.pedidos).toHaveLength(1);
    expect(quePasa({ url: URL_, ...r }).aviso).toContain("no deja pasar robots");
  });

  it("la de un juego que no está en el selector se avisa", () => {
    expect(quePasa({ url: URL_, estado: 404, motivo: "respondió 404", juego: "trueque", seVe: false }).aviso).toContain("fuera del selector");
  });

  it("solo lo que puede volver solo se vuelve a preguntar", () => {
    expect([500, 502, 503, 504, 522].every((estado) => esDeUnRato({ estado }))).toBe(true);
    expect([400, 401, 403, 404, 410, 429].some((estado) => esDeUnRato({ estado }))).toBe(false);
    expect(esDeUnRato({ codigo: "ENOTFOUND" })).toBe(false);
  });
});
