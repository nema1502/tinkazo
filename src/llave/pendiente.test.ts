import { createHash } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import type { AlmacenLocal } from "./estado";
import { MAX_PENDIENTES, VIDA_DEL_PENDIENTE_MS, VIDA_DE_LA_MARCA_MS, firmandoEnOtraPestana, guardarPendiente, idDeLaPestana, marcarFirmando, olvidarPendiente, otroPendienteVivo, pendienteDe, pendienteDeLaLista, soltarFirmando, soltarMarcasDeLaPestana, type SelloPendiente } from "./pendiente";
import { hayAlgoSinResolver, olvidarLosDeLaRonda } from "./sin-resolver";

const C = StrKey.encodeContract(createHash("sha256").update("pendiente:c").digest());
const OTRA = StrKey.encodeContract(createHash("sha256").update("pendiente:otra").digest());
const HUELLA = "ab".repeat(32);
const T0 = 1_800_000_000_000;

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

const sello = (o: Partial<SelloPendiente> = {}): SelloPendiente => ({ cuenta: C, huella: HUELLA, cantidad: 20, ganadores: 1, meta: "Premio", ronda: 100, nonce: "-5", vence: 2_000, func: "AAAA", auth: "BBBB", desde: T0, ...o });

describe("el sello con la llave que pudo haber salido", () => {
  it("si el sorteo se siguió desde Mis sorteos, se olvida el de esa lista y esa ronda, y ningún otro", () => {
    const a = almacen(), DE_OTRA_LISTA = "cd".repeat(32);
    for (const s of [sello(), sello({ nonce: "2", ronda: 200 }), sello({ nonce: "3", huella: DE_OTRA_LISTA })]) guardarPendiente("testnet", s, T0, a);
    olvidarLosDeLaRonda("testnet", HUELLA, 100, a);
    expect(pendienteDeLaLista("testnet", HUELLA, T0, a)?.ronda).toBe(200);
    expect(pendienteDeLaLista("testnet", DE_OTRA_LISTA, T0, a)?.nonce).toBe("3");
  });

  it("se guarda antes de mandar y lo encuentra el toque siguiente de esa cuenta y esa lista, por red", () => {
    const a = almacen();
    expect(guardarPendiente("testnet", sello(), T0, a)).toBe(true);
    expect(pendienteDe("testnet", C, HUELLA, T0 + 1000, a)).toEqual(sello());
    // Otra lista, otra cuenta u otra red: nada.
    expect(pendienteDe("testnet", C, "cd".repeat(32), T0, a)).toBeNull();
    expect(pendienteDe("testnet", OTRA, HUELLA, T0, a)).toBeNull();
    expect(pendienteDe("mainnet", C, HUELLA, T0, a)).toBeNull();
    // Solo datos de la cadena: ni nombres ni sesión.
    expect([...a.datos.values()].join("")).not.toMatch(/tk1\.|sesion|nombre/u);
  });

  it("otro vivo de la misma lista con otro nonce (otra pestaña) no se pisa: quedan los dos, se pregunta primero por el más viejo, y se olvida cada uno por su nonce", () => {
    const a = almacen();
    guardarPendiente("testnet", sello({ nonce: "1" }), T0, a);
    guardarPendiente("testnet", sello({ nonce: "2" }), T0, a);
    expect(pendienteDe("testnet", C, HUELLA, T0, a)?.nonce).toBe("1");
    olvidarPendiente("testnet", C, "1", a);
    expect(pendienteDe("testnet", C, HUELLA, T0, a)?.nonce).toBe("2");
    olvidarPendiente("testnet", C, "2", a);
    expect(pendienteDe("testnet", C, HUELLA, T0, a)).toBeNull();
    expect(a.datos.size).toBe(0);
    // El mismo sello guardado otra vez (el mismo nonce) reemplaza al suyo.
    guardarPendiente("testnet", sello({ nonce: "3", meta: "a" }), T0, a);
    guardarPendiente("testnet", sello({ nonce: "3", meta: "b" }), T0, a);
    expect(JSON.parse(a.datos.get("tinkazo.llave.testnet.pendiente") ?? "[]")).toHaveLength(1);
    expect(pendienteDe("testnet", C, HUELLA, T0, a)?.meta).toBe("b");
  });

  it("vive 6 horas, guarda hasta 8 por red, y lo roto se ignora sin tumbar nada", () => {
    const a = almacen();
    guardarPendiente("testnet", sello(), T0, a);
    expect(pendienteDe("testnet", C, HUELLA, T0 + VIDA_DEL_PENDIENTE_MS + 1, a)).toBeNull();
    for (let i = 0; i < MAX_PENDIENTES + 3; i++) guardarPendiente("testnet", sello({ huella: i.toString(16).padStart(64, "0"), nonce: String(i) }), T0, a);
    expect(JSON.parse(a.datos.get("tinkazo.llave.testnet.pendiente") ?? "[]")).toHaveLength(MAX_PENDIENTES);
    a.datos.set("tinkazo.llave.testnet.pendiente", "{roto");
    expect(pendienteDe("testnet", C, HUELLA, T0, a)).toBeNull();
    a.datos.set("tinkazo.llave.testnet.pendiente", JSON.stringify([{ cuenta: "G", huella: HUELLA }, sello()]));
    expect(pendienteDe("testnet", C, HUELLA, T0, a)?.nonce).toBe("-5");
    // Un sello sin la forma no se guarda.
    expect(guardarPendiente("testnet", sello({ nonce: "01" }), T0, almacen())).toBe(false);
    // Sin almacén, no se guarda y lo dice.
    expect(guardarPendiente("testnet", sello(), T0, null)).toBe(false);
  });
});

