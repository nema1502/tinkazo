import { inspect } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { TinkazoError, Tinkazo, keySigner } from "./index";
import type { SealOptions } from "./types";

/**
 * El sorteo entero contra una red de mentira (`packages/pruebas/red-de-mentira.ts`): el mismo camino que contra la de verdad, sin
 * salir de la máquina y sin esperar.
 */

let red: RedDeMentira;
beforeEach(() => {
  red = redDeMentira();
});
const conectar = (op: Parameters<typeof Tinkazo.connect>[0] = {}): Promise<Tinkazo> => Tinkazo.connect({ fetch: red.fetch, ...op }, { clock: red.clock });
const comprobar = (r: string) => Tinkazo.verify(r, { fetch: red.fetch }, { clock: red.clock });
const PEDIDO: SealOptions = { what: "3 entradas para el taller", people: ["Ana Quispe", "Beto Rojas", "Carla Paz", "Nora Vega", "Elsa Ruiz"], winners: 3 };
const falla = async (p: Promise<unknown>): Promise<TinkazoError> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(TinkazoError);
    return e as TinkazoError;
  }
  throw new Error("tenía que fallar");
};

const host = (p: { url: string }): string => new URL(p.url).host;
/** Con los plazos de verdad y sin esperarlos: el reloj de la máquina corre solo, de a un segundo. */
async function sinEsperar<T>(hacer: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  try {
    let listo = false;
    const p = hacer().finally(() => (listo = true));
    p.catch(() => undefined);
    while (!listo) await vi.advanceTimersByTimeAsync(1_000);
    return await p;
  } finally {
    vi.useRealTimers();
  }
}

