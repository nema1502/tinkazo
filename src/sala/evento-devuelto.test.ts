import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conInscripcionDelEvento, eventoDevueltoDeLaSala, eventoDevueltoEnElPortero } from "../../workers/sala/src/activar";
import { HORA_DE_LA_PRUEBA, PERSONAS_PRENDIDAS, SECRETO_DE_SALA, VARIABLES_DE_ACTIVAR, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";
import { firmarParaLaPrueba } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Un evento cuya inscripción Tinkazo devolvió (`POST /v1/admin/campanas/devolver`, en el portero) no se activa, no se entrega y no
 * se crea. La sala lo sabe por la pregunta de solo lectura `POST /v1/alta/organizadora/devuelto`, con el mismo secreto. Si el
 * portero no contesta, contesta mal o no tiene la ruta, la sala sigue como siempre: un corte nunca frena un evento en vivo. El
 * Worker entero en Node, con un Horizon y un portero de mentira.
 */
const EVENTO = "casa-andina-k7p2";
const HORA = 3_600_000;

let m: MundoDeActivar;
let activada: { texto: string; firma: string };

const recuperar = (): Promise<Response> => m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
const crear = (archivo: { texto: string; firma: string }): Promise<Response> => m.mundo.pedir("/v1/campana", { cuerpo: archivo });
const salaDelEvento = (): unknown[] => m.mundo.ejecutar("cupos", "SELECT sala FROM eventos_campana WHERE evento = ?", EVENTO);
/** Una campaña de personas con tamaño: la que paga la inscripción del evento. Sin `aforo` no tiene inscripción que devolver. */
const CON_TAMANO = { aforo: 150 };
const firmadoAMano = (): { texto: string; firma: string } => firmarParaLaPrueba(m.mundo.llavePrivada, m.campana(CON_TAMANO));

async function armar(extra: Record<string, string> = {}): Promise<void> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  m = await montarMundoDeActivar({ TUS_CAMPANAS: "1", CORREO_GANADORAS: "1", CORREO_DE: "sorteos@example.org", CORREO_TOMA: "1", ...extra }, { campana: "personas" });
  m.mundo.env.CORREO = { send: async () => ({ messageId: "m0" }) };
}

/** Deja pagada y activada la campaña de la prueba: el texto y la firma que la sala entregó. */
async function activarLaCampana(cambios: Record<string, unknown> = CON_TAMANO): Promise<void> {
  m.horizon.pagos = [m.pagoCompleto(EVENTO)];
  const r = await m.activar({ texto: JSON.stringify(m.campana(cambios)), sesion: m.organizadora.token });
  expect(r.status).toBe(200);
  activada = (await r.json()) as { texto: string; firma: string };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("activar con el portero que dice evento-devuelto", () => {
  beforeEach(async () => {
    await armar();
  });

  it("es 409 evento-devuelto, y no 502 acceso: no firma, no guarda la campaña y no se reintenta", async () => {
    m.portero.modo = "devuelto";
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    const pedido = { texto: JSON.stringify(m.campana()), sesion: m.organizadora.token };
    for (let i = 0; i < 2; i++) {
      const r = await m.activar(pedido);
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: "evento-devuelto" });
      expect(r.headers.get("Retry-After")).toBeNull();
    }
    expect(m.portero.llamadas).toHaveLength(2);
    expect(m.mundo.ejecutar("cupos", "SELECT evento FROM campanas_de_cuenta")).toEqual([]);
  });

  it("con otra respuesta del portero (corte, rechazo o apagado) sigue siendo 502 acceso, como siempre", async () => {
    m.horizon.pagos = [m.pagoCompleto(EVENTO)];
    for (const modo of ["corte", "rechaza", "apagado"] as const) {
      m.portero.modo = modo;
      const r = await m.activar({ texto: JSON.stringify(m.campana()), sesion: m.organizadora.token });
      expect(r.status, modo).toBe(502);
      expect(await r.json(), modo).toEqual({ error: "acceso" });
    }
  });
});

