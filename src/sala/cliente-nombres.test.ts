import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAZO_DE_LA_PANTALLA_MS } from "../con-espera";
import { nombresEnSala, type Sala } from "./cliente";

/** Leer a los últimos antes de cerrar el QR: quien cierra espera esta respuesta, así que siempre tiene que llegar una. */
const sala: Sala = { id: "AbCd1234", token: "t".repeat(22), clave: "c".repeat(22), vence: 0, servicio: "http://sala.test" };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("los nombres que tiene la sala", () => {
  it("si la respuesta llega a medias, al vencer el plazo vale lo mismo que sin señal", async () => {
    let dice: unknown = "esperando";
    const aMedias = { ok: true, status: 200, json: () => new Promise(() => undefined) } as unknown as Response;
    void nombresEnSala(sala, { fetch: async () => aMedias }).then((r) => (dice = r));
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_PANTALLA_MS - 1);
    expect(dice).toBe("esperando");
    await vi.advanceTimersByTimeAsync(1);
    expect(dice).toBeNull();
  });

  it("una sala que ya no está no tiene ninguno, y con un error no se sabe", async () => {
    const con = (status: number, cuerpo: unknown) => nombresEnSala(sala, { fetch: async () => new Response(JSON.stringify(cuerpo), { status }) });
    expect([await con(404, {}), await con(503, {}), await con(200, [{ n: 1, d: "x" }])]).toEqual([[], null, [{ n: 1, d: "x" }]]);
  });
});
