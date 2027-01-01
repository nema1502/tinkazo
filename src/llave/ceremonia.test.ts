import { readFileSync } from "node:fs";
import { p256 } from "@noble/curves/nist.js";
import { hash } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import { ErrorDeCbor, leerCbor, leerCborEntero } from "./cbor";
import { ALG_ES256, ErrorDeCeremonia, MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS, MARGEN_DEL_TOPE_DEL_REGISTRO_MS, deErrorDelNavegador, leerRegistro, opcionesDeRegistro, pedirDesbloqueo, registrarLlave, type CredencialCreada } from "./ceremonia";
import { aBase64url } from "./contrato-portero";
import { nombreDePilaLimpio, nombreVisible } from "./nombre-visible";
import type { RpDeLaLlave } from "./rp";

/**
 * La ceremonia de WebAuthn sin el kit: las opciones del registro, la lectura de lo que devuelve un autenticador (armado con
 * una llave P-256 de programa, en CBOR como lo escribe un autenticador de verdad) y el pedido del desbloqueo.
 */

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const concatenar = (...partes: Uint8Array[]): Uint8Array => {
  const salida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
};

// ---------- un escritor de CBOR mínimo, para armar lo que devuelve un autenticador ----------

function cabecera(mayor: number, n: number): Uint8Array {
  if (n < 24) return Uint8Array.of((mayor << 5) | n);
  if (n < 256) return Uint8Array.of((mayor << 5) | 24, n);
  return Uint8Array.of((mayor << 5) | 25, n >> 8, n & 0xff);
}
type Escribible = number | Uint8Array | string | Escribible[] | Map<number | string, Escribible>;
function cbor(v: Escribible): Uint8Array {
  if (typeof v === "number") return v >= 0 ? cabecera(0, v) : cabecera(1, -1 - v);
  if (v instanceof Uint8Array) return concatenar(cabecera(2, v.length), v);
  if (typeof v === "string") {
    const b = texto(v);
    return concatenar(cabecera(3, b.length), b);
  }
  if (Array.isArray(v)) return concatenar(cabecera(4, v.length), ...v.map(cbor));
  return concatenar(cabecera(5, v.size), ...[...v.entries()].flatMap(([k, x]) => [cbor(k), cbor(x)]));
}

const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };
const SECRETA = hash(texto("ceremonia-p256"));
const LLAVE = p256.getPublicKey(SECRETA, false);
const CREDENCIAL = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 1) % 256);
const DESAFIO = hash(texto("desafio-del-registro"));

const coseDe = (llave: Uint8Array, cambios: Array<[number, Escribible]> = []): Uint8Array => {
  const m = new Map<number, Escribible>([
    [1, 2],
    [3, ALG_ES256],
    [-1, 1],
    [-2, llave.slice(1, 33)],
    [-3, llave.slice(33, 65)],
  ]);
  for (const [k, v] of cambios) m.set(k, v);
  return cbor(m);
};

interface Armado {
  rpId?: string;
  banderas?: number;
  credencialEnDatos?: Uint8Array;
  cose?: Uint8Array;
  cliente?: Record<string, unknown>;
  rawId?: Uint8Array;
  id?: string;
  sobra?: Uint8Array;
  sinGetter?: boolean;
  spki?: Uint8Array | null;
}

/** `{"hmac-secret": true}`: lo que pone al final de sus datos un aparato al que se le pidió la clave propia de la llave. */
const SECRETO_PROPIO = concatenar(Uint8Array.of(0xa1, 0x6b), texto("hmac-secret"), Uint8Array.of(0xf5));

