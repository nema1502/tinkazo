import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPANAS_POR_CUENTA, CAMPANAS_POR_DIA, REEMPLAZOS_POR_EVENTO } from "../../workers/sala/src/campana";
import { ACTIVAR_POR_CONEXION } from "../../workers/sala/src/activar";
import { APARTADOS_QUE_OCUPAN, APARTADO_POR_DIA_MS, LUGAR_APARTADO_MS } from "../../workers/sala/src/lugares-sql";
import { HORA_DE_LA_PRUEBA, montarMundoDeActivar, type MundoDeActivar } from "./activar-mundo";
import { personaDePrueba, type PersonaDePrueba } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * El lugar de un evento de empresa se aparta antes de cobrarlo (`POST /v1/lugar`), y lo que ya se pagó no se pierde ni se paga otra
 * vez. El Worker entero en Node, con el tope del día de verdad. Nadie paga por un evento que después no puede abrir.
 */
const DIA = 86_400_000;
const EVENTO = "casa-andina-k7p2";
/** Usar una campaña en otra compu pide el aviso por correo prendido, como en producción. */
const CON_AVISO = { TUS_CAMPANAS: "1", CORREO_GANADORAS: "1", CORREO_DE: "sorteos@example.org", CORREO_TOMA: "1" };
const PRENDIDO = { PRECIO_EMPRESA: "1", ...CON_AVISO };

let m: MundoDeActivar;

const montar = async (extra: Record<string, string> = PRENDIDO): Promise<void> => {
  m = await montarMundoDeActivar(extra, { campana: "personas" });
  m.mundo.env.CORREO = { send: async () => ({ messageId: "m0" }) };
};

const corrido = (dias: number): Record<string, unknown> => ({
  abre_ms: HORA_DE_LA_PRUEBA + dias * DIA,
  cierra_ms: HORA_DE_LA_PRUEBA + 3_600_000 + dias * DIA,
  sorteo_ms: HORA_DE_LA_PRUEBA + 7_200_000 + dias * DIA,
});
const textoDe = (cambios: Record<string, unknown> = {}): string => JSON.stringify(m.campana(cambios));
const apartar = (cambios: Record<string, unknown> = {}, quien: PersonaDePrueba = m.organizadora, ip = "190.129.10.20"): Promise<Response> =>
  m.mundo.pedir("/v1/lugar", { cuerpo: { texto: textoDe({ organizadora: quien.cuenta, ...cambios }), sesion: quien.token }, cabeceras: { "CF-Connecting-IP": ip } });
const activar = (cambios: Record<string, unknown> = {}): Promise<Response> => m.activar({ texto: textoDe(cambios), sesion: m.organizadora.token });
const pagar = (evento = EVENTO): void => void (m.horizon.pagos = [m.pagoCompleto(evento)]);

