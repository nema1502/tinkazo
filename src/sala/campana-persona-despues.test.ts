import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { listaDeLaCampana } from "../../workers/sala/src/campana";
import { URL_DE_LLAVES_DE_GOOGLE } from "../../workers/sala/src/identidad-google";
import { lineaDePersona } from "../../workers/sala/src/linea-persona";
import { miEstadoDePersona } from "./celular-persona";
import { BASE_LOCAL, campanaAbierta, montarMundo, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";
import { comprobanteDePrueba } from "./comprobante-de-prueba";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** Lo que el Worker lee del contrato: lo cambia cada prueba. */
const lectura = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => lectura.valor }));

/**
 * Dos cosas del celular de una campaña de personas que se prueban con la sala de verdad en memoria y el cliente de verdad del
 * celular, sin una consulta inventada. El día después: cuando la sala ya se borró, la consulta propia del celular termina en
 * que la campaña terminó, y no en una falla que se repite sin fin. Y el celular compartido: con dos personas anotadas con la
 * misma llave, la sala no le dice a ese celular que no ganó, ni que ganó, porque no sabe cuál de las dos lo mira. El token de
 * identidad se firma acá con una llave RSA de prueba: nada llama a Google ni al proveedor de cuentas de verdad.
 */
const AHORA = Date.UTC(2026, 10, 28, 15, 0, 0);
const CLIENTE = "cliente-de-prueba.apps.example.org";
const RONDA = 40_000_000;
const SORTEO = "123456789";
const sub = (n: number): string => `20000000000000000000${n}`;
const llaveDe = (n: number): string => `celular${n}`.padEnd(22, "x");

let privada: CryptoKey;
let publica: JsonWebKey;

beforeAll(async () => {
  const par = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  privada = par.privateKey;
  publica = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1", alg: "RS256", use: "sig" } as JsonWebKey;
});

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
const aTexto = (o: unknown): string => b64(new TextEncoder().encode(JSON.stringify(o)));

/** El token de identidad de Google de la persona `n`, firmado con la llave de prueba. */
async function tokenDeGoogle(n: number): Promise<string> {
  const cuerpo = {
    iss: "https://accounts.google.com",
    aud: CLIENTE,
    sub: sub(n),
    email: `vecina${n}@example.org`,
    email_verified: true,
    iat: AHORA / 1000 - 10,
    exp: AHORA / 1000 + 3000,
  };
  const entrada = `${aTexto({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${aTexto(cuerpo)}`;
  const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privada, new TextEncoder().encode(entrada)));
  return `${entrada}.${b64(firma)}`;
}

/** La sala con las campañas de personas prendidas, un Google de mentira y el `fetch` del navegador llevado a la sala. */
async function montar(): Promise<{ mundo: MundoDeSala; sala: SalaDeCampana; dep: { fetch: typeof fetch } }> {
  const mundo = await montarMundo({ DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE });
  const delResto = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit): Promise<Response> => {
    if (String(url) === URL_DE_LLAVES_DE_GOOGLE) {
      return new Response(JSON.stringify({ keys: [publica] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
    }
    return delResto(url, init);
  });
  const sala = await campanaAbierta(mundo, AHORA, { identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0"] });
  const fetchDeLaSala: typeof fetch = async (url, init) => {
    const u = new URL(String(url));
    const cuerpo = typeof init?.body === "string" ? init.body : undefined;
    return mundo.pedir(`${u.pathname}${u.search}`, {
      metodo: init?.method ?? "GET",
      ...(cuerpo === undefined ? {} : { cuerpo: JSON.parse(cuerpo) as unknown }),
      base: u.origin,
    });
  };
  return { mundo, sala, dep: { fetch: fetchDeLaSala } };
}

const ruta = (sala: SalaDeCampana, resto: string): string => `/v1/sala/${sala.id}${resto}`;
const auth = (sala: SalaDeCampana): Record<string, string> => ({ Authorization: `Bearer ${sala.token}` });

function altaGoogle(mundo: MundoDeSala, sala: SalaDeCampana, token: string, llave: string): Promise<Response> {
  return mundo.pedir(ruta(sala, "/campana/alta"), {
    cuerpo: { google: token, d: "A".repeat(60), llave },
    cabeceras: { "CF-Connecting-IP": "190.129.10.20" },
  });
}

/** La línea de la persona `n` en esta sala. */
async function lineaDe(mundo: MundoDeSala, sala: SalaDeCampana, n: number): Promise<string> {
  const sal = String(mundo.ejecutar(`sala:${sala.id}`, "SELECT v FROM sala WHERE k = 'sal-campana'")[0]?.v);
  return lineaDePersona(sal, `google:${sub(n)}`);
}

/** Cierra, sella con las líneas anotadas y guarda el resultado: gana la línea `ganadora`. */
async function sortear(mundo: MundoDeSala, sala: SalaDeCampana, lineas: string[], ganadora: string): Promise<void> {
  const poner = (fase: string, extra: Record<string, unknown> = {}): Promise<Response> =>
    mundo.pedir(ruta(sala, "/campana/fase"), { metodo: "PUT", cuerpo: { fase, ...extra }, cabeceras: auth(sala) });
  expect((await poner("cerrada")).status).toBe(204);
  const orden = listaDeLaCampana(lineas);
  const sello = { listHash: Buffer.from(listHash(orden)).toString("hex"), count: orden.length, numWinners: 1, sorteado: false, organizador: null, ronda: RONDA };
  lectura.valor = { sello, ganadores: null };
  expect((await poner("sellada", { sorteo: SORTEO })).status).toBe(204);
  lectura.valor = { sello: { ...sello, sorteado: true }, ganadores: [orden.indexOf(ganadora)] };
  const guardo = await mundo.pedir(ruta(sala, "/campana/resultado"), {
    metodo: "PUT",
    cuerpo: { sorteo: SORTEO, comprobante: comprobanteDePrueba(SORTEO) },
    cabeceras: auth(sala),
  });
  expect(guardo.status).toBe(204);
  await mundo.esperarSegundoPlano();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("el día después: la sala ya se borró", () => {
  it("la consulta propia del celular termina en que la campaña terminó, con la respuesta de la sala de verdad", async () => {
    const { mundo, sala, dep } = await montar();
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(1), llaveDe(1))).status).toBe(201);
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep)).toMatchObject({ fase: "abierta", anotada: true });
    // A las 24 horas la alarma borra la sala.
    await mundo.sala(sala.id).alarm();
    // La sala contesta la consulta propia como contestaba antes de las campañas de personas: un pedido sin forma.
    const r = await mundo.pedir(ruta(sala, "/campana/yo"), { cuerpo: { llave: llaveDe(1) } });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "forma" });
    // El celular mira lo público, que dice que la sala ya no existe, y lo lee como que terminó.
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep)).toBe("terminada");
  });

  it("también con la sala sorteada y cerrada por quien organiza, y para quien nunca se anotó", async () => {
    const { mundo, sala, dep } = await montar();
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(1), llaveDe(1))).status).toBe(201);
    const linea = await lineaDe(mundo, sala, 1);
    await sortear(mundo, sala, [linea], linea);
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep)).toMatchObject({ fase: "sorteada", gano: true });
    expect((await mundo.pedir(`/v1/sala/${sala.id}`, { metodo: "DELETE", cabeceras: auth(sala) })).status).toBe(204);
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep)).toBe("terminada");
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(9), dep)).toBe("terminada");
  });

  it("con la sala viva, una consulta sin forma sigue siendo una falla: lo público dice que la sala existe", async () => {
    const { mundo, dep } = await montar();
    const cuentas = await campanaAbierta(mundo, AHORA, { evento: "feria-de-cuentas" });
    expect((await mundo.pedir(ruta(cuentas, "/campana/yo"), { cuerpo: { llave: llaveDe(1) } })).status).toBe(400);
    expect(await miEstadoDePersona(BASE_LOCAL, cuentas.id, llaveDe(1), dep)).toBe("red");
  });
});

