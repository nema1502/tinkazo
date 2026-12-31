// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ comprobado: false, desfase: 0 }));
vi.mock("../reloj-de-la-ronda", async (orig) => ({ ...(await orig<typeof import("../reloj-de-la-ronda")>()), relojComprobado: () => h.comprobado, desfaseDeLaRonda: () => h.desfase }));

import { abrir } from "../enlace-corto";
import { REESCRITURAS_MAX, servicioDeMentira } from "./ayuda-de-pruebas";
import { crearHoja, dondeDelFragmento, escribirHoja, huellaDeLaLista, leerHoja, listaDe, marcaDeQuitado, MAX_QUITADOS, pizarraDe, sumarQuitados } from "./pizarra";

/** La pizarra de la noche: una hoja cifrada que la sala reescribe, y lo que el celular acepta leer de ella. */
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const NOMBRES = ["Ana", "Beto", "Nora"];
const L = { i: "Hoja0001", k: "AAAAAAAAAAAAAAAAAAAAAA", h: huellaDeLaLista(NOMBRES) };
const SELLADO = { x: "s", q: 3, w: 1, g: "race", p: "normal", l: L, d: { r: 1000, net: "testnet", k: CONTRATO, i: "7" } };

let s: ReturnType<typeof servicioDeMentira>;
beforeEach(() => {
  h.comprobado = false;
  h.desfase = 0;
  s = servicioDeMentira();
});

describe("la hoja en el servicio", () => {
  it("se crea, se reescribe con el mismo enlace y se lee lo último", async () => {
    const h = await crearHoja({ x: 1 }, s);
    if (!h) throw new Error("no nació");
    expect(await leerHoja(h, s)).toMatchObject({ contenido: { x: 1 }, n: 1 });
    const r = await escribirHoja(h, { x: 2 }, s);
    expect(r.ok && r.hoja).toMatchObject({ id: h.id, clave: h.clave, n: 2 });
    expect(await leerHoja(h, s)).toMatchObject({ contenido: { x: 2 }, n: 2 });
  });

  it("dice cuándo nació, y eso no cambia al reescribirla", async () => {
    h.comprobado = true;
    const s = servicioDeMentira();
    const antes = Date.now();
    const hoja = await crearHoja({ x: 1 }, s);
    const nacio = async (): Promise<number | null | undefined> => {
      const l = hoja && (await leerHoja(hoja, s));
      return l && typeof l !== "string" ? l.desde : undefined;
    };
    const primera = await nacio();
    expect(primera).toBeGreaterThanOrEqual(antes);
    expect(primera).toBeLessThanOrEqual(Date.now());
    if (hoja) await escribirHoja({ ...hoja, desde: antes - 5_000 }, { x: 2 }, s);
    expect(await nacio()).toBe(antes - 5_000);
    // Con la fecha de la compu mal puesta, la hora de verdad: medida contra el número público.
    h.desfase = 86_400;
    if (hoja) await escribirHoja({ ...hoja, version: null, desde: antes }, { x: 3 }, s);
    expect(await nacio()).toBe(antes + 86_400_000);
    // Y sin medir no lo dice: un celular la daría por vieja, o por nueva, sin serlo.
    h.comprobado = false;
    if (hoja) await escribirHoja({ ...hoja, version: null, desde: antes }, { x: 4 }, s);
    expect(await nacio()).toBeNull();
  });

  it("el largo de la hoja de la lista no dice cuánta gente hay, solo de qué tamaño es", async () => {
    const pesa = async (cuantos: number): Promise<number> => {
      const n = Array.from({ length: cuantos }, (_, i) => `Persona número ${i}`);
      const hoja = await crearHoja({ n }, s);
      if (!hoja) throw new Error("no nació");
      const l = await leerHoja(hoja, s);
      expect(l && typeof l !== "string" && l.contenido).toEqual({ n });
      return (await (await s.fetch(`https://c.example.org/v1/${hoja.id}`)).arrayBuffer()).byteLength;
    };
    expect(await pesa(5)).toBe(await pesa(120));
    expect(await pesa(250)).toBe(await pesa(300));
    // Una lista enorme sigue entrando.
    expect(await pesa(9_000)).toBeLessThan(256 * 1024);
  });

  it("no pisa lo que escribió otra pestaña, y dice por qué no salió", async () => {
    const h = await crearHoja({ x: 1 }, s);
    if (!h) throw new Error("no nació");
    await escribirHoja(h, { x: 2 }, s);
    expect(await escribirHoja(h, { x: 3 }, s)).toEqual({ ok: false, motivo: "otra" });
    expect(await escribirHoja({ ...h, permiso: "otro" }, { x: 3 }, s)).toEqual({ ok: false, motivo: "quieta" });
    s.sinInternet(true);
    expect(await escribirHoja(h, { x: 3 }, s)).toEqual({ ok: false, motivo: "red" });
    expect(await leerHoja(h, s)).toBeNull();
    expect(await crearHoja({}, s)).toBeNull();
  });

  it("sin la clave no se entiende nada, y una que no está se distingue de un corte", async () => {
    const h = await crearHoja({ nombres: ["Ana Quispe"] }, s);
    if (!h) throw new Error("no nació");
    expect(await leerHoja({ id: h.id, clave: "BBBBBBBBBBBBBBBBBBBBBB" }, s)).toBe("no-se-entiende");
    expect(await leerHoja({ id: "NoEsta01", clave: h.clave }, s)).toBe("no-esta");
    const crudo = await (await s.fetch(`https://c.example.org/v1/${h.id}`)).text();
    expect(crudo).not.toContain("Quispe");
  });

  it("distingue el tope de esta hoja, que no se libera, del de la conexión, que sí", async () => {
    const h = await crearHoja({ x: 1 }, s);
    if (!h) throw new Error("no nació");
    s.cupo(0);
    expect(await escribirHoja(h, { x: 2 }, s)).toEqual({ ok: false, motivo: "cupo" });
    s.cupo(1_000);
    // Y del tope del día del servicio, que no se libera en una hora.
    s.topeDelDia(true);
    expect(await escribirHoja(h, { x: 2 }, s)).toEqual({ ok: false, motivo: "dia" });
    s.topeDelDia(false);
    let hoja = h;
    for (let i = 0; i < REESCRITURAS_MAX; i++) {
      const r = await escribirHoja(hoja, { x: i }, s);
      if (!r.ok) throw new Error(r.motivo);
      hoja = r.hoja;
    }
    expect(await escribirHoja(hoja, { x: "una más" }, s)).toEqual({ ok: false, motivo: "quieta" });
  });

  it("una página del wifi en el lugar de la hoja no quiere decir que la noche terminó", async () => {
    const h = await crearHoja({ x: 1 }, s);
    if (!h) throw new Error("no nació");
    const portal = async (): Promise<Response> => new Response("<html>Conectate al wifi</html>", { status: 200 });
    expect(await leerHoja(h, { fetch: portal as typeof fetch })).toBe("no-se-entiende");
  });

  it("el enlace corto de siempre la abre y lleva a la página de la noche", async () => {
    const h = await crearHoja({ x: 1 }, s);
    if (!h) throw new Error("no nació");
    expect(await abrir(h.id, h.clave, { fetch: s.fetch })).toMatchObject({ ruta: "/#juntos", cambia: true });
    expect(dondeDelFragmento(`#juntos=${h.id}.${h.clave}`)).toEqual({ id: h.id, clave: h.clave });
    expect(dondeDelFragmento(`#juntos=${h.id}`)).toBeNull();
  });
});