/** Deja `n` salas creadas ese día, como si ya las hubieran abierto otras empresas. */
const creadas = (n: number, ms: number = HORA_DE_LA_PRUEBA): void =>
  void m.mundo.ejecutar("cupos", "INSERT INTO campanas_creadas (dia, n) VALUES (?, ?) ON CONFLICT(dia) DO UPDATE SET n = excluded.n", new Date(ms).toISOString().slice(0, 10), n);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(HORA_DE_LA_PRUEBA);
  await montar();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("mirar antes de cobrar", () => {
  it("con lugar, lo aparta por unos minutos y no mira el pago ni le pide nada al portero", async () => {
    const r = await apartar();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ evento: EVENTO, hasta: HORA_DE_LA_PRUEBA + LUGAR_APARTADO_MS });
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(m.portero.llamadas).toEqual([]);
  });

  it("el que pasa del tope del día no llega a cobrarse: lo dice antes, con los días que sí tienen", async () => {
    creadas(CAMPANAS_POR_DIA);
    creadas(CAMPANAS_POR_DIA, HORA_DE_LA_PRUEBA + 2 * DIA);
    const r = await apartar();
    expect(r.status).toBe(409);
    // Mañana la sala se crea seis horas antes de abrir: sigue siendo ese día. Pasado mañana está lleno.
    expect(await r.json()).toEqual({ error: "sin-lugar", dias: [1, 3, 4, 5, 6, 7] });
  });

  it("dos personas por el último lugar: una lo aparta y la otra se entera antes de pagar", async () => {
    creadas(CAMPANAS_POR_DIA - 1);
    const otra = personaDePrueba(m.mundo, 2);
    const [a, b] = await Promise.all([apartar(), apartar({ evento: "otra-marca-z9x8" }, otra)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  it("un lugar que no se pagó se suelta solo", async () => {
    creadas(CAMPANAS_POR_DIA - 1);
    const otra = personaDePrueba(m.mundo, 2);
    expect((await apartar()).status).toBe(200);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + LUGAR_APARTADO_MS - 1);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(409);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + LUGAR_APARTADO_MS + 1);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
  });

  it("una cuenta aparta uno a la vez: el anterior sin pagar se suelta", async () => {
    creadas(CAMPANAS_POR_DIA - 2);
    const otra = personaDePrueba(m.mundo, 2);
    expect((await apartar()).status).toBe(200);
    expect((await apartar({ evento: "casa-andina-b2b2" })).status).toBe(200);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
  });

  it("lo que después haría fallar la activación se dice antes de cobrar", async () => {
    m.portero.devueltos.add(EVENTO);
    const devuelto = await apartar({ aforo: 150 });
    expect([devuelto.status, await devuelto.json()]).toEqual([409, { error: "evento-devuelto" }]);
    const ajena = personaDePrueba(m.mundo, 2);
    const conOtra = await m.mundo.pedir("/v1/lugar", { cuerpo: { texto: textoDe(), sesion: ajena.token } });
    expect([conOtra.status, await conOtra.json()]).toEqual([403, { error: "organizadora" }]);
    expect((await apartar({ identidad: undefined })).status).toBe(409);
    expect((await m.mundo.pedir("/v1/lugar", { cuerpo: { texto: textoDe(), sesion: "nada" } })).status).toBe(401);
    expect((await m.mundo.pedir("/v1/lugar", { cuerpo: {} })).status).toBe(400);
  });

  it("apartar es gratis y no deja afuera a una campaña que ya está firmada", async () => {
    pagar();
    const archivo = await (await activar()).json();
    // Una firmada a mano no pasó por el pago: la sala no la conoce hasta que se crea.
    m.mundo.ejecutar("cupos", "DELETE FROM lugares_de_campana");
    m.mundo.ejecutar("cupos", "DELETE FROM campanas_de_cuenta");
    creadas(CAMPANAS_POR_DIA - 1);
    expect((await apartar({ evento: "otra-marca-z9x8" }, personaDePrueba(m.mundo, 2))).status).toBe(200);
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: archivo })).status).toBe(201);
  });

  it("apartar lugares no le gasta a la conexión los pedidos de activar: quien ya pagó no espera por eso", async () => {
    for (let i = 0; i < ACTIVAR_POR_CONEXION; i++) expect((await apartar()).status).toBe(200);
    expect((await apartar()).status).toBe(429);
    pagar();
    const r = await m.activar({ texto: textoDe(), sesion: m.organizadora.token }, { ip: "190.129.10.20" });
    expect(r.status).toBe(200);
  });

  it("nadie se queda con un lugar todo el día sin pagar: pasada su hora, es del que paga primero", async () => {
    creadas(CAMPANAS_POR_DIA - 1);
    const otra = personaDePrueba(m.mundo, 2);
    const veces = APARTADO_POR_DIA_MS / LUGAR_APARTADO_MS;
    const largo = { cierra_ms: HORA_DE_LA_PRUEBA + 3 * 3_600_000, sorteo_ms: HORA_DE_LA_PRUEBA + 4 * 3_600_000 };
    for (let i = 0; i < veces; i++) {
      // Cambiar de evento no suma otra hora: los minutos son de la cuenta.
      expect((await apartar({ ...largo, evento: `casa-andina-r${i}` })).status).toBe(200);
      expect((await apartar({ ...largo, evento: "otra-marca-z9x8" }, otra)).status).toBe(409);
      vi.setSystemTime(Date.now() + LUGAR_APARTADO_MS);
    }
    const r = await apartar({ ...largo, evento: "casa-andina-r9" });
    expect([r.status, await r.json()]).toEqual([200, { evento: "casa-andina-r9", hasta: Date.now() }]);
    expect((await apartar({ ...largo, evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
  });

  it("muchas cuentas apartando sin pagar no dejan a nadie sin poder pagar, y los lugares pagados sí cuentan todos", async () => {
    const otra = (i: number): Promise<Response> => apartar({ evento: `otra-marca-${i}` }, personaDePrueba(m.mundo, i), `190.129.11.${i}`);
    for (let i = 2; i < CAMPANAS_POR_DIA + 2; i++) expect((await otra(i)).status).toBe(200);
    expect((await apartar()).status).toBe(200);
    // Con casi todo el día vendido los últimos lugares sí se guardan para quien los apartó.
    creadas(CAMPANAS_POR_DIA - APARTADOS_QUE_OCUPAN);
    expect((await otra(50)).status).toBe(409);
    creadas(CAMPANAS_POR_DIA - APARTADOS_QUE_OCUPAN - 1);
    expect((await otra(52)).status).toBe(200);
    m.mundo.ejecutar("cupos", "UPDATE lugares_de_campana SET pagado = 1");
    creadas(0);
    expect((await otra(51)).status).toBe(409);
  });

  it("dejar un evento sin pagar borra lo guardado y suelta su lugar, y solo puede su cuenta", async () => {
    creadas(CAMPANAS_POR_DIA - 1);
    const otra = personaDePrueba(m.mundo, 2);
    await apartar();
    const soltar = (quien: PersonaDePrueba, evento: unknown = EVENTO): Promise<Response> => m.mundo.pedir("/v1/lugar", { cuerpo: { soltar: evento, sesion: quien.token } });
    expect((await soltar(otra)).status).toBe(200);
    expect(guardados()).toHaveLength(1);
    expect((await soltar(m.organizadora, "../x")).status).toBe(400);
    expect((await m.mundo.pedir("/v1/lugar", { cuerpo: { soltar: EVENTO, sesion: "nada" } })).status).toBe(401);
    expect((await soltar(m.organizadora)).status).toBe(200);
    expect(guardados()).toEqual([]);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
  });
});

/** Lo que quedó guardado de los eventos sin abrir. */
const guardados = (): Record<string, unknown>[] => m.mundo.ejecutar("cupos", "SELECT evento, pagado FROM lugares_de_campana ORDER BY evento");
const lista = async (): Promise<{ evento: string; estado: string; pagado?: boolean }[]> =>
  ((await (await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: m.organizadora.token } })).json()) as { campanas: { evento: string; estado: string; pagado?: boolean }[] }).campanas;