/** Lo que devolvería un autenticador al registrar, con lo que se quiera cambiar. */
function creada(a: Armado = {}): CredencialCreada {
  const cred = a.credencialEnDatos ?? CREDENCIAL;
  const datos = concatenar(
    hash(texto(a.rpId ?? RP.rpId)),
    Uint8Array.of(a.banderas ?? 0x45),
    Uint8Array.of(0, 0, 0, 0),
    new Uint8Array(16),
    Uint8Array.of(cred.length >> 8, cred.length & 0xff),
    cred,
    a.cose ?? coseDe(LLAVE),
    a.sobra ?? new Uint8Array(0),
  );
  const cliente = texto(JSON.stringify(a.cliente ?? { type: "webauthn.create", challenge: aBase64url(DESAFIO), origin: RP.origenes[0], crossOrigin: false }));
  const atestacion = cbor(new Map<string, Escribible>([["fmt", "none"], ["attStmt", new Map()], ["authData", datos]]));
  const rawId = a.rawId ?? CREDENCIAL;
  const spki = a.spki === undefined ? concatenar(Uint8Array.from(Buffer.from("3059301306072a8648ce3d020106082a8648ce3d030107034200", "hex")), LLAVE) : a.spki;
  return {
    rawId: rawId.slice().buffer,
    ...(a.id !== undefined ? { id: a.id } : { id: aBase64url(rawId) }),
    response: {
      clientDataJSON: cliente.slice().buffer,
      attestationObject: atestacion.slice().buffer,
      ...(a.sinGetter ? {} : { getAuthenticatorData: () => datos.slice().buffer }),
      ...(spki ? { getPublicKey: () => spki.slice().buffer, getPublicKeyAlgorithm: () => ALG_ES256 } : {}),
    },
  };
}

describe("el CBOR mínimo", () => {
  it("lee enteros, bytes, textos, arreglos y mapas, y dice dónde termina", () => {
    const v = cbor(new Map<string, Escribible>([["a", 1], ["b", [-7, texto("xy"), "z"]]]));
    const r = leerCbor(concatenar(v, Uint8Array.of(0xff)), 0);
    expect(r.fin).toBe(v.length);
    expect(r.valor).toEqual(new Map<string, unknown>([["a", 1], ["b", [-7, texto("xy"), "z"]]]));
    expect(leerCborEntero(cbor(300))).toBe(300);
  });

  it("lanza ante lo que no espera: largos indefinidos, claves repetidas, bytes cortos o de más", () => {
    expect(() => leerCborEntero(Uint8Array.of(0x5f))).toThrow(ErrorDeCbor);
    expect(() => leerCborEntero(concatenar(cabecera(5, 2), cbor(1), cbor(2), cbor(1), cbor(3)))).toThrow(/clave-repetida/);
    expect(() => leerCborEntero(Uint8Array.of(0x42, 1))).toThrow(/corto/);
    expect(() => leerCborEntero(Uint8Array.of(0x01, 0x01))).toThrow(/sobra/);
    expect(() => leerCborEntero(Uint8Array.of(0xc0, 0x01))).toThrow(/etiqueta/);
    expect(() => leerCborEntero(Uint8Array.of(0xf9, 0, 0))).toThrow(/simple/);
  });
});

describe("el registro: las opciones", () => {
  it("solo P-256, en el aparato, descubrible, con verificación, sin atestación, y excluye las credenciales activas", () => {
    const otra = Uint8Array.of(9, 9, 9);
    const o = opcionesDeRegistro({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [otra], desafio: DESAFIO, idDeUsuario: new Uint8Array(16).fill(3), tiempoMs: 120_000 });
    expect(o.pubKeyCredParams).toEqual([{ type: "public-key", alg: -7 }]);
    expect(o.authenticatorSelection).toEqual({ authenticatorAttachment: "platform", residentKey: "required", requireResidentKey: true, userVerification: "required" });
    expect(o.attestation).toBe("none");
    expect(o.rp).toEqual({ id: "localhost", name: "Tinkazo" });
    expect(o.user.name).toBe("Sorteos de Ana");
    expect(o.user.displayName).toBe("Sorteos de Ana");
    expect(o.excludeCredentials).toEqual([{ type: "public-key", id: otra }]);
    expect(new Uint8Array(o.challenge as ArrayBuffer)).toEqual(DESAFIO);
    expect(o).not.toHaveProperty("extensions");
  });

  it("con el permiso por horas prendido pide además que la llave pueda dar una clave propia, que solo se puede pedir al crearla (issue 850)", () => {
    vi.stubEnv("VITE_PERMISO", "1");
    const o = opcionesDeRegistro({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, idDeUsuario: new Uint8Array(16).fill(3), tiempoMs: 120_000 });
    vi.unstubAllEnvs();
    expect(o.extensions).toEqual({ prf: {} });
  });
});

