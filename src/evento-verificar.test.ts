import { describe, expect, it, vi } from "vitest";
import { enlacesParaVerificar } from "./evento-verificar";
import { decodeEvento, encodeEvento, verificarUrlDe, type SorteoDelEvento } from "./protocol/evento";
import { NOCHE_MAX_TANDAS } from "./protocol/noche";
import { decodeProof } from "./protocol/proof";

/**
 * Los enlaces de Verificarlo de la página del evento. Con la noche completa a la vista, cada comprobante anclado lleva sus
 * tandas hermanas. Sin ella, los de siempre: el comprobante de cada sorteo, sin tandas hermanas. Si la apagó la dirección
 * (`?noche=0`), el enlace lo sigue diciendo.
 */

const BASE = "https://tinkazo.app";
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";

const sorteo = (id: string | undefined, sealedAt: number): SorteoDelEvento => ({
  v: 2,
  names: ["Ana", "Beto", "Nora"],
  round: 1000 + sealedAt,
  sealedAt,
  ganadores: ["Ana"],
  ...(id ? { net: "testnet", contract: CONTRATO, id } : {}),
});

const fragmento = (url: string): string => url.slice(url.indexOf("#") + 1);

describe("los enlaces de Verificarlo de la página del evento", () => {
  const sorteos = [sorteo("1", 100), sorteo("2", 200), sorteo(undefined, 300)];

  it("sin la bandera son los de siempre: sin tandas hermanas en el comprobante y sin la bandera en el enlace", async () => {
    const { enlaces, largas } = await enlacesParaVerificar(sorteos, false, BASE);
    expect(largas).toBe(false);
    expect(enlaces).toEqual(await Promise.all(sorteos.map((s) => verificarUrlDe(s, BASE))));
    for (const e of enlaces) {
      expect(e.startsWith(`${BASE}/verificar.html#`)).toBe(true);
      expect((await decodeProof(fragmento(e))).noche).toBeUndefined();
    }
  });

  it("apagada en la dirección, el enlace de cada sorteo también la lleva apagada", async () => {
    vi.stubGlobal("location", { search: "?noche=0" });
    try {
      const { enlaces } = await enlacesParaVerificar(sorteos, false, BASE);
      for (const [i, e] of enlaces.entries()) expect(e).toBe((await verificarUrlDe(sorteos[i] as SorteoDelEvento, BASE)).replace("/verificar.html#", "/verificar.html?noche=0#"));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sin la bandera, el enlace de un sorteo que trae su propio noche es el mismo que arma verificarUrlDe, como antes", async () => {
    const conSuNoche: SorteoDelEvento = { ...sorteo("1", 100), noche: { t: [{ id: "1" }, { id: "77" }] } };
    const { enlaces } = await enlacesParaVerificar([conSuNoche], false, BASE);
    expect(enlaces).toEqual([await verificarUrlDe(conSuNoche, BASE)]);
  });

  it("sin la bandera, el noche que trae un sorteo del enlace se ignora al leer: con la forma o sin ella, el enlace es el de siempre", async () => {
    // Sin la bandera `noche` se saca al leer el enlace, sin bajar el código que lo limpia (protocolo, §7.4). Con ella, uno
    // con la forma pasa y uno sin la forma no.
    const bien = { t: [{ id: "1" }, { id: "77" }] };
    const titulo = "Meetup";
    const sinBandera = await decodeEvento(await encodeEvento(titulo, [{ ...sorteo("1", 100), noche: bien }]));
    expect(sinBandera.sorteos[0]).not.toHaveProperty("noche");
    const conBien = await decodeEvento(await encodeEvento(titulo, [{ ...sorteo("1", 100), noche: bien }]), true);
    expect(conBien.sorteos[0]?.noche).toEqual(bien);
    const conMal = await decodeEvento(await encodeEvento(titulo, [{ ...sorteo("1", 100), noche: { t: "cualquier cosa" } as never }]), true);
    expect(conMal.sorteos[0]).not.toHaveProperty("noche");
    const { enlaces } = await enlacesParaVerificar(sinBandera.sorteos, false, BASE);
    expect(enlaces).toEqual([await verificarUrlDe(sorteo("1", 100), BASE)]);
  });

  it("con la noche a la vista, cada comprobante anclado lleva sus tandas hermanas, y el enlace no lleva ningún parámetro", async () => {
    const { enlaces, largas } = await enlacesParaVerificar(sorteos, true, BASE);
    expect(largas).toBe(false);
    for (const e of enlaces) expect(e.startsWith(`${BASE}/verificar.html#`)).toBe(true);
    const [uno, dos, libre] = await Promise.all(enlaces.map((e) => decodeProof(fragmento(e), true)));
    expect(uno?.noche).toEqual({ t: [{ id: "1" }, { id: "2" }] });
    expect(dos?.noche).toEqual({ t: [{ id: "1" }, { id: "2" }] });
    expect(libre?.noche).toBeUndefined();
  });

  it("con la bandera, en un evento en partes cada comprobante cuenta también los sorteos de las otras", async () => {
    const otras = [{ contract: CONTRATO, id: "3" }, { contract: CONTRATO, id: "4" }];
    const { enlaces } = await enlacesParaVerificar([sorteo("1", 100), sorteo("2", 200)], true, BASE, otras);
    for (const e of enlaces) expect((await decodeProof(fragmento(e), true)).noche).toEqual({ t: [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }] });
    // Sin la bandera, nada de eso: son los enlaces de siempre.
    const sin = await enlacesParaVerificar([sorteo("1", 100), sorteo("2", 200)], false, BASE, otras);
    expect(sin.enlaces).toEqual(await Promise.all([sorteo("1", 100), sorteo("2", 200)].map((s) => verificarUrlDe(s, BASE))));
  });

  it("con la bandera, una noche de más tandas de las que Comprobar lee no viaja, y se avisa", async () => {
    const muchos = Array.from({ length: NOCHE_MAX_TANDAS + 1 }, (_, i) => sorteo(String(i + 1), i));
    const { enlaces, largas } = await enlacesParaVerificar(muchos, true, BASE);
    expect(largas).toBe(true);
    expect((await decodeProof(fragmento(enlaces[0] ?? ""), true)).noche).toBeUndefined();
  });
});
