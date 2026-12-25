import { describe, expect, it } from "vitest";
import { runProgram, type Host, type Limits } from "./sandbox";
import { badOption } from "./problems";

/** La caja sola: qué hay adentro, qué no, y qué pasa con un programa que se porta mal. */

const nada: Host = async () => null;
const operaciones = { tinkazo: ["list", "seal", "draw"], stellar: ["ledger"] };
const correr = (codigo: string, limits?: Partial<Limits>, host: Host = nada, signal?: AbortSignal) =>
  runProgram(codigo, host, operaciones, { ...(limits ? { limits } : {}), ...(signal ? { signal } : {}) });

/** Desbordan la pila del motor entero, no la que el motor le cuida al programa. */
const HONDOS = ["JSON.parse('['.repeat(200000));", "eval('('.repeat(200000) + '1' + ')'.repeat(200000));", "let a = []; for (let i = 0; i < 100000; i++) a = [a]; String(a);"];

describe("de la caja no se sale", () => {
  it("no hay red, ni archivos, ni proceso, ni forma de traer otro código", async () => {
    const r = await correr(`return ["fetch", "XMLHttpRequest", "WebSocket", "process", "require", "module", "Buffer", "Deno", "Bun", "global", "window", "navigator", "setTimeout", "std", "os", "__host", "__note", "__operations"].filter((x) => typeof globalThis[x] !== "undefined");`);
    expect(r).toMatchObject({ ok: true, value: [] });
    for (const codigo of ['return await import("node:fs");', 'return await import("https://example.org/x.js");', 'import fs from "node:fs"; return 1;', "return require('fs');"]) {
      expect((await correr(codigo)).ok, codigo).toBe(false);
    }
  });

  it("por el constructor de una función se llega a la misma caja y a nada más", async () => {
    const r = await correr(`const F = tinkazo.list.constructor; const g = (0, Function)("return globalThis")();
const h = Object.getPrototypeOf(async () => {}).constructor("return typeof process + typeof fetch")();
return [g === globalThis, await h, typeof F("return 1")];`);
    expect(r).toMatchObject({ ok: true, value: [true, "undefinedundefined", expect.any(String)] });
  });

  it("no puede cambiar lo que tiene adentro ni pedir otra operación", async () => {
    const pedidas: string[] = [];
    const r = await correr(
      `const before = tinkazo.seal; try { tinkazo.seal = 1 } catch {} try { globalThis.tinkazo = {} } catch {} try { delete globalThis.tinkazo } catch {}
JSON.stringify = () => "x"; Array.prototype.push = () => 0;
await stellar.ledger("a"); return tinkazo.seal === before;`,
      undefined,
      async (op) => (pedidas.push(op), null),
    );
    expect(r).toMatchObject({ ok: true, value: true });
    expect(pedidas).toEqual(["stellar.ledger"]);
  });

  it("cada programa estrena la suya", async () => {
    await correr("globalThis.left = 1; Object.prototype.left = 1; return 1;");
    expect(await correr("return [typeof globalThis.left, typeof ({}).left];")).toMatchObject({ value: ["undefined", "undefined"] });
  });

  it("un error de afuera no cuenta de más: ni rutas ni datos", async () => {
    const r = await correr("return await stellar.ledger();", undefined, async () => {
      throw new Error("ENOENT C:/secreto/lista de Ana Quispe");
    });
    expect(r).toMatchObject({ ok: false, error: { code: "unexpected" } });
    expect(JSON.stringify(r)).not.toMatch(/secreto|Quispe/);
    const conocido = await correr("return await stellar.ledger();", undefined, async () => {
      throw badOption("No.", "Do this.");
    });
    expect(conocido).toMatchObject({ ok: false, error: { code: "option-invalid", message: "No. Do this." } });
  });
});