describe("un sorteo de punta a punta", () => {
  it("sella, espera, saca a tres personas distintas y el comprobante da bien", async () => {
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    expect(sealed).toMatchObject({ id: "1", network: "testnet", what: PEDIDO.what, count: 5, entries: 5, winners: 3, alternates: 0 });
    // El número que decide sale después del sello, y nadie lo eligió.
    expect(sealed.drawsAt.getTime() - sealed.sealedAt.getTime()).toBeGreaterThanOrEqual(30_000);
    expect((await comprobar(sealed.receipt)).status).toBe("pending");

    const pasos: string[] = [];
    const result = await sealed.draw({ onProgress: (p) => pasos.push(p.step) });
    expect(new Set(pasos)).toEqual(new Set(["waiting", "number", "recording"]));
    expect(result.winners.map((w) => w.place)).toEqual([1, 2, 3]);
    expect(new Set(result.winners.map((w) => w.name)).size).toBe(3);
    for (const w of result.winners) expect(w.name).not.toContain("(");

    const url = new URL(result.receipt);
    expect(url.origin).toBe("https://tinkazo.app");
    expect(url.pathname).toBe("/verificar.html");
    const v = await comprobar(result.receipt);
    expect(v).toMatchObject({ status: "valid", valid: true, problems: [], what: PEDIDO.what, id: "1", count: 5, entries: 5 });
    expect(v.winners).toEqual(result.winners);
  });

  it("lo que se manda a la red no lleva ningún nombre", async () => {
    const tinkazo = await conectar();
    await (await tinkazo.seal(PEDIDO)).draw();
    const mandado = red.pedidos.map((p) => `${p.url} ${p.cuerpo} ${Buffer.from(p.cuerpo.match(/"transaction":"([^"]+)"/)?.[1] ?? "", "base64").toString("latin1")}`).join("\n");
    expect(mandado).not.toMatch(/quispe|rojas|carla|vega|ruiz/i);
    expect(mandado).toContain("3 entradas para el taller");
  });

  it("suplentes: vienen después de quienes ganan, en orden, y se leen del comprobante", async () => {
    const tinkazo = await conectar({ language: "es" });
    const result = await (await tinkazo.seal({ ...PEDIDO, winners: 2, alternates: 2 })).draw();
    expect(red.sorteos[0]!.meta).toBe("3 entradas para el taller (ganan las primeras 2 personas distintas, las 2 siguientes son suplentes)");
    expect(result.alternates).toHaveLength(2);
    expect(new Set([...result.winners, ...result.alternates].map((w) => w.name)).size).toBe(4);
    const v = await comprobar(result.receipt);
    expect(v.winners).toEqual(result.winners);
    expect(v.alternates).toEqual(result.alternates);
  });

  it("el orden completo: todas las personas, una vez, y la página lo reconoce", async () => {
    const tinkazo = await conectar({ language: "es" });
    const result = await (await tinkazo.seal({ what: "quién expone primero", people: ["Ana", "Beto", "Nora", "Elsa"], order: true })).draw();
    expect(result.winners.map((w) => w.name).sort()).toEqual(["Ana", "Beto", "Elsa", "Nora"]);
    expect(result.what).toBe("Turnos: quién expone primero");
    expect(new URL(result.receipt).searchParams.get("modo")).toBe("turnos");
    expect((await comprobar(result.receipt)).valid).toBe(true);
  });

  it("con más participaciones gana una sola persona, y el comprobante la nombra sin la marca", async () => {
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal({ what: "Una polera", people: ["Ana Quispe", { name: "Carla Paz", entries: 3 }, "Nora Vega"], winners: 1 });
    expect(sealed).toMatchObject({ count: 3, entries: 5, winners: 1 });
    const result = await sealed.draw();
    expect(result.winners).toHaveLength(1);
    expect(result.winners[0]!.name).not.toContain("(");
    expect(new URL(result.receipt).searchParams.get("modo")).toBe("varias");
    expect((await comprobar(result.receipt)).winners).toEqual(result.winners);
  });

  it("la página nombra a una persona por lugar sorteado: son las mismas que dice el paquete, ni una más", async () => {
    const { decodeProof } = await import("../../../src/protocol/proof");
    const { nombreDePersona } = await import("../../../src/participaciones");
    const varias = [{ name: "Ana", entries: 4 }, { name: "Beto", entries: 2 }, "Nora", "Elsa"];
    const sueltas = ["Ana", "Beto", "Nora", "Elsa"];
    const tinkazo = await conectar();
    const pedidos: Omit<SealOptions, "what">[] = [
      { people: sueltas, winners: 3 },
      { people: sueltas, winners: 1, alternates: 2 },
      { people: sueltas, order: true },
      { people: varias, winners: 1 },
      { people: varias, winners: 5, sameCanWinTwice: true },
    ];
    for (const [i, pedido] of pedidos.entries()) {
      const r = await (await tinkazo.seal({ what: `Premio ${i}`, ...pedido })).draw();
      const { names } = await decodeProof(new URL(r.receipt).hash.slice(1));
      const enLaPagina = red.sorteos[i]!.draw!.winners.map((w) => nombreDePersona(names[w]!));
      expect([...r.winners, ...r.alternates].map((w) => w.name), JSON.stringify(pedido)).toEqual(enLaPagina);
    }
    for (const pedido of [{ winners: 2 }, { winners: 1, alternates: 1 }, { order: true }]) {
      const e = await falla(tinkazo.seal({ what: "Premio", people: varias, ...pedido }));
      expect(e.code, JSON.stringify(pedido)).toBe("option-invalid");
    }
    expect(red.sorteos).toHaveLength(pedidos.length);
  });

  it("si se pide, la misma persona puede ganar más de una vez", async () => {
    const tinkazo = await conectar();
    const result = await (await tinkazo.seal({ what: "Vales", people: [{ name: "Ana", entries: 10 }, "Beto"], winners: 11, sameCanWinTwice: true })).draw();
    expect(result.winners.filter((w) => w.name === "Ana")).toHaveLength(10);
    expect((await comprobar(result.receipt)).winners).toEqual(result.winners);
  });
});

it("un sorteo sellado en la página con un texto que parece una regla nombra a todos los que la página nombra", async () => {
  const { bytesToHex } = await import("../../../src/protocol/quicknet");
  const { listHash } = await import("../../../src/protocol/canonical");
  const { decodeProof } = await import("../../../src/protocol/proof");
  const { receiptLink } = await import("./receipt");
  // Con el comprobante de un sorteo de verdad se arma el del otro: la misma gente, dos lugares y ese texto.
  const mio = await (await (await conectar()).seal(PEDIDO)).draw();
  const { dtx, stx, ...proof } = await decodeProof(new URL(mio.receipt).hash.slice(1));
  const meta = "Dos vales (gana la primera persona)";
  const id = red.sellarAfuera({ listHash: bytesToHex(listHash(proof.names)), count: 5, numWinners: 2, meta });
  await red.clock.sleep(200_000);
  red.grabarAfuera(id);
  const s = red.sorteos[id - 1]!;
  const v = await comprobar(await receiptLink({ ...proof, id: String(id), prize: meta, round: s.round, sealedAt: s.sealedAt, signature: s.draw!.signature }, 2));
  expect(v).toMatchObject({ status: "valid", what: meta });
  expect(v.winners.map((w) => w.name)).toEqual(s.draw!.winners.map((w) => proof.names[w]));
  expect(v.winners).toHaveLength(2);
});

