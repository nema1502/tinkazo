import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIA_MS } from "./config";
import { sqlDePrueba } from "./sqlite-prueba";
import { DOLARES, montarPremios } from "../../../src/sala/mundo-premios";

vi.mock("cloudflare:workers", async () => await import("../../../src/sala/cloudflare-falso"));
const red = vi.hoisted(() => ({ valor: null as unknown, pago: "no-se-sabe" }));
vi.mock("../../sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => red.valor }));
vi.mock("../../sala/src/pago-en-la-red", () => ({ mirarElPago: async () => ({ dijo: red.pago, nodos: [red.pago] }) }));
const { default: trabajador, Patrocinio } = await import("./index");

/**
 * La sala le dice al portero quién ganó en un evento pagado (issue 848). Las dos puntas son las de verdad, los dos Workers enteros en memoria,
 * unidos por un `fetch` de mentira.
 */
const AHORA = Date.UTC(2026, 11, 24, 15, 0, 0);
const SECRETO = "s".repeat(40);
const PORTERO = "https://portero.example.org";
const ADMIN = "o".repeat(40);
const nueva = (): string => Keypair.random().publicKey();
const EMPRESA = nueva();
const DE_LA_SALA = {
  CUENTA_DEL_PREMIO: "1",
  CODIGO_ABRE: "1",
  PERFILES: "1",
  PREMIO_DE_LA_PERSONA: "1",
  PRECIO_EMPRESA: "1",
  ACTIVAR_AL_PAGAR: "1",
  EVENTO_EMPRESA_PRECIO: "7",
  EVENTO_EMPRESA_PERSONAS: "250",
  COSTO_RETIRO: "0.30",
  COMISION_CUENTA: nueva(),
  PORTERO_URL: PORTERO,
  SALA_SECRETO: SECRETO,
};
/** Los siete días de espera, con la vida corta de las salas de prueba. */
const HASTA = AHORA + 7 * 600_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  red.pago = "no-se-sabe";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Lo que el portero le pregunta a su proveedor y a la red: hay créditos, y ninguna cuenta existe todavía. */
function deAfuera(u: URL): Response {
  if (u.pathname !== "/v3/billing/credits") return Response.json({ jsonrpc: "2.0", id: 1, result: { entries: null } });
  return Response.json({ code: "SERVER_BILLING_CREDITS", success: true, content: { billingModel: "PREPAID", available: 100_000, movements: [] } });
}

/** El portero entero, con su base y su alarma. */
function montarPortero() {
  const sql = sqlDePrueba();
  const alarma = { ms: null as number | null };
  const storage = {
    sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
    transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
    getAlarm: async () => alarma.ms,
    setAlarm: async (ms: number) => void (alarma.ms = ms),
  };
  const env: Record<string, unknown> = {
    RED: "mainnet",
    ALTAS: "1",
    POLLAR_APP_ID: "app_x",
    POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000",
    CUENTA_PATROCINADORA: nueva(),
    ADMIN_TOKEN: ADMIN,
    CUPON_SECRETO: "c".repeat(32),
    SALA_SECRETO: SECRETO,
  };
  const objeto = new Patrocinio({ storage } as never, env as never);
  env.PATROCINIO = { idFromName: (nombre: string) => nombre, get: () => objeto };
  const atender = (req: Request): Promise<Response> => trabajador.fetch(req, env as never);
  const llamar = async (ruta: string, cuerpo: unknown, secreto: string | null = SECRETO) => {
    const headers = { "content-type": "application/json", ...(secreto === null ? {} : { "x-sala-secreto": secreto }) };
    const r = await atender(new Request(`${PORTERO}${ruta}`, { method: "POST", headers, body: JSON.stringify(cuerpo) }));
    return [r.status, await r.json()];
  };
  const exportar = async () => {
    const r = await atender(new Request(`${PORTERO}/v1/patrocinio/exportar`, { headers: { Authorization: `Bearer ${ADMIN}` } }));
    return ((await r.json()) as { tablas: Record<string, unknown[]> }).tablas;
  };
  const filas = () => sql.exec("SELECT puesto, cuenta, mandada FROM ganadoras ORDER BY rowid").toArray();
  return { sql, alarma, objeto, atender, llamar, exportar, filas };
}

async function montar(variables: Record<string, string> = {}, pagado = true) {
  const portero = montarPortero();
  const m = await montarPremios(AHORA, red, { ...DOLARES, red: "mainnet", organizadora: EMPRESA }, { ...DE_LA_SALA, ...variables }, { codigo: true });
  const deLaSala = (consulta: string) => m.mundo.ejecutar(`sala:${m.sala.id}`, consulta);
  const evento = String(deLaSala("SELECT v FROM sala WHERE k = 'evento'")[0]?.v);
  /** Lo que le llegó al portero, y cuántas veces seguidas no contesta. */
  const linea = { avisos: [] as Record<string, unknown>[], caido: 0 };
  const proveedor = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(url);
    if (u.origin !== PORTERO) return /^\/v3\/(tokens|users)/.test(u.pathname) ? proveedor(url, init) : deAfuera(u);
    linea.avisos.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    if (linea.caido > 0) {
      linea.caido--;
      throw new TypeError("sin red");
    }
    return portero.atender(new Request(url, init));
  });
  if (pagado) expect((await portero.llamar("/v1/alta/organizadora", { cuenta: EMPRESA, evento }))[0]).toBe(200);
  const ganadoras = await m.sortear();
  /** Quien ganó ese puesto deja esa cuenta con su celular, o solo mira. Lo que queda en segundo plano termina antes de seguir. */
  const suPremio = async (puesto: number, cuenta: string | null = null) => {
    const r = await m.mirar(ganadoras[puesto] as string, cuenta);
    await m.mundo.esperarSegundoPlano();
    return r as Record<string, unknown>;
  };
  const paso = async (cuerpo: Record<string, unknown>) => {
    const r = await m.pedir("/campana/premios", cuerpo);
    await m.mundo.esperarSegundoPlano();
    expect(r.ok, JSON.stringify(cuerpo)).toBe(true);
  };
  const panel = async () => {
    const r = await m.pedir("/campana/premios");
    await m.mundo.esperarSegundoPlano();
    return (await r.json()) as unknown;
  };
  /** La empresa aparta y manda el premio del primer puesto, a esa cuenta, y la red lo muestra. */
  const mandarA = async (destino: string, cuenta: string) => {
    const tx = "a1".repeat(32);
    await paso({ paso: "apartar", puesto: 0, tx, destino, quien: "11".repeat(16), cuenta });
    // La sala leyó el pago entero antes de que saliera, así que sabe a dónde va.
    deLaSala("UPDATE campana_premios SET limite_tx = tx WHERE tx IS NOT NULL");
    red.pago = "entro";
    await paso({ paso: "mandado", puesto: 0, tx });
  };
  return { m, portero, linea, evento, suPremio, paso, panel, mandarA, deLaSala };
}