describe("los topes", () => {
  it("un programa que no termina se corta", async () => {
    expect(await correr("while (true) {}", { cpuMs: 100 })).toMatchObject({ ok: false, error: { code: "too-slow" } });
    expect(await correr("await stellar.ledger(); while (true) {}", { cpuMs: 100 })).toMatchObject({ ok: false, error: { code: "too-slow" } });
  });

  it("uno que espera para siempre también, y se le avisa a lo que estaba corriendo", async () => {
    let avisado = false;
    const r = await correr("return await stellar.ledger();", { totalMs: 100 }, (_, __, signal) => new Promise(() => signal.addEventListener("abort", () => (avisado = true))));
    expect(r).toMatchObject({ ok: false, error: { code: "out-of-time" } });
    expect(avisado).toBe(true);
    const control = new AbortController();
    const p = correr("return await stellar.ledger();", undefined, () => new Promise(() => undefined), control.signal);
    control.abort();
    expect(await p).toMatchObject({ ok: false, error: { code: "cancelled" } });
  });

  it("no se come la memoria", async () => {
    // Cabe lo normal y no cabe cien veces más, aunque el programa atrape el error y siga.
    const lleno = (veces: number) => `const a = []; try { for (let i = 0; i < ${veces}; i++) a.push(new Array(10000).fill(i)); } catch (e) { return "cut"; } return a.length;`;
    expect(await correr(lleno(20), { cpuMs: 20_000 })).toMatchObject({ value: 20 });
    expect(await correr(lleno(2_000), { cpuMs: 20_000 })).not.toMatchObject({ value: 2_000 });
    expect(await correr("const a = []; for (let i = 0; i < 2000; i++) a.push(new Array(10000).fill(i)); return 1;", { cpuMs: 20_000 })).toMatchObject({ ok: false, error: { code: expect.stringMatching(/memory|program-error/) } });
    expect((await correr("const f = () => f() + 1; return f();")).ok).toBe(false);
  });

  it("si el motor se rompe después de una respuesta, termina ese programa y no el servidor", async () => {
    // Sueltos, estos errores cierran el proceso: Node no perdona una promesa rechazada que nadie atrapa.
    const sueltos: unknown[] = [];
    const anotar = (e: unknown): void => void sueltos.push(e);
    const antes = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    process.on("unhandledRejection", anotar);
    try {
      for (const hondo of HONDOS) {
        const r = await correr(`await stellar.ledger(); ${hondo} return 1;`, { totalMs: 5_000, cpuMs: 20_000 });
        expect(r, hondo).toMatchObject({ ok: false, error: { code: "program-error", message: expect.stringContaining("broke the sandbox") } });
      }
      await new Promise((r) => setTimeout(r, 20));
    } finally {
      process.off("unhandledRejection", anotar);
      for (const f of antes) process.on("unhandledRejection", f);
    }
    expect(sueltos).toEqual([]);
    expect(await correr("return 1;")).toMatchObject({ ok: true, value: 1 });
  });

  it("no devuelve de más, ni por la consola, ni pide sin fin, ni entra un programa enorme", async () => {
    expect(await correr('return "x".repeat(9000);')).toMatchObject({ ok: false, error: { code: "too-much-output" } });
    const c = await correr('for (let i = 0; i < 100; i++) console.log("x".repeat(1000)); return 1;');
    expect(c.logs.join("").length).toBeLessThanOrEqual(8_000);
    // Tampoco con notas vacías, ni adentro de un error armado a mano.
    expect((await correr('for (let i = 0; i < 20000; i++) console.log(""); return 1;')).logs.length).toBeLessThanOrEqual(8_000);
    for (const campo of ["code", "name", "message", "fix"]) {
      const r = await correr(`throw { ${campo}: "x".repeat(300000) };`);
      expect(r, campo).toMatchObject({ ok: false, error: { code: "program-error" } });
      expect(JSON.stringify(r).length, campo).toBeLessThan(3_000);
    }
    let pedidas = 0;
    const r = await correr("let n = 0; for (let i = 0; i < 60; i++) { try { await stellar.ledger(); n++; } catch {} } return n;", undefined, async () => ++pedidas);
    expect(r).toMatchObject({ value: 40 });
    expect(pedidas).toBe(40);
    expect(await correr("x".repeat(20_001))).toMatchObject({ ok: false, error: { code: "program-too-long" } });
  });
});

it("acepta las formas en que lo escriben los asistentes", async () => {
  for (const codigo of ["return 1 + 1;", "async () => { return 2; }", "async () => 2;;", "() => 2 // listo", "async function run() { return 2; }"]) {
    expect(await correr(codigo), codigo).toMatchObject({ ok: true, value: 2 });
  }
  expect(await correr("const x = 1;")).toMatchObject({ ok: true, value: null });
});
