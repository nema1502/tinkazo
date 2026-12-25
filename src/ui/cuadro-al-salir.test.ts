// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { CLAVE_ETIQUETAS, hayEtiquetas, ponerEtiquetas } from "../equipos/etiquetas";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { guardarOrg } from "../sala/campana-org";

/**
 * Borrar la campaña al salir (#845) saca sus nombres del cuadro de esta pestaña y de lo guardado para reponerlo, también sin el panel
 * montado. Una lista que no es la suya no se toca.
 */

/** El cuadro de la página. Sin él, lo último que tuvo. */
const cuadro = vi.hoisted(() => {
  const ta = (): HTMLTextAreaElement | null => document.querySelector("#ta");
  let ultimo = "";
  return {
    trabada: false,
    get texto(): string {
      return ta()?.value ?? ultimo;
    },
    set texto(x: string) {
      ultimo = x;
      const el = ta();
      if (el) el.value = x;
    },
  };
});
vi.mock("./participants", async () => {
  const { canonicalList: canonica } = await import("../protocol/canonical");
  return {
    parseNames: () => canonica(cuadro.texto),
    listaBloqueada: () => cuadro.trabada,
    setList: (x: string) => void (cuadro.texto = x),
  };
});
// Lo que trae el paso de la campaña y no se usa acá: la cuenta y los personajes.
vi.mock("./wallet-ui", () => ({ claveDeSellar: () => "", currentSession: () => null }));
vi.mock("../vestidor/en-la-pantalla", () => ({ soltarlos: () => undefined }));

import { alApartarReal } from "./campana-pasar-real";
import { sacarDelCuadro } from "./cuadro-al-salir";
import { mirarLaCampanaAlSalir } from "./salir-campana";

const ANA = Keypair.random().publicKey();
const SUYA = "p1:ana\np1:nora";
const huella = (texto: string): string => bytesToHex(listHash(canonicalList(texto)));
/** Los nombres de la campaña: los pone el paso, uno por línea y en el mismo orden. */
const DE_LA_CAMPANA = new Map([["p1:ana", "Ana"], ["p1:nora", "Nora"]]);
const borrador = (texto: string): void => sessionStorage.setItem("tinkazo.borrador", JSON.stringify({ texto, premio: "", nw: 1 }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<textarea id="ta"></textarea>';
  cuadro.texto = SUYA;
  cuadro.trabada = false;
  borrador(SUYA);
  ponerEtiquetas(DE_LA_CAMPANA, "personas");
});

describe("los nombres que la campaña dejó en el cuadro", () => {
  it("al tocar Borrarla se van, sin ningún panel montado", async () => {
    const sala = { id: "AnaSa001", token: "A".repeat(22), clave: "C".repeat(22), vence: Date.now() + 86_400_000, servicio: "https://s.tinkazo.app", evento: "evento-ana", red: "mainnet" as const };
    guardarOrg(localStorage, { sala, cuenta: ANA, fase: "cerrada", activada: true });
    localStorage.setItem("tinkazo.campana.sorteos", JSON.stringify([{ evento: "evento-ana", red: "mainnet", contrato: "C1", huella: huella(SUYA), premios: 1, organizadora: ANA, pasadaEn: Date.now() }]));
    await mirarLaCampanaAlSalir([ANA], { cuandoSePueda: (f) => f(), ocupada: () => false, decir: () => undefined }, async () => true);
    expect(cuadro.texto).toBe(SUYA);
    [...document.querySelectorAll<HTMLButtonElement>(".salir-campana button")].find((b) => b.textContent === "Borrarla")?.click();
    expect(cuadro.texto).toBe("");
    expect(sessionStorage.getItem("tinkazo.borrador")).toBeNull();
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).toBeNull();
  });

  it("otra lista en el cuadro queda, con sus nombres, y solo se va lo guardado de la campaña", () => {
    cuadro.texto = "Beto\nNora";
    ponerEtiquetas(new Map([["Beto", "Los de Beto"], ["Nora", "Los de Nora"]]));
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe("Beto\nNora");
    expect(sessionStorage.getItem("tinkazo.borrador")).toBeNull();
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).not.toBeNull();
    borrador("Beto\nNora");
    sacarDelCuadro([huella(SUYA)]);
    expect(sessionStorage.getItem("tinkazo.borrador")).toContain("Beto");
  });

  it("de una lista cambiada a mano se van las líneas y los nombres de la campaña, y queda lo que se sumó", () => {
    cuadro.texto = "p1:nora\nBeto, mesa 4";
    borrador("p1:nora\nBeto, mesa 4");
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe("Beto, mesa 4");
    expect(sessionStorage.getItem("tinkazo.borrador")).toBe(JSON.stringify({ texto: "Beto, mesa 4", premio: "", nw: 1 }));
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).toBeNull();
    expect(hayEtiquetas()).toBe(false);
  });

  it("los nombres se van también si el cuadro ya tiene otra lista, o está en una página sin el cuadro", () => {
    cuadro.texto = "Beto\nNora";
    borrador("Beto\nNora");
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe("Beto\nNora");
    expect(sessionStorage.getItem("tinkazo.borrador")).toContain("Beto");
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).toBeNull();
    ponerEtiquetas(DE_LA_CAMPANA, "personas");
    borrador(SUYA);
    document.body.innerHTML = "";
    sacarDelCuadro([huella(SUYA)]);
    expect(sessionStorage.getItem("tinkazo.borrador")).toBeNull();
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).toBeNull();
  });

  it("con la lista trabada los nombres quedan: son los del sorteo que está a la vista", () => {
    cuadro.trabada = true;
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe(SUYA);
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).not.toBeNull();
  });

  describe("en otra pestaña con el panel abierto", () => {
    const sala = { id: "AnaSa001", token: "A".repeat(22), clave: "C".repeat(22), vence: Date.now() + 86_400_000, servicio: "https://s.tinkazo.app", evento: "evento-ana", red: "mainnet" as const };

    it.each([["tal como se pasó", SUYA, ""], ["cambiada a mano", `${SUYA}\nBeto`, "Beto"]])("la lista %s se va con sus nombres", (_cual, hay, queda) => {
      cuadro.texto = hay;
      alApartarReal(sala, huella(SUYA));
      expect(cuadro.texto).toBe(queda);
      expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).toBeNull();
    });

    it("una lista propia queda como estaba", () => {
      cuadro.texto = "Beto\nNora";
      alApartarReal(sala, huella(SUYA));
      expect(cuadro.texto).toBe("Beto\nNora");
    });
  });

  it("con la lista trabada, en una página sin el cuadro o con algo que no se entiende guardado, no toca nada ni lanza", () => {
    cuadro.trabada = true;
    sessionStorage.setItem("tinkazo.borrador", "roto");
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe(SUYA);
    cuadro.trabada = false;
    document.body.innerHTML = "";
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe(SUYA);
    expect(sessionStorage.getItem("tinkazo.borrador")).toBe("roto");
  });
});

it("con la pregunta abierta, los avisos esperan detrás y no le tapan el título", () => {
  expect(readFileSync("src/styles.css", "utf8")).toContain("body:has(.salir-campana) .wallet-notice { display: none; }");
});
