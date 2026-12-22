import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Noche, T0 } from "./ayuda-de-pruebas";
import { TOPES, escribirRecibo, leerRecibo, type Recibo } from "./recibo";
import { PASO } from "./tipos";

/** La forma del recibo: se escribe, se lee igual, y lo que vino mal escrito no se lee a medias. */

const noche = new Noche()
  .empezar(["Ana Quispe", "Beto Salas", "Nora Rojas"], { etiquetas: ["1. Taza"] })
  .seguir({ etiquetas: ["2. Polera"], llegan: ["Lía Condori"] }, { ms: 640n })
  .terminar();
const recibo = noche.recibo();
type Escrito = Record<string, unknown> & { open: Record<string, unknown>; batches: Record<string, unknown>[]; close?: Record<string, unknown> };
const escrito = (r: Recibo = recibo, como = {}): Escrito => JSON.parse(JSON.stringify(escribirRecibo(r, como))) as Escrito;

describe("el recibo, escrito y leído", () => {
  it("vuelve igual después de pasar por JSON", () => {
    expect(leerRecibo(escrito())).toEqual({ ok: true, recibo });
  });

  it("lleva los nombres de la especificación", () => {
    const x = escrito();
    expect(Object.keys(x)).toEqual(["v", "net", "contract", "wasm", "organizer", "key", "room", "list", "open", "batches", "close"]);
    expect(Object.keys(x.open)).toEqual(["hash", "ledger", "time", "envelope", "result"]);
    // La tanda 1 se selló en la misma llamada que abrió el evento: no lleva su propia transacción.
    expect(x.batches.map((t) => Object.keys(t))).toEqual([
      ["signature", "labels"],
      ["seal", "signature", "labels", "salt"],
    ]);
    expect(x).toMatchObject({ v: 3, net: "testnet", room: 10001, open: { time: Number(T0) } });
    expect((x.batches[1]?.seal as { time_ms: number }).time_ms % 1000).toBe(640);
  });

  it("el ejemplo de docs/recibo-v3.md se lee y se vuelve a escribir igual, y su tabla tiene cada problema en su paso", () => {
    const doc = readFileSync(new URL("../../docs/recibo-v3.md", import.meta.url), "utf8").split("\r\n").join("\n");
    const ejemplo = JSON.parse(doc.split("```json\n")[1]?.split("```")[0] ?? "null") as unknown;
    const leido = leerRecibo(ejemplo);
    if (!leido.ok) throw new Error(JSON.stringify(leido));
    expect(JSON.parse(JSON.stringify(escribirRecibo(leido.recibo)))).toEqual(ejemplo);
    const enLaTabla = doc.split("\n").flatMap((linea) => {
      const [, paso = "", tipos = ""] = linea.split("|");
      return Number(paso) > 0 ? tipos.split("`").filter((_, i) => i % 2 === 1).map((tipo) => [tipo, Number(paso)]) : [];
    });
    expect(Object.fromEntries(enLaTabla)).toEqual(PASO);
  });

  it("sin los sobres van los hashes, las horas, las firmas, las etiquetas y las sales", () => {
    const x = escrito(recibo, { sinSobres: true });
    expect(JSON.stringify(x)).not.toMatch(/envelope|result/);
    const leido = leerRecibo(x);
    expect(leido).toMatchObject({ ok: true, recibo: { lista: recibo.lista, clave: recibo.clave } });
    if (leido.ok) expect(leido.recibo.tandas.map(({ firma, etiquetas, sal }) => ({ firma, etiquetas, sal }))).toEqual(recibo.tandas.map(({ firma, etiquetas, sal }) => ({ firma, etiquetas, sal })));
  });

  it("un número que no entra en JSON va como texto y no pierde nada", () => {
    const grande = 2n ** 64n - 2n;
    const x = escrito({ ...recibo, sala: grande });
    expect(x.room).toBe("18446744073709551614");
    expect(leerRecibo(x)).toMatchObject({ ok: true, recibo: { sala: grande } });
  });

  it("un campo de más no molesta, y uno en null vale como si no viniera", () => {
    expect(leerRecibo({ ...escrito(), otra: 1, wasm: null })).toEqual({ ok: true, recibo: (({ wasm: _, ...r }) => r)(recibo) });
  });

  it("lo que no es un recibo de estos se dice", () => {
    for (const x of [null, 3, "x", [], {}, { v: 2, names: ["Ana"] }, { v: "3" }]) expect(leerRecibo(x)).toEqual({ ok: false, porque: "no-es" });
    expect(leerRecibo({ ...escrito(), v: 4 })).toEqual({ ok: false, porque: "mas-nuevo" });
  });

  it("en los topes entra lo más grande que la red acepta, y con lo justo se lee", () => {
    // Una transacción de contrato pesa hasta 132.096 bytes, y lo que devuelve con sus avisos, 16.384. En base64 son un tercio más.
    const enBase64 = (bytes: number): number => 4 * Math.ceil(bytes / 3);
    expect(TOPES.sobre).toBeGreaterThan(2 * enBase64(132_096));
    expect(TOPES.resultado).toBeGreaterThan(2 * enBase64(16_384));
    const justo = { ...escrito(), list: Array.from({ length: TOPES.lineas }, (_, i) => (i === 0 ? "a".repeat(TOPES.letras) : "Ana")) };
    expect(leerRecibo(justo).ok).toBe(true);
  });

  it("todo junto también tiene un tope, aunque cada campo esté dentro del suyo", () => {
    const larga = "a".repeat(TOPES.letras);
    const cuantas = TOPES.total / TOPES.letras;
    expect(cuantas).toBeLessThan(TOPES.lineas);
    const conLista = (n: number): object => ({ ...escrito(recibo, { sinSobres: true }), batches: [{}], list: Array.from({ length: n }, () => larga) });
    expect(leerRecibo(conLista(cuantas)).ok).toBe(true);
    expect(leerRecibo(conLista(cuantas + 1))).toEqual({ ok: false, porque: "muy-grande" });
    // Los sobres, los resultados y las etiquetas también suman.
    const tx = { ...(escrito().batches[1]?.seal as object), envelope: "A".repeat(TOPES.sobre), result: "A".repeat(TOPES.resultado) };
    const conTandas = (n: number, mas: object): object => ({ ...escrito(), batches: Array.from({ length: n }, () => ({ seal: tx, ...mas })) });
    expect(leerRecibo(conTandas(7, {})).ok).toBe(true);
    expect(leerRecibo(conTandas(8, {}))).toEqual({ ok: false, porque: "muy-grande" });
    expect(leerRecibo(conTandas(7, { labels: Array.from({ length: 80 }, () => larga) }))).toEqual({ ok: false, porque: "muy-grande" });
  });

  const conSello = (cambios: object): object => {
    const x = escrito();
    return { ...x, batches: [x.batches[0], { ...x.batches[1], seal: { ...(x.batches[1]?.seal as object), ...cambios } }] };
  };
  it.each<[string, () => object]>([
    ["net", () => ({ ...escrito(), net: 1 })],
    ["contract", () => ({ ...escrito(), contract: recibo.organiza })],
    ["organizer", () => ({ ...escrito(), organizer: `${recibo.organiza.slice(0, -1)}A` })],
    ["key", () => ({ ...escrito(), key: recibo.clave.toUpperCase().replace("1", "A") })],
    ["wasm", () => ({ ...escrito(), wasm: "3c" })],
    ["room", () => ({ ...escrito(), room: -1 })],
    ["room", () => ({ ...escrito(), room: "010001" })],
    ["room", () => ({ ...escrito(), room: "18446744073709551616" })],
    ["list", () => ({ ...escrito(), list: "Ana" })],
    ["list.1", () => ({ ...escrito(), list: ["Ana", 2] })],
    ["list", () => ({ ...escrito(), list: Array.from({ length: TOPES.lineas + 1 }, () => "Ana") })],
    ["list.1", () => ({ ...escrito(), list: ["Ana", "a".repeat(TOPES.letras + 1)] })],
    ["open", () => ({ ...escrito(), open: undefined })],
    ["open.hash", () => ({ ...escrito(), open: { hash: "x" } })],
    ["batches", () => ({ ...escrito(), batches: {} })],
    ["batches", () => ({ ...escrito(), batches: Array.from({ length: 65 }, () => ({})) })],
    ["batches.1.seal", () => ({ ...escrito(), batches: [{}, {}] })],
    ["batches.0.signature", () => ({ ...escrito(), batches: [{ signature: "ab" }] })],
    ["batches.0.labels.0", () => ({ ...escrito(), batches: [{ labels: [1] }] })],
    ["batches.0.labels.0", () => ({ ...escrito(), batches: [{ labels: ["a".repeat(TOPES.letras + 1)] }] })],
    ["batches.0.salt", () => ({ ...escrito(), batches: [{ salt: 1 }] })],
    ["batches.1.seal.envelope", () => conSello({ envelope: "no es base64!" })],
    ["batches.1.seal.envelope", () => conSello({ envelope: "A".repeat(TOPES.sobre + 1) })],
    ["batches.1.seal.result", () => conSello({ result: 1 })],
    ["batches.1.seal.result", () => conSello({ result: "A".repeat(TOPES.resultado + 1) })],
    ["batches.1.seal.ledger", () => conSello({ ledger: 1.5 })],
    ["batches.1.seal.time", () => conSello({ time: 1.5 })],
    ["close.hash", () => ({ ...escrito(), close: {} })],
  ])("mal escrito en %s, no se lee", (campo, malo) => {
    expect(leerRecibo(malo())).toEqual({ ok: false, porque: "campo", campo });
  });
});
