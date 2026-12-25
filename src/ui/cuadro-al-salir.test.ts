// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { CLAVE_ETIQUETAS, ponerEtiquetas } from "../equipos/etiquetas";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { guardarOrg } from "../sala/campana-org";

/**
 * Borrar la campaña al salir (#845) saca sus nombres del cuadro de esta pestaña y de lo guardado para reponerlo, también sin el panel
 * montado. Una lista que no es la suya no se toca.
 */

const cuadro = vi.hoisted(() => ({ texto: "", trabada: false }));
vi.mock("./participants", async () => {
  const { canonicalList: canonica } = await import("../protocol/canonical");
  return {
    parseNames: () => canonica(cuadro.texto),
    listaBloqueada: () => cuadro.trabada,
    setList: (x: string) => void (cuadro.texto = x),
  };
});

import { sacarDelCuadro } from "./cuadro-al-salir";
import { mirarLaCampanaAlSalir } from "./salir-campana";

const ANA = Keypair.random().publicKey();
const SUYA = "p1:ana\np1:nora";
const huella = (texto: string): string => bytesToHex(listHash(canonicalList(texto)));
const borrador = (texto: string): void => sessionStorage.setItem("tinkazo.borrador", JSON.stringify({ texto, premio: "", nw: 1 }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = '<textarea id="ta"></textarea>';
  cuadro.texto = SUYA;
  cuadro.trabada = false;
  borrador(SUYA);
  ponerEtiquetas(new Map([["p1:ana", "Ana"]]), "personas");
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
    sacarDelCuadro([huella(SUYA)]);
    expect(cuadro.texto).toBe("Beto\nNora");
    expect(sessionStorage.getItem("tinkazo.borrador")).toBeNull();
    expect(sessionStorage.getItem(CLAVE_ETIQUETAS)).not.toBeNull();
    borrador("Beto\nNora");
    sacarDelCuadro([huella(SUYA)]);
    expect(sessionStorage.getItem("tinkazo.borrador")).toContain("Beto");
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