describe("lo pagado no se cobra otra vez", () => {
  it("los que solo se miraron no tapan el pagado: va antes, y dice cuál es cuál", async () => {
    pagar();
    m.portero.modo = "corte";
    await activar(corrido(2));
    m.portero.modo = "ok";
    for (const evento of ["casa-andina-b1", "casa-andina-b2", "casa-andina-b3"]) await apartar({ evento });
    m.horizon.pagos = [m.pagoCompleto("casa-andina-a1")];
    await activar({ evento: "casa-andina-a1" });
    expect((await lista()).map((c) => [c.evento, c.estado, c.pagado])).toEqual([
      [EVENTO, "por-abrir", true],
      ["casa-andina-a1", "activada", undefined],
      ["casa-andina-b1", "por-abrir", false],
      ["casa-andina-b2", "por-abrir", false],
      ["casa-andina-b3", "por-abrir", false],
    ]);
    // Dejar uno pagado no lo borra.
    await m.mundo.pedir("/v1/lugar", { cuerpo: { soltar: EVENTO, sesion: m.organizadora.token } });
    expect(await lista()).toHaveLength(5);
  });

  it("pasado de día dos veces, más de 30 días después del pago, sigue pagado y no se ofrece pagar de nuevo", async () => {
    pagar();
    // El pago entró y la activación se cortó las dos veces: sin firma, ninguna hora quedó fija.
    m.portero.modo = "corte";
    expect((await activar(corrido(6))).status).toBe(502);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 27 * DIA);
    expect((await activar(corrido(33))).status).toBe(502);
    m.portero.modo = "ok";
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 33 * DIA);
    const lugar = await apartar(corrido(33));
    expect(await lugar.json()).toMatchObject({ pagado: true });
    expect((await activar(corrido(33))).status).toBe(200);
    // Lo que se vio pagado vale por lo que se pagó: con premios más grandes falta la diferencia.
    const grande = { ...corrido(33), premios: ["9000000000", "9000000000"] };
    expect(await (await apartar(grande)).json()).not.toHaveProperty("pagado");
    expect((await activar(grande)).status).toBe(402);
  });

  it("uno que se devolvió no ocupa el lugar de nadie ni sale en la lista", async () => {
    pagar();
    m.portero.modo = "devuelto";
    expect((await activar()).status).toBe(409);
    expect(guardados()).toEqual([]);
    expect(await lista()).toEqual([]);
  });

  it("si se devolvió después, seguirlo lo dice y no lo entrega", async () => {
    await apartar({ aforo: 150 });
    m.portero.devueltos.add(EVENTO);
    const r = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
    expect([r.status, await r.json()]).toEqual([409, { error: "evento-devuelto" }]);
  });

  it("activar otra vez el que ya tiene sala no aparta un segundo lugar", async () => {
    pagar();
    const archivo = await (await activar()).json();
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: archivo })).status).toBe(201);
    expect((await activar()).status).toBe(200);
    expect(guardados()).toEqual([]);
  });

  it("el que se pagó y no se activó se sigue hasta 21 días, y uno activado, el mismo rato: después ya terminó", async () => {
    pagar();
    m.portero.modo = "corte";
    await activar();
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 21 * DIA);
    expect((await lista()).map((c) => [c.estado, c.pagado])).toEqual([["por-abrir", true]]);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 22 * DIA);
    expect(await lista()).toEqual([]);
    vi.setSystemTime(HORA_DE_LA_PRUEBA);
    m.portero.modo = "ok";
    expect((await activar()).status).toBe(200);
    // Activado y sin abrir, sigue saliendo pagado también cuando ya no se le puede correr el cierre: el panel lleva a escribir con su código.
    for (const paso of [DIA / 2 - 1, DIA / 2, 10 * DIA]) {
      vi.setSystemTime(HORA_DE_LA_PRUEBA + paso);
      expect((await lista()).map((c) => [c.estado, c.pagado])).toEqual([["por-abrir", true]]);
      const r = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
      const x = (await r.json()) as { estado: string };
      expect([r.status, x.estado, "firma" in x]).toEqual([200, "por-abrir", false]);
    }
  });

  it("lo vencido se borra también con esto apagado", async () => {
    await apartar();
    m.mundo.env.PRECIO_EMPRESA = "0";
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 23 * DIA);
    await lista();
    expect(guardados()).toEqual([]);
  });

  it("lo vencido se borra a su hora aunque nadie más use la sala, y sin nada guardado no se despierta", async () => {
    const { ctx, alarm } = m.mundo.cupos() as unknown as { ctx: { storage: { getAlarm(): Promise<number | null>; deleteAlarm(): Promise<void> } }; alarm: () => Promise<void> };
    // Como en Cloudflare: la alarma que sonó ya no está puesta mientras corre.
    const suena = async (): Promise<number | null> => (await ctx.storage.deleteAlarm(), await alarm(), await ctx.storage.getAlarm());
    await lista();
    expect(await ctx.storage.getAlarm()).toBeNull();
    pagar();
    m.portero.modo = "corte";
    await apartar();
    await activar();
    expect(await ctx.storage.getAlarm()).toBe(HORA_DE_LA_PRUEBA + DIA);
    // Aunque después se apague.
    m.mundo.env.PRECIO_EMPRESA = "0";
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 20 * DIA);
    expect(await suena()).toBe(HORA_DE_LA_PRUEBA + 21 * DIA);
    expect(guardados()).toHaveLength(1);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 22 * DIA);
    expect(await suena()).toBeNull();
    expect(guardados()).toEqual([]);
    expect(m.mundo.ejecutar("cupos", "SELECT * FROM apartado_por_cuenta")).toEqual([]);
  });

  it("si se apaga con eventos pagados sin abrir, siguen en la lista, cambian de día y se activan con el mismo pago", async () => {
    pagar();
    m.portero.modo = "corte";
    await activar();
    m.portero.modo = "ok";
    m.mundo.env.PRECIO_EMPRESA = "0";
    vi.setSystemTime(HORA_DE_LA_PRUEBA + DIA);
    expect((await lista()).map((c) => [c.estado, c.pagado])).toEqual([["por-abrir", true]]);
    const seguido = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
    expect(await seguido.json()).toMatchObject({ estado: "por-abrir" });
    const usado = await m.mundo.pedir("/v1/lugar", { cuerpo: { usado: EVENTO, sesion: m.organizadora.token } });
    expect([usado.status, await usado.json()]).toEqual([200, { evento: EVENTO, usado: false }]);
    // Lo que se vio pagado vale aunque la red ya no lo muestre, y el panel se entera: no lo ofrece otra vez. No se aparta ni se guarda nada.
    m.horizon.pagos = [];
    const antes = guardados();
    const pedido = await apartar(corrido(2));
    expect([pedido.status, await pedido.json()]).toEqual([200, { evento: EVENTO, hasta: corrido(2).cierra_ms, pagado: true }]);
    expect(guardados()).toEqual(antes);
    // Uno nuevo se cobra como siempre, y con una sesión que no sirve no se dice nada de lo pagado.
    const nuevo = await apartar({ ...corrido(2), evento: "casa-andina-b2b2" });
    expect([nuevo.status, await nuevo.json()]).toEqual([503, { error: "apagada" }]);
    expect((await m.mundo.pedir("/v1/lugar", { cuerpo: { texto: textoDe(corrido(2)), sesion: "nada" } })).status).toBe(401);
    expect((await activar(corrido(2))).status).toBe(200);
  });

  it("apagado, uno que nadie pagó también se puede dejar", async () => {
    await apartar();
    m.mundo.env.PRECIO_EMPRESA = "0";
    expect((await m.mundo.pedir("/v1/lugar", { cuerpo: { soltar: EVENTO, sesion: m.organizadora.token } })).status).toBe(200);
    expect(guardados()).toEqual([]);
  });

  it("con el pago hecho y la activación caída, su lugar queda y al volver a intentar abre con ese pago", async () => {
    pagar();
    m.portero.modo = "corte";
    expect((await activar()).status).toBe(502);
    // Mientras tanto el día se llena y pasa la hora en que se habría soltado un lugar sin pagar.
    creadas(CAMPANAS_POR_DIA);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 2 * LUGAR_APARTADO_MS);
    m.portero.modo = "ok";
    const r = await activar();
    expect(r.status).toBe(200);
    const archivo = (await r.json()) as { texto: string; firma: string };
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: { texto: archivo.texto, firma: archivo.firma } })).status).toBe(201);
  });

  it("el lugar pagado cuenta para los demás hasta que abre, y después no se cuenta dos veces", async () => {
    pagar();
    const archivo = (await (await activar()).json()) as { texto: string; firma: string };
    creadas(CAMPANAS_POR_DIA - 1);
    const otra = personaDePrueba(m.mundo, 2);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(409);
    creadas(CAMPANAS_POR_DIA - 2);
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: archivo })).status).toBe(201);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
  });

  it("un solo pago no crea salas sin límite: la primera entra con el día lleno, y volver a crearla gasta del tope de su evento", async () => {
    pagar();
    const archivo = (await (await activar()).json()) as { texto: string; firma: string };
    creadas(CAMPANAS_POR_DIA);
    const crear = (anterior?: string): Promise<Response> =>
      m.mundo.pedir("/v1/campana", { cuerpo: { texto: archivo.texto, firma: archivo.firma }, ...(anterior === undefined ? {} : { cabeceras: { Authorization: `Bearer ${anterior}` } }) });
    let r = await crear();
    for (let i = 0; i < REEMPLAZOS_POR_EVENTO; i++) {
      expect(r.status).toBe(201);
      const sala = (await r.json()) as { id: string; token: string };
      expect((await m.mundo.pedir(`/v1/sala/${sala.id}`, { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${sala.token}` } })).status).toBe(204);
      r = await crear(sala.token);
    }
    expect(r.status).toBe(201);
    const ultima = (await r.json()) as { id: string; token: string };
    await m.mundo.pedir(`/v1/sala/${ultima.id}`, { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${ultima.token}` } });
    const deMas = await crear(ultima.token);
    expect([deMas.status, await deMas.json()]).toEqual([429, { error: "cupo-evento" }]);
    // Ninguna de esas veces gastó del día de los demás: cuenta la primera sola.
    expect(m.mundo.ejecutar("cupos", "SELECT n FROM campanas_creadas")).toEqual([{ n: CAMPANAS_POR_DIA + 1 }]);
  });

  it("lo pagado abre aunque su cuenta ya haya abierto todos los suyos de hoy, y el tope del día es el que dice la sala", async () => {
    pagar();
    const archivo = await (await activar()).json();
    m.mundo.ejecutar("cupos", "INSERT INTO campanas_topes (dia, de, n) VALUES (?, ?, ?)", new Date(HORA_DE_LA_PRUEBA).toISOString().slice(0, 10), `cuenta:${m.organizadora.cuenta}`, CAMPANAS_POR_CUENTA);
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: archivo })).status).toBe(201);
    m.mundo.env.CAMPANAS_POR_DIA = "2";
    const otra = personaDePrueba(m.mundo, 2);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
    creadas(2);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(409);
  });

  it("con más de 20 campañas en la cuenta, la que se empezó y no abrió sale igual: puede estar pagada sin que la sala lo viera", async () => {
    await apartar({ evento: "casa-andina-b1" });
    for (let i = 0; i < 25; i++) {
      m.mundo.ejecutar(
        "cupos",
        "INSERT INTO campanas_de_cuenta (cuenta, evento, texto, firma, empresa, zona, abre_ms, cierra_ms, sorteo_ms, en_ms, hasta_ms) VALUES (?, ?, 't', 'f', 'E', 'America/La_Paz', ?, ?, ?, ?, ?)",
        m.organizadora.cuenta, `evento-${i}`, HORA_DE_LA_PRUEBA + i, HORA_DE_LA_PRUEBA + DIA, HORA_DE_LA_PRUEBA + DIA, HORA_DE_LA_PRUEBA, HORA_DE_LA_PRUEBA + 40 * DIA,
      );
    }
    const filas = await lista();
    expect(filas).toHaveLength(21);
    expect(filas.at(-1)).toMatchObject({ evento: "casa-andina-b1", estado: "por-abrir", pagado: false });
  });

  it("desde otro aparato la cuenta lo encuentra y lo sigue con el mismo texto, sin la firma", async () => {
    pagar();
    m.portero.modo = "corte";
    await activar();
    const lista = await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: m.organizadora.token } });
    const { campanas } = (await lista.json()) as { campanas: Record<string, unknown>[] };
    expect(campanas).toMatchObject([{ evento: EVENTO, estado: "por-abrir", empresa: "Casa Andina" }]);
    expect(campanas[0]).not.toHaveProperty("texto");
    const r = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
    const x = (await r.json()) as { estado: string; texto: string };
    expect([r.status, x.estado, "firma" in x]).toEqual([200, "por-abrir", false]);
    m.portero.modo = "ok";
    expect((await m.activar({ texto: x.texto, sesion: m.organizadora.token })).status).toBe(200);
    // Ya activado sale una sola vez, por su lista de siempre.
    const despues = (await (await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: m.organizadora.token } })).json()) as typeof lista & { campanas: { estado: string }[] };
    expect(despues.campanas.map((c) => c.estado)).toEqual(["activada"]);
  });

  it("nadie más ve ni sigue ese evento", async () => {
    await apartar();
    const otra = personaDePrueba(m.mundo, 2);
    expect(await (await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: otra.token } })).json()).toEqual({ campanas: [] });
    expect((await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: otra.token, evento: EVENTO } })).status).toBe(404);
  });

  it("activado y sin abrir, con el cierre pasado, sigue ese mismo rato con el mismo pago, y no con otro día", async () => {
    const HORA = 3_600_000;
    pagar();
    expect((await activar()).status).toBe(200);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 3 * HORA);
    expect((await lista()).map((c) => [c.estado, c.pagado])).toEqual([["por-abrir", true]]);
    const seguir = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
    expect(((await seguir.json()) as { estado: string }).estado).toBe("por-abrir");
    const pregunta = await m.mundo.pedir("/v1/lugar", { cuerpo: { usado: EVENTO, sesion: m.organizadora.token } });
    expect(await pregunta.json()).toEqual({ evento: EVENTO, usado: false, activado: HORA_DE_LA_PRUEBA });
    // Otro día es otra campaña: se dice también antes de cobrar, y no se aparta nada.
    const antes = guardados();
    for (const r of [await apartar(corrido(2)), await activar(corrido(2))]) expect([r.status, await r.json()]).toEqual([409, { error: "evento-otra-hora" }]);
    expect(guardados()).toEqual(antes);
    creadas(CAMPANAS_POR_DIA);
    const tarde = await activar({ cierra_ms: HORA_DE_LA_PRUEBA + 4 * HORA, sorteo_ms: HORA_DE_LA_PRUEBA + 5 * HORA });
    expect(tarde.status).toBe(200);
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: await tarde.json() })).status).toBe(201);
  });

  it("al otro día, el que se pagó y no llegó a activarse sigue con el mismo evento y el mismo pago", async () => {
    pagar();
    m.portero.modo = "corte";
    expect((await activar()).status).toBe(502);
    m.portero.modo = "ok";
    vi.setSystemTime(HORA_DE_LA_PRUEBA + DIA);
    const lista = (await (await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: m.organizadora.token } })).json()) as { campanas: { estado: string }[] };
    expect(lista.campanas.map((c) => c.estado)).toEqual(["por-abrir"]);
    const r = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
    expect(((await r.json()) as { estado: string }).estado).toBe("por-abrir");
    creadas(CAMPANAS_POR_DIA, HORA_DE_LA_PRUEBA + 2 * DIA);
    const otroDia = await activar(corrido(2));
    expect(otroDia.status).toBe(200);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 2 * DIA);
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: await otroDia.json() })).status).toBe(201);
  });
});