it("un comprobante sin sello nombra a las mismas personas que la página: a todas las que ganaron", async () => {
  const { select } = await import("../../../src/protocol/select");
  const { randomnessOf } = await import("../../../src/protocol/quicknet");
  const { listHash } = await import("../../../src/protocol/canonical");
  const { receiptLink } = await import("./receipt");
  const { decodeProof } = await import("../../../src/protocol/proof");
  const { signature, round, names, sealedAt } = await decodeProof(new URL((await (await (await conectar()).seal(PEDIDO)).draw()).receipt).hash.slice(1));
  const libre = { v: 2, names, round, sealedAt, signature } as Parameters<typeof receiptLink>[0];
  const salen = (k: number): string[] => select(randomnessOf(signature!), listHash(names), names.length, k).map((i) => names[i]!);
  for (const [mas, k] of [[{ numWinners: 3 }, 3], [{ prize: "1.er premio: Bici, 2.º premio: Termo" }, 2], [{}, 1]] as const) {
    const v = await comprobar(await receiptLink({ ...libre, ...mas }, k));
    expect(v.status).toBe("not-sealed");
    expect(v.winners.map((w) => w.name), JSON.stringify(mas)).toEqual(salen(k));
  }
});

describe("el número público", () => {
  const colgado = (cuales: (h: string) => boolean): typeof fetch =>
    ((url: string, init: RequestInit) => (cuales(new URL(url).host) ? new Promise(() => undefined) : red.fetch(url, init))) as unknown as typeof fetch;
  const esFaro = (h: string): boolean => h.endsWith("drand.sh") || h === "drand.cloudflare.com";

  it("si el primer relay toma el pedido y no contesta nunca, el sorteo y la comprobación siguen con otro", async () => {
    const fetch = colgado((h) => h === "api.drand.sh");
    const sealed = await (await conectar({ fetch })).seal(PEDIDO);
    const result = await sinEsperar(() => sealed.draw());
    expect(result.winners).toHaveLength(3);
    // El de antes del sorteo no trae la firma: hay que pedirla.
    const v = await sinEsperar(() => Tinkazo.verify(sealed.receipt, { fetch }, { clock: red.clock }));
    expect(v).toMatchObject({ status: "valid", winners: result.winners });
  });

  it("si no contesta ninguno, se dice, y después se termina el mismo sorteo", async () => {
    let caidos = true;
    const fetch = colgado((h) => caidos && esFaro(h));
    const sealed = await (await conectar({ fetch })).seal(PEDIDO);
    expect((await sinEsperar(() => falla(sealed.draw()))).code).toBe("number-late");
    await red.clock.sleep(5_000);
    expect((await sinEsperar(() => Tinkazo.verify(sealed.receipt, { fetch }, { clock: red.clock }))).status).toBe("unreachable");
    caidos = false;
    expect((await sealed.draw()).winners).toHaveLength(3);
    expect(red.sorteos).toHaveLength(1);
  });

  it.each([
    ["está caído", new Response("{}", { status: 500 })],
    ["contesta otra firma", undefined],
  ])("si el primer relay %s, se le pide a los demás", async (_, contesta) => {
    const { default: firmas } = await import("../../pruebas/firmas.json");
    const fetch = (async (url: string, init: RequestInit) => {
      const u = new URL(url);
      if (u.host !== "api.drand.sh") return red.fetch(url, init);
      return contesta?.clone() ?? new Response(JSON.stringify({ round: Number(u.pathname.split("/").at(-1)), signature: firmas.firmas[0] }));
    }) as unknown as typeof globalThis.fetch;
    const result = await (await (await conectar({ fetch })).seal(PEDIDO)).draw();
    expect(result.winners).toHaveLength(3);
    // Uno por vez: no se les pide a todos en cada vuelta.
    expect(red.pedidos.filter((p) => esFaro(host(p))).length).toBeLessThan(4);
  });
});

