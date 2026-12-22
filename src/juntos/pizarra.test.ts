// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { abrir } from "../enlace-corto";
import { REESCRITURAS_MAX, servicioDeMentira } from "./ayuda-de-pruebas";
import { crearHoja, dondeDelFragmento, escribirHoja, huellaDeLaLista, leerHoja, listaDe, pizarraDe } from "./pizarra";

/** La pizarra de la noche: una hoja cifrada que la sala reescribe, y lo que el celular acepta leer de ella. */
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const NOMBRES = ["Ana", "Beto", "Nora"];
const L = { i: "Hoja0001", k: "AAAAAAAAAAAAAAAAAAAAAA", h: huellaDeLaLista(NOMBRES) };
const SELLADO = { x: "s", q: 3, w: 1, g: "race", p: "normal", l: L, d: { r: 1000, net: "testnet", k: CONTRATO, i: "7" } };

let s: ReturnType<typeof servicioDeMentira>;
beforeEach(() => {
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
    expect(listaDe({ n: NOMBRES, e: [["Ana", " Las Wawas "], ["Quien", "Nadie"]], q: 0 }, L.h)?.e).toEqual([["Ana", "Las Wawas"]]);
  });
});
