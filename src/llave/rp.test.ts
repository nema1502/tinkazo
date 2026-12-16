import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { armadoDeLlave, redDeLaLlave } from "./bandera";
import { ORIGEN_PRINCIPAL, RP_ID_LOCAL, RP_ID_PRINCIPAL, rpDeLaLlave } from "./rp";

/** Dónde se ofrece la llave: solo en tinkazo.app (red principal) y en localhost (red de prueba). */

// Lo que pueda traer el .env.local de quien corre las pruebas no cuenta: cada prueba pone lo suyo.
beforeEach(() => {
  vi.stubEnv("VITE_LLAVE", "");
  vi.stubEnv("VITE_LLAVE_DESPLEGADOR", "");
  vi.stubEnv("VITE_LLAVE_RP_ID", "");
});

afterEach(() => vi.unstubAllEnvs());

describe("la bandera VITE_LLAVE", () => {
  it("nace apagada y solo prende con 1 o con prueba, exactos", () => {
    expect(armadoDeLlave({})).toBeNull();
    for (const apagada of ["", "0", "true", "PRUEBA", " 1", "1 ", 1, null, undefined, "mainnet"]) expect(armadoDeLlave({ VITE_LLAVE: apagada }), String(apagada)).toBeNull();
    expect(armadoDeLlave({ VITE_LLAVE: "1" })).toBe("1");
    expect(armadoDeLlave({ VITE_LLAVE: "prueba" })).toBe("prueba");
    expect(redDeLaLlave({ VITE_LLAVE: "1" })).toBe("mainnet");
    expect(redDeLaLlave({ VITE_LLAVE: "prueba" })).toBe("testnet");
    expect(redDeLaLlave({ VITE_LLAVE: "" })).toBeNull();
  });

  it("sin entorno a mano lee el del armado, que en las pruebas viene apagado", () => {
    expect(armadoDeLlave()).toBeNull();
    vi.stubEnv("VITE_LLAVE", "prueba");
    expect(armadoDeLlave()).toBe("prueba");
  });
});

describe("rpDeLaLlave", () => {
  const principal = (host: string, origen: string, rpIdDelArmado?: string) => rpDeLaLlave({ armado: "1", host, origen, rpIdDelArmado });
  const local = (host: string, origen: string, rpIdDelArmado?: string) => rpDeLaLlave({ armado: "prueba", host, origen, rpIdDelArmado });

  it("la red principal solo en https://tinkazo.app, con el RP ID tinkazo.app", () => {
    expect(principal("tinkazo.app", "https://tinkazo.app")).toEqual({ rpId: RP_ID_PRINCIPAL, origenes: [ORIGEN_PRINCIPAL], red: "mainnet" });
    expect(principal("tinkazo.app", "https://tinkazo.app", "tinkazo.app")).not.toBeNull();
    for (const [host, origen] of [
      ["www.tinkazo.app", "https://www.tinkazo.app"],
      ["tinkazo.vercel.app", "https://tinkazo.vercel.app"],
      ["tinkazo-git-una-rama.vercel.app", "https://tinkazo-git-una-rama.vercel.app"],
      ["r.tinkazo.app", "https://r.tinkazo.app"],
      ["localhost", "http://localhost:4173"],
      ["127.0.0.1", "http://127.0.0.1:4173"],
      ["tinkazo.app", "http://tinkazo.app"],
      ["tinkazo.app.evil.example", "https://tinkazo.app.evil.example"],
      ["tinkazo.com", "https://tinkazo.com"],
    ]) {
      expect(principal(host as string, origen as string), host).toBeNull();
    }
    // Un RP ID del armado que no es tinkazo.app no se ofrece (no hay subdominio de firma en esta entrega).
    expect(principal("tinkazo.app", "https://tinkazo.app", "firma.tinkazo.app")).toBeNull();
  });

  it("la red de prueba solo en localhost (nunca 127.0.0.1), con el origen de la página", () => {
    expect(local("localhost", "http://localhost:4173")).toEqual({ rpId: RP_ID_LOCAL, origenes: ["http://localhost:4173"], red: "testnet" });
    expect(local("localhost", "http://localhost:5173")?.origenes).toEqual(["http://localhost:5173"]);
    for (const [host, origen] of [
      ["127.0.0.1", "http://127.0.0.1:4173"],
      ["tinkazo.app", "https://tinkazo.app"],
      ["tinkazo.vercel.app", "https://tinkazo.vercel.app"],
      ["localhost", "http://localhost"],
      ["localhost", "https://evil.example"],
      ["localhost.evil.example", "http://localhost.evil.example:4173"],
    ]) {
      expect(local(host as string, origen as string), host).toBeNull();
    }
    expect(local("localhost", "http://localhost:4173", "tinkazo.app")).toBeNull();
  });

  it("apagada no se ofrece en ningún lado", () => {
    expect(rpDeLaLlave({ armado: null, host: "tinkazo.app", origen: "https://tinkazo.app" })).toBeNull();
    expect(rpDeLaLlave({ armado: null, host: "localhost", origen: "http://localhost:4173" })).toBeNull();
  });
});
