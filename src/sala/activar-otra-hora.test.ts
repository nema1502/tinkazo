import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SORTEO_DESPUES_DE_ABRIR_MS } from "../../workers/sala/src/activar-cupos";
import { MAXIMO_HASTA_EL_SORTEO_MS } from "../campana/crear/horas";
import { HORA_DE_LA_PRUEBA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** Un evento activado abre a una sola hora: con otra, el mismo pago no vuelve a servir. El sorteo se corre dentro de ese rato. */
const EVENTO = "casa-andina-k7p2";
const HORA = 3_600_000;
const DIA = 24 * HORA;
let m: MundoDeActivar;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  m = await montarMundoDeActivar({}, { campana: "personas" });
  m.horizon.pagos = [m.pagoCompleto(EVENTO)];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const activar = (cambios: Record<string, unknown> = {}) => m.activar({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });
const manana = { abre_ms: HORA_DE_LA_PRUEBA + DIA, cierra_ms: HORA_DE_LA_PRUEBA + DIA + HORA, sorteo_ms: HORA_DE_LA_PRUEBA + DIA + 2 * HORA };

describe("activar un evento con otra hora", () => {
  it("con otro día y el mismo pago, la sala no firma, no mira la red ni le pide nada al portero", async () => {
    expect((await activar()).status).toBe(200);
    const antes = [m.horizon.paginasPedidas, m.portero.llamadas.length];
    const r = await activar(manana);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "evento-otra-hora" });
    expect([m.horizon.paginasPedidas, m.portero.llamadas.length]).toEqual(antes);
  });

  it("alcanza con cambiar la hora de abrir, aunque el cierre y el sorteo sean los mismos", async () => {
    expect((await activar()).status).toBe(200);
    expect((await activar({ abre_ms: HORA_DE_LA_PRUEBA + 60_000 })).status).toBe(409);
  });

  it("el sorteo se corre, para más tarde y de vuelta, hasta 12 horas después de abrir, con el mismo pago", async () => {
    // El mismo tope con que el panel deja armarla.
    expect(SORTEO_DESPUES_DE_ABRIR_MS).toBe(MAXIMO_HASTA_EL_SORTEO_MS);
    const conSorteo = (horas: number) => activar({ cierra_ms: HORA_DE_LA_PRUEBA + HORA, sorteo_ms: HORA_DE_LA_PRUEBA + horas * HORA });
    expect((await conSorteo(2)).status).toBe(200);
    const r = await conSorteo(4);
    expect(r.status).toBe(200);
    expect(JSON.parse(((await r.json()) as { texto: string }).texto)).toMatchObject({ sorteo_ms: HORA_DE_LA_PRUEBA + 4 * HORA });
    expect((await conSorteo(12)).status).toBe(200);
    expect((await activar({ sorteo_ms: HORA_DE_LA_PRUEBA + 12 * HORA + 1 })).status).toBe(409);
    expect((await conSorteo(2)).status).toBe(200);
    // Tus campañas y lo anotado con la nota dicen la última hora.
    expect(m.mundo.ejecutar("cupos", "SELECT sorteo_ms FROM campanas_de_cuenta")).toEqual([{ sorteo_ms: HORA_DE_LA_PRUEBA + 2 * HORA }]);
    expect(m.mundo.ejecutar("cupos", "SELECT sorteo_ms FROM activar_nota")).toEqual([{ sorteo_ms: HORA_DE_LA_PRUEBA + 2 * HORA }]);
  });

  it("con el evento ya sellado, el sorteo no se corre", async () => {
    expect((await activar()).status).toBe(200);
    m.mundo.ejecutar("cupos", "INSERT INTO eventos_sellados (evento, en_ms, hasta_ms) VALUES (?, ?, ?)", EVENTO, HORA_DE_LA_PRUEBA, HORA_DE_LA_PRUEBA + 30 * DIA);
    expect((await activar({ sorteo_ms: HORA_DE_LA_PRUEBA + 3 * HORA })).status).toBe(409);
  });

  it("sin una hora de abrir que se entienda, el sorteo tampoco se corre: no se sabe si es el mismo rato", async () => {
    expect((await activar({ zona: undefined })).status).toBe(200);
    expect((await activar({ zona: undefined, sorteo_ms: HORA_DE_LA_PRUEBA + 3 * HORA })).status).toBe(409);
    expect((await activar({ sorteo_ms: HORA_DE_LA_PRUEBA + 3 * HORA })).status).toBe(409);
    expect((await activar({ zona: undefined })).status).toBe(200);
  });

  it("el mismo texto se vuelve a activar, y con las mismas horas se puede cambiar lo demás", async () => {
    expect((await activar()).status).toBe(200);
    expect((await activar()).status).toBe(200);
    expect((await activar({ premios: ["500000000"] })).status).toBe(200);
    expect((await activar({ lugar: { es: "Otra sala", en: "Another room" } })).status).toBe(200);
  });

  it("un texto que no entra en Tus campañas también deja su hora anotada", async () => {
    expect((await activar({ zona: undefined })).status).toBe(200);
    expect(m.mundo.ejecutar("cupos", "SELECT evento FROM campanas_de_cuenta")).toEqual([]);
    expect((await activar({ ...manana, zona: undefined })).status).toBe(409);
    expect((await activar(manana)).status).toBe(409);
    expect((await activar({ zona: undefined })).status).toBe(200);
  });

  it("si nunca se llegó a firmar, la hora se puede cambiar: nadie tiene un archivo con la de antes", async () => {
    m.portero.modo = "corte";
    expect((await activar()).status).toBe(502);
    m.portero.modo = "ok";
    expect((await activar(manana)).status).toBe(200);
  });

  it("si no se pudo guardar en Tus campañas, la hora no queda fija y se puede cambiar", async () => {
    const cupos = m.mundo.cupos() as unknown as Record<string, unknown>;
    cupos.guardarCampana = async () => {
      throw new Error("corte de prueba");
    };
    expect((await activar()).status).toBe(503);
    delete cupos.guardarCampana;
    expect(m.mundo.ejecutar("cupos", "SELECT abre_ms, sorteo_ms FROM activar_nota")).toEqual([{ abre_ms: null, sorteo_ms: null }]);
    expect((await activar(manana)).status).toBe(200);
  });

  it("dos pedidos a la vez con horas distintas: se firma uno solo, y el que queda guardado es ese", async () => {
    const [hoy, otro] = await Promise.all([activar(), activar(manana)]);
    expect([hoy.status, otro.status].sort()).toEqual([200, 409]);
    const firmado = JSON.parse(((await (hoy.status === 200 ? hoy : otro).json()) as { texto: string }).texto) as { sorteo_ms: number };
    expect(m.mundo.ejecutar("cupos", "SELECT sorteo_ms FROM campanas_de_cuenta")).toEqual([{ sorteo_ms: firmado.sorteo_ms }]);
    expect(m.mundo.ejecutar("cupos", "SELECT sorteo_ms FROM activar_nota")).toEqual([{ sorteo_ms: firmado.sorteo_ms }]);
  });

  it("otro evento, con su nombre y su pago, no se entera", async () => {
    expect((await activar()).status).toBe(200);
    m.horizon.pagos = [m.pagoCompleto("casa-andina-k7p2-2026-11-22-1100"), ...m.horizon.pagos];
    expect((await activar({ ...manana, evento: "casa-andina-k7p2-2026-11-22-1100" })).status).toBe(200);
  });

  it("lo activado antes de este cambio se reconoce por el texto guardado, y sin texto guardado sigue como siempre", async () => {
    expect((await activar()).status).toBe(200);
    m.mundo.ejecutar("cupos", "UPDATE activar_nota SET abre_ms = NULL, sorteo_ms = NULL");
    expect((await activar(manana)).status).toBe(409);
    m.mundo.ejecutar("cupos", "DELETE FROM campanas_de_cuenta");
    expect((await activar(manana)).status).toBe(200);
  });

  it("un archivo que ya estaba firmado sigue creando su sala", async () => {
    const firmado = (await (await activar()).json()) as { texto: string; firma: string };
    expect((await activar(manana)).status).toBe(409);
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: { texto: firmado.texto, firma: firmado.firma } })).status).toBe(201);
  });
});
