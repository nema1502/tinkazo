import { describe, expect, it } from "vitest";
import { rearmar } from "./rebuild";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/drand";
import { decodeProof } from "../protocol/proof";
import { network } from "../stellar/config";
import type { Entry } from "./history";

const LISTA = "María Quispe\nJorge Mamani\nLucía Flores";
const BASE = "https://tinkazo.app";

const fila = (over: Partial<Entry> = {}): Entry => ({
  id: "7",
  organizer: "GBZ3H2GDQV73TUPY4DFGQYPUXWUUPVJHP77VXSRF6N5P66DWPDR35KWW",
  listHash: bytesToHex(listHash(canonicalList(LISTA))),
  count: 3,
  numWinners: 1,
  round: 32_430_533,
  sealedAt: 1_789_957_797,
  prize: "Un libro",
  fromChain: true,
  ...over,
});

describe("rearmar el comprobante", () => {
  it("con la lista de verdad devuelve un comprobante que se puede abrir", async () => {
    const r = await rearmar(fila(), LISTA, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url.startsWith(`${BASE}/verificar.html#`)).toBe(true);
    const proof = await decodeProof(r.url.slice(r.url.indexOf("#")));
    expect(proof.names).toEqual(canonicalList(LISTA));
    expect(proof.round).toBe(32_430_533);
    expect(proof.prize).toBe("Un libro");
    expect(proof.id).toBe("7");
  });

  it("con otra lista del mismo tamaño no arma nada: la huella no coincide", async () => {
    const r = await rearmar(fila(), "María Quispe\nJorge Mamani\nAna Vargas", BASE);
    expect(r).toEqual({ ok: false, motivo: "huella" });
  });

  it("un nombre de más se avisa como lo que es, y dice cuántos había", async () => {
    const r = await rearmar(fila(), `${LISTA}\nDiego Rojas`, BASE);
    expect(r).toEqual({ ok: false, motivo: "cantidad", cuantos: 4 });
  });

  it("el orden importa: es la lista canónica, no un conjunto", async () => {
    const r = await rearmar(fila(), "Jorge Mamani\nMaría Quispe\nLucía Flores", BASE);
    expect(r).toEqual({ ok: false, motivo: "huella" });
  });

  it("con la planilla de siempre, de apellido, coma y nombre, encuentra la lista que se selló sin las comas", async () => {
    const sellada = ["Mamani Quispe Juan", "Mamani Quispe Rosa"];
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(sellada)), count: 2 }), "Mamani Quispe, Juan\nMamani Quispe, Rosa", BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(sellada);
  });

  it("con la misma planilla, si quien selló dijo que no iban juntos, también la encuentra", async () => {
    const texto = "Ana Quispe, Entregado\nBeto Rojas, Listo";
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(canonicalList(texto))), count: 2 }), texto, BASE);
    expect(r.ok).toBe(true);
  });

  it("si a unos renglones se les dijo que sí y a otros que no, también la encuentra", async () => {
    const texto = "Mamani Quispe, Juan\nMamani Quispe, Rosa\nAna Quispe, Entregado\nBeto Rojas, Listo";
    const sellada = canonicalList("Mamani Quispe Juan\nMamani Quispe Rosa\nAna Quispe, Entregado\nBeto Rojas, Listo");
    const r = await rearmar(fila({ listHash: bytesToHex(listHash(sellada)), count: sellada.length }), texto, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await decodeProof(r.url.slice(r.url.indexOf("#")))).names).toEqual(sellada);
  });

  it("las líneas vacías y los espacios de más no rompen nada", async () => {
    const r = await rearmar(fila(), `  María Quispe  \n\nJorge Mamani\n  Lucía Flores\n\n`, BASE);
    expect(r.ok).toBe(true);
  });
});

describe("rearmar el comprobante de un sorteo que está en un contrato anterior", () => {
  const ANTERIOR = "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH";

  it("el comprobante apunta al contrato donde está el sello, no al vigente", async () => {
    // El número 7 de un contrato anterior no es el 7 del vigente: apuntar al vigente sería mostrar un sorteo ajeno.
    expect(network.contractId).not.toBe(ANTERIOR);
    const r = await rearmar(fila({ contract: ANTERIOR }), LISTA, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const proof = await decodeProof(r.url.slice(r.url.indexOf("#")));
    expect(proof).toMatchObject({ net: network.name, contract: ANTERIOR, id: "7" });
  });

  it("una fila anotada antes de guardar el contrato sigue apuntando al vigente, como siempre", async () => {
    const r = await rearmar(fila(), LISTA, BASE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const proof = await decodeProof(r.url.slice(r.url.indexOf("#")));
    expect(proof.contract).toBe(network.contractId);
    expect(proof.id).toBe("7");
  });
});
