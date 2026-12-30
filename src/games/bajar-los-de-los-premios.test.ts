import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../state";

const h = vi.hoisted(() => ({ internet: "bien" as "bien" | "sin" }));
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.internet }));

let pedidos: string[], falla: string;
const bajar = {
  respaldo: async (g: Game) => void pedidos.push(`respaldo ${g}`),
  juego: async (g: Game) => {
    pedidos.push(g);
    if (g === falla) throw new TypeError("Failed to fetch dynamically imported module");
  },
};
beforeEach(() => {
  vi.resetModules();
  h.internet = "bien";
  pedidos = [];
  falla = "";
});
const cargar = async () => (await import("./bajar-los-de-los-premios")).bajarLosDeLosPremios;

describe("los juegos de los premios que siguen bajan al sellar", () => {
  it("uno por juego, primero lo que se ve si el 3D no llega, y no se piden dos veces", async () => {
    const baja = await cargar();
    await baja(["sapo", "wheel", "sapo"], bajar);
    expect(pedidos).toEqual(["respaldo sapo", "respaldo wheel", "sapo", "wheel"]);
    await baja(["sapo", "wheel"], bajar);
    expect(pedidos).toHaveLength(4);
  });

  it("con internet cortado no se pide nada, y cuando vuelve sí", async () => {
    const baja = await cargar();
    h.internet = "sin";
    await baja(["sapo"], bajar);
    expect(pedidos).toEqual([]);
    h.internet = "bien";
    await baja(["sapo"], bajar);
    expect(pedidos).toEqual(["respaldo sapo", "sapo"]);
  });

  it("si uno no baja, los demás sí, y ese se vuelve a pedir", async () => {
    const baja = await cargar();
    falla = "sapo";
    await baja(["sapo", "wheel"], bajar);
    falla = "";
    pedidos = [];
    await baja(["sapo", "wheel"], bajar);
    expect(pedidos).toEqual(["respaldo sapo", "sapo"]);
  });
});
