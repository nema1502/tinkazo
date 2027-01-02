import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sesionDePrueba } from "./mundo-sala";
import { roundAt, roundTime } from "../protocol/quicknet";
import { DOLARES, llaveDe, montarPremios } from "./mundo-premios";
import { paseDelPremio } from "../../workers/patrocinio/src/llave/pase-del-premio";
import { sujetoDeGoogle } from "../../workers/patrocinio/src/llave/sujeto";
import { comprobanteDePrueba } from "./comprobante-de-prueba";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** Lo que el Worker lee del contrato, y lo que la red dice de un pago: los cambia cada prueba. */
const red = vi.hoisted(() => ({ valor: null as unknown, pago: "no-se-sabe", ajeno: false, preguntas: [] as unknown[] }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => red.valor }));
vi.mock("../../workers/sala/src/pago-en-la-red", () => ({
  mirarElPago: async (pago: { premio?: unknown }) => {
    red.preguntas.push(pago);
    // Uno `ajeno` entró, pero no es el pago de ese premio: solo se nota si se le pregunta por el premio.
    const dijo = red.ajeno && pago.premio !== undefined ? "no-se-sabe" : red.pago;
    return { dijo, nodos: [dijo] };
  },
}));
/** El token de Google de mentira dice de quién es en su `sub`. Cómo se verifica uno de verdad está en `campana-persona-despues.test.ts`. */
vi.mock("../../workers/sala/src/identidad-google", () => ({
  verificarIdentidadDeGoogle: async (token: string) => {
    const usuario = (JSON.parse(Buffer.from(token.split(".")[1] as string, "base64url").toString()) as { sub: string }).sub;
    if (usuario.startsWith("falso")) return { ok: false, motivo: "firma" };
    return { ok: true, usuario: `google:${usuario}`, correo: correoDe(usuario), nombre: "", foto: "", azp: "igual" };
  },
}));

/**
 * El premio es de la persona, y la espera 7 días (issue 848), con la sala de verdad en memoria. Cada persona es `usuarioN`, con su correo en
 * su perfil. La vida de la sala en estas pruebas es de 10 minutos: los 7 días son 70.
 */
const AHORA = Date.UTC(2026, 11, 24, 15, 0, 0);
const VIDA = 600_000;
const PRENDIDA = { CUENTA_DEL_PREMIO: "1", CODIGO_ABRE: "1", PERFILES: "1", PREMIO_DE_LA_PERSONA: "1" };
const correoDe = (usuario: string): string => `${usuario}@example.org`;
const cuentaNueva = (): string => Keypair.random().publicKey();
const TX = "a1".repeat(32);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  red.pago = "no-se-sabe";
  red.ajeno = false;
  red.preguntas = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function montar(variables: Record<string, string> = PRENDIDA, cambios: Record<string, unknown> = DOLARES) {
  const m = await montarPremios(AHORA, red, cambios, variables, { codigo: true });
  const perfil = (usuario: string, correo = correoDe(usuario), cuando = AHORA + 1): void =>
    void m.mundo.ejecutar(
      "cupos",
      "INSERT INTO perfiles (id, correo, nombre, foto, primera_ms, ultima_ms, veces) VALUES (?, ?, '', '', ?, ?, 1)",
      `google:${usuario}`,
      correo,
      cuando,
      cuando,
    );
  for (let n = 1; n <= 3; n++) perfil(`usuario${n}`);
  /** El usuario de esa línea: `usuario1`, `usuario2` o `usuario3`. */
  const usuarioDe = (linea: string): string => `usuario${m.lineas.indexOf(linea) + 1}`;
  /** Una sesión del proveedor de cuentas de quien tiene ese correo. */
  const sesion = (nombre: string, correo = correoDe(nombre), extra: Record<string, unknown> = {}): string => {
    const token = sesionDePrueba(nombre);
    m.mundo.proveedor.sesiones.set(token, { usuario: `del-proveedor-${nombre}`, contenido: extra });
    m.mundo.proveedor.usuarios.set(`del-proveedor-${nombre}`, [{ id: `del-proveedor-${nombre}`, email: correo, providers: ["google"], wallets: [] }]);
    return token;
  };
  const pedir = async (ruta: string, cuerpo: unknown): Promise<{ estado: number; cuerpo: Record<string, unknown> }> => {
    const r = await m.mundo.pedir(ruta, { cuerpo });
    return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
  };
  /** Como lo pide el sitio de ahora. `deAntes`: una página que no sabe de quién es cada premio no suma la marca. */
  const cuenta = (cuerpo: Record<string, unknown>, deAntes = false) => pedir(`/v1/sala/${m.sala.id}/campana/cuenta${deAntes ? "" : "?con=sesion"}`, cuerpo);
  const misPremios = (cuerpo: Record<string, unknown>) => pedir("/v1/mis-premios", cuerpo);
  const entrar = (usuario: string, llave: string) => pedir(`/v1/sala/${m.sala.id}/campana/alta`, { google: sesionDePrueba(usuario), d: "A".repeat(60), llave });
  const yo = async (llave: string) => (await pedir(`/v1/sala/${m.sala.id}/campana/yo?con=mira`, { llave })).cuerpo;
  const panel = async () => {
    const r = await m.pedir("/campana/premios");
    return { estado: r.status, cuerpo: (await r.json()) as { premios: Record<string, unknown>[]; desde: number; hasta?: number } };
  };
  const paso = async (cuerpo: Record<string, unknown>): Promise<number> => {
    const r = await m.pedir("/campana/premios", cuerpo);
    await m.mundo.esperarSegundoPlano();
    return r.status;
  };
  /** Abre la fila con el código del celular de esa ganadora y manda su premio. `visto`: la red ya lo muestra. */
  const mandar = async (puesto: number, llave: string, tx: string, visto: boolean): Promise<void> => {
    const destino = cuentaNueva();
    const guardada = (await panel()).cuerpo.premios[puesto]?.cuenta ?? null;
    expect(await paso({ paso: "codigo", codigo: (await yo(llave)).codigo })).toBe(200);
    expect(await paso({ paso: "apartar", puesto, tx, destino, quien: "11".repeat(16), cuenta: guardada })).toBe(204);
    red.pago = visto ? "entro" : "no-se-sabe";
    expect(await paso({ paso: "mandado", puesto, tx })).toBe(204);
  };
  const filas = (tabla: string, donde = `sala:${m.sala.id}`): number => Number(m.mundo.ejecutar(donde, `SELECT COUNT(*) AS c FROM ${tabla}`)[0]?.c);
  /** Pasa el tiempo hasta la próxima alarma de la sala y la corre, como hace el servicio. */
  const alarma = async (): Promise<void> => {
    const cuando = m.mundo.alarmaDe(m.sala.id);
    if (cuando === null) throw new Error("la sala no tiene alarma");
    vi.setSystemTime(cuando);
    await m.mundo.sala(m.sala.id).alarm();
  };
  return { ...m, perfil, usuarioDe, sesion, cuenta, misPremios, entrar, yo, panel, paso, mandar, filas, alarma };
}

