import { describe, expect, it } from "vitest";
import { NOCHE_MAX_TANDAS, OTRAS_PARTES_MAX, conNocheValida, nocheValida, otrasPartesValidas } from "./noche";
import { decodeProof, encodeProof, type Proof } from "./proof";
import { decodeEvento, encodeEvento, nochesDelEvento, otrasPartesDe, verificarUrlConNoche, type SorteoDelEvento } from "./evento";

/**
 * Las tandas hermanas que viajan en el comprobante (`noche`). Van fuera de lo que
 * se comprueba: no cambian la huella, la ronda ni quién gana, y lo que no tiene la
 * forma de un número de sorteo o de un hash de transacción no pasa.
 */

const STX = "a".repeat(64);
const OTRO_STX = "b".repeat(64);
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const OTRO_CONTRATO = "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH";

const sorteo = (id: string | undefined, sealedAt: number, extra: Partial<SorteoDelEvento> = {}): SorteoDelEvento => ({
  v: 2,
  names: ["Ana", "Beto", "Nora"],
  round: 1000 + sealedAt,
  sealedAt,
  ganadores: ["Ana"],
  ...(id ? { net: "testnet", contract: CONTRATO, id } : {}),
  ...extra,
});

describe("las tandas hermanas del comprobante", () => {
  it("deja pasar números de sorteo y hashes bien formados, y nada más", () => {
    expect(
      nocheValida({ t: [{ id: "12" }, { id: "13", stx: STX.toUpperCase() }, { id: "x" }, { stx: "no" }, {}, "a", null, { id: "12" }] }),
    ).toEqual({ t: [{ id: "12" }, { id: "13", stx: STX }] });
    expect(nocheValida({ t: [{ stx: OTRO_STX }, { id: "7", stx: "corto" }] })).toEqual({ t: [{ stx: OTRO_STX }, { id: "7" }] });
  });

  it("una sola tanda no es una noche, y lo que no tiene la forma se descarta entero", () => {
    expect(nocheValida({ t: [{ id: "1" }] })).toBeNull();
    expect(nocheValida({ t: [{ id: "1" }, { id: "x" }] })).toBeNull();
    expect(nocheValida("noche")).toBeNull();
    expect(nocheValida({ t: "x" })).toBeNull();
    expect(nocheValida(null)).toBeNull();
    // Más tandas que las que puede tener un evento: un enlace armado a mano, no se lee.
    const muchas = Array.from({ length: NOCHE_MAX_TANDAS + 1 }, (_, i) => ({ id: String(i + 1) }));
    expect(nocheValida({ t: muchas })).toBeNull();
    expect(nocheValida({ t: muchas.slice(0, NOCHE_MAX_TANDAS) })?.t).toHaveLength(NOCHE_MAX_TANDAS);
  });

  it("el tope va antes de quitar las repetidas: hasta 100 entradas se leen, y quedan a lo sumo 50 distintas", () => {
    // Una repetida es la que trae el mismo número y el mismo hash de transacción: con uno distinto ya es otra tanda.
    const distintas = (n: number): { id: string }[] => Array.from({ length: n }, (_, i) => ({ id: String(i + 1) }));
    const dobles = [...distintas(NOCHE_MAX_TANDAS), ...distintas(NOCHE_MAX_TANDAS)];
    expect(dobles).toHaveLength(NOCHE_MAX_TANDAS * 2);
    expect(nocheValida({ t: dobles })?.t).toHaveLength(NOCHE_MAX_TANDAS);
    // Con una más que el tope de entradas no se lee, aunque casi todas sean la misma.
    expect(nocheValida({ t: [...dobles, { id: "1" }] })).toBeNull();
    expect(nocheValida({ t: Array.from({ length: NOCHE_MAX_TANDAS * 2 + 1 }, () => ({ id: "1" })) })).toBeNull();
    // Y con 51 distintas tampoco, estén donde estén.
    expect(nocheValida({ t: distintas(NOCHE_MAX_TANDAS + 1) })).toBeNull();
    // El mismo número con y sin transacción son dos tandas, no una repetida.
    expect(nocheValida({ t: [{ id: "1" }, { id: "1", stx: STX }, { id: "1" }] })?.t).toEqual([{ id: "1" }, { id: "1", stx: STX }]);
  });

  it("conNocheValida saca la marca que no sirve y deja el resto como está", () => {
    const con = (noche?: unknown): { a: number; noche?: unknown } => (noche === undefined ? { a: 1 } : { a: 1, noche });
    expect(conNocheValida(con({ t: [{ id: "1" }] }))).toEqual({ a: 1 });
    expect(conNocheValida(con({ t: [{ id: "1" }, { id: "2" }] }))).toEqual({ a: 1, noche: { t: [{ id: "1" }, { id: "2" }] } });
    expect(conNocheValida(con())).toEqual({ a: 1 });
  });

  it("viaja en el comprobante, vuelve limpia y no toca lo que se comprueba", async () => {
    const proof: Proof = {
      v: 2,
      names: ["Ana", "Beto"],
      round: 123,
      net: "testnet",
      contract: CONTRATO,
      id: "13",
      noche: { t: [{ id: "12" }, { id: "13" }, { id: "14", stx: STX }] },
    };
    const vuelta = await decodeProof(await encodeProof(proof), true);
    expect(vuelta).toEqual(proof);
    const sucia = await decodeProof(await encodeProof({ ...proof, noche: { t: [{ id: "12" }, { id: "<b>" }] } as unknown as Proof["noche"] }), true);
    expect(sucia.noche).toBeUndefined();
    expect(sucia.names).toEqual(proof.names);
    expect(sucia.round).toBe(proof.round);
  });

  it("sin la noche a la vista, un comprobante que la trae se lee sin ella: se ignora", async () => {
    const proof: Proof = { v: 2, names: ["Ana", "Beto"], round: 123, net: "testnet", contract: CONTRATO, id: "13", noche: { t: [{ id: "12" }, { id: "13" }] } };
    const fragmento = await encodeProof(proof);
    const { noche, ...igual } = proof;
    expect(noche).toBeDefined();
    expect(await decodeProof(fragmento)).toEqual(igual);
    expect(await decodeProof(fragmento, false)).toEqual(igual);
    expect((await decodeProof(fragmento, true)).noche).toEqual(proof.noche);
  });

  it("el evento arma la noche de cada sorteo anclado, en el orden en que se selló", async () => {
    const sorteos = [sorteo("3", 300, { stx: STX }), sorteo("1", 100), sorteo(undefined, 150), sorteo("2", 200), sorteo("9", 120, { contract: OTRO_CONTRATO })];
    const noches = nochesDelEvento(sorteos);
    const esperada = { t: [{ id: "1" }, { id: "2" }, { id: "3", stx: STX }] };
    expect(noches[0]).toEqual(esperada);
    expect(noches[1]).toEqual(esperada);
    expect(noches[3]).toEqual(esperada);
    // Sin anclar no tiene tandas que nombrar, y uno solo en su contrato tampoco.
    expect(noches[2]).toBeNull();
    expect(noches[4]).toBeNull();
    // El enlace del evento no las repite en cada sorteo: las arma la página al abrirse.
    const ev = await decodeEvento(await encodeEvento("Noche", sorteos));
    expect(ev.sorteos.every((s) => s.noche === undefined)).toBe(true);
  });

  it("en un evento de varias partes, cada sorteo cuenta también los de las otras: la noche entera, no solo la parte", () => {
    const parte1 = [sorteo("1", 100), sorteo("2", 200)];
    const parte2 = [sorteo("3", 300, { stx: STX }), sorteo("4", 400)];
    const otras1 = otrasPartesDe([parte1, parte2])[0] ?? [];
    // Solo con la parte, hay dos tandas. Con las otras, cuatro.
    expect(nochesDelEvento(parte1)[0]?.t).toHaveLength(2);
    const entera = nochesDelEvento(parte1, otras1);
    expect(entera[0]).toEqual({ t: [{ id: "1" }, { id: "2" }, { id: "3", stx: STX }, { id: "4" }] });
    expect(entera[1]).toEqual(entera[0]);
    // Un solo sorteo en la parte, con otros en el mismo contrato en las otras partes: ya es una noche.
    expect(nochesDelEvento([sorteo("1", 100)], [{ contract: CONTRATO, id: "3" }])[0]).toEqual({ t: [{ id: "1" }, { id: "3" }] });
    // Los de otro contrato, o los que solo traen su hash, no son de este grupo. Y uno ya repetido no suma dos veces.
    const sinSumar = nochesDelEvento(parte1, [{ contract: OTRO_CONTRATO, id: "8" }, { stx: OTRO_STX }, { contract: CONTRATO, id: "2" }]);
    expect(sinSumar[0]).toEqual({ t: [{ id: "1" }, { id: "2" }] });
    expect(nochesDelEvento([sorteo("1", 100)], [{ contract: OTRO_CONTRATO, id: "8" }])[0]).toBeNull();
  });
});

