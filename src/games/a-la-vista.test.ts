import { afterEach, describe, expect, it, vi } from "vitest";

const pedido = vi.hoisted(() => ({ cual: "" }));
vi.mock("../state", () => ({ auditaCon: (clave: string) => pedido.cual === clave }));
import { dejarALaVista } from "./a-la-vista";

const dejado = (): unknown => (globalThis as unknown as { __aLaVista?: unknown }).__aLaVista;

describe("lo que un juego deja a la vista", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sin pedirlo no deja nada", () => {
    vi.stubGlobal("window", globalThis);
    pedido.cual = "nino";
    dejarALaVista(() => ({ vista: 1, entrada: 2 }));
    expect(dejado()).toBeUndefined();
  });

  it("con ?auditar=comprension deja lo último que se dibujó", () => {
    vi.stubGlobal("window", globalThis);
    vi.stubGlobal("__aLaVista", undefined);
    pedido.cual = "comprension";
    const loQueSeVe = () => ({ vista: 1, entrada: 2 });
    dejarALaVista(loQueSeVe);
    expect(dejado()).toBe(loQueSeVe);
  });
});
