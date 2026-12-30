import { expect, it } from "vitest";
import { decodeProof, proofUrl, type Proof } from "../protocol/proof";
import { decodeEvento, encodeEvento, verificarUrlDe } from "../protocol/evento";
import { aSorteoDelEvento } from "./eventos";
import { anotarEscena, enlaceConShow, escenas, separarShow } from "./repeticion-enlace";

const p: Proof = { v: 2, names: ["Ana", "Beto", "Cris", "Dani"], round: 45 };
const base = "https://example.org";
const leer = (url: string) => decodeProof(new URL(url).hash);

it("el evento y su enlace individual conservan la presentación, nunca nombres ni ganadores en ella", async () => {
  const d = { winners: [3, 0, 1] };
  anotarEscena(d, "wheel", { lugar: 3 });
  anotarEscena(d, "sapo", { juntos: [1, 0], anteriores: [1] });
  anotarEscena(d, "race", { lugar: 3 });
  const url = await enlaceConShow(p, d, base);
  const s = await aSorteoDelEvento(url, ["Dani", "Ana", "Beto"]);
  const ev = await decodeEvento(await encodeEvento("Sala", [s!]));
  for (const link of [url, await verificarUrlDe(ev.sorteos[0]!, base)]) {
    const { proof, show } = separarShow(await leer(link));
    expect(proof).toEqual(p);
    expect(show).toBe("1:wheel.2:sapo.1.0");
    expect(escenas(show, 3)).toEqual([{ juego: "wheel", puestos: [2] }, { juego: "sapo", puestos: [1, 0] }]);
  }
});

it.each([undefined, null, {}, "2:wheel.0", "1:otro.0", "1:race.0.0", "1:race.1", "1:race.-1", "1:race.0:"])("descarta una indicación ausente o rota (%j) sin alterar el comprobante", async show => {
  const datos = { ...p, show };
  const limpio = separarShow(await leer(await proofUrl(datos, base)));
  expect(limpio.proof).toEqual(p);
  expect(escenas(limpio.show, 1)).toEqual([]);
});

it("no inventa shows al retomar ni para enlaces viejos, ni publica un plan incompleto", async () => {
  const d = { winners: [2, 1] };
  const viejo = await proofUrl(p, base);
  expect(await enlaceConShow(p, d, base)).toBe(viejo);
  anotarEscena(d, "race", { lugar: 2 });
  expect(await enlaceConShow(p, d, base)).toBe(viejo);
});

it("conserva la escena anterior al dar el último premio sin rival", async () => {
  const d = { winners: [1, 0] };
  const proof = { ...p, names: ["Ana", "Beto"], numWinners: 2 };
  anotarEscena(d, "race", { lugar: 1 });
  const limpio = separarShow(await leer(await enlaceConShow(proof, d, base)));
  expect(limpio.proof).toEqual(proof);
  expect(limpio.show).toBe("1:race.0:sin.1");
  expect(escenas(limpio.show, 2, 2)).toEqual([{ juego: "race", puestos: [0] }]);
  expect(escenas(limpio.show, 2, 3)).toEqual([]);
});

it("con 300 premios no repite las exclusiones y si no entra conserva el enlace original", async () => {
  const winners = Array.from({ length: 300 }, (_, i) => i);
  const d = { winners };
  const proof = { ...p, names: Array.from({ length: 301 }, (_, i) => String(i)) };
  for (const k of winners) anotarEscena(d, "toborochi", { lugar: k + 1, anteriores: winners.slice(0, k) });
  const link = await enlaceConShow(proof, d, base);
  expect(link.length).toBeLessThanOrEqual(8000);
  expect(escenas(separarShow(await leer(link)).show, 300)).toHaveLength(300);
  const largo = base + "/".repeat(7999 - (await proofUrl(proof, base)).length);
  expect(await enlaceConShow(proof, d, largo)).toBe(await proofUrl(proof, largo));
});