describe("lo que el celular acepta", () => {
  it("un sorteo sellado en un contrato oficial, con su lista", () => {
    expect(pizarraDe(SELLADO)).toMatchObject({ x: "s", d: { i: "7" } });
    expect(pizarraDe({ x: "e", q: 0, w: 1, g: "race", p: "normal" })).toMatchObject({ x: "e" });
    // Una hora de una sala que no pudo medir su reloj llega marcada.
    expect(pizarraDe({ ...SELLADO, x: "j", j: { n: 1, t: 5, d: 1 } })?.j).toEqual({ n: 1, t: 5, d: 1 });
    expect(pizarraDe({ ...SELLADO, x: "m", m: 2, y: 1 })?.y).toBe(1);
    for (const y of [-1, 1.5, "1", null]) expect(pizarraDe({ ...SELLADO, x: "m", m: 2, y })?.y).toBeUndefined();
  });

  it("del sorteo de antes, quiénes ganaron cada lugar, y nada que no se entienda", () => {
    const t = { ...SELLADO.d, m: 2, w: 3, q: 9, z: "Bici", g: [[1, "Ana"], [2, "Beto"]] };
    expect(pizarraDe({ ...SELLADO, t })?.t).toEqual(t);
    expect(pizarraDe({ ...SELLADO, t: { ...t, n: ["Ana (2)", "", 4] } })?.t).toEqual({ ...t, n: ["Ana (2)"] });
    expect(pizarraDe({ ...SELLADO, t: { ...t, g: [[1, "Ana"], [3, "Nora"], [-1, "Nora"], [0, " "], [0, "x".repeat(301)], "x", [0]] } })?.t?.g).toEqual([[1, "Ana"]]);
    for (const roto of [{ ...t, g: undefined }, { ...t, m: 0 }, { ...t, q: "9" }, { ...t, k: "otro" }, 3, null]) expect(pizarraDe({ ...SELLADO, t: roto })).toMatchObject({ x: "s" });
    for (const roto of [{ ...t, g: undefined }, { ...t, k: "otro" }]) expect(pizarraDe({ ...SELLADO, t: roto })?.t).toBeUndefined();
    // Si la sala avisa cuándo se ve quién gana: que no lo diga es distinto de que todavía no.
    for (const c of [0, 1]) expect(pizarraDe({ ...SELLADO, x: "j", j: { n: 1, t: 5, c } })?.j).toEqual({ n: 1, t: 5, c });
    expect(pizarraDe({ ...SELLADO, x: "j", j: { n: 1, t: 5, c: 2 } })?.j).toEqual({ n: 1, t: 5 });
  });

  it("nunca uno sin sello, de otro contrato, sin su lista o con más premios que gente", () => {
    expect(pizarraDe({ ...SELLADO, d: undefined })).toBeNull();
    expect(pizarraDe({ ...SELLADO, d: { ...SELLADO.d, k: `C${"A".repeat(55)}` } })).toBeNull();
    expect(pizarraDe({ ...SELLADO, l: undefined })).toBeNull();
    expect(pizarraDe({ ...SELLADO, w: 4 })).toBeNull();
    expect(pizarraDe({ ...SELLADO, x: "j" })).toBeNull();
    for (const roto of [null, 3, "x", [], { x: "z" }, { ...SELLADO, p: "eterno" }, { ...SELLADO, g: "<b>" }]) expect(pizarraDe(roto)).toBeNull();
  });

  it("la lista solo si es la de esa huella", () => {
    expect(listaDe({ n: NOMBRES }, L.h)?.n).toEqual(NOMBRES);
    expect(listaDe({ n: ["Ana", "Beto", "Otra"] }, L.h)).toBeNull();
    // Los personajes elegidos (#849): lo que no es uno se ignora, y la lista vale igual.
    expect(listaDe({ n: NOMBRES, m: [[1, "12"], [99, "12"], [0, "<b>"], ["0", "12"], 7] }, L.h)).toEqual({ n: NOMBRES, m: [[1, "12"]] });
    expect(listaDe({ n: NOMBRES, m: "x" }, L.h)).toEqual({ n: NOMBRES });
    expect(listaDe({ n: NOMBRES, e: [["Ana", " Las Wawas "], ["Quien", "Nadie"]], q: 0 }, L.h)?.e).toEqual([["Ana", "Las Wawas"]]);
  });
});