describe("de quién es cada premio", () => {
  it("al guardar el resultado anota solo a quienes ganaron, con su puesto y 7 vidas de plazo", async () => {
    const m = await montar();
    expect(m.filas("premios_de_personas", "cupos")).toBe(0);
    const ganadoras = await m.sortear();
    expect(m.mundo.ejecutar("cupos", "SELECT sala, puesto, perfil, hasta_ms FROM premios_de_personas ORDER BY puesto")).toEqual(
      ganadoras.map((linea, puesto) => ({ sala: m.sala.id, puesto, perfil: `google:${m.usuarioDe(linea)}`, hasta_ms: AHORA + 7 * VIDA })),
    );
  });

  it("con la variable apagada, o con unas bases que dicen que el correo no se guarda, queda el camino de antes", async () => {
    const { PREMIO_DE_LA_PERSONA: _, ...apagada } = PRENDIDA;
    const casos: [Record<string, string>, Record<string, unknown>][] = [
      [apagada, DOLARES],
      [PRENDIDA, { ...DOLARES, bases: { es: "Tinkazo no guarda tu correo.", en: "Tinkazo does not keep your email." } }],
    ];
    for (const [variables, cambios] of casos) {
      const m = await montar(variables, cambios);
      const [primera] = await m.sortear();
      expect(m.filas("premios_de_personas", "cupos")).toBe(0);
      // La llave del celular alcanza, como siempre.
      const cuenta = cuentaNueva();
      expect((await m.cuenta({ llave: m.llaveDeLinea(primera as string), cuenta })).cuerpo).toMatchObject({ cuenta });
      expect((await m.entrar(m.usuarioDe(primera as string), "otro".padEnd(22, "y"))).cuerpo).toEqual({ error: "cerrada" });
      expect((await m.panel()).cuerpo).not.toHaveProperty("hasta");
      await m.alarma();
      expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
    }
  });

  it("apagar la variable después de crear la sala también vuelve al camino de antes", async () => {
    const m = await montar();
    const [primera] = await m.sortear();
    m.mundo.env.PREMIO_DE_LA_PERSONA = "0";
    // Esa sala volvió al camino de antes: no dice que haya nada esperando.
    expect(await m.misPremios({ google: sesionDePrueba(m.usuarioDe(primera as string)) })).toMatchObject({ estado: 200, cuerpo: { premios: [] } });
    const cuenta = cuentaNueva();
    expect((await m.cuenta({ llave: m.llaveDeLinea(primera as string), cuenta })).cuerpo).toMatchObject({ cuenta });
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
    expect(m.filas("premios_de_personas", "cupos")).toBe(0);
  });
});

