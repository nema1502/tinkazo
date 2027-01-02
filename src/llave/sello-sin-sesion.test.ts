import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CABECERA_CASO, crearPorteroFalso } from "../../scripts/lib/portero-falso.mjs";
import { RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira } from "./ayuda-de-pruebas";
import { RUTAS, aBase64url, type RutaLlave } from "./contrato-portero";
import { alTocarSellar, type DependenciasDelToque, type ListaParaSellar } from "./desbloqueo";
import { claveDe, type AlmacenLocal, type LlaveDelAparato } from "./estado";
import { crearClientePortero } from "./portero-llave";
import { REDES_DE_LLAVE } from "./redes";
import { prepararSello, type SelloPreparado } from "./revision";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";
import { cierreDeAhora, estadoConSesion, guardarSesion, sesionGuardada } from "./sesion";

/**
 * Una sesión vencida no frena un sello (paquete I1). Sellar pide solo la firma de la passkey: ni la sesión del portero, ni
 * entrar con Google. Volvé a entrar (F7) es solo para lo que pide la sesión (el estado y crear), nunca para el sello.
 */

const fila = REDES_DE_LLAVE.testnet;
const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };
const LISTA: ListaParaSellar = { huella: new Uint8Array(32).fill(7), cantidad: 40, ganadores: 2, meta: "Premio" };
const BASE = "http://127.0.0.1:8793";
const T0 = 1_800_000_000_000;
const SESION = `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`;

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

/** El portero de mentira con un caso por pedido de cada ruta, que anota la ruta y si el pedido llevó una sesión. */
function porteroConGuion(guion: Partial<Record<RutaLlave, string[]>> = {}) {
  const falso = crearPorteroFalso();
  const pedidos: Array<{ ruta: string; autorizacion: string | null }> = [];
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length) as RutaLlave;
    const caso = guion[ruta]?.shift() ?? "ok";
    const cabeceras = new Headers(init?.headers);
    pedidos.push({ ruta, autorizacion: cabeceras.get("Authorization") });
    cabeceras.set("Origin", "http://localhost:4173");
    if (caso !== "ok") cabeceras.set(CABECERA_CASO, caso);
    return falso.atender(new Request(url, { method: init?.method ?? "GET", headers: cabeceras, ...(init?.body ? { body: init.body as string } : {}) }));
  }) as typeof fetch;
  return { f, pedidos };
}

/** Un aparato con su cuenta sembrada y la revisión previa hecha. */
async function escenario(): Promise<{ preparado: SelloPreparado; deps: (f: typeof fetch) => DependenciasDelToque }> {
  const autenticador = autenticadorDePrograma({ semilla: "sin-sesion", rpId: RP.rpId, origen: RP.origenes[0] as string });
  const nacida = cuentaNacida(fila, autenticador.llave, autenticador.credencial);
  const red = redDeMentira([nacida], { ultimoLedger: 900_000 });
  const cuenta: LlaveDelAparato = {
    credentialId: aBase64url(autenticador.credencial),
    publicKey: aBase64url(autenticador.llave),
    cuenta: nacida.cuenta,
    rpId: RP.rpId,
    etiqueta: "celular",
    nacimiento: { hash: nacida.hash, ledger: nacida.ledger, confianza: "plena" },
    sembrada: 1,
  };
  const rpc = crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch });
  const r = await prepararSello({ fila, rp: RP, cuenta, rpc, ahora: () => T0 });
  if (!("listo" in r)) throw new Error(`la revisión no quedó lista: ${JSON.stringify(r)}`);
  return {
    preparado: r.listo,
    deps: (f) => ({
      cliente: crearClientePortero({ base: BASE, fetch: f }),
      rpc,
      credenciales: autenticador,
      subtle: webcrypto.subtle as SubtleCrypto,
      azar: webcrypto as unknown as Crypto,
      almacen: almacen(),
      ahora: () => T0 + 1000,
      dormir: async () => undefined,
    }),
  };
}

describe("una sesión vencida no frena un sello", () => {
  it("con la sesión vencida en la pestaña, el sello sale igual: sin entrar, sin estado y sin sesión en el pedido", async () => {
    const pestana = almacen();
    expect(guardarSesion("testnet", { sesion: SESION, vence: T0 - 1 }, null, cierreDeAhora(), pestana)).toBe(true);
    expect(sesionGuardada("testnet", T0, undefined, pestana)).toBeNull();
    const e = await escenario();
    const portero = porteroConGuion();
    const r = await alTocarSellar(e.preparado, LISTA, e.deps(portero.f));
    expect(r.tipo).toBe("enviado");
    expect(portero.pedidos).toEqual([{ ruta: "sellar", autorizacion: null }]);
  });

  it("cuando el portero dice que la sesión venció, el estado pide entrar y la olvida, y el sello sale igual después", async () => {
    const pestana = almacen();
    guardarSesion("testnet", { sesion: SESION, vence: T0 + 3_600_000 }, null, cierreDeAhora(), pestana);
    const e = await escenario();
    const portero = porteroConGuion({ estado: ["sesion:vencida"] });
    const deps = e.deps(portero.f);
    expect(await estadoConSesion(deps.cliente, "testnet", T0, undefined, pestana)).toEqual({ tipo: "entrar" });
    expect(pestana.datos.has(claveDe("testnet", "sesion"))).toBe(false);
    const r = await alTocarSellar(e.preparado, LISTA, deps);
    expect(r.tipo).toBe("enviado");
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["estado", "sellar"]);
    expect(portero.pedidos.find((p) => p.ruta === "sellar")?.autorizacion).toBeNull();
  });

  it("con la sesión cortada (otra persona cerró todas), lo mismo", async () => {
    const pestana = almacen();
    guardarSesion("testnet", { sesion: SESION, vence: T0 + 3_600_000 }, null, cierreDeAhora(), pestana);
    const e = await escenario();
    const portero = porteroConGuion({ estado: ["sesion:cortada"] });
    const deps = e.deps(portero.f);
    expect(await estadoConSesion(deps.cliente, "testnet", T0, undefined, pestana)).toEqual({ tipo: "entrar", cortada: expect.any(Number) });
    expect((await alTocarSellar(e.preparado, LISTA, deps)).tipo).toBe("enviado");
  });

  it("el contrato: sellar y preguntar por un sello no piden la sesión", () => {
    // `si-viene` (issue 850): sellar la toma si está y nunca rechaza un pedido por no traerla. El motivo `sesion` es solo de un
    // sello firmado con el permiso por horas, que el sitio repite con la huella (`permiso-sello.test.ts`).
    expect(RUTAS.sellar.sesion).toBe("si-viene");
    expect(RUTAS.sello.sesion).toBe(false);
    expect(RUTAS.sello.errores).not.toContain("sesion");
  });

  it("ningún archivo del sello lee la sesión ni el ingreso con Google", () => {
    const sinComentarios = (c: string): string => c.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
    for (const archivo of ["desbloqueo", "revision", "entrada", "firma", "rpc-llave", "control-vivo", "ceremonia"]) {
      const codigo = sinComentarios(readFileSync(`src/llave/${archivo}.ts`, "utf8"));
      expect(codigo, archivo).not.toMatch(/from\s+"\.\/(sesion|ingreso|p0a)"/);
      expect(codigo, archivo).not.toMatch(/sessionStorage|\bsesion\b/i);
    }
  });
});
