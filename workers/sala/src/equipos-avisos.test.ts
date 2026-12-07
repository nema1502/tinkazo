import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarMundo } from "../../../src/sala/mundo-sala";

vi.mock("cloudflare:workers", async () => await import("../../../src/sala/cloudflare-falso"));

/**
 * Lo que la sala avisa cuando un registro de equipos cambia por una corrección, y lo que el objeto de cupos deja dicho en la
 * bitácora cuando el corte de las campañas de cuentas viene mal escrito. Va con el Worker entero en Node, como las demás.
 */
const TOKEN = "T".repeat(22);
const CUENTA_DEL_EVENTO = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const CUENTA_1 = "GDJFIZCMUKQM3GHSIJXZ5CR7S2HRJB5GO5NUA2I55HVUV54FW32M2HYM";
const CUENTA_2 = "GCFXD4OBGFZWGEQBHJZCSW2TQ3MNBQAAZ4FD2EF4HDWKQ7RPB4K6YJEC";
const LLAVE = "celular-uno".padEnd(22, "x");
const IP = "200.87.1.10";
const D = (marca: string): string => Buffer.from(`equipo cifrado de prueba: ${marca}`.padEnd(40, ".")).toString("base64url");

/** Lo que estas pruebas le piden al objeto de la sala: el registro de equipos. */
interface SalaDeEquipos {
  crear(huella: string): Promise<boolean>;
  configurar(token: string, config: { modo: "cupon" | "sorteo"; evento: string; cuenta: string }): Promise<{ ok: boolean }>;
  anotarEquipo(cuenta: string, d: string, llave: string, ip: string, correccion?: string): Promise<{ ok: boolean; n?: number }>;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("corregir hacia una cuenta que ya tenía fila: lo que se avisa a la pantalla", () => {
  it("el equipo quitado se avisa con su número, antes del equipo que quedó", async () => {
    const mundo = await montarMundo();
    const sala = mundo.sala("equipos-avisos") as unknown as SalaDeEquipos;
    expect(await sala.crear(createHash("sha256").update(TOKEN).digest("hex"))).toBe(true);
    expect((await sala.configurar(TOKEN, { modo: "sorteo", evento: "evento-uno", cuenta: CUENTA_DEL_EVENTO })).ok).toBe(true);
    const a = await sala.anotarEquipo(CUENTA_1, D("primero"), LLAVE, IP);
    const b = await sala.anotarEquipo(CUENTA_2, D("segundo"), LLAVE, IP);
    if (!a.ok || !b.ok) throw new Error("las altas iniciales debieron entrar");
    const pantalla = mundo.agregarSocket("equipos-avisos", true);

    const r = await sala.anotarEquipo(CUENTA_2, D("corregido"), LLAVE, IP, CUENTA_1);

    expect(r).toMatchObject({ ok: true, n: b.n });
    const avisos = pantalla.mensajes.map((m) => JSON.parse(m) as { t: string; n: number });
    expect(avisos.map((m) => m.t)).toEqual(["equipo-quitado", "equipo"]);
    expect(avisos[0]?.n).toBe(a.n);
    expect(avisos[1]?.n).toBe(b.n);
  });
});

describe("el corte de las campañas de cuentas mal escrito", () => {
  const eventosDelRegistro = (registro: ReturnType<typeof vi.spyOn>): { evento: string; datos: Record<string, unknown> }[] =>
    registro.mock.calls.flatMap(([linea]) => {
      try {
        return [JSON.parse(String(linea)) as { evento: string; datos: Record<string, unknown> }];
      } catch {
        return [];
      }
    });

  it("un valor sin la forma de milisegundos deja dicho su motivo en la bitácora", async () => {
    const registro = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const mundo = await montarMundo({ CORTE_CUENTAS_MS: "ayer" });
    mundo.cupos();
    const descartados = eventosDelRegistro(registro).filter((e) => e.evento === "corte-cuentas-descartado");
    expect(descartados).toEqual([{ evento: "corte-cuentas-descartado", datos: { motivo: "mal-formado" } }]);
  });

  it("un corte en el futuro también se descarta, con su motivo", async () => {
    const registro = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const mundo = await montarMundo({ CORTE_CUENTAS_MS: "9999999999999" });
    mundo.cupos();
    const descartados = eventosDelRegistro(registro).filter((e) => e.evento === "corte-cuentas-descartado");
    expect(descartados).toEqual([{ evento: "corte-cuentas-descartado", datos: { motivo: "futuro" } }]);
  });

  it("sin la variable no se registra nada", async () => {
    const registro = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const mundo = await montarMundo();
    mundo.cupos();
    expect(eventosDelRegistro(registro).filter((e) => e.evento === "corte-cuentas-descartado")).toEqual([]);
  });
});