describe("usar la campaña en esta compu con la inscripción devuelta", () => {
  beforeEach(async () => {
    await armar();
    await activarLaCampana();
  });

  it("la campaña activada sin sala no se entrega: 409 evento-devuelto, después de preguntarle al portero con su secreto", async () => {
    m.portero.devueltos.add(EVENTO);
    const r = await recuperar();
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "evento-devuelto" });
    expect(m.portero.consultas).toHaveLength(1);
    expect(m.portero.consultas[0]?.cuerpo).toEqual({ evento: EVENTO });
    expect(m.portero.consultas[0]?.cabeceras["x-sala-secreto"]).toBe(SECRETO_DE_SALA);
  });

  it("no devuelta: se entrega como siempre", async () => {
    const r = await recuperar();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ estado: "activada", texto: activada.texto, firma: activada.firma });
    expect(m.portero.consultas).toHaveLength(1);
  });

  it("si el portero no contesta, contesta mal o no tiene la ruta, se entrega igual: un corte no frena un evento", async () => {
    m.portero.devueltos.add(EVENTO);
    for (const modo of ["corte", "rechaza", "apagado"] as const) {
      m.portero.modo = modo;
      expect((await recuperar()).status, modo).toBe(200);
    }
    m.portero.modo = "ok";
    for (const consulta of ["basura", "sin-ruta"] as const) {
      m.portero.consulta = consulta;
      expect((await recuperar()).status, consulta).toBe(200);
    }
  });

  it("un evento terminado sigue siendo 409 terminada y ni se le pregunta al portero", async () => {
    m.portero.devueltos.add(EVENTO);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + HORA + 1);
    const r = await recuperar();
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "terminada" });
    expect(m.portero.consultas).toEqual([]);
  });

  it("con una sala muerta del mismo evento tampoco se entrega ni se reescribe el token", async () => {
    const creada = await crear(activada);
    expect(creada.status).toBe(201);
    const sala = (await creada.json()) as { id: string; token: string };
    const cerrada = await m.mundo.pedir(`/v1/sala/${sala.id}`, { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${sala.token}` } });
    expect(cerrada.status).toBe(204);
    const huella = (): unknown => m.mundo.ejecutar("cupos", "SELECT huella FROM eventos_campana WHERE evento = ?", EVENTO)[0]?.huella;
    const antes = huella();
    m.portero.devueltos.add(EVENTO);
    const r = await recuperar();
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "evento-devuelto" });
    expect(huella()).toBe(antes);
    // Y sin la devolución se entrega con el token anterior, como siempre.
    m.portero.devueltos.delete(EVENTO);
    expect(await (await recuperar()).json()).toMatchObject({ estado: "activada", anterior: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/) });
  });

  it("con una sala viva la toma sigue como siempre: la pregunta es solo para entregar el archivo", async () => {
    expect((await crear(activada)).status).toBe(201);
    m.portero.devueltos.add(EVENTO);
    const r = await recuperar();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ estado: "viva" });
  });
});

describe("con el cobro del evento apagado, una campaña de personas sin tamaño no le pregunta nada al portero (las de cuentas con firma automática sí lo consultan, y la consulta falla abierta)", () => {
  beforeEach(async () => {
    await armar();
    // Una campaña de personas sin tamaño: como se activa hoy, sin inscripción que devolver.
    await activarLaCampana({});
    m.portero.devueltos.add(EVENTO);
  });

  it("usar la campaña en esta compu la entrega y no le pregunta al portero", async () => {
    const r = await recuperar();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ estado: "activada", texto: activada.texto, firma: activada.firma });
    expect(m.portero.consultas).toEqual([]);
  });

  it("crear su sala no le pregunta al portero", async () => {
    expect((await crear(activada)).status).toBe(201);
    expect(m.portero.consultas).toEqual([]);
  });
});

describe("crear la sala con la inscripción devuelta", () => {
  beforeEach(async () => {
    await armar();
    await activarLaCampana();
  });

  it("el texto que firmó la activación de un evento devuelto no crea sala: 409 evento-devuelto", async () => {
    m.portero.devueltos.add(EVENTO);
    const r = await crear(activada);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "evento-devuelto" });
    expect(salaDelEvento()).toEqual([]);
    expect(m.portero.consultas).toHaveLength(1);
  });

  it("si no está devuelto, se crea como siempre", async () => {
    expect((await crear(activada)).status).toBe(201);
    expect(m.portero.consultas).toHaveLength(1);
  });

  it("si el portero no contesta, contesta mal o no tiene la ruta, se crea igual", async () => {
    m.portero.devueltos.add(EVENTO);
    const casos: [string, () => void][] = [
      ["corte", () => void (m.portero.modo = "corte")],
      ["rechaza", () => void (m.portero.modo = "rechaza")],
      ["apagado", () => void (m.portero.modo = "apagado")],
      ["basura", () => void ((m.portero.modo = "ok"), (m.portero.consulta = "basura"))],
      ["sin-ruta", () => void (m.portero.consulta = "sin-ruta")],
    ];
    let anterior: string | null = null;
    for (const [nombre, preparar] of casos) {
      preparar();
      const r = await m.mundo.pedir("/v1/campana", { cuerpo: activada, ...(anterior === null ? {} : { cabeceras: { Authorization: `Bearer ${anterior}` } }) });
      expect(r.status, nombre).toBe(201);
      const sala = (await r.json()) as { id: string; token: string };
      // Se cierra la sala para crear la del caso que sigue con el mismo archivo y el token anterior.
      expect((await m.mundo.pedir(`/v1/sala/${sala.id}`, { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${sala.token}` } })).status, nombre).toBe(204);
      anterior = sala.token;
    }
  });

  it("el texto que Tinkazo firmó a mano con la llave de siempre no se mira: es la salida para volver al mismo día a propósito", async () => {
    m.portero.devueltos.add(EVENTO);
    const r = await crear(firmadoAMano());
    expect(r.status).toBe(201);
    expect(m.portero.consultas).toEqual([]);
  });

  it("con la activación apagada o sin el portero configurado no pregunta nada", async () => {
    m.portero.devueltos.add(EVENTO);
    m.mundo.env.ACTIVAR_AL_PAGAR = "0";
    expect((await crear(activada)).status).toBe(201);
    expect(m.portero.consultas).toEqual([]);
  });
});