describe("dos personas anotadas desde el mismo celular", () => {
  it("a la primera, que ganó, el celular no le dice que no ganó: la sala no da el resultado a esa llave", async () => {
    const { mundo, sala, dep } = await montar();
    // Ana se anota, y después Beto en el mismo celular, sin tocar No soy yo: la llave es la misma. Carla, en el suyo.
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(1), llaveDe(1))).status).toBe(201);
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(2), llaveDe(1))).status).toBe(201);
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(3), llaveDe(3))).status).toBe(201);
    const [ana, beto, carla] = await Promise.all([1, 2, 3].map((n) => lineaDe(mundo, sala, n)));
    await sortear(mundo, sala, [ana as string, beto as string, carla as string], ana as string);
    const compartido = await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep);
    expect(compartido).toMatchObject({ fase: "sorteada", anotada: true });
    // Ni que no ganó (la fila más nueva es la de Beto, que no ganó), ni que ganó, ni el código, ni el aviso del stand.
    for (const campo of ["gano", "puesto", "codigo", "avisado"]) expect(compartido, campo).not.toHaveProperty(campo);
    // Quien se anotó en su propio celular sigue sabiendo cómo le fue.
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(3), dep)).toMatchObject({ anotada: true, gano: false });
  });

  it("tampoco le dice a quien no ganó que ganó, aunque haya ganado la otra persona de ese celular", async () => {
    const { mundo, sala, dep } = await montar();
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(1), llaveDe(1))).status).toBe(201);
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(2), llaveDe(1))).status).toBe(201);
    const [ana, beto] = await Promise.all([1, 2].map((n) => lineaDe(mundo, sala, n)));
    await sortear(mundo, sala, [ana as string, beto as string], beto as string);
    const compartido = await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep);
    expect(compartido).toMatchObject({ fase: "sorteada", anotada: true });
    expect(compartido).not.toHaveProperty("gano");
    expect(compartido).not.toHaveProperty("codigo");
  });

  it("antes del sorteo el celular compartido sigue viendo que está anotado, como siempre", async () => {
    const { mundo, sala, dep } = await montar();
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(1), llaveDe(1))).status).toBe(201);
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(2), llaveDe(1))).status).toBe(201);
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep)).toEqual({ fase: "abierta", total: 2, cierraMs: AHORA + 3_600_000, anotada: true });
  });

  it("un celular de una sola persona recibe su resultado como siempre, también la ganadora con su código", async () => {
    const { mundo, sala, dep } = await montar();
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(1), llaveDe(1))).status).toBe(201);
    expect((await altaGoogle(mundo, sala, await tokenDeGoogle(2), llaveDe(2))).status).toBe(201);
    const [ana, beto] = await Promise.all([1, 2].map((n) => lineaDe(mundo, sala, n)));
    await sortear(mundo, sala, [ana as string, beto as string], ana as string);
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(1), dep)).toMatchObject({ gano: true, codigo: expect.stringMatching(/^\d{4}$/u) });
    expect(await miEstadoDePersona(BASE_LOCAL, sala.id, llaveDe(2), dep)).toMatchObject({ anotada: true, gano: false });
  });
});