describe("la marca de firmando, para dos pestañas", () => {
  it("la ve otra pestaña mientras dura el desbloqueo, nunca la propia, se suelta al terminar, y a los 2 minutos se cae sola", () => {
    const a = almacen();
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0, a, "pestana-b")).toBe(false);
    marcarFirmando("testnet", C, HUELLA, T0, a, "pestana-a");
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0 + 1000, a, "pestana-b")).toBe(true);
    // Sin cuenta: cualquiera que firme esta lista.
    expect(firmandoEnOtraPestana("testnet", null, HUELLA, T0 + 1000, a, "pestana-b")).toBe(true);
    // La propia no frena.
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0 + 1000, a, "pestana-a")).toBe(false);
    // Otra lista, otra cuenta u otra red: no.
    expect(firmandoEnOtraPestana("testnet", C, "cd".repeat(32), T0, a, "pestana-b")).toBe(false);
    expect(firmandoEnOtraPestana("testnet", OTRA, HUELLA, T0, a, "pestana-b")).toBe(false);
    expect(firmandoEnOtraPestana("mainnet", C, HUELLA, T0, a, "pestana-b")).toBe(false);
    // Una pestaña que murió en el medio no frena para siempre.
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0 + VIDA_DE_LA_MARCA_MS, a, "pestana-b")).toBe(false);
    soltarFirmando("testnet", C, HUELLA, a, "pestana-a");
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0 + 1000, a, "pestana-b")).toBe(false);
    expect(a.datos.size).toBe(0);
    // Solo la cuenta, la huella, la hora y la pestaña.
    marcarFirmando("testnet", C, HUELLA, T0, a, "pestana-a");
    expect(Object.keys(JSON.parse(a.datos.get("tinkazo.llave.testnet.firmando") ?? "[]")[0] ?? {}).sort()).toEqual(["cuenta", "desde", "huella", "pestana"]);
  });

  it("la marca de otra pestaña no se pisa, y al recargar o irse una pestaña suelta solo las suyas", () => {
    const a = almacen();
    marcarFirmando("testnet", C, HUELLA, T0, a, "pestana-a");
    marcarFirmando("testnet", C, HUELLA, T0, a, "pestana-b");
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0, a, "pestana-a")).toBe(true);
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0, a, "pestana-b")).toBe(true);
    soltarMarcasDeLaPestana("testnet", "pestana-a", a);
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0, a, "pestana-b")).toBe(false);
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0, a, "pestana-a")).toBe(true);
    // Una marca de antes, sin pestaña, es de otra.
    a.datos.set("tinkazo.llave.testnet.firmando", JSON.stringify([{ cuenta: C, huella: HUELLA, desde: T0 }]));
    expect(firmandoEnOtraPestana("testnet", C, HUELLA, T0, a, "pestana-a")).toBe(true);
  });

  it("el id de la pestaña dura lo que la pestaña (sessionStorage), y lo de la llave sin resolver se lee sin el módulo", () => {
    const pestana = almacen();
    const id = idDeLaPestana(pestana, () => "abcdef0123456789");
    expect(idDeLaPestana(pestana, () => "otro-id-0000")).toBe(id);
    expect(idDeLaPestana(almacen(), () => "otro-id-0000")).toBe("otro-id-0000");
    const a = almacen();
    expect(hayAlgoSinResolver("testnet", HUELLA, T0, a)).toBe(false);
    guardarPendiente("testnet", sello(), T0, a);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + 1000, a)).toBe(true);
    expect(hayAlgoSinResolver("testnet", "cd".repeat(32), T0, a)).toBe(false);
    expect(pendienteDeLaLista("testnet", HUELLA, T0, a)?.nonce).toBe("-5");
    expect(otroPendienteVivo("testnet", C, HUELLA, "-5", T0, a)).toBe(false);
    expect(otroPendienteVivo("testnet", C, HUELLA, "7", T0, a)).toBe(true);
    olvidarPendiente("testnet", C, "-5", a);
    marcarFirmando("testnet", C, HUELLA, T0, a, "pestana-a");
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + 1000, a)).toBe(true);
    expect(hayAlgoSinResolver("testnet", HUELLA, T0 + VIDA_DE_LA_MARCA_MS + 1, a)).toBe(false);
  });
});