describe("la sala le dice al portero quién ganó", () => {
  it("al dejar su cuenta, y otra vez si la cambia, con lo justo: ni un nombre, ni un correo, ni el código. Quien ganó no ve nada distinto", async () => {
    const t = await montar();
    const [una, otra] = [nueva(), nueva()];
    const visto = await t.suPremio(0, una);
    expect(Object.keys(visto).sort()).toEqual(["codigo", "cuenta", "d", "dejada", "empresa"]);
    expect(t.linea.avisos).toEqual([{ evento: t.evento, puesto: 0, organizadora: EMPRESA, cuenta: una, monto: "50000000", hasta: HASTA, mandado: false }]);
    // Volver a mirar no repite nada.
    await t.suPremio(0);
    await t.panel();
    expect(t.linea.avisos).toHaveLength(1);
    await t.suPremio(0, otra);
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta: una, mandada: null }, { puesto: 0, cuenta: otra, mandada: null }]);
  });

  it.each(["quien ganó", "el panel", "la sala sola"])("si el portero está caído justo al dejar la cuenta, nadie espera y lo dice en la próxima lectura: %s", async (quien) => {
    const t = await montar();
    t.linea.caido = 9;
    const cuenta = nueva();
    expect(await t.suPremio(0, cuenta)).toMatchObject({ cuenta });
    expect(t.portero.filas()).toEqual([]);
    t.linea.caido = 0;
    if (quien === "quien ganó") await t.suPremio(0);
    else if (quien === "el panel") await t.panel();
    else {
      vi.setSystemTime(t.m.mundo.alarmaDe(t.m.sala.id) as number);
      await t.m.mundo.sala(t.m.sala.id).alarm();
    }
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta, mandada: null }]);
  });

  it("si no contesta una vez, se lo dice de nuevo en el momento: nadie tiene que volver a mirar", async () => {
    const t = await montar();
    t.linea.caido = 1;
    const cuenta = nueva();
    await t.suPremio(0, cuenta);
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta, mandada: null }]);
  });

  it("la cuenta que la empresa saca no queda en ningún lado de la sala. Si quien ganó la vuelve a dejar, se dice otra vez y no anota nada de más", async () => {
    const t = await montar();
    const cuenta = nueva();
    const { codigo } = await t.suPremio(0, cuenta);
    await t.paso({ paso: "codigo", codigo });
    await t.paso({ paso: "descartar", puesto: 0, cuenta });
    expect(JSON.stringify(t.deLaSala("SELECT * FROM campana_premios"))).not.toMatch(/G[A-Z2-7]{55}/);
    await t.suPremio(0, cuenta);
    expect(t.linea.avisos).toHaveLength(2);
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta, mandada: null }]);
  });

  it("cuando la red muestra que el premio le llegó, se lo dice una vez", async () => {
    const t = await montar();
    const cuenta = nueva();
    const { codigo } = await t.suPremio(0, cuenta);
    await t.paso({ paso: "codigo", codigo });
    await t.mandarA(cuenta, cuenta);
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta, mandada: AHORA }]);
    await t.panel();
    expect(t.linea.avisos.map((a) => a.mandado)).toEqual([false, true]);
  });

  it("si la empresa lo mandó a otra cuenta, que puede ser suya, no se lo da por mandado", async () => {
    const t = await montar();
    const cuenta = nueva();
    const { codigo } = await t.suPremio(0, cuenta);
    await t.paso({ paso: "codigo", codigo });
    await t.mandarA(nueva(), cuenta);
    expect(t.deLaSala("SELECT estado, comprobado FROM campana_premios")).toEqual([{ estado: "mandado", comprobado: 1 }]);
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta, mandada: null }]);
  });

  it("a las 24 horas, de un premio que ya llegó no queda ninguna cuenta en la sala, ni con el portero caído", async () => {
    const t = await montar();
    const cuenta = nueva();
    const { codigo } = await t.suPremio(0, cuenta);
    await t.paso({ paso: "codigo", codigo });
    t.linea.caido = 99;
    await t.mandarA(cuenta, cuenta);
    vi.setSystemTime(t.m.mundo.alarmaDe(t.m.sala.id) as number);
    await t.m.mundo.sala(t.m.sala.id).alarm();
    expect(JSON.stringify(t.deLaSala("SELECT * FROM campana_premios"))).not.toMatch(/G[A-Z2-7]{55}/);
  });

  it.each(["CODIGO_ABRE", "PREMIO_DE_LA_PERSONA"])("en una campaña sin los 7 días (%s apagada) también lo dice, con el plazo de la sala", async (apagada) => {
    const t = await montar({ [apagada]: "0" });
    const cuenta = nueva();
    await t.suPremio(0, cuenta);
    expect(t.linea.avisos).toMatchObject([{ puesto: 0, cuenta, monto: "50000000", hasta: t.m.mundo.alarmaDe(t.m.sala.id) }]);
    expect(t.portero.filas()).toEqual([{ puesto: 0, cuenta, mandada: null }]);
    await t.suPremio(0);
    expect(t.linea.avisos).toHaveLength(1);
  });

  it("un evento que no figura como pagado no anota nada, y no se vuelve a preguntar", async () => {
    const t = await montar({}, false);
    await t.suPremio(0, nueva());
    await t.panel();
    expect(t.portero.filas()).toEqual([]);
    expect(t.linea.avisos).toHaveLength(1);
  });

  it.each([undefined, "", "0", " 1", "true"])("(todo apagado) con PRECIO_EMPRESA en %j no se dice nada y cada respuesta es la misma", async (valor) => {
    const respuestas: unknown[] = [];
    for (const precio of [valor as string, "1"]) {
      const t = await montar({ PRECIO_EMPRESA: precio });
      const cuenta = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
      const { codigo, ...visto } = await t.suPremio(0, cuenta);
      await t.paso({ paso: "codigo", codigo });
      const abierto = await t.panel();
      await t.mandarA(cuenta, cuenta);
      respuestas.push([visto, abierto, await t.suPremio(0), await t.panel()]);
      if (precio === "1") continue;
      expect(t.linea.avisos).toEqual([]);
      expect(t.portero.filas()).toEqual([]);
      red.pago = "no-se-sabe";
    }
    expect(respuestas[0]).toEqual(respuestas[1]);
  });
});

