import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPANA_MAX, aforoDeLaSala, leerTextoDeCampana } from "../../workers/sala/src/campana";
import type { Ejecutar, ValorSql } from "../../workers/sala/src/registro";
import { URL_DE_LLAVES_DE_GOOGLE } from "../../workers/sala/src/identidad-google";
import { campanaDePrueba, firmarParaLaPrueba, montarMundo, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * El tamaño de una campaña de personas: el campo `aforo` del texto firmado dice hasta cuántas personas se anotan, la sala lo
 * guarda al crearse y el alta no anota a nadie más allá. Quien llega tarde recibe `429 llena`, la respuesta que ya tiene su
 * pantalla en el celular. Sin el campo, todo es como siempre: hasta 300.
 */
const AHORA = Date.UTC(2026, 10, 25, 15, 0, 0);
const CLIENTE = "cliente-de-prueba.apps.example.org";
const PERSONA = { identidad: "persona" };
const sub = (n: number): string => `20000000000000000000${n}`;
const llaveDe = (n: number): string => `celular${n}`.padEnd(22, "x");

interface Par {
  kid: string;
  privada: CryptoKey;
  jwk: JsonWebKey & { kid: string };
}
let google: Par;

beforeAll(async () => {
  const par = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = await crypto.subtle.exportKey("jwk", par.publicKey);
  google = { kid: "llave-1", privada: par.privateKey, jwk: { ...jwk, kid: "llave-1", alg: "RS256", use: "sig" } as Par["jwk"] };
});

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
const aTexto = (o: unknown): string => b64(new TextEncoder().encode(JSON.stringify(o)));

/** Un token de identidad de Google de la persona `n`, firmado con la llave de prueba. */
async function tokenDeGoogle(n: number): Promise<string> {
  const cuerpo = {
    iss: "https://accounts.google.com",
    aud: CLIENTE,
    sub: sub(n),
    email: `persona${n}@example.org`,
    email_verified: true,
    iat: AHORA / 1000 - 10,
    exp: AHORA / 1000 + 3000,
  };
  const entrada = `${aTexto({ alg: "RS256", typ: "JWT", kid: google.kid })}.${aTexto(cuerpo)}`;
  const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", google.privada, new TextEncoder().encode(entrada)));
  return `${entrada}.${b64(firma)}`;
}

let mundo: MundoDeSala;

/** El Worker de la sala con las personas prendidas y un Google de mentira detrás del `fetch`. */
async function montar(): Promise<void> {
  mundo = await montarMundo({ DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE });
  const delResto = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit): Promise<Response> => {
    if (String(url) === URL_DE_LLAVES_DE_GOOGLE) {
      return new Response(JSON.stringify({ keys: [google.jwk] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
    }
    return delResto(url, init);
  });
}

const auth = (sala: SalaDeCampana): Record<string, string> => ({ Authorization: `Bearer ${sala.token}` });
const ruta = (sala: SalaDeCampana, resto: string): string => `/v1/sala/${sala.id}${resto}`;

/** Crea una sala de personas con esos cambios en su texto y la abre. */
async function abierta(cambios: Record<string, unknown>): Promise<SalaDeCampana> {
  const r = await mundo.pedir("/v1/campana", { cuerpo: firmarParaLaPrueba(mundo.llavePrivada, campanaDePrueba(AHORA, cambios)) });
  expect(r.status).toBe(201);
  const sala = (await r.json()) as SalaDeCampana;
  const fase = await mundo.pedir(ruta(sala, "/campana/fase"), { metodo: "PUT", cuerpo: { fase: "abierta" }, cabeceras: auth(sala) });
  expect(fase.status).toBe(204);
  return sala;
}

const alta = async (sala: SalaDeCampana, n: number): Promise<Response> =>
  mundo.pedir(ruta(sala, "/campana/alta"), {
    cuerpo: { google: await tokenDeGoogle(n), d: "A".repeat(60), llave: llaveDe(n) },
    cabeceras: { "CF-Connecting-IP": "190.129.10.20" },
  });

/** Deja la sala con tantas filas anotadas de relleno, como si hubieran entrado antes. */
function rellenar(sala: SalaDeCampana, cuantas: number): void {
  for (let i = 0; i < cuantas; i++) {
    mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO equipos (cuenta, d, estado, v, llave) VALUES (?, 'x', 'aceptado', ?, ?)", `p1:relleno${i}`, i + 1, `relleno${i}`);
  }
}

const cuantas = (sala: SalaDeCampana): number => Number(mundo.ejecutar(`sala:${sala.id}`, "SELECT COUNT(*) AS c FROM equipos")[0]?.c);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("el campo aforo en el lector de la sala", () => {
  const lee = (cambios: Record<string, unknown>) => leerTextoDeCampana(JSON.stringify(campanaDePrueba(AHORA, cambios)), AHORA);
  const EN_MANO = { ...PERSONA, premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] };

  it("acepta un entero de 2 a 300 en una campaña de personas, y la lectura lo trae", () => {
    for (const aforo of [2, 3, 150, 200, 300]) {
      expect(lee({ ...PERSONA, aforo }), String(aforo)).toMatchObject({ ok: true, identidad: "persona", aforo });
      expect(lee({ ...EN_MANO, aforo }), `en mano ${aforo}`).toMatchObject({ ok: true, identidad: "persona", aforo });
    }
  });

  it("rechaza lo demás por el campo aforo", () => {
    for (const aforo of [0, 1, 301, 1000, -150, 150.5, "150", null, true, [150], { n: 150 }]) {
      expect(lee({ ...PERSONA, aforo }), JSON.stringify(aforo)).toEqual({ ok: false, motivo: "forma", campo: "aforo" });
    }
  });

  it("sin la identidad de persona no vale, con la cuenta escrita o sin ella", () => {
    for (const cambios of [{ aforo: 150 }, { identidad: "cuenta", aforo: 150 }, { identidad: "otra", aforo: 300 }]) {
      expect(lee(cambios), JSON.stringify(cambios)).toEqual({ ok: false, motivo: "forma", campo: "aforo" });
    }
  });

  it("la forma se mira antes de que venza", () => {
    expect(lee({ ...PERSONA, aforo: 1, cierra_ms: AHORA - 1 })).toEqual({ ok: false, motivo: "forma", campo: "aforo" });
  });

  it("sin el campo la lectura trae exactamente las claves de siempre", () => {
    expect(lee({})).toEqual({
      ok: true,
      evento: "feria-del-libro",
      red: "testnet",
      cierraMs: AHORA + 3_600_000,
      sorteoMs: AHORA + 7_200_000,
      premios: 2,
      organizadora: null,
    });
    const dePersonas = lee(PERSONA);
    expect(Object.keys(dePersonas).sort()).toEqual(["cierraMs", "evento", "identidad", "ok", "organizadora", "premios", "red", "sorteoMs"]);
  });
});

describe("el tope de la sala", () => {
  it("sin la clave, o con una que no sirve, es el de siempre", () => {
    const sala = new Map<string, string>();
    const sql = ((consulta: string, ...p: ValorSql[]) => {
      if (!consulta.includes("k = 'aforo'")) throw new Error(`consulta inesperada: ${consulta} ${p.join()}`);
      const v = sala.get("aforo");
      return v === undefined ? [] : [{ v }];
    }) as unknown as Ejecutar;
    expect(aforoDeLaSala(sql)).toBe(CAMPANA_MAX);
    for (const [v, esperado] of [["150", 150], ["2", 2], ["299", 299], ["300", 300], ["301", 300], ["9999", 300], ["0", 300], ["", 300], ["abc", 300], ["15.5", 300], ["-5", 300]] as const) {
      sala.set("aforo", v);
      expect(aforoDeLaSala(sql), v).toBe(esperado);
    }
  });
});

describe("la sala de una campaña con aforo", () => {
  beforeEach(async () => {
    await montar();
  });

  it("guarda el aforo al crearse, y una sin el campo no guarda la clave", async () => {
    const con = await abierta({ ...PERSONA, aforo: 150 });
    expect(mundo.ejecutar(`sala:${con.id}`, "SELECT v FROM sala WHERE k = 'aforo'")).toEqual([{ v: "150" }]);
    const sin = await abierta({ ...PERSONA, evento: "otra-feria" });
    expect(mundo.ejecutar(`sala:${sin.id}`, "SELECT v FROM sala WHERE k = 'aforo'")).toEqual([]);
  });

  it("con 150 entra la persona 150 y la 151 recibe 429 llena sin dejar fila", async () => {
    const sala = await abierta({ ...PERSONA, aforo: 150 });
    rellenar(sala, 149);
    expect((await alta(sala, 1)).status).toBe(201);
    expect(cuantas(sala)).toBe(150);
    const tarde = await alta(sala, 2);
    expect(tarde.status).toBe(429);
    expect(await tarde.json()).toEqual({ error: "llena" });
    expect(cuantas(sala)).toBe(150);
    expect(mundo.ejecutar(`sala:${sala.id}`, "SELECT COUNT(*) AS c FROM personas")).toEqual([{ c: 1 }]);
  });

  it("quien ya estaba vuelve a entrar con la lista completa", async () => {
    const sala = await abierta({ ...PERSONA, aforo: 150 });
    rellenar(sala, 149);
    expect((await alta(sala, 1)).status).toBe(201);
    const otra = await alta(sala, 1);
    expect(otra.status).toBe(200);
    expect(await otra.json()).toMatchObject({ anotada: true, ya: true });
    expect(cuantas(sala)).toBe(150);
  });

  it("si quien organiza quita a alguien queda un lugar y entra otra persona", async () => {
    const sala = await abierta({ ...PERSONA, aforo: 150 });
    rellenar(sala, 149);
    expect((await alta(sala, 2)).status).toBe(201);
    expect((await alta(sala, 3)).status).toBe(429);
    const n = mundo.ejecutar(`sala:${sala.id}`, "SELECT n FROM equipos ORDER BY n DESC LIMIT 1")[0]?.n;
    expect((await mundo.pedir(ruta(sala, "/campana/quitar"), { cuerpo: { n, motivo: "pidio" }, cabeceras: auth(sala) })).status).toBe(204);
    expect((await alta(sala, 3)).status).toBe(201);
    expect(cuantas(sala)).toBe(150);
    expect((await alta(sala, 4)).status).toBe(429);
  });

  it("con 2 entran dos y la tercera no", async () => {
    const sala = await abierta({ ...PERSONA, aforo: 2 });
    expect((await alta(sala, 1)).status).toBe(201);
    expect((await alta(sala, 2)).status).toBe(201);
    expect((await alta(sala, 3)).status).toBe(429);
  });

  it("sin aforo, 300 como siempre", async () => {
    const sala = await abierta(PERSONA);
    rellenar(sala, 299);
    expect((await alta(sala, 1)).status).toBe(201);
    const tarde = await alta(sala, 2);
    expect(tarde.status).toBe(429);
    expect(await tarde.json()).toEqual({ error: "llena" });
  });

  it("una sala de antes, sin la clave, deja anotarse hasta 300", async () => {
    const sala = await abierta({ ...PERSONA, aforo: 150 });
    mundo.ejecutar(`sala:${sala.id}`, "DELETE FROM sala WHERE k = 'aforo'");
    rellenar(sala, 200);
    expect((await alta(sala, 1)).status).toBe(201);
    expect(cuantas(sala)).toBe(201);
  });

  it("una campaña de cuentas con aforo no se crea", async () => {
    const r = await mundo.pedir("/v1/campana", { cuerpo: firmarParaLaPrueba(mundo.llavePrivada, campanaDePrueba(AHORA, { aforo: 150 })) });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "forma" });
  });
});