describe("qué campañas pueden tener una inscripción devuelta", () => {
  it("una de cuentas y una de personas con tamaño sí, y una de personas sin tamaño o un texto que no se lee, no", () => {
    expect(conInscripcionDelEvento(JSON.stringify({ evento: EVENTO }))).toBe(true);
    expect(conInscripcionDelEvento(JSON.stringify({ evento: EVENTO, identidad: "persona", aforo: 150 }))).toBe(true);
    expect(conInscripcionDelEvento(JSON.stringify({ evento: EVENTO, identidad: "persona" }))).toBe(false);
    for (const malo of ["no es json", "", "null", "[]", "7"]) expect(conInscripcionDelEvento(malo), malo).toBe(false);
  });
});

describe("la pregunta, sola", () => {
  const sala = { portero: "https://pm.tinkazo.app", secreto: SECRETO_DE_SALA, evento: EVENTO };

  it("solo un 200 con devuelto en true dice que sí, y manda el secreto y el evento por POST", async () => {
    const vistos: { url: string; init: RequestInit | undefined }[] = [];
    const f = (cuerpo: unknown, estado = 200) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        vistos.push({ url: String(url), init });
        return typeof cuerpo === "string" ? new Response(cuerpo, { status: estado }) : new Response(JSON.stringify(cuerpo), { status: estado });
      }) as typeof fetch;
    expect(await eventoDevueltoEnElPortero(f({ devuelto: true }), sala)).toBe(true);
    expect(vistos[0]?.url).toBe("https://pm.tinkazo.app/v1/alta/organizadora/devuelto");
    expect(vistos[0]?.init?.method).toBe("POST");
    expect(vistos[0]?.init?.body).toBe(JSON.stringify({ evento: EVENTO }));
    expect(new Headers(vistos[0]?.init?.headers).get("x-sala-secreto")).toBe(SECRETO_DE_SALA);
    for (const no of [
      f({ devuelto: false }),
      f({ devuelto: "true" }),
      f({ devuelto: 1 }),
      f({}),
      f([]),
      f("no es json"),
      f({ devuelto: true }, 503),
      f({ devuelto: true }, 404),
      f({ devuelto: true }, 401),
    ]) {
      expect(await eventoDevueltoEnElPortero(no, sala)).toBe(false);
    }
  });

  it("si el pedido falla o se corta, es que no (nunca lanza)", async () => {
    const cae = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await eventoDevueltoEnElPortero(cae, sala)).toBe(false);
  });

  it("sin la activación configurada, sin dirección o con un secreto corto, no pregunta", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ devuelto: true })));
    const env = { ...VARIABLES_DE_ACTIVAR, ...PERSONAS_PRENDIDAS };
    const texto = JSON.stringify({ evento: EVENTO, identidad: "persona", aforo: 150 });
    expect(await eventoDevueltoDeLaSala(f as unknown as typeof fetch, { ...env, ACTIVAR_AL_PAGAR: "0" }, EVENTO, texto)).toBe(false);
    expect(await eventoDevueltoDeLaSala(f as unknown as typeof fetch, { ...env, PORTERO_URL: "" }, EVENTO, texto)).toBe(false);
    expect(await eventoDevueltoDeLaSala(f as unknown as typeof fetch, { ...env, SALA_SECRETO: "corto" }, EVENTO, texto)).toBe(false);
    expect(await eventoDevueltoDeLaSala(f as unknown as typeof fetch, env, EVENTO, JSON.stringify({ evento: EVENTO, identidad: "persona" }))).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(await eventoDevueltoDeLaSala(f as unknown as typeof fetch, env, EVENTO, texto)).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