describe("mis premios", () => {
  it("entrar con el Google de quien ganó dice qué premio la espera, y a quien no ganó no le dice nada", async () => {
    const m = await montar();
    const ganadoras = await m.sortear();
    const suyo = { sala: m.sala.id, empresa: expect.any(String), hasta: AHORA + 7 * VIDA };
    for (const linea of ganadoras) {
      expect(await m.misPremios({ google: sesionDePrueba(m.usuarioDe(linea)) })).toEqual({ estado: 200, cuerpo: { premios: [suyo], pase: expect.any(String) } });
      expect((await m.misPremios({ sesion: m.sesion(m.usuarioDe(linea), correoDe(m.usuarioDe(linea)).toUpperCase()) })).cuerpo).toEqual({ premios: [suyo] });
    }
    const otra = m.lineas.find((l) => !ganadoras.includes(l)) as string;
    expect((await m.misPremios({ google: sesionDePrueba(m.usuarioDe(otra)) })).cuerpo).toMatchObject({ premios: [] });
    expect((await m.misPremios({ sesion: m.sesion(m.usuarioDe(otra)) })).cuerpo).toEqual({ premios: [] });
  });

  it("un correo escrito, un token falso o una sesión que no prueba el correo no averiguan nada", async () => {
    const m = await montar();
    const [primera] = await m.sortear();
    const suyo = m.usuarioDe(primera as string);
    expect((await m.misPremios({ correo: correoDe(suyo) })).estado).toBe(400);
    expect((await m.misPremios({ google: sesionDePrueba(suyo), correo: correoDe(suyo), sesion: "x" })).estado).toBe(400);
    expect(await m.misPremios({ google: sesionDePrueba("falso1") })).toEqual({ estado: 401, cuerpo: { error: "sesion" } });
    expect((await m.misPremios({ sesion: sesionDePrueba("nadie") })).estado).toBe(401);
    const billetera = m.sesion("con-billetera", correoDe(suyo), { authProvider: "wallet" });
    expect(await m.misPremios({ sesion: billetera })).toEqual({ estado: 409, cuerpo: { error: "sin-correo" } });
  });

  it("sin ningún premio esperando no le pregunta nada al proveedor", async () => {
    const m = await montar();
    expect((await m.misPremios({ sesion: m.sesion("usuario1") })).cuerpo).toEqual({ premios: [] });
    expect(m.mundo.proveedor.llamadas).toEqual({});
  });

  it("con la cuenta guardada y sin mostrar el código dice que falta eso, y con el código visto o el premio mandado no queda nada esperando", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera)), cuenta: cuentaNueva() });
    const suyos = async () => (await m.misPremios({ google: sesionDePrueba(m.usuarioDe(primera)) })).cuerpo.premios;
    expect(await suyos()).toEqual([{ sala: m.sala.id, empresa: expect.any(String), hasta: AHORA + 7 * VIDA, falta: "codigo" }]);
    expect(await m.paso({ paso: "codigo", codigo: (await m.yo(m.llaveDeLinea(primera))).codigo })).toBe(200);
    expect(await suyos()).toEqual([]);
    await m.mandar(1, m.llaveDeLinea(segunda), TX, true);
    expect((await m.misPremios({ google: sesionDePrueba(m.usuarioDe(segunda)) })).cuerpo.premios).toEqual([]);
  });

  it("quien entró antes del sorteo y dejó su sesión abierta lo sabe después con el pase de ese día, y con el de otra persona no", async () => {
    const m = await montar();
    const pases = new Map<string, string>();
    for (const linea of m.lineas) {
      const { cuerpo } = await m.misPremios({ google: sesionDePrueba(m.usuarioDe(linea)) });
      expect(cuerpo.premios).toEqual([]);
      pases.set(linea, cuerpo.pase as string);
      expect(cuerpo.pase).not.toContain("usuario");
    }
    expect(new Set(pases.values()).size).toBe(3);
    const ganadoras = await m.sortear();
    for (const linea of m.lineas) {
      const r = await m.misPremios({ pase: pases.get(linea) });
      expect(r.estado).toBe(200);
      // Lo mismo que con el token, y ningún pase nuevo: el de una sesión vieja no se estira solo.
      expect(r.cuerpo).toEqual({ premios: ganadoras.includes(linea) ? [{ sala: m.sala.id, empresa: expect.any(String), hasta: AHORA + 7 * VIDA }] : [] });
    }
    expect(m.mundo.proveedor.llamadas).toEqual({});
  });

  it("quien entró con la huella pregunta con el pase que le firmó el portero, también si entró antes del sorteo", async () => {
    const SECRETO = "z".repeat(32);
    const m = await montar();
    m.mundo.env.SALA_SECRETO = SECRETO;
    const paseDe = async (linea: string, vence = AHORA + 30 * 86_400_000): Promise<string> => (await paseDelPremio(await sujetoDeGoogle(`google:${m.usuarioDe(linea)}`), vence, SECRETO)) as string;
    const pases = new Map(await Promise.all(m.lineas.map(async (l) => [l, await paseDe(l)] as const)));
    for (const pase of pases.values()) expect(await m.misPremios({ pase })).toEqual({ estado: 200, cuerpo: { premios: [] } });
    const ganadoras = await m.sortear();
    for (const linea of m.lineas)
      expect(await m.misPremios({ pase: pases.get(linea) })).toEqual({ estado: 200, cuerpo: { premios: ganadoras.includes(linea) ? [{ sala: m.sala.id, empresa: expect.any(String), hasta: AHORA + 7 * VIDA }] : [] } });
    expect(m.mundo.proveedor.llamadas).toEqual({});
    const suyo = pases.get(ganadoras[0] as string) as string;
    // Cambiado, vencido o firmado con otro secreto: el navegador lo olvida. Y no sirve para dejar una cuenta.
    const otra = m.lineas.find((l) => l !== ganadoras[0]) as string;
    const malos = [suyo.replace(/.$/, (c) => (c === "A" ? "E" : "A")), suyo.replace(await sujetoDeGoogle(`google:${m.usuarioDe(ganadoras[0] as string)}`), await sujetoDeGoogle(`google:${m.usuarioDe(otra)}`)), await paseDe(ganadoras[0] as string, AHORA)];
    for (const pase of malos) expect(await m.misPremios({ pase })).toEqual({ estado: 401, cuerpo: { error: "sesion" } });
    expect((await m.cuenta({ sesion: suyo, cuenta: cuentaNueva() })).estado).toBe(401);
    for (const s of ["y".repeat(32), undefined]) {
      m.mundo.env.SALA_SECRETO = s as string;
      expect((await m.misPremios({ pase: suyo })).estado).toBe(401);
    }
  });

  it("un pase vencido, cambiado o inventado no averigua nada, y no sirve para dejar una cuenta", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string, string];
    const pase = (await m.misPremios({ google: sesionDePrueba(m.usuarioDe(primera)) })).cuerpo.pase as string;
    const [vence, marca] = pase.split(".") as [string, string];
    expect(Number(vence)).toBe(AHORA + 30 * 86_400_000);
    // Con otra hora la marca ya no es la suya.
    expect((await m.misPremios({ pase: `${Number(vence) - 1}.${marca}` })).cuerpo).toEqual({ premios: [] });
    expect((await m.misPremios({ pase: `${vence}.${"a".repeat(26)}` })).cuerpo).toEqual({ premios: [] });
    for (const malo of [`${Number(vence) + 1}.${marca}`, `${AHORA}.${marca}`, "x", ""]) expect(await m.misPremios({ pase: malo }), malo).toEqual({ estado: 401, cuerpo: { error: "sesion" } });
    expect((await m.misPremios({ pase, sesion: "x" })).estado).toBe(400);
    expect((await m.misPremios({ pase: 5 })).estado).toBe(400);
    expect((await m.cuenta({ sesion: pase, cuenta: cuentaNueva() })).estado).toBe(401);
    vi.setSystemTime(Number(vence));
    expect((await m.misPremios({ pase })).estado).toBe(401);
  });
});

