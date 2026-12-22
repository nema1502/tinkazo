// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { codigoDe } from "../errores/codigo-de";
import { T } from "../i18n";
import { errorKey } from "../stellar/errores";
import { errorDeRespuesta } from "../stellar/patrocinador";

/**
 * Un no del portero de Prueba porque guardar el sorteo cuesta más de lo que paga (#716, #734). La clasificación común
 * (`errorKey`) lo sigue contando como ocupado: la red la sabe quien escribe el mensaje, así que la regla vive en `anchor.ts`. Lo
 * que la persona lee y el código que se avisa salen de esa misma decisión: la frase del costo, con SELLO-08.
 */

const h = vi.hoisted(() => ({ red: "testnet" as "testnet" | "mainnet", avisos: [] as { clave: string; error: unknown }[] }));
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    get network() {
      return { ...real.network, name: h.red };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => ({ kind: "external", submitsItself: true, address: "GAAA" }) }));
vi.mock("../errores/aviso", () => ({ avisarError: (clave: string, _lugar: string, error: unknown) => void h.avisos.push({ clave, error }) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));

const caro = () => errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" });

beforeEach(() => {
  h.red = "testnet";
  h.avisos = [];
  document.body.innerHTML = '<p id="grab-estado"></p>';
});

/** Escribe el error como lo hace el sorteo al guardar, y devuelve lo que se lee y el código que se avisa. */
async function escribir(error: unknown): Promise<{ texto: string; codigo: string | null }> {
  const { escribirError } = await import("./anchor");
  const caja = document.getElementById("grab-estado") as HTMLElement;
  await escribirError(caja, error, "guardar");
  await vi.waitFor(() => expect(h.avisos).toHaveLength(1));
  const aviso = h.avisos[0] as { clave: string; error: unknown };
  return { texto: caja.textContent ?? "", codigo: codigoDe(aviso.clave, aviso.error, true) };
}

describe("la regla del no del portero por costo", () => {
  it("en Prueba, la frase del costo y el código SELLO-08 salen de la misma decisión", async () => {
    const e = caro();
    const { texto, codigo } = await escribir(e);
    expect(texto).toContain(T.es["errAnchor.porteroCaro"]);
    expect(codigo).toBe("SELLO-08");
    expect(h.avisos[0]?.clave).toBe("porteroCaro");
    expect(errorKey(e)).toBe("busy");
  });

  it("en Oficial, la frase y el código de siempre", async () => {
    h.red = "mainnet";
    const { texto, codigo } = await escribir(caro());
    expect(texto).toContain(T.es["errAnchor.busy"]);
    expect(h.avisos[0]?.clave).toBe("busy");
    expect(codigo).not.toBe("SELLO-08");
  });
});