describe("el registro: lo que devuelve el autenticador", () => {
  it("lo bueno se lee: la credencial, la llave de 65 bytes, el JSON del cliente y los datos del autenticador", () => {
    const r = leerRegistro(creada(), { rp: RP, desafio: DESAFIO });
    expect(r.credencial).toEqual(CREDENCIAL);
    expect(r.credentialId).toBe(aBase64url(CREDENCIAL));
    expect(r.llave).toEqual(LLAVE);
    // Sin `getAuthenticatorData` (navegadores viejos), sale del objeto de atestación.
    expect(leerRegistro(creada({ sinGetter: true, spki: null }), { rp: RP, desafio: DESAFIO }).llave).toEqual(LLAVE);
    // Con extensiones al final (la bandera ED), también.
    expect(leerRegistro(creada({ banderas: 0xc5, sobra: cbor(new Map([["credProps", 1]])) }), { rp: RP, desafio: DESAFIO }).llave).toEqual(LLAVE);
    // Lo que agrega un aparato que puede dar esa clave propia.
    expect(leerRegistro(creada({ banderas: 0xc5, sobra: SECRETO_PROPIO }), { rp: RP, desafio: DESAFIO }).llave).toEqual(LLAVE);
    // Una passkey que puede respaldarse, respaldada o no (las sincronizadas), también.
    for (const banderas of [0x4d, 0x5d]) expect(leerRegistro(creada({ banderas }), { rp: RP, desafio: DESAFIO }).llave, `banderas ${banderas}`).toEqual(LLAVE);
  });

  it("cada cosa que no cierra lanza con su código", () => {
    const fuera = Uint8Array.from(LLAVE);
    fuera[64] = (fuera[64] ?? 0) ^ 1;
    const casos: Array<[string, Armado, string]> = [
      ["otro RP ID", { rpId: "otro.example" }, "rp"],
      ["sin presencia", { banderas: 0x44 }, "registro"],
      ["sin verificación", { banderas: 0x41 }, "registro"],
      ["sin datos de la credencial", { banderas: 0x05 }, "registro"],
      ["respaldada sin poder respaldarse (BS sin BE): la cuenta nunca podría sellar", { banderas: 0x55 }, "registro"],
      ["otra credencial en los datos", { credencialEnDatos: Uint8Array.of(1, 2, 3) }, "registro"],
      ["otro id escrito", { id: "otro" }, "registro"],
      ["una llave fuera de la curva", { cose: coseDe(fuera), spki: null }, "llave"],
      ["otro algoritmo", { cose: coseDe(LLAVE, [[3, -257]]), spki: null }, "llave"],
      ["otra curva", { cose: coseDe(LLAVE, [[-1, 2]]), spki: null }, "llave"],
      ["un SPKI que dice otra llave", { spki: concatenar(Uint8Array.from(Buffer.from("3059301306072a8648ce3d020106082a8648ce3d030107034200", "hex")), p256.getPublicKey(hash(texto("otra")), false)) }, "llave"],
      ["bytes de más al final", { sobra: Uint8Array.of(0) }, "registro"],
      ["el JSON de un desbloqueo", { cliente: { type: "webauthn.get", challenge: aBase64url(DESAFIO), origin: RP.origenes[0] } }, "registro"],
      ["otro desafío", { cliente: { type: "webauthn.create", challenge: aBase64url(hash(texto("otro"))), origin: RP.origenes[0] } }, "registro"],
      ["otro origen", { cliente: { type: "webauthn.create", challenge: aBase64url(DESAFIO), origin: "https://otro.example" } }, "rp"],
      ["origen cruzado", { cliente: { type: "webauthn.create", challenge: aBase64url(DESAFIO), origin: RP.origenes[0], crossOrigin: true } }, "registro"],
      ["una credencial de 192 bytes", { rawId: new Uint8Array(192).fill(1), credencialEnDatos: new Uint8Array(192).fill(1) }, "credencial-larga"],
    ];
    for (const [nombre, armado, codigo] of casos) {
      expect(() => leerRegistro(creada(armado), { rp: RP, desafio: DESAFIO }), nombre).toThrow(new ErrorDeCeremonia(codigo as never).message);
    }
  });

  it("registrarLlave: lo que lanza el navegador se traduce, y nunca se manda nada a medias", async () => {
    const conError = (nombre: string) => ({
      create: () => Promise.reject(Object.assign(new Error("x"), { name: nombre })),
      get: () => Promise.reject(new Error("no")),
    });
    const intentar = (nombre: string) => registrarLlave({ rp: RP, nombreVisible: "Sorteos de tu cuenta", excluir: [], credenciales: conError(nombre) as never });
    await expect(intentar("InvalidStateError")).rejects.toMatchObject({ codigo: "ya-tiene" });
    await expect(intentar("NotAllowedError")).rejects.toMatchObject({ codigo: "cancelada" });
    await expect(intentar("AbortError")).rejects.toMatchObject({ codigo: "cancelada" });
    await expect(intentar("NotSupportedError")).rejects.toMatchObject({ codigo: "no-puede" });
    // La llave no va con la dirección de esta página: probar de nuevo no lo cambia.
    await expect(intentar("SecurityError")).rejects.toMatchObject({ codigo: "rp" });
    // Lo que se pasa solo (el sistema ocupado, un pedido a medias, un corte): probar de nuevo, sin decir que el aparato no sirve (#792).
    for (const nombre of ["UnknownError", "OperationError", "NetworkError", "TimeoutError"]) await expect(intentar(nombre), nombre).rejects.toMatchObject({ codigo: "desbloqueo" });
    // Lo demás sale igual cada vez: no hubo ningún desbloqueo, y lleva el código que nos dice qué pasó.
    for (const nombre of ["TypeError", "ConstraintError", "NotReadableError", "DataError"]) await expect(intentar(nombre), nombre).rejects.toMatchObject({ codigo: "registro" });
    const nulo = { create: () => Promise.resolve(null), get: () => Promise.resolve(null) };
    await expect(registrarLlave({ rp: RP, nombreVisible: "x", excluir: [], credenciales: nulo as never })).rejects.toMatchObject({ codigo: "cancelada" });
    // Con un autenticador que contesta bien, el desafío y las exclusiones son los pedidos.
    let pedido: CredentialCreationOptions | undefined;
    const bueno = {
      create: (o: CredentialCreationOptions) => {
        pedido = o;
        return Promise.resolve(creada() as unknown as Credential);
      },
      get: () => Promise.reject(new Error("no")),
    };
    const r = await registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [aBase64url(Uint8Array.of(5, 5)), "no=base64url"], desafio: DESAFIO, credenciales: bueno as never });
    expect(r.credentialId).toBe(aBase64url(CREDENCIAL));
    expect(pedido?.publicKey?.excludeCredentials).toEqual([{ type: "public-key", id: Uint8Array.of(5, 5) }]);
    expect(deErrorDelNavegador(new ErrorDeCeremonia("llave"), true).codigo).toBe("llave");
  });

  it("una passkey que el navegador ya creó y no pasa la revisión queda huérfana, y el error lo dice; antes de crearla, no", async () => {
    const devuelve = (c: CredencialCreada | null) => ({ create: () => Promise.resolve(c as unknown as Credential), get: () => Promise.reject(new Error("no")) });
    const registrar = (credenciales: unknown) => registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, credenciales: credenciales as never });
    for (const [nombre, armado, codigo] of [
      ["otro RP ID", { rpId: "otro.example" }, "rp"],
      ["BS sin BE", { banderas: 0x55 }, "registro"],
      ["una credencial de 192 bytes", { rawId: new Uint8Array(192).fill(1), credencialEnDatos: new Uint8Array(192).fill(1) }, "credencial-larga"],
    ] as const) {
      await expect(registrar(devuelve(creada(armado))), nombre).rejects.toMatchObject({ codigo, huerfana: true });
    }
    // Lo que falla antes de crearla (el navegador la rechazó o no devolvió nada) no deja nada.
    await expect(registrar({ create: () => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })), get: () => Promise.reject(new Error("no")) })).rejects.toMatchObject({ codigo: "cancelada", huerfana: false });
    await expect(registrar(devuelve(null))).rejects.toMatchObject({ codigo: "cancelada", huerfana: false });
    // Y la que pasa la revisión no es huérfana.
    expect((await registrar(devuelve(creada()))).credentialId).toBe(aBase64url(CREDENCIAL));
  });

  it("el registro tiene tope duro: el tiempo pedido más 10 s, y termina como cancelado aunque el navegador no conteste nunca", async () => {
    expect(MARGEN_DEL_TOPE_DEL_REGISTRO_MS).toBe(10_000);
    vi.useFakeTimers();
    try {
      // Un navegador que no contesta nunca y no mira la señal; otro que la respeta y rechaza al cortarse, como uno de verdad.
      const recibidas: AbortSignal[] = [];
      const mudo = { create: (o: CredentialCreationOptions) => (recibidas.push(o.signal as AbortSignal), new Promise<Credential | null>(() => undefined)), get: () => Promise.reject(new Error("no")) };
      const atento = {
        create: (o: CredentialCreationOptions) =>
          new Promise<Credential | null>((_, rechazar) => {
            recibidas.push(o.signal as AbortSignal);
            o.signal?.addEventListener("abort", () => rechazar(new DOMException("cortado", "AbortError")));
          }),
        get: () => Promise.reject(new Error("no")),
      };
      for (const [nombre, credenciales] of [["no contesta", mudo], ["respeta la señal", atento]] as const) {
        recibidas.length = 0;
        let fin: unknown = "pendiente";
        void registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, tiempoMs: 1_000, credenciales: credenciales as never }).then(
          () => (fin = "bien"),
          (e: unknown) => (fin = e),
        );
        await vi.advanceTimersByTimeAsync(1_000 + MARGEN_DEL_TOPE_DEL_REGISTRO_MS - 1);
        expect(fin, nombre).toBe("pendiente");
        expect(recibidas[0]?.aborted, nombre).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(fin, nombre).toBeInstanceOf(ErrorDeCeremonia);
        expect(fin, nombre).toMatchObject({ codigo: "cancelada", huerfana: false });
        expect(recibidas[0]?.aborted, nombre).toBe(true);
        expect(vi.getTimerCount(), nombre).toBe(0);
      }
      // Si el navegador contesta antes, el reloj del tope se suelta enseguida.
      await registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, credenciales: { create: () => Promise.resolve(creada() as unknown as Credential), get: () => Promise.reject(new Error("no")) } as never });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("una passkey que el navegador entrega después del tope no se pierde: se avisa con su credencial", async () => {
    vi.useFakeTimers();
    try {
      for (const [nombre, tarde, avisos] of [
        ["entrega la passkey tarde", "passkey", [aBase64url(CREDENCIAL)]],
        ["contesta vacío tarde", "vacio", []],
        ["rechaza tarde", "rechaza", []],
      ] as const) {
        let entregar: (c: Credential | null) => void = () => undefined;
        let rechazar: (e: unknown) => void = () => undefined;
        const lento = {
          create: () =>
            new Promise<Credential | null>((r, x) => {
              entregar = r;
              rechazar = x;
            }),
          get: () => Promise.reject(new Error("no")),
        };
        const avisados: Array<string | null> = [];
        const fin = registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, tiempoMs: 1_000, credenciales: lento as never, alLlegarTarde: (id) => void avisados.push(id) }).catch((e: unknown) => e);
        await vi.advanceTimersByTimeAsync(1_000 + MARGEN_DEL_TOPE_DEL_REGISTRO_MS);
        expect(await fin, nombre).toMatchObject({ codigo: "cancelada" });
        expect(avisados, nombre).toEqual([]);
        if (tarde === "passkey") entregar(creada() as unknown as Credential);
        else if (tarde === "vacio") entregar(null);
        else rechazar(new DOMException("tarde", "NotAllowedError"));
        await vi.advanceTimersByTimeAsync(0);
        expect(avisados, nombre).toEqual(avisos);
      }
      // A tiempo nunca se avisa nada.
      const avisados: Array<string | null> = [];
      const bien = { create: () => Promise.resolve(creada() as unknown as Credential), get: () => Promise.reject(new Error("no")) };
      await registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, credenciales: bien as never, alLlegarTarde: (id) => void avisados.push(id) });
      expect(avisados).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("el id de usuario es al azar en cada registro: uno fijo haría que el gestor reemplace una passkey que ya tiene cuenta", async () => {
    const ids: Uint8Array[] = [];
    const anota = {
      create: (o: CredentialCreationOptions) => {
        ids.push(new Uint8Array(o.publicKey?.user.id as ArrayBuffer));
        return Promise.resolve(creada() as unknown as Credential);
      },
      get: () => Promise.reject(new Error("no")),
    };
    for (let i = 0; i < 3; i++) await registrarLlave({ rp: RP, nombreVisible: "Sorteos de Ana", excluir: [], desafio: DESAFIO, credenciales: anota as never });
    expect(ids).toHaveLength(3);
    for (const id of ids) expect(id.length).toBe(16);
    expect(new Set(ids.map((id) => aBase64url(id))).size).toBe(3);
    // El comentario que lo explica sigue al lado del código.
    expect(readFileSync(new URL("./ceremonia.ts", import.meta.url), "utf8")).toContain("El id de usuario es al azar en cada registro, a propósito");
  });
});