describe("retomar y no repetir", () => {
  it("se retoma por el comprobante, por el número y por la transacción, y da lo mismo", async () => {
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    const otro = await conectar();
    const result = await (await otro.resume(sealed.receipt)).draw();
    const people = [...PEDIDO.people].reverse();
    for (const ref of [sealed.id, sealed.transaction as string]) {
      const r = await (await otro.resume(ref, { people })).draw();
      expect(r.winners).toEqual(result.winners);
    }
    expect((await falla(otro.resume(sealed.id))).code).toBe("option-invalid");
    expect((await falla(otro.resume(sealed.id, { people: ["Ana", "Beto"] }))).code).toBe("list-mismatch");
    expect((await falla(otro.resume("99", { people }))).code).toBe("draw-not-found");
    expect((await falla(otro.resume("hola"))).code).toBe("receipt-unreadable");
    expect(red.sorteos).toHaveLength(1);
  });

  it("si otra persona ya grabó el resultado, se usa ese", async () => {
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    red.antes = (p) => {
      if (p.metodo === "simulateTransaction" && !red.sorteos[0]!.draw) red.grabarAfuera(1);
    };
    const result = await sealed.draw();
    expect(result.transaction).toBeUndefined();
    expect((await comprobar(result.receipt)).valid).toBe(true);
  });

  it("dos llamadas a la vez son un solo sorteo", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const [a, b] = await Promise.all([sealed.draw(), sealed.draw()]);
    expect(a).toBe(b);
  });

  it("quien cancela su llamada no le corta el sorteo a los demás, y el trabajo se frena cuando no queda nadie", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const [uno, dos] = [new AbortController(), new AbortController()];
    const vio: string[] = [];
    const primera = falla(sealed.draw({ signal: uno.signal, onProgress: () => uno.abort() }));
    const segunda = sealed.draw({ onProgress: (p) => vio.push(p.step) });
    // Una que falla al contar cómo va es cosa suya.
    const rota = sealed.draw({ onProgress: () => { throw new Error("mía"); } });
    await expect(rota).rejects.toThrow("mía");
    expect((await primera).code).toBe("cancelled");
    expect((await segunda).winners).toHaveLength(3);
    expect(new Set(vio)).toEqual(new Set(["waiting", "number", "recording"]));

    const otro = await (await conectar()).seal({ ...PEDIDO, people: ["Ana", "Beto", "Nora"], winners: 1 });
    const espera = Promise.all([uno, dos].map((_, i) => falla(otro.draw({ signal: [dos.signal, AbortSignal.any([dos.signal])][i]!, onProgress: () => dos.abort() }))));
    expect((await espera).map((e) => e.code)).toEqual(["cancelled", "cancelled"]);
    await new Promise((r) => setTimeout(r, 30));
    const pedidos = red.pedidos.length;
    await new Promise((r) => setTimeout(r, 30));
    expect(red.pedidos).toHaveLength(pedidos);
    expect(red.sorteos[1]!.draw).toBeUndefined();
    expect((await falla(otro.draw({ signal: dos.signal }))).code).toBe("cancelled");
    expect((await otro.draw()).winners).toHaveLength(1);
  });

  it("la misma lista sellada antes se encuentra, aunque la haya sellado otra cuenta y venga en otro orden", async () => {
    const tinkazo = await conectar();
    expect(await tinkazo.earlier(PEDIDO.people)).toEqual([]);
    await tinkazo.seal(PEDIDO);
    const otro = await conectar();
    const antes = await otro.earlier([...PEDIDO.people].reverse());
    expect(antes).toHaveLength(1);
    expect(antes[0]).toMatchObject({ id: "1", what: PEDIDO.what, drawn: false, organizer: tinkazo.address });
    expect(await otro.earlier(["Otra", "Gente"])).toEqual([]);
  });
});

