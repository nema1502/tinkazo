import { createHash } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { esCuentaC, esNonce } from "./contrato-portero";
import { claveDe, type AlmacenLocal } from "./estado";
import { firmandoEnOtraPestana, pendienteDeLaLista, type SelloPendiente } from "./pendiente";
import {
  MAX_SELLADOS,
  VIDA_DE_LA_MARCA_MS,
  VIDA_DE_LOS_SELLADOS_MS,
  VIDA_DEL_PENDIENTE_MS,
  anotarSelladoConLlave,
  claveDeLaMarca,
  claveDeLosSellados,
  claveDeLasCuentas,
  claveDelPendiente,
  esCuentaDeContrato,
  esNonceDeEntrada,
  hayAlgoSinResolver,
  hayCuentaGuardada,
  selladoConLlave,
} from "./sin-resolver";

/**
 * Lo que la llave dejó en el almacén, leído sin el módulo (paquete F, vuelta 4 de la revisión): la guarda de lo sin resolver
 * cuenta solo las filas que el módulo toma (una fila rara no traba la lista ni salta las guardas del sello), la dirección de
 * contrato se comprueba igual que con el SDK, y los sorteos sellados con la llave se recuerdan por red y por contrato.
 */

const C = StrKey.encodeContract(createHash("sha256").update("sin-resolver:c").digest());
const HUELLA = "ab".repeat(32);
const T0 = 1_800_000_000_000;

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

const sello = (o: Partial<Record<keyof SelloPendiente, unknown>> = {}): Record<string, unknown> => ({ cuenta: C, huella: HUELLA, cantidad: 20, ganadores: 1, meta: "Premio", ronda: 100, nonce: "-5", vence: 2_000, func: "AAAA", auth: "BBBB", desde: T0, ...o });

describe("las cuentas de sellar de este aparato, sin el módulo", () => {
  it("mira la misma clave que el módulo, por red, y sin nada, con la lista vacía o sin almacén dice que no", () => {
    for (const red of ["mainnet", "testnet"] as const) expect(claveDeLasCuentas(red)).toBe(claveDe(red, "cuentas"));
    const a = almacen();
    expect(hayCuentaGuardada("testnet", a)).toBe(false);
    a.datos.set(claveDe("testnet", "cuentas"), "[]");
    expect(hayCuentaGuardada("testnet", a)).toBe(false);
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C }]));
    expect(hayCuentaGuardada("testnet", a)).toBe(true);
    expect(hayCuentaGuardada("mainnet", a)).toBe(false);
    expect(hayCuentaGuardada("testnet", null)).toBe(false);
  });
});

describe("la forma de lo guardado, sin el SDK", () => {
  it("una dirección de contrato se comprueba igual que con el SDK: la letra, el largo, la versión y la suma de control", () => {
    const casos: unknown[] = [C, "", "C", 42, null, undefined, C.toLowerCase(), `${C}A`, C.slice(0, 55)];
    for (let i = 0; i < 40; i++) {
      const buena = StrKey.encodeContract(createHash("sha256").update(`c-${i}`).digest());
      casos.push(buena);
      // Una letra cambiada en cada lugar posible (la suma de control ya no da), y la versión de otra cosa.
      const lugar = (i * 7) % 56;
      const otra = buena[lugar] === "A" ? "B" : "A";
      casos.push(`${buena.slice(0, lugar)}${otra}${buena.slice(lugar + 1)}`);
      casos.push(StrKey.encodeEd25519PublicKey(createHash("sha256").update(`g-${i}`).digest()));
      casos.push(`C${StrKey.encodeEd25519PublicKey(createHash("sha256").update(`x-${i}`).digest()).slice(1)}`);
    }
    for (const c of casos) expect(esCuentaDeContrato(c), String(c)).toBe(esCuentaC(c));
    // Y de verdad acepta y rechaza.
    expect(casos.filter((c) => esCuentaDeContrato(c)).length).toBe(41);
  });

  it("el nonce de una entrada, igual que el del contrato con el portero", () => {
    for (const n of ["0", "1", "-1", "9223372036854775807", "-9223372036854775808", "9223372036854775808", "-9223372036854775809", "01", "-0", "1.5", " 1", "", 7, null]) {
      expect(esNonceDeEntrada(n), String(n)).toBe(esNonce(n));
    }
  });
});

