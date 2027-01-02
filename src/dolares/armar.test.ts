import { Address, Asset, scValToNative, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import deployments from "../stellar/deployments.json";
import { USDC_MAINNET, USDC_TESTNET } from "../stellar/pagos";
import { autorizacionDe, ErrorAlArmar, funcionDe, numeroAlAzar, type Llamada } from "./armar";
import { aHex, comunDe, contratoDe } from "./ayuda-de-pruebas";
import { conMayusculas } from "./destino";
import { DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD } from "./redes";

const RED = DOLARES_DE_PRUEBA;
const CUENTA = contratoDe("ana"), OTRA = comunDe("nora"), CASA = "0xCEc3910804E9120F80C524fA122dAA8E7F5C0ADF";

/** Lo que dice una llamada: contrato, función y argumentos, con los bytes en hex. */
function dice(l: Llamada, red = RED): { contrato: string; funcion: string; args: unknown[] } {
  const f = funcionDe(red, l);
  if (f.type !== "hostFunctionTypeInvokeContract") throw new Error("no es una llamada");
  const { contractAddress, functionName, args } = f.invokeContract;
  return { contrato: Address.fromScAddress(contractAddress).toString(), funcion: String(functionName), args: args.map((a) => scValToNative(a) as unknown).map((v) => (v instanceof Uint8Array ? aHex(v) : v)) };
}
const razon = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    return e instanceof ErrorAlArmar ? e.razon : `otro: ${String(e)}`;
  }
  return "se armó";
};

describe("las dos redes", () => {
  it.each([DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD])("en $nombre el contrato del dólar sale de quien lo emite, y el emisor es el de siempre", (red) => {
    expect(new Asset("USDC", red.emisor).contractId(red.passphrase)).toBe(red.dolar);
    expect(red.emisor).toBe({ mainnet: USDC_MAINNET, testnet: USDC_TESTNET }[red.nombre].issuer);
    expect(red.passphrase).toBe(deployments[red.nombre].networkPassphrase);
  });

  it.each([DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD])("en $nombre se pregunta a dos servidores de dueños distintos, y todo va por https", (red) => {
    const [a, b] = red.servidores.map((u) => new URL(u));
    expect(a?.host.split(".").slice(-2)).not.toEqual(b?.host.split(".").slice(-2));
    for (const u of [...red.servidores, red.horizon]) {
      expect(new URL(u).protocol).toBe("https:");
      expect(u.endsWith("/")).toBe(false);
      expect(u).not.toMatch(/tinkazo/i);
    }
  });

  it.each([DOLARES_DE_PRUEBA, DOLARES_DE_VERDAD])("en $nombre no se arma nada a las direcciones de Base que no son de nadie, escritas como sea", (red) => {
    expect(red.nuncaEnBase).toHaveLength(4);
    expect(red.nuncaEnBase).toContain(red.terminaEnBase.toLowerCase());
    expect(conMayusculas(red.terminaEnBase)).toBe(red.terminaEnBase);
    for (const a of red.nuncaEnBase) {
      expect(a).toMatch(/^0x[0-9a-f]{40}$/);
      for (const como of [a, conMayusculas(a)]) expect(razon(() => funcionDe(red, { que: "cruzar", cuenta: CUENTA, a: como, monto: 50_000_000n, costo: 520_000n }))).toBe("destino");
    }
  });

  it("no comparten ninguna dirección", () => {
    const de = (r: typeof RED): string[] => [...r.servidores, r.horizon, r.dolar, r.emisor, r.puente, r.passphrase, ...r.nuncaEnBase];
    expect(de(DOLARES_DE_PRUEBA).filter((x) => de(DOLARES_DE_VERDAD).includes(x))).toEqual([]);
  });
});

describe("las cuatro llamadas", () => {
  it("probar: mandarse cero a sí misma", () => {
    expect(dice({ que: "probar", cuenta: CUENTA })).toEqual({ contrato: RED.dolar, funcion: "transfer", args: [CUENTA, CUENTA, 0n] });
  });

  it("mandar: a una cuenta común o a otra que se abre con la huella", () => {
    expect(dice({ que: "mandar", cuenta: CUENTA, a: OTRA, monto: 123_456_789n })).toEqual({ contrato: RED.dolar, funcion: "transfer", args: [CUENTA, OTRA, 123_456_789n] });
    expect(dice({ que: "mandar", cuenta: CUENTA, a: contratoDe("beto"), monto: 1n }).args[1]).toBe(contratoDe("beto"));
  });

  it("permitir: solo al puente, ese monto y hasta ese bloque", () => {
    expect(dice({ que: "permitir", cuenta: CUENTA, monto: 50_000_000n, hasta: 6_000_180 })).toEqual({ contrato: RED.dolar, funcion: "approve", args: [CUENTA, RED.puente, 50_000_000n, 6_000_180] });
  });

  it("cruzar: los mismos argumentos, en el mismo orden, de una salida que ya anduvo en la red de prueba", () => {
    // La transacción 77afc9e8b4cf0678fa2bcf5f5aa82a819ffb433f63f895f7231f140a83a03c72, del 1 de enero de 2027.
    expect(dice({ que: "cruzar", cuenta: CUENTA, a: CASA, monto: 16_000_000n, costo: 576_770n })).toEqual({
      contrato: RED.puente,
      funcion: "deposit_for_burn_with_hook",
      args: [CUENTA, 16_000_000n, 6, "000000000000000000000000cec3910804e9120f80c524fa122daa8e7f5c0adf", RED.dolar, "0".repeat(64), 576_770n, 2000, "636374702d666f72776172640000000000000000000000000000000000000000"],
    });
  });

  it("cada una va al contrato de su red", () => {
    const l: Llamada = { que: "cruzar", cuenta: CUENTA, a: CASA, monto: 50_000_000n, costo: 520_000n };
    expect(dice(l, DOLARES_DE_VERDAD)).toMatchObject({ contrato: DOLARES_DE_VERDAD.puente });
    expect(dice(l, DOLARES_DE_VERDAD).args[4]).toBe(DOLARES_DE_VERDAD.dolar);
  });
});