describe("cuando algo falla", () => {
  it("si se pierde la respuesta del envío, no se sella dos veces", async () => {
    const tinkazo = await conectar();
    let perdidas = 0;
    red.despues = (p) => {
      if (p.metodo === "sendTransaction" && perdidas++ === 0) throw new TypeError("fetch failed");
    };
    const sealed = await tinkazo.seal(PEDIDO);
    expect(sealed.id).toBe("1");
    expect(red.sorteos).toHaveLength(1);
  });

  it("si la red se cae después de mandar, dice cuál es la transacción y con ella se retoma", async () => {
    const tinkazo = await conectar();
    let caida = false;
    red.antes = () => {
      if (caida) throw new TypeError("fetch failed");
    };
    red.despues = (p) => {
      if (p.metodo === "sendTransaction") caida = true;
    };
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e.code).toBe("seal-unconfirmed");
    red.antes = () => undefined;
    red.despues = () => undefined;
    const sealed = await tinkazo.resume(e.details.transaction as string, { people: PEDIDO.people });
    expect(sealed.id).toBe("1");
    expect(red.sorteos).toHaveLength(1);
  });

  it.each([
    ["con un corte", () => { throw new TypeError("fetch failed"); }],
    ["con la red llena", () => 429],
  ])("si el sello entró y falla la lectura %s, el error trae la transacción y con ella se retoma", async (_, falle) => {
    const tinkazo = await conectar();
    // Solo falla leer el sorteo: la transacción ya se confirmó.
    red.antes = (p) => (p.metodo === "getLedgerEntries" && red.sorteos.length ? falle() : undefined);
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e.code).toBe("seal-unconfirmed");
    expect(e.details).toEqual({ transaction: expect.stringMatching(/^[0-9a-f]{64}$/), id: "1" });
    red.antes = () => undefined;
    expect((await tinkazo.resume(e.details.transaction as string, { people: PEDIDO.people })).id).toBe("1");
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it("con nombres repetidos, el error dice con qué se retoma, y así como lo dice anda", async () => {
    const tinkazo = await conectar();
    const people = [...PEDIDO.people, "ana quispe"];
    red.antes = (p) => (p.metodo === "getLedgerEntries" && red.sorteos.length ? 503 : undefined);
    const e = await falla(tinkazo.seal({ ...PEDIDO, people, repeated: "once" }));
    expect(e.fix).toContain('resume(transaction, { people, repeated: "once" })');
    red.antes = () => undefined;
    const { transaction, repeated } = e.details as { transaction: string; repeated: "once" };
    expect((await tinkazo.resume(transaction, { people, repeated })).id).toBe("1");
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it("de una transacción que la red ya olvidó dice desde cuándo se acuerda", async () => {
    const tinkazo = await conectar();
    const { transaction, sealedAt } = await tinkazo.seal(PEDIDO);
    const mirar = async (hash: string) => (await falla(tinkazo.resume(hash, { people: PEDIDO.people }))).details as { status: string; knownSince: Date };
    const nunca = await mirar("0".repeat(64));
    expect(nunca.status).toBe("NOT_FOUND");
    expect(nunca.knownSince.getTime()).toBeLessThan(sealedAt.getTime());
    await red.clock.sleep(8 * 24 * 3_600_000);
    const vieja = await mirar(transaction as string);
    expect(vieja.status).toBe("NOT_FOUND");
    expect(vieja.knownSince.getTime()).toBeGreaterThan(sealedAt.getTime());
    expect((await tinkazo.earlier(PEDIDO.people))[0]).toMatchObject({ id: "1" });
  });

  it("si la respuesta empieza y no termina, se corta igual: al cancelar, y a los 15 segundos", async () => {
    const { Chain } = await import("./chain");
    let pedidos = 0;
    // Las cabeceras llegan y el cuerpo no, y encima no le hace caso a la señal.
    const colgada = (async () => (pedidos++, new Response(new ReadableStream({}), { status: 200 }))) as unknown as typeof fetch;
    const chain = new Chain("testnet", colgada, { now: () => 0, sleep: async () => undefined });
    const control = new AbortController();
    const cortada = falla(chain.syncClock(control.signal));
    setTimeout(() => control.abort(), 5);
    expect((await cortada).code).toBe("cancelled");
    expect(pedidos).toBe(1);

    vi.useFakeTimers();
    try {
      const sola = falla(chain.syncClock());
      await vi.advanceTimersByTimeAsync(46_000);
      expect((await sola).code).toBe("network-down");
      expect(pedidos).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si se cancela con el sello en camino, también", async () => {
    const tinkazo = await conectar();
    const control = new AbortController();
    red.despues = (p) => {
      if (p.metodo === "sendTransaction") control.abort();
    };
    const e = await falla(tinkazo.seal({ ...PEDIDO, signal: control.signal }));
    expect(e).toMatchObject({ code: "cancelled", details: { transaction: expect.stringMatching(/^[0-9a-f]{64}$/) } });
  });

  it("sin red no sella nada y lo dice", async () => {
    const tinkazo = await conectar();
    red.antes = () => 503;
    expect((await falla(tinkazo.seal(PEDIDO))).code).toBe("network-down");
    expect(red.sorteos).toHaveLength(0);
  });

  it("un margen que no alcanza se vuelve a intentar con otra ronda, y queda un solo sello", async () => {
    const tinkazo = await conectar();
    let primera = true;
    red.antes = (p) => {
      if (p.metodo === "simulateTransaction" && primera) {
        primera = false;
        void red.clock.sleep(15_000);
      }
    };
    await tinkazo.seal(PEDIDO);
    expect(red.sorteos).toHaveLength(1);
  });

  it("espera al número aunque tarde en salir", async () => {
    red.demoraDelFaro = 8;
    const result = await (await (await conectar()).seal(PEDIDO)).draw();
    expect(result.winners).toHaveLength(3);
  });

  it("se puede cancelar mientras espera, y seguir después", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const control = new AbortController();
    const e = await falla(sealed.draw({ signal: control.signal, onProgress: () => control.abort() }));
    expect(e.code).toBe("cancelled");
    expect((await sealed.draw()).winners).toHaveLength(3);
  });

  it("nadie elige la ronda ni pasa una opción que no existe", async () => {
    const tinkazo = await conectar();
    for (const demas of [{ round: 5 }, { lead: 1 }, { seed: "x" }]) {
      expect((await falla(tinkazo.seal({ ...PEDIDO, ...demas } as SealOptions))).code).toBe("option-unknown");
    }
    expect((await falla(tinkazo.seal({ ...PEDIDO, what: " " }))).code).toBe("what-invalid");
    expect((await falla(tinkazo.seal({ ...PEDIDO, what: "x".repeat(200) }))).code).toBe("what-invalid");
    expect((await falla(tinkazo.seal({ ...PEDIDO, what: "X (the first 1 different people win)" }))).code).toBe("what-invalid");
    expect((await falla(tinkazo.seal({ ...PEDIDO, winners: 0 }))).code).toBe("winners-invalid");
    expect(red.sorteos).toHaveLength(0);
  });

  it("en la red principal todavía no sella, y dice dónde", async () => {
    const e = await falla(conectar({ network: "mainnet" }));
    expect(e.code).toBe("network-not-ready");
    expect(e.fix).toContain("tinkazo.app");
    expect(red.pedidos).toEqual([]);
  });

  it("un comprobante tocado no da bien, y no dice que alguien ganó", async () => {
    const { decodeFragment, encodeFragment } = await import("../../../src/protocol/proof");
    const result = await (await (await conectar()).seal(PEDIDO)).draw();
    const [antes, fragmento] = result.receipt.split("#") as [string, string];
    const proof = (await decodeFragment(fragmento)) as { names: string[] };
    const v = await comprobar(`${antes}#${await encodeFragment({ ...proof, names: proof.names.map((n) => (n === "Ana Quispe" ? "Zoe Otra" : n)) })}`);
    expect(v.status).toBe("invalid");
    expect(v.problems.map((p) => p.code)).toContain("list-changed");
    expect(v.winners).toEqual([]);
  });
});

describe("varios a la vez y con el reloj corrido", () => {
  it("varios sellos a la vez en la misma cuenta entran todos, y después se sortean todos", async () => {
    const tinkazo = await conectar();
    const sellados = await Promise.all(Array.from({ length: 6 }, (_, i) => tinkazo.seal({ ...PEDIDO, what: `Premio ${i}`, people: PEDIDO.people.map((p) => `${p as string} ${i}`) })));
    expect(new Set(sellados.map((s) => s.id)).size).toBe(6);
    // Cada una se armó una sola vez: ninguna chocó con otra.
    expect(red.pedidos.filter((p) => p.metodo === "simulateTransaction")).toHaveLength(6);
    const listos = await Promise.all(sellados.map((s) => s.draw()));
    for (const r of listos) expect(r.winners).toHaveLength(3);
    expect(red.sorteos.every((s) => s.draw)).toBe(true);
  }, 30_000);

  it("quien cancela mientras espera su turno se va enseguida, y los demás siguen", async () => {
    const tinkazo = await conectar();
    const control = new AbortController();
    red.antes = (p) => {
      if (p.metodo === "simulateTransaction") control.abort();
    };
    const [uno, dos, tres] = await Promise.allSettled([
      tinkazo.seal(PEDIDO),
      tinkazo.seal({ ...PEDIDO, what: "Otro", signal: control.signal }),
      tinkazo.seal({ ...PEDIDO, what: "El tercero" }),
    ]);
    expect([uno.status, dos.status, tres.status]).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect((dos as PromiseRejectedResult).reason).toMatchObject({ code: "cancelled", details: {} });
    expect(red.sorteos.map((s) => s.meta)).toEqual([PEDIDO.what, "El tercero"]);
    expect(red.pedidos.filter((p) => p.metodo === "simulateTransaction")).toHaveLength(2);
  });

  it.each([-600, 600])("con el reloj de la máquina corrido %i segundos, uno retomado se sortea y se graba", async (corrido) => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const clock = { ...red.clock, now: () => red.clock.now() + corrido * 1000 };
    const otro = await Tinkazo.connect({ fetch: red.fetch }, { clock });
    const result = await (await otro.resume(sealed.receipt)).draw();
    expect(result.transaction).toBeTruthy();
    expect(red.sorteos[0]!.draw).toBeTruthy();
    // La espera es la de verdad: ni se corta antes ni dura lo que está corrido el reloj.
    expect(red.clock.now() / 1000 - sealed.drawsAt.getTime() / 1000).toBeLessThan(60);
  });

  it("si la red no contesta la hora al empezar, espera igual y la vuelve a mirar", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const otro = await Tinkazo.connect({ fetch: red.fetch }, { clock: { ...red.clock, now: () => red.clock.now() - 90_000 } });
    const retomado = await otro.resume(sealed.receipt);
    let veces = 0;
    red.antes = (p) => (p.metodo === "getLatestLedger" && veces++ < 3 ? 503 : undefined);
    expect((await retomado.draw()).winners).toHaveLength(3);
    expect(veces).toBeGreaterThan(3);
  });

  it("anda con el fetch de un navegador, que no se deja llamar desde otro objeto", async () => {
    const delicado = function (this: unknown, ...a: Parameters<typeof fetch>): Promise<Response> {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return red.fetch(...a);
    } as typeof fetch;
    const result = await (await (await conectar({ fetch: delicado })).seal(PEDIDO)).draw();
    expect((await Tinkazo.verify(result.receipt, { fetch: delicado }, { clock: red.clock })).valid).toBe(true);
    const viejo = red.sorteos[0]!;
    expect(viejo.draw).toBeTruthy();
  });
});

