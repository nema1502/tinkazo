import { describe, expect, it } from "vitest";
import { RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira } from "./ayuda-de-pruebas";
import { aBase64url } from "./contrato-portero";
import type { LlaveDelAparato } from "./estado";
import { REDES_DE_LLAVE } from "./redes";
import { prepararSello, refrescarLectura, sigueListo } from "./revision";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";

/** La revisión previa al sello: el ledger y el control en vivo, leídos antes del toque. */

const fila = REDES_DE_LLAVE.testnet;
const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };
const T = 1_800_000_000_000;

function aparato(cambios: { reglas?: number } = {}) {
  const autenticador = autenticadorDePrograma({ semilla: "revision", rpId: RP.rpId, origen: RP.origenes[0] as string });
  const nacida = cuentaNacida(fila, autenticador.llave, autenticador.credencial, cambios);
  const cuenta: LlaveDelAparato = {
    credentialId: aBase64url(autenticador.credencial),
    publicKey: aBase64url(autenticador.llave),
    cuenta: nacida.cuenta,
    rpId: RP.rpId,
    etiqueta: "celular",
    nacimiento: { hash: nacida.hash, ledger: nacida.ledger, confianza: "plena" },
    sembrada: 1,
  };
  return { nacida, cuenta };
}

describe("prepararSello", () => {
  it("lista: el último ledger, el control en vivo y la llave en bytes", async () => {
    const { nacida, cuenta } = aparato();
    const red = redDeMentira([nacida], { ultimoLedger: 777 });
    const r = await prepararSello({ fila, rp: RP, cuenta, rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }), ahora: () => T });
    expect("listo" in r).toBe(true);
    if (!("listo" in r)) return;
    expect(r.listo.lectura).toEqual({ ledger: 777, menor: 777, leidoEn: T });
    expect(r.listo.control).toBe("ok");
    expect(sigueListo(r.listo, T + 60_000)).toBe(true);
    expect(sigueListo(r.listo, T + 60_001)).toBe(false);
    red.ultimoLedger = 790;
    const otra = await refrescarLectura(r.listo, crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }), () => T + 20_000);
    expect(otra.lectura).toEqual({ ledger: 790, menor: 790, leidoEn: T + 20_000 });
  });

  it("cuenta la hora de cierre del ledger que leyó: con ella se sabe si el reloj del aparato está corrido", async () => {
    const { nacida, cuenta } = aparato();
    const red = redDeMentira([nacida], { ultimoLedger: 777 });
    const base = crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch });
    let cierre: unknown = "1800000123";
    const rpc: typeof base = { llamar: async (metodo, params, revisar) => ({ ...((await base.llamar(metodo, params, revisar)) as object), ...(metodo === "getLatestLedger" ? { closeTime: cierre } : {}) }) as never };
    const horas: number[] = [];
    const r = await prepararSello({ fila, rp: RP, cuenta, rpc, ahora: () => T, alLeerElCierre: async (s) => void horas.push(s) });
    expect("listo" in r).toBe(true);
    expect(horas).toEqual([1_800_000_123]);
    if (!("listo" in r)) return;
    // Una hora que no es una hora no se cuenta, y si lo de la hora falla, la revisión sigue.
    cierre = "ayer";
    await refrescarLectura(r.listo, rpc, () => T, async (s) => void horas.push(s));
    expect(horas).toHaveLength(1);
    cierre = 1_800_000_200;
    const igual = await refrescarLectura(r.listo, rpc, () => T, () => Promise.reject(new Error("no")));
    expect(igual.lectura).toMatchObject({ ledger: 777, cierre: 1_800_000_200 });
  });

  it("archivada sella igual: el portero la restaura", async () => {
    const { nacida, cuenta } = aparato();
    const red = redDeMentira([nacida], { ultimoLedger: 900, vive: 100 });
    const r = await prepararSello({ fila, rp: RP, cuenta, rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }), ahora: () => T });
    expect("listo" in r && r.listo.control).toBe("archivada");
  });

  it("alterada: dos reglas", async () => {
    const { nacida, cuenta } = aparato({ reglas: 2 });
    const red = redDeMentira([nacida]);
    expect(await prepararSello({ fila, rp: RP, cuenta, rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }) })).toEqual({ falla: "alterada", motivo: "otra-regla" });
  });

  it("sin red: sin respuesta, y no se marca nada", async () => {
    const { nacida, cuenta } = aparato();
    const caida = redDeMentira([nacida], { caido: true });
    expect(await prepararSello({ fila, rp: RP, cuenta, rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: caida.fetch }) })).toMatchObject({ falla: "sin-respuesta" });
  });

  it("una cuenta de otra página u otra red no se prepara", async () => {
    const { nacida, cuenta } = aparato();
    const red = redDeMentira([nacida]);
    const rpc = crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch });
    expect(await prepararSello({ fila, rp: { ...RP, rpId: "tinkazo.app" }, cuenta, rpc })).toEqual({ falla: "otra-pagina" });
    expect(await prepararSello({ fila: REDES_DE_LLAVE.mainnet, rp: RP, cuenta, rpc })).toEqual({ falla: "otra-pagina" });
    expect(red.pedidos).toEqual([]);
  });
});