describe("los sorteos de las otras partes de un evento", () => {
  it("cada parte nombra los sorteos anclados de las demás, y con una sola parte no nombra nada", () => {
    const a = [sorteo("1", 100, { stx: STX }), sorteo(undefined, 150)];
    const b = [sorteo("2", 200), sorteo(undefined, 250, { stx: OTRO_STX })];
    expect(otrasPartesDe([a, b])).toEqual([
      [{ contract: CONTRATO, id: "2" }, { stx: OTRO_STX }],
      [{ contract: CONTRATO, id: "1", stx: STX }],
    ]);
    expect(otrasPartesDe([a])).toEqual([[]]);
  });

  it("viajan en el enlace de evento y vuelven limpias: un número va solo con su contrato", async () => {
    const otras = [{ contract: CONTRATO, id: "2" }, { stx: OTRO_STX.toUpperCase() }];
    const ev = await decodeEvento(await encodeEvento("Noche: parte 1 de 2", [sorteo("1", 100)], otras), true);
    expect(ev.otras).toEqual([{ contract: CONTRATO, id: "2" }, { stx: OTRO_STX }]);
    // Sin la noche a la vista, no se leen: se ignoran, y el sorteo con sus tandas tampoco las trae.
    const sin = await decodeEvento(await encodeEvento("Noche: parte 1 de 2", [sorteo("1", 100, { noche: { t: [{ id: "1" }, { id: "2" }] } })], otras));
    expect(sin.otras).toBeUndefined();
    expect(sin.sorteos[0]?.noche).toBeUndefined();
    expect((await decodeEvento(await encodeEvento("Noche", [sorteo("1", 100, { noche: { t: [{ id: "1" }, { id: "2" }] } })]), true)).sorteos[0]?.noche).toEqual({ t: [{ id: "1" }, { id: "2" }] });
    // Lo que no tiene la forma no pasa: un número sin contrato, un contrato que no es, un hash corto.
    expect(otrasPartesValidas([{ id: "3" }, { contract: "CX", id: "4" }, { stx: "abc" }, "x", null, { contract: CONTRATO, id: "2" }, { contract: CONTRATO, id: "2" }])).toEqual([
      { contract: CONTRATO, id: "2" },
    ]);
    expect(otrasPartesValidas("x")).toBeNull();
    expect(otrasPartesValidas([])).toBeNull();
    const demasiadas = Array.from({ length: OTRAS_PARTES_MAX + 1 }, (_, i) => ({ contract: CONTRATO, id: String(i + 1) }));
    expect(otrasPartesValidas(demasiadas)).toBeNull();
    // Sin otras partes, el enlace no lleva el campo.
    expect((await decodeEvento(await encodeEvento("Noche", [sorteo("1", 100)]))).otras).toBeUndefined();
  });
});

describe("el enlace de verificación de un sorteo del evento", () => {
  const fragmento = (url: string): string => url.slice(url.indexOf("#") + 1);

  it("no lleva las tandas que el sorteo traiga dentro del enlace del evento: solo las que calcula la página", async () => {
    const inventada = { t: [{ id: "1" }, { id: "77" }] };
    const s = sorteo("1", 100, { noche: inventada });
    const sin = await decodeProof(fragmento(await verificarUrlConNoche(s, null, "https://tinkazo.app")), true);
    expect(sin.noche).toBeUndefined();
    const calculada = { t: [{ id: "1" }, { id: "2" }] };
    const con = await decodeProof(fragmento(await verificarUrlConNoche(s, calculada, "https://tinkazo.app")), true);
    expect(con.noche).toEqual(calculada);
  });
});