describe("la cuenta donde se recibe", () => {
  it("se guarda sin la llave del celular ni la clave del evento si el correo es el de quien se anotó", async () => {
    const m = await montar();
    const [primera] = await m.sortear();
    const cuenta = cuentaNueva();
    const sesion = m.sesion(m.usuarioDe(primera as string));
    const r = await m.cuenta({ sesion, cuenta });
    expect(r).toMatchObject({ estado: 200, cuerpo: { cuenta, d: "x" } });
    expect((await m.panel()).cuerpo.premios.map((p) => p.cuenta)).toEqual([cuenta, undefined]);
    // Cambiarla, también sin preguntar de quién es.
    const otra = cuentaNueva();
    expect((await m.cuenta({ sesion, cuenta: otra })).cuerpo).toMatchObject({ cuenta: otra });
  });

  it("con otro correo no guarda nada, y dice con cuál entrar solo a quien tiene el celular que ganó", async () => {
    const m = await montar();
    const [primera] = await m.sortear();
    const ajena = m.sesion("otra-persona");
    const cuenta = cuentaNueva();
    const llave = m.llaveDeLinea(primera as string);
    expect(await m.cuenta({ sesion: ajena, cuenta, celular: llave })).toEqual({ estado: 409, cuerpo: { error: "otro-correo", con: "u...@example.org" } });
    // Sin esa llave, o con una que no es de quien ganó, no se dice nada de nadie.
    expect(await m.cuenta({ sesion: ajena, cuenta })).toEqual({ estado: 409, cuerpo: { error: "otro-correo" } });
    expect(await m.cuenta({ sesion: ajena, cuenta, celular: "nadie".padEnd(22, "z") })).toEqual({ estado: 409, cuerpo: { error: "otro-correo" } });
    expect((await m.panel()).cuerpo.premios.every((p) => p.cuenta === undefined)).toBe(true);
  });

  it("la llave del celular sola ya no guarda una cuenta, y sigue sirviendo para mirar", async () => {
    const m = await montar();
    const [primera] = await m.sortear();
    const llave = m.llaveDeLinea(primera as string);
    expect(await m.cuenta({ llave, cuenta: cuentaNueva() })).toEqual({ estado: 409, cuerpo: { error: "otro-correo", con: "u...@example.org" } });
    expect((await m.cuenta({ llave })).estado).toBe(200);
  });

  it("de quien no se guardó su perfil no se sabe de quién es el premio, y queda el camino de la llave", async () => {
    const m = await montar();
    m.mundo.ejecutar("cupos", "DELETE FROM perfiles");
    const [primera] = await m.sortear();
    const cuenta = cuentaNueva();
    expect((await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera as string)), cuenta })).cuerpo).toEqual({ error: "sin-dueno" });
    expect((await m.cuenta({ llave: m.llaveDeLinea(primera as string), cuenta })).cuerpo).toMatchObject({ cuenta });
  });

  it("quien pidió borrar su perfil con el premio esperando todavía puede dejar su cuenta con la llave de su celular", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    const llave = m.llaveDeLinea(primera);
    // Lo que se borra a mano a pedido de la persona: docs/operacion.md.
    const suyo = `google:${m.usuarioDe(primera)}`;
    m.mundo.ejecutar("cupos", "DELETE FROM premios_de_personas WHERE perfil = ?", suyo);
    m.mundo.ejecutar("cupos", "DELETE FROM perfiles WHERE id = ?", suyo);
    const cuenta = cuentaNueva();
    // Con su sesión no hay correo con qué compararla: el sitio sigue por el celular, con su pregunta de siempre.
    expect((await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera)), cuenta, celular: llave })).cuerpo).toEqual({ error: "sin-dueno" });
    expect((await m.cuenta({ llave, cuenta })).cuerpo).toMatchObject({ cuenta });
    // Quien sí tiene su perfil sigue necesitando su correo.
    expect((await m.cuenta({ llave: m.llaveDeLinea(segunda), cuenta: cuentaNueva() })).cuerpo).toEqual({ error: "otro-correo", con: "u...@example.org" });
  });

  it("donde no se sabe de quién es el premio lo dice antes de mirar la sesión, también con una que ya no sirve", async () => {
    const m = await montar();
    m.mundo.ejecutar("cupos", "DELETE FROM perfiles");
    await m.sortear();
    expect((await m.cuenta({ sesion: "no-es-una-sesion" })).cuerpo).toEqual({ error: "sin-dueno" });
  });

  it("mientras nadie escribió su código, la respuesta lo trae con quién lo da, y después ya no", async () => {
    const m = await montar(PRENDIDA, { ...DOLARES, empresa: { nombre: "Alcancía Andina" } });
    const [primera] = (await m.sortear()) as [string];
    const llave = m.llaveDeLinea(primera);
    const { codigo } = await m.yo(llave);
    const sesion = m.sesion(m.usuarioDe(primera));
    const cuenta = cuentaNueva();
    expect((await m.cuenta({ sesion, cuenta })).cuerpo).toMatchObject({ cuenta, codigo, empresa: "Alcancía Andina" });
    // Volver a mirar también lo dice: así se encuentra el código sin el celular donde se anotó.
    expect((await m.cuenta({ sesion })).cuerpo).toMatchObject({ codigo });
    expect((await m.cuenta({ llave })).cuerpo).toMatchObject({ codigo });
    expect(await m.paso({ paso: "codigo", codigo })).toBe(200);
    expect((await m.cuenta({ sesion })).cuerpo).not.toHaveProperty("codigo");
    expect((await m.cuenta({ sesion })).cuerpo).toMatchObject({ cuenta });
  });

  it("con el premio ya mandado y visto en la red dice a dónde fue, con su sesión o con su celular, y nunca que entre con otra cuenta", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string];
    const llave = m.llaveDeLinea(primera);
    const sesion = m.sesion(m.usuarioDe(primera));
    const cuenta = cuentaNueva();
    await m.cuenta({ sesion, cuenta });
    await m.mandar(0, llave, TX, true);
    const mandado = { estado: 200, cuerpo: { estado: "mandado", destino: expect.any(String) } };
    expect(await m.cuenta({ sesion })).toMatchObject(mandado);
    expect(await m.cuenta({ sesion: m.sesion("otra-persona"), celular: llave })).toMatchObject(mandado);
    // Pedir que vaya a otra cuenta no escribe nada: contesta que ya está en camino.
    expect(await m.cuenta({ sesion, cuenta: cuentaNueva() })).toEqual({ estado: 409, cuerpo: { error: "en-camino" } });
    expect(await m.cuenta({ llave, cuenta: cuentaNueva() })).toEqual({ estado: 409, cuerpo: { error: "en-camino" } });
    // Después de las 24 horas, mientras se espera a la otra persona, sigue sabiendo que es suyo.
    await m.alarma();
    expect(await m.cuenta({ sesion })).toMatchObject({ estado: 200, cuerpo: { estado: "mandado" } });
  });

  it("a una página de antes, que no entiende que falta otro correo, le contesta que por ahí no se puede", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string];
    const llave = m.llaveDeLinea(primera);
    expect(await m.cuenta({ llave, cuenta: cuentaNueva() }, true)).toEqual({ estado: 400, cuerpo: { error: "no-gano" } });
    expect((await m.panel()).cuerpo.premios.every((p) => p.cuenta === undefined)).toBe(true);
    // Mirar sigue igual.
    expect((await m.cuenta({ llave }, true)).estado).toBe(200);
  });

  it("con el proveedor caído no se guarda nada y se puede probar de nuevo", async () => {
    const m = await montar();
    const [primera] = await m.sortear();
    const sesion = m.sesion(m.usuarioDe(primera as string));
    m.mundo.proveedor.caido = true;
    expect(await m.cuenta({ sesion, cuenta: cuentaNueva() })).toEqual({ estado: 502, cuerpo: { error: "pollar" } });
  });
});