describe("el aviso en el portero", () => {
  const AVISO = { evento: "evt-1", puesto: 0, organizadora: EMPRESA, cuenta: nueva(), monto: "200000000", hasta: AHORA + 7 * DIA_MS, mandado: false };
  beforeEach(() => void vi.stubGlobal("fetch", async (url: string) => deAfuera(new URL(url))));

  it("(ataque) sin el secreto de la sala, con otro, sin el evento pagado o mal escrito, no se anota nada", async () => {
    const p = montarPortero();
    for (const secreto of [null, "", "x".repeat(40), `${SECRETO}x`]) expect(await p.llamar("/v1/alta/ganadora", AVISO, secreto)).toEqual([401, { motivo: "secreto" }]);
    expect(await p.llamar("/v1/alta/ganadora", {})).toEqual([400, { motivo: "forma" }]);
    expect(await p.llamar("/v1/alta/ganadora", AVISO)).toEqual([403, { motivo: "evento-sin-pagar" }]);
    expect(await p.llamar("/v1/alta/ganadora", { ...AVISO, mandado: true })).toEqual([200, { ok: true }]);
    expect(p.filas()).toEqual([]);
  });

  it("no sale en el exporte, y su propia alarma lo borra un día después del plazo", async () => {
    const p = montarPortero();
    await p.llamar("/v1/alta/organizadora", { cuenta: EMPRESA, evento: "evt-1" });
    expect(await p.llamar("/v1/alta/ganadora", AVISO)).toEqual([200, { ok: true }]);
    expect(p.filas()).toHaveLength(1);
    expect(JSON.stringify(await p.exportar())).not.toContain(AVISO.cuenta);
    expect(p.alarma.ms).toBe(AHORA + 8 * DIA_MS);
    // El pago de ese premio, que se guarda más días, suelta en la misma vuelta de qué premio era y a quién fue.
    p.sql.exec("INSERT INTO pagos_portero (hash, forma, cuenta, del_libro, contrato, sorteo, puesto, destino_huella, creado, estado, estimado, vence) VALUES ('a', 'premio', ?, 1, 'campana', 'evt-1', 0, 'h', ?, 'ok', 600, 1)", EMPRESA, AHORA);
    vi.setSystemTime(p.alarma.ms as number);
    await p.objeto.alarm();
    expect(p.filas()).toEqual([]);
    expect(p.sql.exec("SELECT sorteo, puesto, destino_huella FROM pagos_portero").toArray()).toEqual([{ sorteo: null, puesto: null, destino_huella: null }]);
  });
});
