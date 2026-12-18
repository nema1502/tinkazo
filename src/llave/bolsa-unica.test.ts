/**
 * La llave para todos (#570), en el sitio: el aviso de la bolsa única del portero, que se recuerda en el navegador; el camino de sello
 * que con ese aviso ofrece la llave también a quien ya usa la cuenta del proveedor (y sin él, como antes); y unir la cuenta de siempre
 * al preparar el aparato, una vez por página.
 */
import { describe, expect, it, vi } from "vitest";
import { APARATO_QUE_SIRVE, caminoDeSello, puedeOfrecerseElAparato, type DatosDelCamino } from "./camino";
import type { RespuestaDelPortero } from "./portero-llave";
import { bolsaUnicaRecordada, claveDeLaBolsaUnica, recordarBolsaUnica } from "./sin-resolver";
import { unionAlPreparar } from "./unir-al-preparar";

const T = Date.UTC(2026, 11, 18, 12, 0, 0);

function almacen() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe("el aviso de la bolsa única se recuerda en el navegador", () => {
  it("diez minutos con el sí; un no lo olvida; sin almacén, no se sabe", () => {
    const a = almacen();
    expect(bolsaUnicaRecordada("mainnet", T, a)).toBe(false);
    recordarBolsaUnica("mainnet", true, T, a);
    expect(a.m.has(claveDeLaBolsaUnica("mainnet"))).toBe(true);
    expect(bolsaUnicaRecordada("mainnet", T + 9 * 60_000, a)).toBe(true);
    expect(bolsaUnicaRecordada("testnet", T, a)).toBe(false);
    expect(bolsaUnicaRecordada("mainnet", T + 11 * 60_000, a)).toBe(false);
    // El portero de antes (o uno que volvió a su versión anterior) no lo dice: se olvida enseguida.
    recordarBolsaUnica("mainnet", false, T + 60_000, a);
    expect(bolsaUnicaRecordada("mainnet", T + 60_000, a)).toBe(false);
    a.m.set(claveDeLaBolsaUnica("mainnet"), "{roto");
    expect(bolsaUnicaRecordada("mainnet", T, a)).toBe(false);
    expect(bolsaUnicaRecordada("mainnet", T, null)).toBe(false);
  });
});

describe("la llave se ofrece a todos solo con la bolsa única", () => {
  const base: DatosDelCamino = {
    redDeLaLlave: "mainnet",
    seOfreceAca: true,
    redDeLaPagina: "mainnet",
    ingreso: "google",
    cuentaEnEsteAparato: false,
    aparato: APARATO_QUE_SIRVE,
    cuentaDelProveedorActiva: true,
    yaSello: true,
    ahoraNo: false,
  };

  it("quien ya activó o ya selló con la cuenta del proveedor: con el aviso, se le pide preparar; sin él, como antes", () => {
    expect(caminoDeSello(base)).toBe("proveedor");
    expect(caminoDeSello({ ...base, bolsaUnica: false })).toBe("proveedor");
    expect(caminoDeSello({ ...base, bolsaUnica: true })).toBe("pedir-aparato");
    expect(caminoDeSello({ ...base, yaSello: false, bolsaUnica: true })).toBe("pedir-aparato");
    expect(caminoDeSello({ ...base, cuentaDelProveedorActiva: false, bolsaUnica: true })).toBe("pedir-aparato");
  });

  it("lo demás no cambia con el aviso: Oficial, la red, Google, el aparato, la app y Ahora no", () => {
    const con = { ...base, bolsaUnica: true };
    expect(caminoDeSello({ ...con, ahoraNo: true })).toBe("proveedor");
    expect(caminoDeSello({ ...con, ingreso: "correo" })).toBe("proveedor");
    expect(caminoDeSello({ ...con, redDeLaLlave: null })).toBe("proveedor");
    expect(caminoDeSello({ ...con, redDeLaPagina: "testnet" })).toBe("proveedor");
    expect(caminoDeSello({ ...con, seOfreceAca: false })).toBe("proveedor");
    expect(caminoDeSello({ ...con, aparato: { enApp: true, puedeSellar: false, tipo: "celular" } })).toBe("proveedor");
    expect(caminoDeSello({ ...con, aparato: { enApp: false, puedeSellar: false, tipo: "compu" } })).toBe("proveedor");
  });

  it("lo que mira el botón antes de que baje la llave también lo usa", () => {
    const sabido = { redDeLaLlave: "mainnet" as const, seOfreceAca: true, redDeLaPagina: "mainnet" as const, aparato: null, activadaSinRed: true, ahoraNo: false, yaSello: true };
    expect(puedeOfrecerseElAparato(sabido)).toBe(false);
    expect(puedeOfrecerseElAparato({ ...sabido, bolsaUnica: true })).toBe(true);
    expect(puedeOfrecerseElAparato({ ...sabido, bolsaUnica: true, ahoraNo: true })).toBe(false);
  });
});