describe("lo que quedó sin resolver de una lista", () => {
  it("una fila del sello guardado que el módulo no toma no traba la lista: la guarda y el módulo dicen lo mismo", () => {
    const malas: Array<Record<string, unknown>> = [
      sello({ cuenta: "C" }),
      sello({ cuenta: StrKey.encodeEd25519PublicKey(createHash("sha256").update("g").digest()) }),
      sello({ nonce: "1.5" }),
      sello({ nonce: 5 }),
      sello({ func: undefined }),
      sello({ auth: 7 }),
      sello({ meta: null }),
      sello({ cantidad: -1 }),
      sello({ ganadores: 1.5 }),
      sello({ ronda: "100" }),
      sello({ vence: undefined }),
      sello({ desde: String(T0) }),
      sello({ premio: "x".repeat(2001) }),
      sello({ huella: "AB".repeat(32) }),
      // Lo que dejaban las pruebas de antes: solo la cuenta, la huella, el nonce y la hora.
      { cuenta: "C", huella: HUELLA, nonce: "1", desde: T0 },
    ];
    for (const mala of malas) {
      const a = almacen();
      a.datos.set(claveDelPendiente("testnet"), JSON.stringify([mala]));
      expect(hayAlgoSinResolver("testnet", HUELLA, T0, a), JSON.stringify(mala).slice(0, 80)).toBe(false);
      expect(pendienteDeLaLista("testnet", HUELLA, T0, a)).toBeNull();
    }
    // La buena, sí, en los dos: viva hasta su vida y no después.
    const a = almacen();
    a.datos.set(claveDelPendiente("testnet"), JSON.stringify([sello({ premio: "" })]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DEL_PENDIENTE_MS - 1, a)).toBe(true);
    expect(pendienteDeLaLista("testnet", HUELLA, T0 + VIDA_DEL_PENDIENTE_MS - 1, a)).not.toBeNull();
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DEL_PENDIENTE_MS, a)).toBe(false);
  });

  it("una marca de firmando que el módulo no toma no traba la lista; la de otra pestaña sí, y la propia no", () => {
    const malas = [{ cuenta: "C", huella: HUELLA, desde: T0, pestana: "otra-pestana-1" }, { cuenta: C, huella: 5, desde: T0, pestana: "otra-pestana-1" }, { cuenta: C, huella: HUELLA, desde: -1, pestana: "otra-pestana-1" }];
    for (const mala of malas) {
      const a = almacen();
      a.datos.set(claveDeLaMarca("testnet"), JSON.stringify([mala]));
      expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, "esta-pestana-1"), JSON.stringify(mala)).toBe(false);
      expect(firmandoEnOtraPestana("testnet", null, HUELLA, T0, a, "esta-pestana-1")).toBe(false);
    }
    const a = almacen();
    a.datos.set(claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: C, huella: HUELLA, desde: T0, pestana: "otra-pestana-1" }]));
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DE_LA_MARCA_MS - 1, a, "esta-pestana-1")).toBe(true);
    expect(firmandoEnOtraPestana("testnet", null, HUELLA, T0 + VIDA_DE_LA_MARCA_MS - 1, a, "esta-pestana-1")).toBe(true);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a, "otra-pestana-1")).toBe(false);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DE_LA_MARCA_MS, a, "esta-pestana-1")).toBe(false);
  });
});

describe("los sorteos sellados con la llave", () => {
  const CONTRATO = StrKey.encodeContract(createHash("sha256").update("contrato").digest());

  it("se recuerdan por red y por contrato, durante su vida", () => {
    const a = almacen();
    expect(selladoConLlave("mainnet", CONTRATO, "42", T0, a)).toBe(false);
    expect(anotarSelladoConLlave("mainnet", CONTRATO, "42", T0, a)).toBe(true);
    expect(selladoConLlave("mainnet", CONTRATO, "42", T0 + VIDA_DE_LOS_SELLADOS_MS - 1, a)).toBe(true);
    expect(selladoConLlave("mainnet", CONTRATO, "42", T0 + VIDA_DE_LOS_SELLADOS_MS, a)).toBe(false);
    // Otro número, otro contrato u otra red: no.
    expect(selladoConLlave("mainnet", CONTRATO, "43", T0, a)).toBe(false);
    expect(selladoConLlave("mainnet", C, "42", T0, a)).toBe(false);
    expect(selladoConLlave("testnet", CONTRATO, "42", T0, a)).toBe(false);
    expect(a.datos.has(claveDeLosSellados("mainnet"))).toBe(true);
  });

  it("guarda solo los más nuevos, no repite, y sin almacén o con un número raro no anota nada", () => {
    const a = almacen();
    for (let i = 1; i <= MAX_SELLADOS + 5; i++) anotarSelladoConLlave("testnet", CONTRATO, String(i), T0 + i, a);
    anotarSelladoConLlave("testnet", CONTRATO, String(MAX_SELLADOS + 5), T0 + 100, a);
    const lista = JSON.parse(a.datos.get(claveDeLosSellados("testnet")) ?? "[]") as Array<{ id: string }>;
    expect(lista).toHaveLength(MAX_SELLADOS);
    expect(new Set(lista.map((x) => x.id)).size).toBe(MAX_SELLADOS);
    expect(selladoConLlave("testnet", CONTRATO, "1", T0 + 200, a)).toBe(false);
    expect(selladoConLlave("testnet", CONTRATO, String(MAX_SELLADOS + 5), T0 + 200, a)).toBe(true);
    expect(anotarSelladoConLlave("testnet", CONTRATO, "42", T0, null)).toBe(false);
    expect(anotarSelladoConLlave("testnet", CONTRATO, "0", T0, a)).toBe(false);
    expect(anotarSelladoConLlave("testnet", "", "42", T0, a)).toBe(false);
    a.datos.set(claveDeLosSellados("testnet"), "{roto");
    expect(selladoConLlave("testnet", CONTRATO, "42", T0, a)).toBe(false);
  });
});