describe("un evento que ya se usó", () => {
  const preguntar = async (quien: PersonaDePrueba = m.organizadora, evento: unknown = EVENTO): Promise<unknown[]> => {
    const r = await m.mundo.pedir("/v1/lugar", { cuerpo: { usado: evento, sesion: quien.token } });
    return [r.status, await r.json()];
  };
  const fila = (): unknown[] => m.mundo.ejecutar("cupos", "SELECT texto, sorteo_ms FROM campanas_de_cuenta WHERE evento = ?", EVENTO);
  const abrirSala = async (): Promise<unknown> => {
    pagar();
    const archivo = await (await activar()).json();
    expect((await m.mundo.pedir("/v1/campana", { cuerpo: archivo })).status).toBe(201);
    return archivo;
  };

  it("con un borrador viejo no se firma con otro día ni tapa el de Tus campañas, y antes de cobrar tampoco se aparta", async () => {
    await abrirSala();
    const antes = fila();
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 2 * DIA);
    for (const r of [await activar(corrido(3)), await apartar(corrido(3))]) expect([r.status, await r.json()]).toEqual([409, { error: "evento-usado" }]);
    expect(fila()).toEqual(antes);
    expect(guardados()).toEqual([]);
  });

  it("con su sala ya abierta el sorteo se corre igual, hasta 12 horas después de abrir: no es otro evento", async () => {
    await abrirSala();
    expect((await activar({ sorteo_ms: HORA_DE_LA_PRUEBA + 5 * 3_600_000 })).status).toBe(200);
    const deMas = await activar({ cierra_ms: HORA_DE_LA_PRUEBA + 12 * 3_600_000, sorteo_ms: HORA_DE_LA_PRUEBA + 13 * 3_600_000 });
    expect([deMas.status, await deMas.json()]).toEqual([409, { error: "evento-usado" }]);
  });

  it("uno sellado no se firma ni con su mismo día, y el que tiene su sala abierta sí: es la misma respuesta otra vez", async () => {
    await abrirSala();
    expect((await activar()).status).toBe(200);
    m.mundo.ejecutar("cupos", "INSERT INTO eventos_sellados (evento, en_ms, hasta_ms) VALUES (?, ?, ?)", EVENTO, HORA_DE_LA_PRUEBA, HORA_DE_LA_PRUEBA + 30 * DIA);
    const r = await activar();
    expect([r.status, await r.json()]).toEqual([409, { error: "evento-usado" }]);
  });

  it("se puede preguntar antes de ofrecer otro día, y solo se le contesta a su cuenta", async () => {
    pagar();
    await activar();
    expect(await preguntar()).toEqual([200, { evento: EVENTO, usado: false, activado: HORA_DE_LA_PRUEBA }]);
    await abrirSala();
    expect(await preguntar()).toEqual([200, { evento: EVENTO, usado: true }]);
    expect(await preguntar(personaDePrueba(m.mundo, 2))).toEqual([200, { evento: EVENTO, usado: false }]);
    expect((await preguntar(m.organizadora, "../x"))[0]).toBe(400);
    expect((await m.mundo.pedir("/v1/lugar", { cuerpo: { usado: EVENTO, sesion: "nada" } })).status).toBe(401);
  });

  it("uno de cuentas con dólares al que se le pasó el día terminó: no se cambia de día", async () => {
    pagar();
    await activar();
    m.mundo.ejecutar("cupos", "UPDATE campanas_de_cuenta SET texto = ? WHERE evento = ?", JSON.stringify(m.campana({ identidad: undefined })), EVENTO);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 3 * 3_600_000);
    expect((await lista()).map((c) => c.estado)).toEqual(["terminada"]);
    const r = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
    expect([r.status, await r.json()]).toEqual([409, { error: "terminada" }]);
  });
});

