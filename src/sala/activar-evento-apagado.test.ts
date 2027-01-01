import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configDelEvento } from "../../workers/sala/src/activar";
import { CLIENTE_DE_GOOGLE, HORA_DE_LA_PRUEBA, montarMundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Con el precio o el tope de personas sin poner o mal escritos la sala no cobra ni activa nada: nunca se firma con un monto dudoso. La
 * pregunta pública de personas deja de decir cuánto cuesta, y entonces el panel tampoco ofrece pagar.
 */
const MAL: [string, Record<string, string>][] = [
  ["sin el precio", { EVENTO_EMPRESA_PRECIO: "" }],
  ["sin el tope de personas", { EVENTO_EMPRESA_PERSONAS: "" }],
  ["con el precio en cero", { EVENTO_EMPRESA_PRECIO: "0" }],
  ["con el precio con coma", { EVENTO_EMPRESA_PRECIO: "7,00" }],
  ["con un precio que no alcanza para el camino del retiro", { EVENTO_EMPRESA_PRECIO: "1.49" }],
  ["con más personas de las que admite una sala", { EVENTO_EMPRESA_PERSONAS: "301" }],
  ["con la activación apagada", { ACTIVAR_AL_PAGAR: "0" }],
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sin un precio bien escrito no se cobra ni se activa nada", () => {
  it.each(MAL)("%s", async (_como, variables) => {
    const m = await montarMundoDeActivar(variables, { campana: "personas" });
    m.horizon.pagos = [m.pagoCompleto("casa-andina-k7p2")];
    expect(configDelEvento(m.mundo.env as never)).toBeNull();
    const r = await m.activar({ texto: JSON.stringify(m.campana()), sesion: m.organizadora.token });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "apagada" });
    expect(m.horizon.cuentasMiradas).toEqual([]);
    const estado = await m.mundo.pedir("/v1/personas/estado");
    expect(await estado.json()).toEqual({ prendido: true, cliente: CLIENTE_DE_GOOGLE });
  });
});