describe("el desbloqueo", () => {
  it("llama a get en el momento, con allowCredentials, verificación obligatoria, el RP ID y el desafío", () => {
    const llamadas: CredentialRequestOptions[] = [];
    const credenciales = {
      create: () => Promise.reject(new Error("no")),
      get: (o: CredentialRequestOptions) => {
        llamadas.push(o);
        return new Promise<Credential | null>(() => undefined);
      },
    };
    void pedirDesbloqueo({ rpId: "tinkazo.app", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 30_000, credenciales: credenciales as never });
    // Sin esperar nada: ya se pidió.
    expect(llamadas).toHaveLength(1);
    const pk = llamadas[0]?.publicKey;
    expect(pk?.rpId).toBe("tinkazo.app");
    expect(pk?.userVerification).toBe("required");
    expect(pk?.timeout).toBe(30_000);
    expect(pk?.allowCredentials).toEqual([{ type: "public-key", id: CREDENCIAL, transports: ["internal"] }]);
    expect(new Uint8Array(pk?.challenge as ArrayBuffer)).toEqual(DESAFIO);
  });

  it("el desbloqueo tiene tope duro: el tiempo pedido más 10 s, termina como cancelado aunque el navegador no conteste nunca, y lo que llega tarde se descarta", async () => {
    expect(MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS).toBe(10_000);
    const respuesta = { rawId: CREDENCIAL.slice().buffer, response: { authenticatorData: new Uint8Array(37).buffer, clientDataJSON: texto("{}").slice().buffer, signature: Uint8Array.of(0x30).buffer } };
    vi.useFakeTimers();
    try {
      for (const nombre of ["no contesta", "respeta la señal", "contesta tarde"] as const) {
        const recibidas: AbortSignal[] = [];
        let entregar: (c: Credential | null) => void = () => undefined;
        let llamadas = 0;
        const credenciales = {
          create: () => Promise.reject(new Error("no")),
          get: (o: CredentialRequestOptions) =>
            new Promise<Credential | null>((r, rechazar) => {
              llamadas += 1;
              recibidas.push(o.signal as AbortSignal);
              entregar = r;
              if (nombre === "respeta la señal") o.signal?.addEventListener("abort", () => rechazar(new DOMException("cortado", "AbortError")));
            }),
        };
        let fin: unknown = "pendiente";
        void pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 30_000, credenciales: credenciales as never }).then(
          () => (fin = "bien"),
          (e: unknown) => (fin = e),
        );
        await vi.advanceTimersByTimeAsync(30_000 + MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS - 1);
        expect(fin, nombre).toBe("pendiente");
        expect(recibidas[0]?.aborted, nombre).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(fin, nombre).toBeInstanceOf(ErrorDeCeremonia);
        expect(fin, nombre).toMatchObject({ codigo: "cancelada" });
        expect(recibidas[0]?.aborted, nombre).toBe(true);
        expect(vi.getTimerCount(), nombre).toBe(0);
        // Una aserción que llega después del tope no cambia nada, y nunca se pide otra sola.
        entregar(respuesta as unknown as Credential);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(fin, nombre).toMatchObject({ codigo: "cancelada" });
        expect(llamadas, nombre).toBe(1);
      }
      // Si el navegador contesta antes, el reloj del tope se suelta enseguida; también si rechaza.
      const con = (r: () => Promise<Credential | null>) => ({ create: () => Promise.reject(new Error("no")), get: r });
      await pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 30_000, credenciales: con(() => Promise.resolve(respuesta as unknown as Credential)) as never });
      expect(vi.getTimerCount()).toBe(0);
      await expect(pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 30_000, credenciales: con(() => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" }))) as never })).rejects.toMatchObject({ codigo: "cancelada" });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("se puede cortar antes de tiempo, y ahí mismo se puede pedir de nuevo: el de antes termina como cancelado", async () => {
    const senales: AbortSignal[] = [];
    const credenciales = { create: () => Promise.reject(new Error("no")), get: (o: CredentialRequestOptions) => (senales.push(o.signal as AbortSignal), new Promise<Credential | null>(() => undefined)) };
    const corte = new AbortController();
    const pedido = pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 30_000, corte: corte.signal, credenciales: credenciales as never });
    expect(senales[0]?.aborted).toBe(false);
    corte.abort();
    expect(senales[0]?.aborted).toBe(true);
    await expect(pedido).rejects.toMatchObject({ codigo: "cancelada" });
  });

  it("solo acepta una de las credenciales pedidas, y traduce lo que lanza el navegador", async () => {
    const respuesta = (rawId: Uint8Array) => ({ rawId: rawId.slice().buffer, response: { authenticatorData: new Uint8Array(37).buffer, clientDataJSON: texto("{}").slice().buffer, signature: Uint8Array.of(0x30).buffer } });
    const con = (r: unknown) => ({ create: () => Promise.reject(new Error("no")), get: () => Promise.resolve(r as Credential) });
    const ok = await pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 1, credenciales: con(respuesta(CREDENCIAL)) as never });
    expect(ok.credencial).toEqual(CREDENCIAL);
    await expect(pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 1, credenciales: con(respuesta(Uint8Array.of(1))) as never })).rejects.toMatchObject({ codigo: "otra-credencial" });
    await expect(pedirDesbloqueo({ rpId: "localhost", permitidas: [], desafio: DESAFIO, tiempoMs: 1, credenciales: con(null) as never })).rejects.toMatchObject({ codigo: "otra-credencial" });
    // La llave se busca en este aparato: sin esto, con la llave borrada Windows pide una llave USB en pleno sorteo (#792).
    let pedido: CredentialRequestOptions | undefined;
    const mira = { create: () => Promise.reject(new Error("no")), get: (o: CredentialRequestOptions) => ((pedido = o), Promise.resolve(respuesta(CREDENCIAL) as unknown as Credential)) };
    await pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 1, credenciales: mira as never });
    expect(pedido?.publicKey?.allowCredentials).toEqual([{ type: "public-key", id: CREDENCIAL, transports: ["internal"] }]);
    expect((pedido?.publicKey as { hints?: string[] } | undefined)?.hints).toEqual(["client-device"]);
    const cancelado = { create: () => Promise.reject(new Error("no")), get: () => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" })) };
    await expect(pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 1, credenciales: cancelado as never })).rejects.toMatchObject({ codigo: "cancelada" });
    const lanza = {
      create: () => Promise.reject(new Error("no")),
      get: () => {
        throw Object.assign(new Error("x"), { name: "SecurityError" });
      },
    };
    await expect(pedirDesbloqueo({ rpId: "localhost", permitidas: [CREDENCIAL], desafio: DESAFIO, tiempoMs: 1, credenciales: lanza as never })).rejects.toMatchObject({ codigo: "rp" });
  });
});