describe("uno devuelto no le quita el lugar a nadie", () => {
  const seguir = (): Promise<Response> => m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });
  it.each([
    ["al pedir su lugar", (): Promise<Response> => apartar({ aforo: 150 })],
    ["al seguirlo desde Tus campañas", seguir],
  ])("%s se suelta el que tenía", async (_caso, pedir) => {
    // Pagado, y la sala lo vio: su lugar queda hasta que abra.
    await apartar({ aforo: 150 });
    m.mundo.ejecutar("cupos", "UPDATE lugares_de_campana SET pagado = 1, suma = '1'");
    creadas(CAMPANAS_POR_DIA - 1);
    const otra = personaDePrueba(m.mundo, 2);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(409);
    m.portero.devueltos.add(EVENTO);
    const r = await pedir();
    expect([r.status, await r.json()]).toEqual([409, { error: "evento-devuelto" }]);
    expect(guardados()).toEqual([]);
    expect((await apartar({ evento: "otra-marca-z9x8" }, otra)).status).toBe(200);
  });
});

describe("apenas la sala se entera de una devolución, por el camino que sea", () => {
  /** Activada y pagada con el tamaño del evento, y devuelta después: la sala todavía no lo sabe. */
  async function activadaYDevuelta(): Promise<{ texto: string; firma: string }> {
    pagar();
    const r = await activar({ aforo: 150 });
    expect(r.status).toBe(200);
    m.portero.devueltos.add(EVENTO);
    return (await r.json()) as { texto: string; firma: string };
  }
  const crear = (archivo: unknown): Promise<Response> => m.mundo.pedir("/v1/campana", { cuerpo: archivo });
  const preguntar = (): Promise<Response> => m.mundo.pedir("/v1/lugar", { cuerpo: { usado: EVENTO, sesion: m.organizadora.token } });
  const seguir = (): Promise<Response> => m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: m.organizadora.token, evento: EVENTO } });

  it.each([
    ["al crear su sala", (archivo: unknown): Promise<Response> => crear(archivo)],
    ["al usarla desde Tus campañas", (): Promise<Response> => seguir()],
    ["al pedir su lugar", (): Promise<Response> => apartar({ aforo: 150 })],
    ["al activarla otra vez", (): Promise<Response> => ((m.portero.modo = "devuelto"), activar({ aforo: 150 }))],
  ])("%s queda devuelta, suelta su día y todos lo leen", async (_caso, enterarse) => {
    const archivo = await activadaYDevuelta();
    expect(guardados()).toHaveLength(1);
    expect((await lista()).map((c) => c.estado)).toEqual(["activada"]);
    const r = await enterarse(archivo);
    expect([r.status, await r.json()]).toEqual([409, { error: "evento-devuelto" }]);
    expect(guardados()).toEqual([]);
    expect((await lista()).map((c) => c.estado)).toEqual(["terminada"]);
    // Desde acá alcanza con lo anotado, aunque el portero no conteste.
    m.portero.devueltos.clear();
    m.portero.modo = "corte";
    for (const otra of [() => crear(archivo), seguir, preguntar, () => apartar({ aforo: 150 }), () => activar({ aforo: 150 })]) {
      const x = await otra();
      expect([x.status, await x.json()]).toEqual([409, { error: "evento-devuelto" }]);
    }
    expect(guardados()).toEqual([]);
    // Pasado su día tampoco vuelve a figurar pagada y por abrir.
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 2 * DIA);
    expect((await lista()).map((c) => c.estado)).toEqual(["terminada"]);
  });

  it("de uno ajeno no se dice nada, y lo anotado se borra después que su campaña", async () => {
    const archivo = await activadaYDevuelta();
    await crear(archivo);
    const otra = await m.mundo.pedir("/v1/lugar", { cuerpo: { usado: EVENTO, sesion: personaDePrueba(m.mundo, 2).token } });
    expect(await otra.json()).toEqual({ evento: EVENTO, usado: false });
    const anotados = (): number => m.mundo.ejecutar("cupos", "SELECT evento FROM eventos_devueltos").length;
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 32 * DIA);
    expect(await lista()).toEqual([]);
    expect(anotados()).toBe(1);
    vi.setSystemTime(HORA_DE_LA_PRUEBA + 46 * DIA);
    await lista();
    expect(anotados()).toBe(0);
  });

  it("apagado se le sigue preguntando al portero y no se anota nada", async () => {
    await montar(CON_AVISO);
    const archivo = await activadaYDevuelta();
    expect((await crear(archivo)).status).toBe(409);
    expect(m.mundo.ejecutar("cupos", "SELECT evento FROM eventos_devueltos")).toEqual([]);
    m.portero.devueltos.clear();
    expect((await crear(archivo)).status).toBe(201);
  });
});

