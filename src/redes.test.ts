// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import V from "../docs/vectors.json";
import { T } from "./i18n";
import { TEXTOS_SITIO } from "./sitio/textos";
import { roundTime } from "./protocol/quicknet";
import { encodeProof } from "./protocol/proof";
import { leerRegistroConRespaldo } from "./registro-con-respaldo";

vi.mock("./registro-con-respaldo", () => ({ leerRegistroConRespaldo: vi.fn() }));
vi.mock("./protocol/firma", async () => ({
  prepararFirma: () => undefined, verifyRoundAsync: (await import("./protocol/drand")).verifyRound,
}));

const contract = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const { round, signature, randomness } = V.quicknet;
const winners = V.cases.find(c => c.k === 3)!.winners;
const sello = { id: "4", organizer: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY",
  listHash: V.list_hash, count: V.count, numWinners: 3, round, sealedAt: roundTime(round) - 60, meta: "Privado", drawn: true };
const resultado = { raffleId: "4", round, signature, randomness, winners, drawnAt: roundTime(round) };
const registro = { wasm: "c2403e081fc2d91ee86ea5faf58861e2d91d38f4846585b4f08ad215d85a546e", siguiente: 5, sello, resultado };
const hash = "publico/testnet/" + contract + "/4";
const leer = vi.mocked(leerRegistroConRespaldo);

beforeEach(() => {
  vi.resetModules();
  leer.mockReset().mockResolvedValue(registro);
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, addListener() {} }));
  vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
});

async function abrir(fragmento: string, idioma = "es") {
  history.replaceState(null, "", "/verificar.html?lang=" + idioma + "#" + fragmento);
  const pagina = new DOMParser().parseFromString(readFileSync("verificar.html", "utf8"), "text/html");
  pagina.querySelectorAll("script").forEach(s => s.remove());
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = JSON.stringify({ es: { ...T.es, ...TEXTOS_SITIO.es }, en: { ...T.en, ...TEXTOS_SITIO.en } });
  document.body.replaceChildren(...Array.from(pagina.body.childNodes, n => document.importNode(n, true)), textos);
  await import("./verify");
  return document.querySelector("main")!;
}

it("desde el comprobante con lista copia exclusivamente red, contrato y número", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const main = await abrir(await encodeProof({ v: 2, names: V.list, round, signature, net: "testnet", contract, id: "4" }));
  const boton = () => [...main.querySelectorAll("button")].find(b => b.textContent?.includes("para redes"));
  await vi.waitFor(() => expect(boton()).toBeDefined(), { timeout: 5000 });
  expect(main.querySelectorAll("#v-winners .winner-card")).toHaveLength(3);
  boton()!.click();
  expect(writeText.mock.calls).toEqual([[location.origin + "/verificar.html#" + hash]]);
});

it.each([["es", "Los nombres no se comprueban"], ["en", "Names are not verified"]])("comprueba los puestos sin nombres ni verde (%s)", async (lang, aviso) => {
  const main = await abrir(hash, lang);
  await vi.waitFor(() => expect(main.textContent).toContain(V.list_hash));
  expect(main.textContent).toContain(aviso);
  expect(main.textContent).toContain(winners.map(i => i + 1).join(", "));
  expect(main.textContent).not.toContain("Privado");
  for (const n of V.list) expect(main.textContent).not.toContain(n);
  expect(main.querySelector(".ok, #verdict, #v-names")).toBeNull();
});

it.each([null, { ...registro, resultado: { ...resultado, winners: [...winners].reverse() } },
  { ...registro, resultado: { ...resultado, signature: "0".repeat(96) } }])("sin datos o si no coinciden no publica puestos (%#)", async r => {
  leer.mockResolvedValue(r ?? { ...registro, sello: null });
  const main = await abrir(hash);
  await vi.waitFor(() => expect(main.textContent).toContain("No se pudo confirmar"));
  expect(main.textContent).not.toContain(V.list_hash);
  expect(main.querySelector(".ok")).toBeNull();
});

it("no consulta números posteriores al retiro del contrato", async () => {
  const anterior = "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH";
  const main = await abrir("publico/testnet/" + anterior + "/937");
  await vi.waitFor(() => expect(main.textContent).toContain("No se pudo confirmar"));
  expect(leer).not.toHaveBeenCalled();
});

it.each(["lista", "redes"])("no comparte el reparto de Amigo secreto (%s)", async modo => {
  const { hexToBytes } = await import("./protocol/quicknet");
  const { select } = await import("./protocol/select");
  leer.mockResolvedValue({
    ...registro,
    sello: { ...sello, meta: "Amigo secreto", numWinners: V.count },
    resultado: { ...resultado, winners: select(hexToBytes(randomness), hexToBytes(V.list_hash), V.count, V.count) },
  });
  const main = await abrir(modo === "redes" ? hash : await encodeProof({
    v: 2, names: V.list, round, signature, net: "testnet", contract, id: "4", prize: "Amigo secreto",
  }));
  if (modo === "redes") {
    await vi.waitFor(() => expect(main.textContent).toContain("No se pudo confirmar"));
    expect(main.textContent).not.toContain("Puestos ganadores");
  } else {
    await vi.waitFor(() => expect(main.querySelectorAll("#v-winners .winner-card")).toHaveLength(V.count));
    expect(main.textContent).not.toContain("para redes");
  }
});

it("la tarjeta no promete comprobar nombres sin lista", () => {
  const pagina = new DOMParser().parseFromString(readFileSync("verificar.html", "utf8"), "text/html");
  expect(pagina.querySelector('meta[property="og:description"]')?.getAttribute("content")).toContain("Sin la lista");
});