describe("lo que no se arma", () => {
  const mandar = (c: Partial<Extract<Llamada, { que: "mandar" }>>) => () => funcionDe(RED, { que: "mandar", cuenta: CUENTA, a: OTRA, monto: 10n, ...c });
  const cruzar = (c: Partial<Extract<Llamada, { que: "cruzar" }>>) => () => funcionDe(RED, { que: "cruzar", cuenta: CUENTA, a: CASA, monto: 50_000_000n, costo: 520_000n, ...c });

  it.each([
    ["desde una cuenta común", mandar({ cuenta: OTRA }), "cuenta"],
    ["desde una dirección rota", mandar({ cuenta: `${CUENTA.slice(0, -1)}A` }), "cuenta"],
    ["a sí misma", mandar({ a: CUENTA }), "destino"],
    ["a quien emite el dólar, que los borra", mandar({ a: RED.emisor }), "destino"],
    ["al contrato del dólar", mandar({ a: RED.dolar }), "destino"],
    ["al contrato del puente", mandar({ a: RED.puente }), "destino"],
    ["a una dirección mal copiada", mandar({ a: `${OTRA.slice(0, -1)}${OTRA.endsWith("A") ? "B" : "A"}` }), "destino"],
    ["a una dirección de Base", mandar({ a: CASA }), "destino"],
    ["cero", mandar({ monto: 0n }), "monto"],
    ["menos que cero", mandar({ monto: -1n }), "monto"],
    ["más de lo que entra", mandar({ monto: 1n << 63n }), "monto"],
    ["por el puente, a una dirección corta", cruzar({ a: CASA.slice(0, -1) }), "destino"],
    ["por el puente, a la dirección cero", cruzar({ a: `0x${"0".repeat(40)}` }), "destino"],
    ["por el puente, a una cuenta de Stellar", cruzar({ a: OTRA }), "destino"],
    ["por el puente, con un decimal que no cruza", cruzar({ monto: 50_000_001n }), "monto"],
    ["por el puente, con un costo que se come todo", cruzar({ costo: 50_000_000n }), "costo"],
    ["por el puente, con un costo que no se puede contar", cruzar({ costo: 520_001n }), "costo"],
    ["por el puente, con un costo negativo", cruzar({ costo: -10n }), "costo"],
    ["un permiso sin vencimiento", () => funcionDe(RED, { que: "permitir", cuenta: CUENTA, monto: 10n, hasta: 0 }), "hasta"],
    ["un permiso que no entra en la red", () => funcionDe(RED, { que: "permitir", cuenta: CUENTA, monto: 10n, hasta: 2 ** 32 }), "hasta"],
  ])("%s", (_, f, esperada) => expect(razon(f)).toBe(esperada));
});

describe("la autorización", () => {
  const l: Llamada = { que: "mandar", cuenta: CUENTA, a: OTRA, monto: 200_000_000n };

  it("es de la cuenta de la huella, sin firmar, con su número y nada colgado debajo", () => {
    const e = autorizacionDe(RED, l, -5n);
    if (e.credentials.type !== "sorobanCredentialsAddress") throw new Error("otra credencial");
    const { address, nonce, signature, signatureExpirationLedger } = e.credentials.address;
    expect(Address.fromScAddress(address).toString()).toBe(CUENTA);
    expect(BigInt(nonce)).toBe(-5n);
    expect(signature.type).toBe("scvVoid");
    expect(signatureExpirationLedger).toBe(0);
    expect(e.rootInvocation.subInvocations).toEqual([]);
    const f = funcionDe(RED, l);
    if (e.rootInvocation.function.type !== "sorobanAuthorizedFunctionTypeContractFn" || f.type !== "hostFunctionTypeInvokeContract") throw new Error("otra función");
    expect(aHex(e.rootInvocation.function.contractFn.toXdr())).toBe(aHex(f.invokeContract.toXdr()));
    expect(xdr.SorobanAuthorizationEntry.fromXdr(e.toXdr("base64"), "base64").toXdr("base64")).toBe(e.toXdr("base64"));
  });

  it("no se arma si la llamada no sirve, ni con un número que no entra", () => {
    expect(razon(() => autorizacionDe(RED, { ...l, cuenta: "cualquiera" }, 1n))).toBe("cuenta");
    expect(razon(() => autorizacionDe(RED, { ...l, monto: 0n }, 1n))).toBe("monto");
    expect(razon(() => autorizacionDe(RED, l, 1n << 63n))).toBe("numero");
    expect(razon(() => autorizacionDe(RED, l, -(1n << 63n)))).toBe("se armó");
  });

  it("el número sale de ocho bytes al azar, con su signo", () => {
    expect(numeroAlAzar((b) => b.fill(0xff))).toBe(-1n);
    expect(numeroAlAzar((b) => { b.set([0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]); return b; })).toBe((1n << 63n) - 1n);
    expect(new Set(Array.from({ length: 50 }, () => numeroAlAzar())).size).toBe(50);
  });
});
