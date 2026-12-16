import { describe, expect, it } from "vitest";
import vectores from "../../patrocinio/src/llave/identidad-google-vectores.json";
import { type RespuestaDeLlaves, crearMemoriaDeLlaves, verificarIdentidadDeGoogle } from "./identidad-google";

/**
 * El mismo JSON de vectores que corre la copia del portero (`workers/patrocinio/src/llave/identidad-google.test.ts`): la sala y
 * el portero tienen que dar el mismo resultado para cada token. Lo arma `scripts/vectores-identidad-google.mjs`. La sala no lee
 * la hora de emisión ni el nonce: de un token bueno se comparan el usuario y el correo.
 */

const servir = (llaves: unknown) => async (): Promise<RespuestaDeLlaves> => ({
  ok: true,
  status: 200,
  headers: { get: (n: string) => (n.toLowerCase() === "cache-control" ? "public, max-age=3600" : null) },
  json: async () => llaves,
});

describe("los vectores compartidos con el portero", () => {
  it("cada vector da lo esperado en la sala", async () => {
    const memoria = crearMemoriaDeLlaves();
    for (const v of vectores.vectores) {
      const r = await verificarIdentidadDeGoogle(v.token, { clienteId: vectores.clienteId, ahora: () => vectores.ahora, pedir: servir(vectores.llaves), memoria });
      if (v.esperado.ok) {
        expect(r, v.nombre).toMatchObject({ ok: true, usuario: v.esperado.usuario, correo: v.esperado.correo });
      } else {
        expect(r, v.nombre).toEqual({ ok: false, motivo: v.esperado.motivo });
      }
    }
  });
});
