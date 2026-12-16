import { describe, expect, it } from "vitest";
import { type SalaDeCampana, dejarVolver, leerQuitadas } from "./campana-org";

/** Los dos pedidos de la vuelta de quitar a alguien, contra lo que contesta la sala. Con un `fetch` de mentira. */
const SALA: SalaDeCampana = {
  id: "AbCd1234",
  token: "T".repeat(22),
  clave: "C".repeat(22),
  vence: 1_900_000_000_000,
  servicio: "https://s.tinkazo.app",
  evento: "evento-uno",
  red: "testnet",
};

function con(estado: number | "caida", cuerpo?: unknown) {
  const pedidos: unknown[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    const h = init?.headers as Record<string, string>;
    pedidos.push([init?.method ?? "GET", url, h.Authorization, init?.body, init?.cache]);
    if (estado === "caida") throw new Error("sin red");
    return new Response(cuerpo === undefined ? null : typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status: estado });
  }) as unknown as typeof fetch;
  return { dep: { fetch: f }, pedidos };
}

describe("a quiénes se quitó", () => {
  it("lo pide con el token y sin caché, y deja afuera lo que no se entiende", async () => {
    const m = con(200, {
      quitadas: [{ cuenta: "GA", motivo: "evento", n: 3, d: "XX" }, { cuenta: "GB", motivo: "nuevo" }, { cuenta: "GC", motivo: "pidio", n: 1.5, d: "YY" }, 7, null, { motivo: "otro" }],
    });
    expect(await leerQuitadas(SALA, m.dep)).toEqual([
      { cuenta: "GA", motivo: "evento", n: 3, d: "XX" },
      { cuenta: "GB", motivo: "otro" },
      { cuenta: "GC", motivo: "pidio" },
    ]);
    expect(m.pedidos).toEqual([["GET", "https://s.tinkazo.app/v1/sala/AbCd1234/campana/quitadas", `Bearer ${SALA.token}`, undefined, "no-store"]]);
  });

  it("una sala de antes, sin la ruta, y cualquier falla son no se sabe: nunca una lista vacía ni un error", async () => {
    for (const m of [con(404, { error: "no-existe" }), con(403, { error: "token" }), con(500, "roto"), con(200, "no es json"), con(200, {}), con("caida")]) {
      expect(await leerQuitadas(SALA, m.dep)).toBeNull();
    }
  });
});

describe("dejar volver", () => {
  it("manda la cuenta con el token, y quien ya no estaba quitada cuenta como hecha", async () => {
    const m = con(204);
    expect(await dejarVolver(SALA, "GA", m.dep)).toBe(true);
    expect(m.pedidos).toEqual([["POST", "https://s.tinkazo.app/v1/sala/AbCd1234/campana/volver", `Bearer ${SALA.token}`, '{"cuenta":"GA"}', undefined]]);
    expect(await dejarVolver(SALA, "GA", con(404, { error: "no-esta" }).dep)).toBe(true);
  });

  it("cada falla vuelve con su motivo", async () => {
    expect(await dejarVolver(SALA, "GA", con(409, { error: "cerrada" }).dep)).toBe("cerrada");
    expect(await dejarVolver(SALA, "GA", con(429, { error: "llena" }).dep)).toBe("llena");
    expect(await dejarVolver(SALA, "GA", con(429, { error: "rapido" }).dep)).toBe("rechazo");
    expect(await dejarVolver(SALA, "GA", con(403, { error: "token" }).dep)).toBe("token");
    expect(await dejarVolver(SALA, "GA", con(404, { error: "no-existe" }).dep)).toBe("no-existe");
    expect(await dejarVolver(SALA, "GA", con(500, "roto").dep)).toBe("red");
    expect(await dejarVolver(SALA, "GA", con("caida").dep)).toBe("red");
  });
});
