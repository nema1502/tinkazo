import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64url, loQueSeFirma } from "../entrar-con-la-huella/contrato";
import type { RespuestaDeLaLlave } from "../entrar-con-la-huella/pedir";
import { usarLlaveExistente } from "../llave/aparato";
import { type Autenticador, DESPLEGADOR_DE_PRUEBA, HORIZON_DE_MENTIRA, RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira } from "../llave/ayuda-de-pruebas";
import { cuentasDe } from "../llave/estado";
import { REDES_DE_LLAVE } from "../llave/redes";
import { crearLlamadorRpc } from "../llave/rpc-llave";
import { adoptarLaQueEntro } from "./adoptar-la-que-entro";

/**
 * En un aparato nuevo, la respuesta que la persona acaba de dar al entrar deja lista la cuenta, con la comprobación de verdad de la llave y una
 * red de mentira: sin otra ventana y sin crear nada.
 */
const PERSONA = `tk:${"a".repeat(64)}`;
const ORIGEN = "http://localhost:4173";

async function respuestaDe(a: Autenticador, desafio = aBase64url(new Uint8Array(32).fill(5))): Promise<RespuestaDeLaLlave> {
  const firmado = await loQueSeFirma(desafio);
  const c = (await a.get({ publicKey: { challenge: firmado } })) as PublicKeyCredential;
  const r = c.response as AuthenticatorAssertionResponse;
  const b = (x: ArrayBuffer): string => aBase64url(new Uint8Array(x));
  return { credentialId: c.id, authenticatorData: b(r.authenticatorData), clientDataJSON: b(r.clientDataJSON), firma: b(r.signature), firmado: aBase64url(firmado) };
}

describe("dejar listo el aparato con la llave que entró", () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  const fila = REDES_DE_LLAVE.testnet;
  function armar(estado: (o: { credentialId: string }) => unknown) {
    const a = autenticadorDePrograma({ semilla: "ana", rpId: "localhost", origen: ORIGEN });
    const nacida = cuentaNacida(fila, a.llave, a.credencial);
    vi.stubGlobal("fetch", redDeMentira([nacida]).fetch);
    const llave = { credentialId: aBase64url(a.credencial), cuenta: nacida.cuenta, publicKey: aBase64url(a.llave), rpId: "localhost", estado: "activa", etiqueta: "celular", creada: 1, nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre } };
    const ctx = { fila, rp: { rpId: "localhost", origenes: [ORIGEN], red: "testnet" }, desplegador: DESPLEGADOR_DE_PRUEBA.publicKey(), cliente: { estado: async () => estado(llave) }, rpc: crearLlamadorRpc([RPC_DE_MENTIRA]), rpcUrls: [RPC_DE_MENTIRA], horizon: HORIZON_DE_MENTIRA };
    return { a, l: { m: { usarLlaveExistente }, ctx } as unknown as Parameters<typeof adoptarLaQueEntro>[0], nacida };
  }
  const ok = (llave: unknown, ...otras: unknown[]) => ({ tipo: "ok", cuerpo: { llaves: [...otras, llave] } });

  it("queda lista con la misma cuenta, a nombre de quien entró, con una sola huella", async () => {
    const { a, l, nacida } = armar((x) => ok(x));
    const r = await respuestaDe(a);
    expect(a.pedidos).toHaveLength(1);
    expect(await adoptarLaQueEntro(l, { sesion: "tk1.a.b" }, PERSONA, r)).toBe(true);
    expect(a.pedidos).toHaveLength(1);
    expect(cuentasDe("testnet", PERSONA).map((c) => c.cuenta)).toEqual([nacida.cuenta]);
    expect(cuentasDe("testnet", `tk:${"b".repeat(64)}`)).toEqual([]);
  });

  it("no queda lista si la cuenta ya no está activa, si no es la que entró, si la firma es de otra o si el servicio no contesta", async () => {
    const casos: Array<[string, (x: { credentialId: string }) => unknown, (r: RespuestaDeLaLlave) => RespuestaDeLaLlave]> = [
      ["sacada", (x) => ok({ ...x, estado: "perdida" }), (r) => r],
      ["otra credencial", (x) => ok({ ...x, credentialId: "AAAA" }), (r) => r],
      ["no contesta", () => ({ tipo: "sin-respuesta", detalle: "corte" }), (r) => r],
      ["firmó otra cosa", (x) => ok(x), (r) => ({ ...r, firmado: aBase64url(new Uint8Array(32)) })],
      ["rota", (x) => ok(x), (r) => ({ ...r, firma: "???" })],
    ];
    for (const [que, estado, cambiar] of casos) {
      const { a, l } = armar(estado);
      expect(await adoptarLaQueEntro(l, { sesion: "tk1.a.b" }, PERSONA, cambiar(await respuestaDe(a))), que).toBe(false);
        expect(cuentasDe("testnet", PERSONA), que).toEqual([]);
    }
  });
});