describe("quien ganó y no estaba (#744)", () => {
  it("sus nombres viajan en la pizarra, y lo que no es un nombre no se lee", () => {
    expect(pizarraDe({ ...SELLADO, x: "m", m: 1, r: ["Ana", "", 7, "Beto"] })?.r).toEqual(["Ana", "Beto"]);
    for (const r of [undefined, "Ana", [], [null]]) expect(pizarraDe({ ...SELLADO, r })).not.toHaveProperty("r");
    expect(pizarraDe({ ...SELLADO, v: ["Ana", 7] })?.v).toEqual(["Ana"]);
    expect(pizarraDe({ ...SELLADO, v: "Ana" })).not.toHaveProperty("v");
    expect(pizarraDe({ ...SELLADO, r: Array.from({ length: 40 }, () => "A".repeat(200)) })?.r).toEqual(Array.from({ length: 12 }, () => "A".repeat(80)));
  });

  it("los lugares que conserva quien no está viajan aparte, y uno que no es de ese sorteo no se lee", () => {
    expect(pizarraDe({ ...SELLADO, w: 2, r: ["Ana"], c: [1, 0, 2, -1, "0"] })?.c).toEqual([1, 0]);
    for (const c of [undefined, 0, [], [null]]) expect(pizarraDe({ ...SELLADO, c })).not.toHaveProperty("c");
  });

  it("a quién se le quitó un premio viaja sin su nombre, y sirve solo para ese sorteo", () => {
    const f = [marcaDeQuitado(100, "Ana")];
    expect(pizarraDe({ ...SELLADO, f: [...f, "Ana", 7] })?.f).toEqual(f);
    expect(f[0]).toMatch(/^[0-9a-f]{16}$/);
    expect([marcaDeQuitado(101, "Ana"), marcaDeQuitado(100, "Beto")]).not.toContain(f[0]);
    for (const x of [undefined, "a", [], [null]]) expect(pizarraDe({ ...SELLADO, f: x })).not.toHaveProperty("f");
  });
});

describe("las marcas de a quién se le quitó un premio", () => {
  it("con más que el cupo se quedan quietas: mirarlas otra vez da lo mismo, y no se reescribe la pizarra", () => {
    const marcas = (letra: string, n: number) => Array.from({ length: n }, (_, i) => `${letra}${i}`);
    for (const [antes, ahora] of [[35, 12], [40, 1], [0, 60], [40, 60], [3, 2]] as const) {
      const viejas = marcas("a", antes), nuevas = marcas("b", ahora), una = sumarQuitados(viejas, nuevas);
      expect(una.length).toBe(Math.min(MAX_QUITADOS, antes + ahora));
      expect(sumarQuitados(una, nuevas)).toEqual(una);
      expect(una).toEqual(expect.arrayContaining(nuevas.slice(0, MAX_QUITADOS)));
    }
  });
});
