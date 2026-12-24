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