describe("quien firma", () => {
  const llave = Keypair.random();

  it("la llave no se ve en la consola, ni en JSON, ni en un error", async () => {
    const signer = keySigner(llave.secret());
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    const tinkazo = await conectar({ signer });
    expect(tinkazo.address).toBe(llave.publicKey());
    const sealed = await tinkazo.seal(PEDIDO);
    for (const x of [signer, tinkazo, sealed]) expect(inspect(x, { depth: 9, showHidden: true }) + JSON.stringify(x)).not.toContain(llave.secret());
    try {
      keySigner(`${llave.secret()}X`);
      throw new Error("tenía que fallar");
    } catch (e) {
      expect(inspect(e, { depth: 9 })).not.toContain(llave.secret());
    }
  });

  /** Una billetera: la persona tarda en leer y aprobar. */
  async function billetera(tarda: () => Promise<unknown>) {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    const bueno = keySigner(llave.secret());
    const pedidas: string[] = [];
    const tinkazo = await conectar({
      signer: {
        getAddress: () => llave.publicKey(),
        signTransaction: async (xdr, op) => {
          pedidas.push(xdr);
          await tarda();
          return bueno.signTransaction(xdr, op);
        },
      },
    });
    return { tinkazo, pedidas };
  }
  const mandadas = (): number => red.pedidos.filter((p) => p.metodo === "sendTransaction").length;

  it("con una billetera hay tiempo de leer y aprobar: una firma para sellar y una para el resultado", async () => {
    const { tinkazo, pedidas } = await billetera(() => red.clock.sleep(85_000));
    const sealed = await tinkazo.seal(PEDIDO);
    expect(pedidas).toHaveLength(1);
    expect((await sealed.draw()).winners).toHaveLength(3);
    expect(pedidas).toHaveLength(2);
    expect(red.sorteos).toHaveLength(1);
    // Con una llave no hace falta esperar a nadie: el número sale enseguida.
    const rapido = await (await conectar({ signer: keySigner(llave.secret()) })).seal({ ...PEDIDO, what: "Otro" });
    expect(rapido.drawsAt.getTime() - rapido.sealedAt.getTime()).toBeLessThan(60_000);
  });

  it("si tarda más, se dice por qué, y la billetera no se abre de nuevo sola", async () => {
    let tarda = 200_000;
    const { tinkazo, pedidas } = await billetera(() => red.clock.sleep(tarda));
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-rejected", details: { reason: "signed-late" }, message: expect.stringContaining("The signature took too long"), fix: expect.stringContaining("within 90 seconds") });
    expect([pedidas.length, mandadas(), red.sorteos.length]).toEqual([1, 0, 0]);
    tarda = 0;
    const sealed = await tinkazo.seal(PEDIDO);
    tarda = 200_000;
    const d = await falla(sealed.draw());
    expect(d).toMatchObject({ code: "draw-rejected", details: { reason: "signed-late" }, fix: expect.stringContaining("the winners cannot change") });
    expect([pedidas.length, mandadas()]).toEqual([3, 1]);
    tarda = 0;
    expect((await sealed.draw()).winners).toHaveLength(3);
  });

  it("si cierra la ventana y la billetera no contesta nunca, también termina, y se puede cancelar", async () => {
    const { tinkazo } = await billetera(() => new Promise(() => undefined));
    expect((await sinEsperar(() => falla(tinkazo.seal(PEDIDO)))).details).toEqual({ reason: "signed-late" });
    const control = new AbortController();
    const cortada = falla(tinkazo.seal({ ...PEDIDO, signal: control.signal }));
    setTimeout(() => control.abort(), 50);
    expect((await cortada).code).toBe("cancelled");
    expect(mandadas()).toBe(0);
  });

  it("si devuelve otra transacción, no se manda", async () => {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    let guardada = "";
    const bueno = keySigner(llave.secret());
    const tinkazo = await conectar({
      signer: {
        getAddress: () => ({ address: llave.publicKey() }),
        signTransaction: async (xdr, op) => {
          const firmada = (await bueno.signTransaction(xdr, op)) as string;
          const devuelve = guardada || firmada;
          guardada ||= firmada;
          return { signedTxXdr: devuelve };
        },
      },
    });
    const sealed = await tinkazo.seal(PEDIDO);
    expect((await falla(sealed.draw())).code).toBe("signer-failed");
    expect(red.sorteos[0]!.draw).toBeUndefined();
  });

  it("todo lo que falla al conectar es un error con su código y qué hacer", async () => {
    const buena = llave.publicKey();
    const signTransaction = async (x: string): Promise<string> => x;
    const casos: [unknown, string][] = [
      [{ signer: { getAddress: async () => { throw new Error("User declined access"); }, signTransaction } }, "signer-failed"],
      [{ signer: { getAddress: () => `${buena.slice(0, -1)}${buena.endsWith("A") ? "B" : "A"}`, signTransaction } }, "signer-failed"],
      [{ signer: { getAddress: () => undefined, signTransaction } }, "signer-failed"],
      [{ signer: {} }, "signer-failed"],
      [{ language: "fr" }, "option-invalid"],
    ];
    for (const [op, code] of casos) {
      const e = await falla(conectar(op as Parameters<typeof conectar>[0]));
      expect(e.code).toBe(code);
      expect(e.fix).toBeTruthy();
    }
    vi.stubGlobal("fetch", red.fetch);
    expect((await Tinkazo.connect(null as never, { clock: red.clock })).network).toBe("testnet");
    vi.unstubAllGlobals();
    expect((await falla(Tinkazo.verify("nada", null as never))).code).toBe("receipt-unreadable");
  });

  it("una cuenta que no existe lo dice", async () => {
    const tinkazo = await conectar({ signer: keySigner(Keypair.random().secret()) });
    expect((await falla(tinkazo.seal(PEDIDO))).code).toBe("account-not-ready");
  });
});