describe("unir la cuenta de siempre al preparar el aparato", () => {
  const SESION = "tk1.eyJ2IjoxfQ.mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm";
  const TOKEN = "tok_proveedor_xxxxxxxxxxxxxxxxxxxx";
  const ok = { tipo: "ok", estado: 200, cuerpo: { cuentas: [] } } as RespuestaDelPortero<"unir">;
  const error = (motivo: string) => ({ tipo: "error", estado: 409, motivo, cuerpo: { motivo }, fila: {}, pudoSalir: false }) as unknown as RespuestaDelPortero<"unir">;

  it("una sola vez por página, con las dos sesiones: la propia al portero y la del proveedor en el cuerpo", async () => {
    const unir = vi.fn(async () => ok);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    expect(await u.unir(SESION)).toBe("unida");
    expect(await u.unir(SESION)).toBe("nada");
    expect(unir).toHaveBeenCalledTimes(1);
    expect(unir).toHaveBeenCalledWith(SESION, TOKEN);
    expect(u.descartada()).toBe(false);
  });

  it("dos pedidos a la vez comparten el mismo", async () => {
    const unir = vi.fn(async () => ok);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    await Promise.all([u.unir(SESION), u.unir(SESION)]);
    expect(unir).toHaveBeenCalledTimes(1);
  });

  it("otra cuenta: se dice, y esa sesión del proveedor no se usa para nada más", async () => {
    const unir = vi.fn(async () => error("otra-cuenta"));
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    expect(await u.unir(SESION)).toBe("otra-cuenta");
    expect(u.descartada()).toBe(true);
    expect(await u.unir(SESION)).toBe("otra-cuenta");
    expect(unir).toHaveBeenCalledTimes(1);
  });

  it("sin sesión del proveedor, o con la propia en su lugar, no se pide nada; y nada lanza", async () => {
    const unir = vi.fn(async () => ok);
    expect(await unionAlPreparar({ cliente: { unir } }).unir(SESION)).toBe("nada");
    expect(await unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => null }).unir(SESION)).toBe("nada");
    expect(await unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => SESION }).unir(SESION)).toBe("nada");
    expect(await unionAlPreparar({ cliente: { unir }, tokenDelProveedor: () => Promise.reject(new Error("x")) }).unir(SESION)).toBe("nada");
    expect(unir).not.toHaveBeenCalled();
    const roto = vi.fn(async (): Promise<RespuestaDelPortero<"unir">> => {
      throw new Error("x");
    });
    expect(await unionAlPreparar({ cliente: { unir: roto }, tokenDelProveedor: async () => TOKEN }).unir(SESION)).toBe("nada");
  });

  it("con la sesión del portero vencida o sin respuesta se puede probar de nuevo; ocupada o en pausa, no se insiste", async () => {
    const respuestas = [error("sesion"), { tipo: "sin-respuesta", detalle: "x" } as RespuestaDelPortero<"unir">, error("union-ocupada")];
    const unir = vi.fn(async () => respuestas.shift() as RespuestaDelPortero<"unir">);
    const u = unionAlPreparar({ cliente: { unir }, tokenDelProveedor: async () => TOKEN });
    for (let i = 0; i < 4; i++) expect(await u.unir(SESION)).toBe("nada");
    expect(unir).toHaveBeenCalledTimes(3);
    expect(u.descartada()).toBe(false);
  });
});
