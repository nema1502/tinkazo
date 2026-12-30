import { inspect } from "node:util";
import { Contract, FeeBumpTransaction, Keypair, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { TinkazoError, Tinkazo, keySigner } from "./index";
import type { SealOptions, Verification } from "./types";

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
    // Lo codificado se mira abierto, y una cuenta no se mira: entre letras al azar, cada tanto aparecía un nombre corto.
    const mandado = red.pedidos.map((p) => `${p.url} ${p.cuerpo}`.replace(/\bG[A-Z2-7]{55}\b/g, "").replace(/"([A-Za-z0-9+/=]{40,})"/g, (_, b: string) => Buffer.from(b, "base64").toString("latin1"))).join("\n");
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

  it("el texto de un orden se sella entero, o se dice que no entra: nunca recortado", async () => {
    const people = ["Ana", "Beto", "Nora", "Elsa"];
    const pedir = (what: string, language: "es" | "en") => conectar({ language }).then((t) => t.seal({ what, people, order: true }));
    for (const [language, palabra, entran] of [["es", "Turnos: ", 152], ["en", "Turns: ", 153]] as const) {
      expect(await falla(pedir("x".repeat(157), language)), language).toMatchObject({ code: "what-invalid", details: { room: entran } });
      expect(await falla(pedir("x".repeat(entran + 1), language)), language).toMatchObject({ code: "what-invalid" });
      expect(await falla(pedir(`${palabra}${"x".repeat(160)}`, language)), language).toMatchObject({ code: "what-invalid", details: { room: 160 } });
      expect(red.sorteos).toHaveLength(language === "es" ? 0 : 1);
      expect((await pedir("x".repeat(entran), language)).what).toBe(palabra + "x".repeat(entran));
    }
    // Ni recortado ni con otros signos: lo que se sella es lo que se escribió.
    expect((await pedir("½ hora cada quien", "es")).what).toBe("Turnos: ½ hora cada quien");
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

it("si al sorteo ya solo lo respalda el historial, el número que dice el enlace no se da por bueno", async () => {
  const { decodeProof } = await import("../../../src/protocol/proof");
  const { receiptLink } = await import("./receipt");
  const tinkazo = await conectar();
  const { receipt } = await (await tinkazo.seal(PEDIDO)).draw();
  await tinkazo.seal({ ...PEDIDO, what: "Otro" });
  const proof = await decodeProof(new URL(receipt).hash.slice(1));
  expect((await comprobar(receipt)).id).toBe("1");
  // El contrato ya no guarda ninguno de los dos.
  delete red.sorteos[0];
  delete red.sorteos[1];
  for (const id of ["1", "2"]) {
    const v = await comprobar(await receiptLink({ ...proof, id }, 3));
    expect(v, id).toMatchObject({ status: "valid", network: "testnet", what: PEDIDO.what });
    expect(v.id, id).toBeUndefined();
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
    expect((await falla(otro.resume("https://tinkazo.app/c/Ab12Cd34#aaaaaaaaaaaaaaaaaaaaaa"))).details.reason).toBe("short-link");
    expect(red.sorteos).toHaveLength(1);
  });

  it("un comprobante con dos nombres juntados en un renglón da la misma huella, y no se retoma: nombraría a otras personas", async () => {
    const { decodeProof } = await import("../../../src/protocol/proof");
    const { listHash } = await import("../../../src/protocol/canonical");
    const { receiptLink } = await import("./receipt");
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    const proof = await decodeProof(new URL(sealed.receipt).hash.slice(1));
    const [uno, dos, ...demas] = proof.names;
    const names = [`${uno}\n${dos}`, ...demas];
    expect(listHash(names)).toEqual(listHash(proof.names));
    const e = await falla(tinkazo.resume(await receiptLink({ ...proof, names }, 3)));
    expect(e).toMatchObject({ code: "receipt-unreadable", fix: expect.stringContaining("resume(id, { people })") });
    expect(`${e.message} ${e.fix}`).not.toMatch(/quispe|rojas/i);
    // Con la lista de quien organiza no hay duda, y el de verdad se retoma como siempre.
    expect((await tinkazo.resume(await receiptLink({ ...proof, names }, 3), { people: PEDIDO.people })).id).toBe("1");
    expect((await (await tinkazo.resume(sealed.receipt)).draw()).winners).toHaveLength(3);
  });

  it("la transacción que dice el comprobante pasa solo si la red confirma que selló ese sorteo: con una ajena, uno bien hecho daba falso", async () => {
    const { decodeProof } = await import("../../../src/protocol/proof");
    const { receiptLink } = await import("./receipt");
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    const otro = await tinkazo.seal({ ...PEDIDO, what: "Otra cosa" });
    const { stx, ...proof } = await decodeProof(new URL(sealed.receipt).hash.slice(1));
    const con = (dicha?: string) => receiptLink({ ...proof, ...(dicha ? { stx: dicha } : {}) }, 3);
    // La de otro sorteo, una inventada, y ninguna. De la inventada nadie dice nada: sigue escrita, y no se da por confirmada.
    for (const [dicha, queda] of [[otro.transaction, undefined], ["ab".repeat(32), "ab".repeat(32)], [undefined, undefined]]) {
      const receipt = await con(dicha);
      const retomado = await tinkazo.resume(receipt);
      expect(retomado.transaction).toBeUndefined();
      expect((await decodeProof(new URL(retomado.receipt).hash.slice(1))).stx).toBe(queda);
      expect(await comprobar((await Tinkazo.finish(receipt, { fetch: red.fetch }, { clock: red.clock })).receipt)).toMatchObject({ status: "valid", problems: [] });
    }
    // La que un nodo todavía no ve se vuelve a preguntar.
    let faltan = 2;
    red.contesta = (p) => (p.metodo === "getTransaction" && faltan-- > 0 ? { status: "NOT_FOUND", oldestLedgerCloseTime: "1" } : undefined);
    const bueno = await tinkazo.resume(await con(stx));
    expect([bueno.transaction, bueno.receipt]).toEqual([sealed.transaction, sealed.receipt]);
  });

  it("la de otro contrato no pasa aunque devuelva el mismo número, ni otra llamada al de Tinkazo: ese número lo puede devolver cualquiera", async () => {
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    const pedir = async (hash: string): Promise<Record<string, unknown>> =>
      ((await (await red.fetch("https://soroban-testnet.stellar.org", { method: "POST", body: JSON.stringify({ method: "getTransaction", params: { hash } }) })).json()) as { result: Record<string, unknown> }).result;
    const buena = await pedir(sealed.transaction as string);
    const tx = TransactionBuilder.fromXDR(String(buena.envelopeXdr), "Test SDF Network ; September 2015") as Transaction;
    const llamando = (contrato: string, metodo: string): string =>
      TransactionBuilder.cloneFrom(tx, { fee: "100", networkPassphrase: tx.networkPassphrase }).clearOperations().addOperation(new Contract(contrato).call(metodo)).build().toXDR();
    const { contract } = await import("../../../src/protocol/proof").then(({ decodeProof }) => decodeProof(new URL(sealed.receipt).hash.slice(1)));
    for (const envelopeXdr of [llamando("CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW", "seal"), llamando(String(contract), "draw")]) {
      red.contesta = (p) => (p.metodo === "getTransaction" ? { ...buena, envelopeXdr } : undefined);
      expect((await tinkazo.resume(sealed.receipt)).transaction).toBeUndefined();
      expect(await falla(tinkazo.resume(sealed.transaction as string, { people: PEDIDO.people }))).toMatchObject({ code: "draw-not-found", message: "That transaction did not seal a draw." });
    }
    // La misma, envuelta en otra que paga la comisión, sí.
    const quien = Keypair.random();
    const envuelta: FeeBumpTransaction = TransactionBuilder.buildFeeBumpTransaction(quien, "10000", tx, tx.networkPassphrase);
    red.contesta = (p) => (p.metodo === "getTransaction" ? { ...buena, envelopeXdr: envuelta.toXDR() } : undefined);
    expect((await tinkazo.resume(sealed.receipt)).transaction).toBe(sealed.transaction);
  });

  it("cuando la red ya olvidó la transacción se le pregunta al historial: la que selló sigue en el comprobante, y una ajena no", async () => {
    const { decodeProof } = await import("../../../src/protocol/proof");
    const { receiptLink } = await import("./receipt");
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    const otro = await tinkazo.seal({ ...PEDIDO, what: "Otra cosa" });
    await red.clock.sleep(8 * 24 * 3_600_000);
    expect((await tinkazo.resume(sealed.receipt)).receipt).toBe(sealed.receipt);
    const fin = await Tinkazo.finish(sealed.receipt, { fetch: red.fetch }, { clock: red.clock });
    expect((await decodeProof(new URL(fin.receipt).hash.slice(1))).stx).toBe(sealed.transaction);
    // Con el sorteo ya borrado del contrato, ese comprobante se sigue pudiendo comprobar.
    const guardado = red.sorteos[0]!;
    red.sorteos[0] = undefined as never;
    expect((await comprobar(fin.receipt)).status).toBe("valid");
    red.sorteos[0] = guardado;
    const proof = await decodeProof(new URL(sealed.receipt).hash.slice(1));
    const ajeno = await tinkazo.resume(await receiptLink({ ...proof, stx: otro.transaction as string }, 3));
    expect([ajeno.transaction, (await decodeProof(new URL(ajeno.receipt).hash.slice(1))).stx]).toEqual([undefined, undefined]);
  });

  it("si nadie contesta por la transacción, el sorteo se retoma y se termina igual, no se la da por confirmada y el comprobante la conserva", async () => {
    const { decodeProof } = await import("../../../src/protocol/proof");
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    // Solo por la del sello: la del resultado se tiene que poder seguir.
    const nadie = (estado: number) => (p: { url: string; metodo: string; cuerpo: string }) => (p.metodo === "getTransaction" && p.cuerpo.includes(sealed.transaction as string) ? 503 : host(p).startsWith("horizon") ? estado : undefined);
    for (const estado of [404, 410, 429, 503]) {
      red.antes = nadie(estado);
      const retomado = await tinkazo.resume(sealed.receipt);
      expect([retomado.transaction, retomado.receipt], String(estado)).toEqual([undefined, sealed.receipt]);
    }
    const fin = await Tinkazo.finish(sealed.receipt, { fetch: red.fetch }, { clock: red.clock });
    expect(fin.winners).toHaveLength(3);
    expect((await decodeProof(new URL(fin.receipt).hash.slice(1))).stx).toBe(sealed.transaction);
    // Con el contrato ya sin el dato, ese comprobante se sigue pudiendo comprobar.
    red.antes = () => undefined;
    red.sorteos[0] = undefined as never;
    expect((await comprobar(fin.receipt)).status).toBe("valid");
  });

  it("si solo falla la red, el historial la confirma, y quien cancela mientras se pregunta se va", async () => {
    const tinkazo = await conectar();
    const sealed = await tinkazo.seal(PEDIDO);
    red.antes = (p) => (p.metodo === "getTransaction" ? 503 : undefined);
    expect((await tinkazo.resume(sealed.receipt)).transaction).toBe(sealed.transaction);
    const control = new AbortController();
    red.antes = (p) => (p.metodo === "getTransaction" ? (control.abort(), 503) : undefined);
    expect(await falla(tinkazo.resume(sealed.receipt, { signal: control.signal }))).toMatchObject({ code: "cancelled" });
  });

  it("un sello que dice otra cantidad que la lista no se retoma: solo podían salir los primeros", async () => {
    const { preparePeople } = await import("./people");
    const { receiptLink } = await import("./receipt");
    const { decodeProof } = await import("../../../src/protocol/proof");
    const tinkazo = await conectar();
    const people = Array.from({ length: 10 }, (_, i) => `Persona ${"ABCDEFGHIJ".charAt(i)}`);
    const listHash = preparePeople(people).hashHex;
    for (const count of [3, 11]) {
      const id = red.sellarAfuera({ listHash, count, numWinners: 2, meta: "2 tazas" });
      const e = await falla(tinkazo.resume(id, { people }));
      expect(e).toMatchObject({ code: "list-mismatch", details: { id: String(id), sealed: count, entries: 10 } });
      expect(e.fix).toContain("Do not announce anyone");
      expect(JSON.stringify([e.message, e.fix, e.details])).not.toContain("Persona");
    }
    // Tampoco con un comprobante que lo da por bueno.
    const bueno = await tinkazo.seal({ what: "2 tazas", people, winners: 2 });
    const proof = await decodeProof(new URL(bueno.receipt).hash.slice(1));
    expect((await falla(tinkazo.resume(await receiptLink({ ...proof, id: "1" }, 2)))).code).toBe("list-mismatch");
    expect((await tinkazo.resume(bueno.id, { people })).count).toBe(10);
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
    // Con el número o la transacción solos no se puede: lo que dice hacer tiene que andar.
    expect(e.fix).toContain("resume(receipt), or resume(id or transaction, { people })");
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

  it("un sí o no que no es true ni false se dice, y no vale como no", async () => {
    const tinkazo = await conectar();
    for (const opcion of ["order", "sameCanWinTwice"]) {
      for (const mal of ["true", "yes", 1, 0, null]) {
        const e = await falla(tinkazo.seal({ ...PEDIDO, [opcion]: mal } as SealOptions));
        expect(e, `${opcion} ${String(mal)}`).toMatchObject({ code: "option-invalid", message: expect.stringContaining(opcion) });
      }
    }
    expect((await falla(tinkazo.seal({ ...PEDIDO, repeated: "sum" } as unknown as SealOptions))).code).toBe("option-invalid");
    expect(await falla(conectar({ automaticSigner: "true" as never }))).toMatchObject({ code: "option-invalid", message: expect.stringContaining("automaticSigner") });
    expect(red.sorteos).toHaveLength(0);
    expect((await tinkazo.seal({ ...PEDIDO, order: false, sameCanWinTwice: false })).winners).toBe(3);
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
  async function billetera(tarda: () => Promise<unknown>, demas: { automaticSigner?: boolean } = {}) {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    const bueno = keySigner(llave.secret());
    const pedidas: string[] = [];
    const tinkazo = await conectar({
      ...demas,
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

  it("con una billetera hay tiempo de leer y aprobar, y se firma una sola vez: nada se abre antes de decir quién ganó", async () => {
    const { tinkazo, pedidas } = await billetera(() => red.clock.sleep(45_000));
    const grifo = (): number => red.pedidos.filter((p) => host(p) === "friendbot.example.org").length;
    const antes = grifo();
    const sealed = await tinkazo.seal(PEDIDO);
    expect(pedidas).toHaveLength(1);
    const result = await sealed.draw();
    expect(result.winners).toHaveLength(3);
    expect(result.recorded).toBe(true);
    expect(pedidas).toHaveLength(1);
    // La cuenta que graba quedó lista al conectar, y quien organiza sigue siendo la persona.
    expect(grifo()).toBe(antes);
    expect(tinkazo.address).toBe(llave.publicKey());
    expect(red.sorteos).toMatchObject([{ organizer: llave.publicKey() }]);
    expect((await comprobar(result.receipt)).valid).toBe(true);
    // Con una llave no hace falta esperar a nadie: el número sale enseguida.
    const rapido = await (await conectar({ signer: keySigner(llave.secret()) })).seal({ ...PEDIDO, what: "Otro" });
    expect(rapido.drawsAt.getTime() - rapido.sealedAt.getTime()).toBeLessThan(60_000);
  });

  it("la espera de más no pasa de 45 segundos, y con un firmante que firma solo no hay ninguna", async () => {
    const falta = ({ drawsAt, sealedAt }: { drawsAt: Date; sealedAt: Date }): number => (drawsAt.getTime() - sealedAt.getTime()) / 1000;
    const { tinkazo } = await billetera(async () => undefined);
    expect(falta(await tinkazo.seal(PEDIDO))).toBeLessThan(95);
    const solo = await billetera(async () => undefined, { automaticSigner: true });
    const sealed = await solo.tinkazo.seal({ ...PEDIDO, what: "Otro" });
    expect(falta(sealed)).toBeLessThan(50);
    expect((await sealed.draw()).winners).toHaveLength(3);
    // Nadie tiene que aprobar, así que también graba él.
    expect(solo.pedidas).toHaveLength(2);
  });

  /** El grifo está vacío. */
  const sinGrifo = (p: { url: string }): number | undefined => (host(p) === "friendbot.example.org" ? 429 : undefined);

  it("si el grifo no da saldo para la cuenta que graba, quiénes ganaron se sabe igual sin abrir la billetera, y se graba después, a pedido", async () => {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    red.antes = sinGrifo;
    const bueno = keySigner(llave.secret());
    let firmas = 0;
    let contesta: "si" | "no" | "nada" = "si";
    const tinkazo = await conectar({
      signer: {
        getAddress: () => llave.publicKey(),
        signTransaction: async (xdr, op) => {
          firmas++;
          if (contesta === "no") throw new Error("User declined access");
          if (contesta === "nada") await red.clock.sleep(200_000);
          return bueno.signTransaction(xdr, op);
        },
      },
    });
    const sealed = await tinkazo.seal(PEDIDO);
    expect((sealed.drawsAt.getTime() - sealed.sealedAt.getTime()) / 1000).toBeGreaterThan(70);
    // Con quien organiza diciendo que no a todo: la ventana no se abre, así que da lo mismo.
    contesta = "no";
    const dicho = await sealed.draw();
    expect(dicho.winners).toHaveLength(3);
    expect(dicho).toMatchObject({ recorded: false, transaction: undefined });
    expect(firmas).toBe(1);
    expect((await comprobar(dicho.receipt)).status).toBe("pending");
    // Llamarla de nuevo tampoco la abre.
    expect((await sealed.draw()).winners).toEqual(dicho.winners);
    expect(firmas).toBe(1);

    // A pedido, sí. Si dice que no o no contesta, se abrió una sola vez y dice que no se selle de nuevo.
    expect(await falla(sealed.record())).toMatchObject({ code: "signer-failed", fix: expect.stringMatching(/do not seal it again.+call record\(\) again/) });
    expect(firmas).toBe(2);
    contesta = "nada";
    expect(await falla(sealed.record())).toMatchObject({ code: "draw-rejected", details: { reason: "signed-late" }, fix: expect.stringContaining("Call record() again") });
    expect(firmas).toBe(3);
    contesta = "si";
    const [grabado, elMismo] = await Promise.all([sealed.record(), sealed.record()]);
    expect(elMismo).toBe(grabado);
    expect(firmas).toBe(4);
    expect(grabado).toMatchObject({ recorded: true, transaction: expect.any(String), winners: dicho.winners });
    // El enlace que ya se repartió también da bien ahora.
    for (const r of [dicho, grabado]) expect((await comprobar(r.receipt)).valid).toBe(true);
    expect(await sealed.draw()).toMatchObject({ recorded: true, winners: dicho.winners });
    expect([firmas, red.sorteos.length]).toEqual([4, 1]);
    // Sin firmante no hay otra cuenta con qué sellar: se dice al conectar.
    expect((await falla(conectar())).code).toBe("network-down");
  }, 30_000);

  it("si el grifo vuelve mientras se espera el número, el resultado se graba solo y la billetera no se entera", async () => {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    red.antes = sinGrifo;
    const { tinkazo, pedidas } = await billetera(async () => undefined);
    const sealed = await tinkazo.seal(PEDIDO);
    red.antes = () => undefined;
    const result = await sealed.draw();
    expect(result).toMatchObject({ recorded: true, transaction: expect.any(String) });
    expect((await comprobar(result.receipt)).valid).toBe(true);
    expect(pedidas).toHaveLength(1);
  });

  it("al grabar con la billetera, si la red no lo toma no se la abre otra vez, y si otra persona ya lo grabó no se la abre", async () => {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    red.antes = sinGrifo;
    const { tinkazo, pedidas } = await billetera(async () => undefined);
    const sealed = await tinkazo.seal(PEDIDO);
    const dicho = await sealed.draw();
    red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "ERROR" } : undefined);
    expect(await falla(sealed.record())).toMatchObject({ code: "draw-rejected", details: { id: "1", reason: "rechazada" }, fix: expect.stringContaining("Call record() again") });
    expect(pedidas).toHaveLength(2);
    red.contesta = () => undefined;
    red.grabarAfuera(1);
    expect(await sealed.record()).toMatchObject({ recorded: true, transaction: undefined, winners: dicho.winners });
    expect(pedidas).toHaveLength(2);
  });

  it("si tarda más, se dice por qué, y la billetera no se abre de nuevo sola", async () => {
    let tarda = 200_000;
    const { tinkazo, pedidas } = await billetera(() => red.clock.sleep(tarda));
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-rejected", details: { reason: "signed-late" }, message: expect.stringContaining("The signature took too long"), fix: expect.stringContaining("within 45 seconds") });
    expect([pedidas.length, mandadas(), red.sorteos.length]).toEqual([1, 0, 0]);
    tarda = 0;
    expect((await (await tinkazo.seal(PEDIDO)).draw()).winners).toHaveLength(3);

    // Uno que dice que firma solo y no contesta a tiempo: al sellar prueba tres veces, y al grabar no insiste.
    const solo = await billetera(() => red.clock.sleep(tarda), { automaticSigner: true });
    const sealed = await solo.tinkazo.seal({ ...PEDIDO, what: "Otro" });
    tarda = 200_000;
    expect(await falla(sealed.draw())).toMatchObject({ code: "draw-rejected", details: { reason: "signed-late" }, fix: expect.stringContaining("the winners cannot change") });
    expect(solo.pedidas).toHaveLength(2);
    expect(await falla(solo.tinkazo.seal({ ...PEDIDO, what: "Tres" }))).toMatchObject({ details: { reason: "signed-late" }, fix: expect.stringContaining("without automaticSigner") });
    expect(solo.pedidas).toHaveLength(5);
  });

  it("si firmó enseguida y la red no lo tomó, no le echa la culpa a la firma", async () => {
    const { tinkazo, pedidas } = await billetera(async () => undefined);
    // La red dice que está llena hasta que el sello vence.
    red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "TRY_AGAIN_LATER" } : undefined);
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-rejected", message: "The network did not take the seal.", details: { reason: "vencida" } });
    expect(`${e.message} ${e.fix}`).not.toMatch(/signature|wallet/);
    expect([pedidas.length, red.sorteos.length]).toEqual([1, 0]);
  });

  /** Firma bien hasta que se le dice que no: contesta como Freighter, sin transacción y con su error, o lo lanza. */
  const NOES = [
    ["contesta con su error", () => ({ signedTxXdr: "", error: { code: -4, message: "User declined access" } })],
    ["contesta el error como texto", () => ({ signedTxXdr: "", error: "User declined access" })],
    ["lo lanza", () => { throw new Error("User declined access"); }],
  ] as const;

  it.each(NOES)("si la persona dice que no y la billetera %s, se dice que no se firmó, con lo que dijo la billetera", async (_, no) => {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    const tinkazo = await conectar({ signer: { getAddress: () => ({ address: llave.publicKey() }), signTransaction: async () => no() } });
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", message: "The signer did not sign.", details: { reason: "not-signed" }, cause: { message: "User declined access" } });
    expect(e.fix).toContain("Nothing was sealed, so it can be asked for again");
    expect(mandadas()).toBe(0);
  });

  it.each(NOES)("si el firmante no firma el resultado (%s), se dice cuál sorteo quedó sellado y que no se selle de nuevo", async (_, no) => {
    await red.fetch(`https://friendbot.example.org/?addr=${llave.publicKey()}`);
    const bueno = keySigner(llave.secret());
    let firma = true;
    const tinkazo = await conectar({ automaticSigner: true, signer: { getAddress: () => llave.publicKey(), signTransaction: async (xdr, op) => (firma ? bueno.signTransaction(xdr, op) : no()) } });
    const sealed = await tinkazo.seal(PEDIDO);
    firma = false;
    const e = await falla(sealed.draw());
    expect(e).toMatchObject({ code: "signer-failed", details: { id: "1", reason: "not-signed" }, cause: { message: "User declined access" } });
    expect(e.fix).toContain("do not seal it again");
    expect(e.fix).toContain("call draw() again");
    expect(e.fix).not.toContain("Nothing was se");
    firma = true;
    expect((await sealed.draw()).winners).toHaveLength(3);
    expect(red.sorteos).toHaveLength(1);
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
    await tinkazo.seal(PEDIDO);
    expect(await falla(tinkazo.seal({ ...PEDIDO, what: "Otro" }))).toMatchObject({ code: "signer-failed", details: { reason: "other-transaction" } });
    expect(red.sorteos).toHaveLength(1);
  });

  it("todo lo que falla al conectar es un error con su código y qué hacer", async () => {
    const buena = llave.publicKey();
    const signTransaction = async (x: string): Promise<string> => x;
    const casos: [unknown, string][] = [
      [{ signer: { getAddress: async () => { throw new Error("User declined access"); }, signTransaction } }, "signer-failed"],
      [{ signer: { getAddress: () => `${buena.slice(0, -1)}${buena.endsWith("A") ? "B" : "A"}`, signTransaction } }, "signer-failed"],
      [{ signer: { getAddress: () => undefined, signTransaction } }, "signer-failed"],
      [{ signer: {} }, "signer-failed"],
      [{ signer: { getAddress: () => null, signTransaction } }, "signer-failed"],
      [{ language: "fr" }, "option-invalid"],
    ];
    for (const [op, code] of casos) {
      const e = await falla(conectar(op as Parameters<typeof conectar>[0]));
      expect(e.code).toBe(code);
      expect(e.fix).toBeTruthy();
    }
    // Freighter no lanza: contesta la dirección vacía, con su error. No es una dirección mal escrita.
    const sinPermiso = await falla(conectar({ signer: { getAddress: () => ({ address: "", error: { code: -1, message: "Not allowed" } }), signTransaction } }));
    expect(sinPermiso).toMatchObject({ code: "signer-failed", fix: expect.stringContaining("unlock it and to allow this page"), cause: { message: "Not allowed" } });
    vi.stubGlobal("fetch", red.fetch);
    expect((await Tinkazo.connect(null as never, { clock: red.clock })).network).toBe("testnet");
    vi.unstubAllGlobals();
    expect((await falla(Tinkazo.verify("nada", null as never))).code).toBe("receipt-unreadable");
  });

  it("una cuenta que no existe en la red se dice al conectar, con dónde darle saldo, y no al tocar Sortear", async () => {
    const nueva = Keypair.random();
    const firmantes = [keySigner(nueva.secret()), { getAddress: () => nueva.publicKey(), signTransaction: async (x: string) => x }];
    for (const signer of firmantes) {
      const e = await falla(conectar({ signer }));
      expect(e.code).toBe("account-not-ready");
      expect(e.fix).toContain("lab.stellar.org/account/fund");
    }
    // Ni se pidió saldo para la otra cuenta.
    expect(red.pedidos.map((p) => p.metodo)).toEqual(["getLedgerEntries", "getLedgerEntries"]);
  });
});

it("quien arma su propio resultado de verify en sus pruebas no tiene que sumar la ronda, la huella ni el contrato", () => {
  // Lo que importa acá lo mira el control de tipos: un objeto escrito antes de que existieran los tres sigue sirviendo.
  const before: Verification = {
    status: "valid", valid: true, summary: "It matches.", problems: [], what: "A mug", network: "testnet", id: "1",
    count: 2, entries: 2, winners: [], alternates: [], sealedAt: undefined,
  };
  expect([before.round, before.hashHex, before.contract]).toEqual([undefined, undefined, undefined]);
});
