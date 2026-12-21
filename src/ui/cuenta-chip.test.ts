// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { crearChip } from "./cuenta-chip";

/**
 * El nombre de la cuenta para el lector de pantalla se arma con las dos marcas en una sola pasada: un nombre visible
 * que diga {v} o que traiga $& se lee tal cual, sin que se reemplace otra vez.
 */

const TEXTOS: Record<string, string> = {
  cuentaAria: "Tu cuenta: {n}. {v}. Abrir el panel de la cuenta.",
  cuentaViaGoogle: "Entraste con Google",
  cuentaViaGoogleC: "Google",
};
const tx = (clave: string): string => TEXTOS[clave] ?? clave;

describe("el nombre de la cuenta para el lector de pantalla", () => {
  it("un nombre que dice {v} y $& se lee tal cual, y la vía va en su lugar", () => {
    const chip = crearChip({ estado: "dentro", via: "google", nombre: "{v} $&", inicial: "V", foto: "", direccion: "" }, { tx });
    expect(chip.getAttribute("aria-label")).toBe("Tu cuenta: {v} $&. Entraste con Google. Abrir el panel de la cuenta.");
  });
});
