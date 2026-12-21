import { describe, expect, it } from "vitest";
import { enlacesParaVerificar } from "./evento-verificar";
import { decodeEvento, encodeEvento, verificarUrlDe, type SorteoDelEvento } from "./protocol/evento";
import { NOCHE_MAX_TANDAS } from "./protocol/noche";
import { decodeProof } from "./protocol/proof";

/**
 * Los enlaces de Verificarlo de la página del evento. Sin la noche completa a la vista (`?noche=1`), los de siempre: el
 * comprobante de cada sorteo, sin tandas hermanas y sin la bandera. Con ella, cada comprobante anclado lleva sus tandas
 * hermanas y el enlace lleva la bandera, así Comprobar sigue con la noche a la vista.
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

  it("sin la bandera, el enlace de un sorteo que trae su propio noche es el mismo que arma verificarUrlDe, como antes", async () => {
    const conSuNoche: SorteoDelEvento = { ...sorteo("1", 100), noche: { t: [{ id: "1" }, { id: "77" }] } };
    const { enlaces } = await enlacesParaVerificar([conSuNoche], false, BASE);
    expect(enlaces).toEqual([await verificarUrlDe(conSuNoche, BASE)]);
  });

  it("sin la bandera, la única diferencia con antes es la limpieza al leer: un noche sin la forma no pasa, uno con la forma va tal cual", async () => {
    // `conCamposValidos` limpia `noche` al leer y al armar, con la bandera o sin ella (protocolo, §7.4). Comprobar sin la
    // bandera lo ignora: lo que llega a su página no cambia nada de lo que muestra.
    const bien = { t: [{ id: "1" }, { id: "77" }] };
    const titulo = "Meetup";
    const conBien = await decodeEvento(await encodeEvento(titulo, [{ ...sorteo("1", 100), noche: bien }]));
    expect(conBien.sorteos[0]?.noche).toEqual(bien);
    const conMal = await decodeEvento(await encodeEvento(titulo, [{ ...sorteo("1", 100), noche: { t: "cualquier cosa" } as never }]));
    expect(conMal.sorteos[0]).not.toHaveProperty("noche");
    const { enlaces } = await enlacesParaVerificar(conMal.sorteos, false, BASE);
    expect(enlaces).toEqual([await verificarUrlDe(sorteo("1", 100), BASE)]);
  });

  it("con la bandera, cada comprobante anclado lleva sus tandas hermanas y el enlace sigue con la bandera", async () => {
    const { enlaces, largas } = await enlacesParaVerificar(sorteos, true, BASE);
    expect(largas).toBe(false);
    for (const e of enlaces) expect(e.startsWith(`${BASE}/verificar.html?noche=1#`)).toBe(true);
    const [uno, dos, libre] = await Promise.all(enlaces.map((e) => decodeProof(fragmento(e))));
    expect(uno?.noche).toEqual({ t: [{ id: "1" }, { id: "2" }] });
    expect(dos?.noche).toEqual({ t: [{ id: "1" }, { id: "2" }] });
    expect(libre?.noche).toBeUndefined();
  });

  it("con la bandera, una noche de más tandas de las que Comprobar lee no viaja, y se avisa", async () => {
    const muchos = Array.from({ length: NOCHE_MAX_TANDAS + 1 }, (_, i) => sorteo(String(i + 1), i));
    const { enlaces, largas } = await enlacesParaVerificar(muchos, true, BASE);
    expect(largas).toBe(true);
    expect((await decodeProof(fragmento(enlaces[0] ?? ""))).noche).toBeUndefined();
  });
});