describe("apagado, todo queda como hoy", () => {
  it.each([undefined, "", "0", " 1", "true"])("con PRECIO_EMPRESA en %s no aparta, no guarda y el tope se mira al crear", async (valor) => {
    await montar({ ...CON_AVISO, ...(valor === undefined ? {} : { PRECIO_EMPRESA: valor }) });
    const r = await apartar();
    expect([r.status, await r.json()]).toEqual([503, { error: "apagada" }]);
    pagar();
    m.portero.modo = "corte";
    await activar();
    m.portero.modo = "ok";
    expect(m.mundo.ejecutar("cupos", "SELECT * FROM lugares_de_campana")).toEqual([]);
    expect(await (await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: m.organizadora.token } })).json()).toEqual({ campanas: [] });
    const archivo = await (await activar()).json();
    creadas(CAMPANAS_POR_DIA);
    const creada = await m.mundo.pedir("/v1/campana", { cuerpo: archivo });
    expect([creada.status, await creada.json()]).toEqual([429, { error: "cupo-campanas" }]);
    // Con el cierre pasado terminó, también en las doce horas en que con esto prendido todavía se seguiría.
    for (const paso of [3 * 3_600_000, DIA]) {
      vi.setSystemTime(HORA_DE_LA_PRUEBA + paso);
      expect((await lista()).map((c) => c.estado)).toEqual(["terminada"]);
    }
  });
});
