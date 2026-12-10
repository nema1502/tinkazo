import { describe, expect, it } from "vitest";
import { origenPermitido } from "./logica";

describe("la puerta de la sala", () => {
  it("solo crea salas el sitio, las vistas de Vercel y localhost", () => {
    for (const origen of [
      "https://tinkazo.app",
      "https://www.tinkazo.app",
      "https://tinkazo-git-rama-x.vercel.app",
      "http://localhost:5173",
    ]) {
      expect(origenPermitido(origen), origen).toBe(true);
    }
  });

  it("rechaza dominios parecidos pero ajenos, http en vez de https y lo que no trae origen", () => {
    for (const origen of [
      "https://tinkazo.app.malo.com",
      "https://tinkazo.vercel.app.otro.com",
      "http://tinkazo.app",
      "https://ejemplo.com",
      null,
    ]) {
      expect(origenPermitido(origen), String(origen)).toBe(false);
    }
  });
});