describe("el nombre visible de la passkey", () => {
  const HORA = /\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}|\d/;
  const RAYA = new RegExp(`[${String.fromCharCode(0x2012, 0x2013, 0x2014, 0x2015, 0x2e3a, 0x2e3b)}]`);

  it("dice de quién son los sorteos, en las dos lenguas, sin hora, correo ni raya", () => {
    expect(nombreVisible("es", "Ana")).toBe("Sorteos de Ana");
    expect(nombreVisible("en", "Ana")).toBe("Ana's draws");
    expect(nombreVisible("es", null)).toBe("Sorteos de tu cuenta");
    expect(nombreVisible("en")).toBe("Your draws");
    expect(nombreVisible("es", "José María")).toBe("Sorteos de José");
    for (const raro of ["ana@example.com", "Ana2", "12:30", "Ana—Pérez", "  ", "", "Ana-María", "<b>", "x".repeat(25)]) {
      for (const lang of ["es", "en"] as const) {
        const n = nombreVisible(lang, raro);
        expect(n, raro).not.toMatch(HORA);
        expect(n, raro).not.toContain("@");
        expect(n, raro).not.toMatch(RAYA);
        expect(n, raro).not.toMatch(/[;<>]/);
      }
    }
    expect(nombreDePilaLimpio("ana@example.com")).toBeNull();
    expect(nombreDePilaLimpio("Ana-María")).toBeNull();
  });
});
