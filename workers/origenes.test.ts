import { describe, expect, it } from "vitest";
import { origenPermitido } from "./origenes";

describe("la regla de orígenes compartida", () => {
  it("deja pasar el sitio, www, las vistas previas de Vercel y localhost con puerto", () => {
    for (const origen of [
      "https://tinkazo.app",
      "https://www.tinkazo.app",
      "https://tinkazo-git-rama-x.vercel.app",
      "https://tinkazo-otra.vercel.app",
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
      "https://evil.example",
      null,
    ]) {
      expect(origenPermitido(origen), String(origen)).toBe(false);
    }
  });
});