describe("en otro celular, con el mismo Google", () => {
  const NUEVO = "celular-nuevo".padEnd(22, "n");

  it("con la lista cerrada muestra el mismo resultado y el mismo código, y el primero sigue andando", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string];
    const deAntes = await m.yo(m.llaveDeLinea(primera));
    expect(await m.yo(NUEVO)).toMatchObject({ anotada: false });
    expect(await m.entrar(m.usuarioDe(primera), NUEVO)).toEqual({ estado: 200, cuerpo: { anotada: true, ya: true } });
    expect(await m.yo(NUEVO)).toEqual(deAntes);
    expect(deAntes).toMatchObject({ anotada: true, gano: true, puesto: 0, codigo: expect.stringMatching(/^\d{4}$/) });
    expect(await m.yo(m.llaveDeLinea(primera))).toEqual(deAntes);
  });

  it("entre el cierre y el sorteo también vuelve a su lugar, sin pedir el pase del evento", async () => {
    const m = await montar({ ...PRENDIDA, PASE: "1" });
    await m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/fase`, { metodo: "PUT", cuerpo: { fase: "cerrada" }, cabeceras: { Authorization: `Bearer ${m.sala.token}` } });
    expect((await m.entrar("usuario2", NUEVO)).cuerpo).toEqual({ anotada: true, ya: true });
    expect(await m.yo(NUEVO)).toMatchObject({ fase: "cerrada", anotada: true });
  });

  it("quien no se anotó no entra, y un token falso tampoco", async () => {
    const m = await montar();
    await m.sortear();
    expect(await m.entrar("usuario9", NUEVO)).toEqual({ estado: 409, cuerpo: { error: "cerrada" } });
    expect((await m.entrar("falso1", NUEVO)).estado).toBe(401);
    expect(await m.yo(NUEVO)).toMatchObject({ anotada: false });
    expect(m.filas("equipos")).toBe(3);
  });

  it("dos personas anotadas en el mismo celular ven cada una lo suyo al entrar con su Google", async () => {
    const m = await montar();
    const compartida = llaveDe(1);
    m.mundo.ejecutar(`sala:${m.sala.id}`, "UPDATE equipos SET llave = (SELECT llave FROM equipos WHERE cuenta = ?)", m.lineas[0] as string);
    const ganadoras = await m.sortear();
    const [primera, segunda] = ganadoras as [string, string];
    const otra = m.lineas.find((l) => !ganadoras.includes(l)) as string;
    // Sin que nadie entre de nuevo la sala no sabe cuál lo mira, y no lo dice.
    expect(await m.yo(compartida)).not.toHaveProperty("gano");
    await m.entrar(m.usuarioDe(primera), compartida);
    const deLaPrimera = await m.yo(compartida);
    expect(deLaPrimera).toMatchObject({ gano: true, puesto: 0 });
    await m.entrar(m.usuarioDe(segunda), compartida);
    const deLaSegunda = await m.yo(compartida);
    expect(deLaSegunda).toMatchObject({ gano: true, puesto: 1 });
    expect(deLaSegunda.codigo).not.toBe(deLaPrimera.codigo);
    await m.entrar(m.usuarioDe(otra), compartida);
    expect(await m.yo(compartida)).toMatchObject({ gano: false });
  });

  it("volver a entrar tiene su tope por hora", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string];
    let ultimo = 200;
    for (let i = 0; i < 30 && ultimo === 200; i++) ultimo = (await m.entrar(m.usuarioDe(primera), `c${i}`.padEnd(22, "q"))).estado;
    expect(ultimo).toBe(429);
  });
});

describe("a las 24 horas, y a los 7 días", () => {
  it("se borra la lista y queda lo justo del premio que falta: su código, su fila, su celular y el panel", async () => {
    const m = await montar();
    const ganadoras = (await m.sortear()) as [string, string];
    const [primera, segunda] = ganadoras;
    const otra = m.lineas.find((l) => !ganadoras.includes(l)) as string;
    await m.mandar(1, m.llaveDeLinea(segunda), TX, true);
    const antes = await m.yo(m.llaveDeLinea(primera));
    await m.alarma();

    expect(m.mundo.ejecutar(`sala:${m.sala.id}`, "SELECT cuenta FROM equipos")).toEqual([{ cuenta: primera }]);
    expect(m.mundo.ejecutar(`sala:${m.sala.id}`, "SELECT cuenta FROM personas")).toEqual([{ cuenta: primera }]);
    const datos = m.mundo.ejecutar(`sala:${m.sala.id}`, "SELECT k, v FROM sala");
    expect(datos.map((d) => d.k)).not.toContain("lista");
    // La línea de quien no ganó no queda en ningún lado de la sala.
    const tablas = m.mundo.ejecutar(`sala:${m.sala.id}`, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
    for (const { name } of tablas) expect(JSON.stringify(m.mundo.ejecutar(`sala:${m.sala.id}`, `SELECT * FROM ${name}`))).not.toContain(otra);

    // Quien ganó ve lo mismo, también desde un celular nuevo, y su código abre su fila.
    expect(await m.yo(m.llaveDeLinea(primera))).toEqual(antes);
    const nuevo = "celular-nuevo".padEnd(22, "n");
    expect((await m.entrar(m.usuarioDe(primera), nuevo)).estado).toBe(200);
    expect((await m.yo(nuevo)).codigo).toBe(antes.codigo);
    expect((await m.entrar(m.usuarioDe(otra), nuevo)).cuerpo).toEqual({ error: "cerrada" });
    expect((await m.misPremios({ google: sesionDePrueba(m.usuarioDe(primera)) })).cuerpo.premios).toHaveLength(1);
    const cuenta = cuentaNueva();
    expect((await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera)), cuenta })).cuerpo).toMatchObject({ cuenta });

    // El panel sigue: el que ya salió no se puede mandar de nuevo, y el otro sí.
    const { cuerpo } = await m.panel();
    expect(cuerpo).toMatchObject({ desde: AHORA, hasta: AHORA + 7 * VIDA });
    expect(cuerpo.premios[1]).toMatchObject({ estado: "mandado", tx: TX });
    expect(await m.paso({ paso: "apartar", puesto: 1, tx: "b2".repeat(32), destino: cuenta, quien: "11".repeat(16), cuenta: null })).toBe(409);
    await m.mandar(0, m.llaveDeLinea(primera), "c3".repeat(32), true);
    // Con el último mandado y visto en la red no queda nada, sin esperar los 7 días.
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
    expect(m.mundo.alarmaDe(m.sala.id)).toBeNull();
    expect(m.filas("premios_de_personas", "cupos")).toBe(0);
  });

  it("del que ya salió no queda ninguna cuenta: ni de dónde ni a dónde fue", async () => {
    const m = await montar();
    const [, segunda] = (await m.sortear()) as [string, string];
    const sala = `sala:${m.sala.id}`;
    await m.mandar(1, m.llaveDeLinea(segunda), TX, true);
    m.mundo.ejecutar(sala, "UPDATE campana_premios SET origen = ?, secuencia = '5', vence = 1, limite_tx = tx WHERE linea = ?", cuentaNueva(), segunda);
    await m.alarma();
    expect(m.mundo.ejecutar(sala, "SELECT cuenta, destino, origen, secuencia, vence, limite_tx, estado, tx FROM campana_premios WHERE linea = ?", segunda)).toEqual([
      { cuenta: null, destino: null, origen: null, secuencia: null, vence: null, limite_tx: null, estado: "mandado", tx: TX },
    ]);
  });

  it("un celular que usaron dos personas no pasa a ser el de quien ganó cuando se borra la otra: sigue sin decir que ganó ni el código", async () => {
    // La otra persona del celular no ganó, o quien organiza la había quitado de la lista.
    for (const quitada of [false, true]) {
      const m = await montar();
      const sala = `sala:${m.sala.id}`;
      const ganadoras = (await m.sortear()) as [string, string];
      const [primera] = ganadoras;
      const otra = m.lineas.find((l) => !ganadoras.includes(l)) as string;
      const compartida = m.llaveDeLinea(primera);
      if (quitada) m.mundo.ejecutar(sala, "INSERT INTO campana_quitadas (cuenta, persona, llave, motivo) SELECT 'q', 'q', llave, 'pidio' FROM equipos WHERE cuenta = ?", primera);
      else m.mundo.ejecutar(sala, "UPDATE equipos SET llave = (SELECT llave FROM equipos WHERE cuenta = ?) WHERE cuenta = ?", primera, otra);
      const nada = async (): Promise<void> => {
        const dice = await m.yo(compartida);
        expect(dice).not.toHaveProperty("gano");
        expect(dice).not.toHaveProperty("codigo");
        expect((await m.cuenta({ llave: compartida, cuenta: cuentaNueva() })).cuerpo).toEqual({ error: "no-gano" });
      };
      await nada();
      await m.alarma();
      await nada();
      // Otra vuelta de la alarma no cambia nada, y quien ganó vuelve a lo suyo con su Google.
      await m.alarma();
      await nada();
      const suyo = "suyo".padEnd(22, "s");
      expect((await m.entrar(m.usuarioDe(primera), suyo)).estado).toBe(200);
      expect(await m.yo(suyo)).toMatchObject({ gano: true, puesto: 0, codigo: expect.stringMatching(/^\d{4}$/) });
    }
  });

  it("el celular que quien ganó dejó por otro sigue diciendo que ganó, sin su código ni su premio, hasta que entre ahí con su Google", async () => {
    const m = await montar();
    const suyo = (linea: string): string => m.usuarioDe(linea).padEnd(22, "m");
    for (const linea of m.lineas) expect((await m.entrar(m.usuarioDe(linea), suyo(linea))).cuerpo).toEqual({ anotada: true, ya: true });
    const [primera] = (await m.sortear()) as [string];
    const dejado = m.llaveDeLinea(primera);
    const nada = async (): Promise<void> => {
      const dice = await m.yo(dejado);
      expect(dice).toMatchObject({ anotada: true, gano: true });
      for (const c of ["puesto", "codigo", "visto"]) expect(dice).not.toHaveProperty(c);
      expect((await m.cuenta({ llave: dejado, cuenta: cuentaNueva() })).cuerpo).toEqual({ error: "no-gano" });
      // Tampoco le dice con qué correo entrar.
      expect((await m.cuenta({ sesion: m.sesion("otra-persona"), celular: dejado })).cuerpo).toEqual({ error: "otro-correo" });
      expect(await m.yo(suyo(primera))).toMatchObject({ gano: true, puesto: 0, codigo: expect.stringMatching(/^\d{4}$/) });
    };
    await nada();
    await m.alarma();
    await nada();
    expect((await m.entrar(m.usuarioDe(primera), dejado)).estado).toBe(200);
    expect(await m.yo(dejado)).toMatchObject({ gano: true, puesto: 0, codigo: expect.stringMatching(/^\d{4}$/) });
  });

  it("quien ya había entrado con su Google en ese celular compartido lo conserva, y si el último en entrar fue otra persona no", async () => {
    const compartida = llaveDe(1);
    for (const ultima of ["gano", "no-gano"]) {
      const m = await montar();
      m.mundo.ejecutar(`sala:${m.sala.id}`, "UPDATE equipos SET llave = (SELECT llave FROM equipos WHERE cuenta = ?)", m.lineas[0] as string);
      const ganadoras = (await m.sortear()) as [string, string];
      const otra = m.lineas.find((l) => !ganadoras.includes(l)) as string;
      await m.entrar(m.usuarioDe(ultima === "gano" ? ganadoras[0] : otra), compartida);
      await m.alarma();
      const dice = await m.yo(compartida);
      if (ultima === "gano") expect(dice).toMatchObject({ gano: true, puesto: 0 });
      else expect(dice).not.toHaveProperty("gano");
    }
  });

  it("el celular de una sola persona, donde después entró otra que no ganó, no vuelve a decir lo de la primera", async () => {
    const m = await montar();
    const ganadoras = (await m.sortear()) as [string, string];
    const otra = m.lineas.find((l) => !ganadoras.includes(l)) as string;
    const llave = m.llaveDeLinea(ganadoras[0]);
    await m.entrar(m.usuarioDe(otra), llave);
    expect(await m.yo(llave)).toMatchObject({ gano: false });
    await m.alarma();
    expect(await m.yo(llave)).not.toHaveProperty("codigo");
  });

  it("apagar la variable con premios que ya esperan no los borra: siguen hasta su plazo, el panel los manda y al prenderla todo vuelve", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string, string];
    await m.alarma();
    m.mundo.env.PREMIO_DE_LA_PERSONA = "0";
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(true);
    expect(m.filas("premios_de_personas", "cupos")).toBe(2);
    // Quien no tiene el enlace del evento los sigue encontrando al entrar.
    for (const quien of [{ google: sesionDePrueba(m.usuarioDe(primera)) }, { sesion: m.sesion(m.usuarioDe(primera)) }]) {
      expect((await m.misPremios(quien)).cuerpo.premios).toEqual([{ sala: m.sala.id, empresa: expect.any(String), hasta: AHORA + 7 * VIDA }]);
    }
    // El código dejó de abrir: el panel los manda como siempre, y quien ganó sigue pudiendo dejar su cuenta.
    expect((await m.panel()).cuerpo.premios[0]).not.toHaveProperty("abierta");
    const cuenta = cuentaNueva();
    expect((await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera)), cuenta })).cuerpo).toMatchObject({ cuenta });
    expect(await m.paso({ paso: "apartar", puesto: 0, tx: TX, destino: cuenta, quien: "11".repeat(16), cuenta })).toBe(204);
    m.mundo.env.PREMIO_DE_LA_PERSONA = "1";
    expect((await m.panel()).cuerpo.premios[1]).toMatchObject({ abierta: false });
    m.mundo.env.PREMIO_DE_LA_PERSONA = "0";
    while (await m.mundo.sala(m.sala.id).viva()) await m.alarma();
    expect(Date.now()).toBeLessThanOrEqual(AHORA + 7 * VIDA + 420_000);
    expect(m.filas("premios_de_personas", "cupos")).toBe(0);
    // Sin ningún premio esperando a nadie, apagada es apagada.
    expect((await m.misPremios({ google: sesionDePrueba(m.usuarioDe(primera)) })).estado).toBe(503);
  });

  it("si al irse la sala no pudo borrar de quién eran sus premios, se van al vencer con el próximo que se anota, sin que nadie pregunte", async () => {
    const m = await montar();
    await m.sortear();
    m.mundo.env.PREMIO_DE_LA_PERSONA = "0";
    vi.setSystemTime(AHORA + 7 * VIDA - 1);
    const cupos = m.mundo.cupos() as unknown as { guardarPerfil: (p: Record<string, string>) => Promise<unknown> };
    const seAnota = () => cupos.guardarPerfil({ id: "google:nueva", correo: "nueva@example.org", nombre: "", foto: "" });
    await seAnota();
    expect(m.filas("premios_de_personas", "cupos")).toBe(2);
    vi.setSystemTime(AHORA + 7 * VIDA);
    await seAnota();
    expect(m.filas("premios_de_personas", "cupos")).toBe(0);
  });

  it("comprobar un premio apartado solo con su huella no alcanza para borrar lo de quien ganó: ese pago puede ser cualquier otro", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    await m.mandar(1, m.llaveDeLinea(segunda), "b2".repeat(32), true);
    expect(await m.paso({ paso: "codigo", codigo: (await m.yo(m.llaveDeLinea(primera))).codigo })).toBe(200);
    expect(await m.paso({ paso: "apartar", puesto: 0, tx: TX, destino: cuentaNueva(), quien: "11".repeat(16), cuenta: null })).toBe(204);
    // Esa huella es de un pago que entró bien, y que no es el de este premio.
    Object.assign(red, { pago: "entro", ajeno: true });
    expect(await m.paso({ paso: "comprobar", puesto: 0, tx: TX })).toBe(200);
    expect((await m.panel()).cuerpo.premios[0]).toMatchObject({ estado: "mandado" });
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(true);
    expect(await m.yo(m.llaveDeLinea(primera))).toMatchObject({ gano: true });
    // Con el pago de verdad a la vista ya no queda nada que esperar.
    red.ajeno = false;
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });

  it("de un pago que la sala no leyó antes de que saliera pregunta si es el de ese premio, y del que leyó alcanza con que haya entrado", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    const suya = cuentaNueva();
    await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera)), cuenta: suya });
    const otra = cuentaNueva();
    for (const [puesto, linea, tx] of [[0, primera, TX], [1, segunda, "b2".repeat(32)]] as const) {
      expect(await m.paso({ paso: "codigo", codigo: (await m.yo(m.llaveDeLinea(linea))).codigo })).toBe(200);
      expect(await m.paso({ paso: "anotar", puesto, tx, destino: otra })).toBe(204);
    }
    red.preguntas = [];
    await m.alarma();
    // Con la cuenta que dejó quien ganó vale esa, y sin ninguna la que dijo quien organiza.
    expect(red.preguntas).toEqual([
      { tx: TX, limite: null, premio: { red: "testnet", destino: suya, monto: "50000000" } },
      { tx: "b2".repeat(32), limite: null, premio: { red: "testnet", destino: otra, monto: "30000000" } },
    ]);
    m.mundo.ejecutar(`sala:${m.sala.id}`, "UPDATE campana_premios SET limite_tx = tx");
    red.preguntas = [];
    await m.alarma();
    expect(red.preguntas).toEqual([{ tx: TX, limite: null }, { tx: "b2".repeat(32), limite: null }]);
  });

  it("el plazo se dice solo mientras falte mandar alguno", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    expect((await m.panel()).cuerpo.hasta).toBe(AHORA + 7 * VIDA);
    await m.mandar(0, m.llaveDeLinea(primera), TX, true);
    expect((await m.panel()).cuerpo.hasta).toBe(AHORA + 7 * VIDA);
    await m.mandar(1, m.llaveDeLinea(segunda), "b2".repeat(32), true);
    expect((await m.panel()).cuerpo).not.toHaveProperty("hasta");
  });

  it("el estado público avisa que solo quedan los premios: así nadie que perdió lee que su cuenta no se anotó", async () => {
    const m = await montar();
    const vuelve = async (): Promise<unknown> => ((await (await m.pedir("/campana/estado?p=x")).json()) as { vuelve?: unknown }).vuelve;
    expect(await vuelve()).toBe(true);
    await m.sortear();
    expect(await vuelve()).toBe(true);
    await m.alarma();
    expect(await vuelve()).toBe("premio");
  });

  it("a quien ya cobró le dice que su premio salió, sin ofrecerle una cuenta que ya no se guarda", async () => {
    const m = await montar();
    const [, segunda] = (await m.sortear()) as [string, string];
    const sesion = m.sesion(m.usuarioDe(segunda));
    const cuenta = cuentaNueva();
    await m.cuenta({ sesion, cuenta });
    await m.mandar(1, m.llaveDeLinea(segunda), TX, true);
    // Con todo guardado se sabe a dónde fue: no hace falta decir más.
    expect((await m.cuenta({ sesion })).cuerpo).not.toHaveProperty("salio");
    await m.alarma();
    expect(await m.cuenta({ sesion })).toEqual({ estado: 200, cuerpo: { estado: "mandado", salio: true } });
  });

  it("uno que quien organiza dijo haber pagado, y la red no muestra, no se da por salido", async () => {
    const m = await montar();
    const [primera] = (await m.sortear()) as [string, string];
    expect(await m.paso({ paso: "codigo", codigo: (await m.yo(m.llaveDeLinea(primera))).codigo })).toBe(200);
    expect(await m.paso({ paso: "anotar", puesto: 0, tx: null, destino: null })).toBe(204);
    await m.alarma();
    expect((await m.cuenta({ sesion: m.sesion(m.usuarioDe(primera)) })).cuerpo).not.toHaveProperty("salio");
  });

  it("repetir el resultado cuando ya quedó solo lo de los premios contesta que está, y no escribe nada", async () => {
    const m = await montar();
    await m.sortear();
    await m.alarma();
    const sala = `sala:${m.sala.id}`;
    const antes = JSON.stringify(m.mundo.ejecutar(sala, "SELECT k, v FROM sala ORDER BY k"));
    const repetir = (sorteo: string): Promise<Response> =>
      m.mundo.pedir(`/v1/sala/${m.sala.id}/campana/resultado`, { metodo: "PUT", cuerpo: { sorteo, comprobante: comprobanteDePrueba(sorteo) }, cabeceras: { Authorization: `Bearer ${m.sala.token}` } });
    expect((await repetir("123456789")).status).toBe(204);
    expect(JSON.stringify(m.mundo.ejecutar(sala, "SELECT k, v FROM sala ORDER BY k"))).toBe(antes);
    expect((await repetir("987654321")).status).toBe(409);
  });

  it("un pago apartado sobre la hora no se pierde: la sala espera a que ya no pueda entrar, y no deja apartar otro", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    for (const linea of [primera, segunda]) expect(await m.paso({ paso: "codigo", codigo: (await m.yo(m.llaveDeLinea(linea))).codigo })).toBe(200);
    while ((m.mundo.alarmaDe(m.sala.id) as number) < AHORA + 7 * VIDA) await m.alarma();
    const apartado = AHORA + 7 * VIDA - 1_000;
    vi.setSystemTime(apartado);
    expect(await m.paso({ paso: "apartar", puesto: 0, tx: TX, destino: cuentaNueva(), quien: "11".repeat(16), cuenta: null })).toBe(204);
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(true);
    const cuando = m.mundo.alarmaDe(m.sala.id) as number;
    expect(cuando).toBe(apartado + 420_000);
    // Con el plazo cumplido no sale ninguno más.
    vi.setSystemTime(cuando - 1);
    expect(await m.paso({ paso: "apartar", puesto: 1, tx: "b2".repeat(32), destino: cuentaNueva(), quien: "11".repeat(16), cuenta: null })).toBe(404);
    // Lo que falta saber del que estaba en el aire todavía se puede anotar.
    expect(await m.paso({ paso: "mandado", puesto: 0, tx: TX })).toBe(204);
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });

  it("uno anotado como pagado por fuera se guarda hasta que la red lo muestre", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    await m.mandar(1, m.llaveDeLinea(segunda), "b2".repeat(32), true);
    red.pago = "no-se-sabe";
    expect(await m.paso({ paso: "codigo", codigo: (await m.yo(m.llaveDeLinea(primera))).codigo })).toBe(200);
    expect(await m.paso({ paso: "anotar", puesto: 0, tx: TX, destino: cuentaNueva() })).toBe(204);
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(true);
    red.pago = "entro";
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });

  it("si nadie lo reclama, a los 7 días del sorteo se borra todo", async () => {
    const m = await montar();
    await m.sortear();
    let vueltas = 0;
    while (await m.mundo.sala(m.sala.id).viva()) {
      expect(++vueltas).toBeLessThan(60);
      await m.alarma();
    }
    expect(Date.now()).toBe(AHORA + 7 * VIDA);
    expect(m.filas("premios_de_personas", "cupos")).toBe(0);
  });

  it("los 7 días se cuentan desde la hora del sorteo, aunque el resultado llegue más tarde", async () => {
    const m = await montar();
    const ronda = roundAt(AHORA / 1000 + 120);
    const sorteo = roundTime(ronda) * 1000;
    await m.sortear(ronda, () => vi.setSystemTime(sorteo + VIDA / 2));
    expect((await m.panel()).cuerpo.hasta).toBe(sorteo + 7 * VIDA);
    expect(m.mundo.ejecutar("cupos", "SELECT DISTINCT hasta_ms FROM premios_de_personas")).toEqual([{ hasta_ms: sorteo + 7 * VIDA }]);
  });

  it("con todos los premios mandados y vistos en la red se borra todo a las 24 horas, como siempre", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    await m.mandar(0, m.llaveDeLinea(primera), TX, true);
    await m.mandar(1, m.llaveDeLinea(segunda), "b2".repeat(32), true);
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(true);
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });

  it("un premio mandado que la red todavía no muestra sigue guardado hasta que se vea", async () => {
    const m = await montar();
    const [primera, segunda] = (await m.sortear()) as [string, string];
    await m.mandar(0, m.llaveDeLinea(primera), TX, true);
    await m.mandar(1, m.llaveDeLinea(segunda), "b2".repeat(32), false);
    await m.alarma();
    expect(m.mundo.ejecutar(`sala:${m.sala.id}`, "SELECT cuenta FROM equipos")).toEqual([{ cuenta: segunda }]);
    red.pago = "entro";
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });

  it("sin sorteo, la sala se borra entera a las 24 horas", async () => {
    const m = await montar();
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });

  it("nada de esto deja un correo, un usuario ni una línea en el registro", async () => {
    const dicho: string[] = [];
    vi.spyOn(console, "log").mockImplementation((x: unknown) => void dicho.push(String(x)));
    const m = await montar();
    const [primera] = (await m.sortear()) as [string];
    await m.misPremios({ sesion: m.sesion(m.usuarioDe(primera)) });
    await m.cuenta({ sesion: m.sesion("otra-persona"), cuenta: cuentaNueva(), celular: m.llaveDeLinea(primera) });
    await m.alarma();
    expect(dicho.join("\n")).toContain("premios-con-duena");
    expect(dicho.join("\n")).not.toMatch(/@|usuario|p1:|otra-persona/);
  });
});

describe("lo que ya existía", () => {
  it("una sala creada por el código de antes termina a las 24 horas, y sus tablas de premios se ponen al día solas", async () => {
    const { PREMIO_DE_LA_PERSONA: _, ...deAntes } = PRENDIDA;
    const m = await montar(deAntes);
    // La tabla como la dejaba el código anterior, con un premio adentro.
    const [primera] = (await m.sortear()) as [string];
    const sala = `sala:${m.sala.id}`;
    m.mundo.ejecutar(sala, "DROP TABLE IF EXISTS campana_premios");
    m.mundo.ejecutar(
      sala,
      "CREATE TABLE campana_premios (linea TEXT PRIMARY KEY, cuenta TEXT, dejada INTEGER, letras TEXT, estado TEXT, destino TEXT, tx TEXT UNIQUE, quien TEXT, " +
        "apartado INTEGER, origen TEXT, secuencia TEXT, vence INTEGER, limite_tx TEXT, abierta INTEGER)",
    );
    const cuenta = cuentaNueva();
    m.mundo.ejecutar(sala, "INSERT INTO campana_premios (linea, cuenta, dejada, letras) VALUES (?, ?, ?, '')", primera, cuenta, AHORA);
    m.mundo.env.PREMIO_DE_LA_PERSONA = "1";
    expect((await m.panel()).cuerpo.premios[0]).toMatchObject({ cuenta });
    const otra = cuentaNueva();
    expect((await m.cuenta({ llave: m.llaveDeLinea(primera), cuenta: otra })).cuerpo).toMatchObject({ cuenta: otra });
    expect((await m.entrar(m.usuarioDe(primera), "nuevo".padEnd(22, "n"))).cuerpo).toEqual({ error: "cerrada" });
    // Nació sin que el código abra nada: se manda sin él, como siempre.
    expect(await m.paso({ paso: "apartar", puesto: 0, tx: TX, destino: cuentaNueva(), quien: "11".repeat(16), cuenta: otra })).toBe(204);
    red.pago = "entro";
    expect(await m.paso({ paso: "mandado", puesto: 0, tx: TX })).toBe(204);
    await m.alarma();
    expect(await m.mundo.sala(m.sala.id).viva()).toBe(false);
  });
});
