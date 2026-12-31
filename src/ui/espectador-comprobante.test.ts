// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import V from "../../docs/vectors.json";
import { decodeProof } from "../protocol/proof";
import { enlaceDelComprobante } from "./espectador";
import type { DatosEspectador } from "./espectador-enlace";
import { separarShow } from "./separar-show";

const { round, signature, randomness } = V.quicknet;
const DATOS: DatosEspectador = { r: round, g: "sapo", p: "epico", w: 1, n: ["Ana", "Beto", "Nora"], net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "42", h: 1 };

beforeEach(() => vi.stubGlobal("CompressionStream", undefined));

it("el comprobante que se manda desde el celular de quien mira lleva el juego y la duración de la sala", async () => {
  const enlace = await enlaceDelComprobante(DATOS, { beacon: { round, signature, randomness }, winners: [1], escenas: [{ juego: "sapo", puestos: [0] }] });
  const { proof, show, ritmo } = separarShow(await decodeProof(new URL(enlace).hash));
  expect([show, ritmo]).toEqual(["1:sapo.0", "epico"]);
  expect(proof).toMatchObject({ names: DATOS.n, round, signature, id: "42" });
});
