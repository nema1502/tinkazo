import { describe, expect, it } from "vitest";
import { type RespuestaDeLlaves, TOKEN_FRESCO_S, crearMemoriaDeLlaves, frescura, verificarIdentidadDeGoogle } from "./identidad-google";
import vectores from "./identidad-google-vectores.json";

/**
 * La verificación del token de Google del portero: la copia de la de la sala, con `iat` y `nonce`. Corre el mismo JSON de
 * vectores que la sala (`workers/sala/src/identidad-google-vectores.test.ts`): si una copia cambia y la otra no, se cae una de
 * las dos. Nada llama a Google de verdad: las llaves salen del JSON.
 */

const servir =
  (llaves: unknown, contador = { n: 0 }) =>
  async (): Promise<RespuestaDeLlaves> => {
    contador.n++;
    return { ok: true, status: 200, headers: { get: (n: string) => (n.toLowerCase() === "cache-control" ? "public, max-age=3600" : null) }, json: async () => llaves };
  };

describe("los vectores compartidos con la sala", () => {
  it("cada vector da lo esperado, con la hora de emisión y el nonce", async () => {
    const memoria = crearMemoriaDeLlaves();
    expect(vectores.vectores.length).toBeGreaterThanOrEqual(20);
    for (const v of vectores.vectores) {
      const r = await verificarIdentidadDeGoogle(v.token, { clienteId: vectores.clienteId, ahora: () => vectores.ahora, pedir: servir(vectores.llaves), memoria });
      if (v.esperado.ok) {
        expect(r, v.nombre).toEqual({ ok: true, usuario: v.esperado.usuario, correo: v.esperado.correo, iat: v.esperado.iat, nonce: v.esperado.nonce, azp: "sin" });
      } else {
        expect(r, v.nombre).toEqual({ ok: false, motivo: v.esperado.motivo });
      }
    }
  });

  it("los dos lados del archivo: hay buenos y hay de cada rechazo de la lista", () => {
    const motivos = new Set(vectores.vectores.filter((v) => !v.esperado.ok).map((v) => v.esperado.motivo));
    for (const m of ["firma", "mal-formado", "emisor", "audiencia", "vencido", "correo-sin-verificar"]) expect(motivos, m).toContain(m);
    expect(vectores.vectores.filter((v) => v.esperado.ok).length).toBeGreaterThanOrEqual(5);
    // Ninguna llave privada en el archivo.
    expect(JSON.stringify(vectores)).not.toMatch(/"d"|"p"|"q"|"dp"|"dq"|"qi"|PRIVATE/);
  });

  it("sin las llaves de Google, `llaves-no-disponibles` (el portero contesta 503 google)", async () => {
    const caido = async (): Promise<RespuestaDeLlaves> => {
      throw new Error("sin-red");
    };
    const v = vectores.vectores[0];
    if (!v) throw new Error("sin vectores");
    const r = await verificarIdentidadDeGoogle(v.token, { clienteId: vectores.clienteId, ahora: () => vectores.ahora, pedir: caido, memoria: crearMemoriaDeLlaves() });
    expect(r).toEqual({ ok: false, motivo: "llaves-no-disponibles" });
  });

  it("sin identificador de cliente no entra nadie", async () => {
    const v = vectores.vectores[0];
    if (!v) throw new Error("sin vectores");
    expect(await verificarIdentidadDeGoogle(v.token, { clienteId: "", ahora: () => vectores.ahora, pedir: servir(vectores.llaves), memoria: crearMemoriaDeLlaves() })).toEqual({
      ok: false,
      motivo: "audiencia",
    });
  });
});

describe("frescura: un token de hasta 300 segundos", () => {
  const ahora = 1_800_000_000_000;
  it("de 300 s pasa, de 301 s es viejo, sin iat es viejo", () => {
    expect(TOKEN_FRESCO_S).toBe(300);
    expect(frescura(ahora / 1000 - 300, ahora)).toBeNull();
    expect(frescura(ahora / 1000 - 301, ahora)).toBe("viejo");
    expect(frescura(null, ahora)).toBe("viejo");
    expect(frescura(ahora / 1000, ahora)).toBeNull();
  });

  it("emitido hasta un minuto en el futuro pasa (relojes distintos); más, es un token mal formado", () => {
    expect(frescura(ahora / 1000 + 60, ahora)).toBeNull();
    expect(frescura(ahora / 1000 + 61, ahora)).toBe("mal-formado");
  });
});
