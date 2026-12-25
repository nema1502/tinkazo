import { p256 } from "@noble/curves/nist.js";
import { StrKey, hash } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { aBase64url } from "./contrato-portero";
import {
  MAX_CREACIONES,
  MAX_CUENTAS_GUARDADAS,
  MAX_HUERFANAS,
  MAX_HUERFANAS_POR_PERSONA,
  VIDA_DE_LA_CREACION_MS,
  anotarDesbloqueo,
  anotarHuerfana,
  anotarUnida,
  sujetoDeLaCuenta,
  huerfanaAnotada,
  huerfanasAnotadas,
  idDeHuerfana,
  olvidarHuerfana,
  claveDe,
  creacionGuardada,
  creacionesGuardadas,
  creacionValida,
  cuentaDeLaLlave,
  cuentasDelAparato,
  guardarCreacion,
  olvidarCreacion,
  olvidarCuenta,
  sembrarCuenta,
  ultimoDesbloqueoLento,
  type AlmacenLocal,
  type CreacionGuardada,
  type HuerfanaAnotada,
  type LlaveDelAparato,
} from "./estado";

/** El estado del aparato, por red: la misma passkey con una cuenta en cada red, y ninguna pisa a la otra. */

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
  };
}

/** Un almacén que lee y borra, pero no deja escribir nada: una cuota llena. */
function almacenLleno(): AlmacenLocal {
  return {
    ...almacen(),
    setItem: () => {
      throw new DOMException("lleno", "QuotaExceededError");
    },
  };
}

const LLAVE = aBase64url(p256.getPublicKey(hash(texto("estado-llave")), false));
const CREDENCIAL = aBase64url(hash(texto("estado-credencial")).slice(0, 20));
const cuentaDe = (s: string): string => StrKey.encodeContract(hash(texto(s)));

const llaveEn = (cuenta: string, o: Partial<LlaveDelAparato> = {}): LlaveDelAparato => ({
  credentialId: CREDENCIAL,
  publicKey: LLAVE,
  cuenta,
  rpId: "localhost",
  etiqueta: "celular",
  nacimiento: { hash: "a".repeat(64), ledger: 10, confianza: "plena" },
  sembrada: 1_000,
  ...o,
});

describe("las cuentas sembradas, por red", () => {
  it("la misma passkey con una cuenta en cada red: ninguna pisa a la otra", () => {
    const a = almacen();
    const enPrueba = llaveEn(cuentaDe("c-prueba"));
    const enPrincipal = llaveEn(cuentaDe("c-principal"), { rpId: "tinkazo.app" });
    sembrarCuenta("testnet", enPrueba, a);
    sembrarCuenta("mainnet", enPrincipal, a);
    expect(cuentasDelAparato("testnet", a)).toEqual([enPrueba]);
    expect(cuentasDelAparato("mainnet", a)).toEqual([enPrincipal]);
    expect(cuentaDeLaLlave("testnet", CREDENCIAL, LLAVE, a)?.cuenta).toBe(enPrueba.cuenta);
    expect(cuentaDeLaLlave("mainnet", CREDENCIAL, LLAVE, a)?.cuenta).toBe(enPrincipal.cuenta);
    // Cada red en su clave.
    expect([...a.datos.keys()].sort()).toEqual([claveDe("mainnet", "cuentas"), claveDe("testnet", "cuentas")]);
    // Olvidar en una red no toca la otra.
    olvidarCuenta("testnet", enPrueba.cuenta, a);
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
    expect(cuentasDelAparato("mainnet", a)).toEqual([enPrincipal]);
  });

  it("el mismo par se reemplaza (no se duplica), otro par se suma, y hay un tope", () => {
    const a = almacen();
    sembrarCuenta("testnet", llaveEn(cuentaDe("x"), { sembrada: 1 }), a);
    sembrarCuenta("testnet", llaveEn(cuentaDe("x"), { sembrada: 2 }), a);
    expect(cuentasDelAparato("testnet", a).map((c) => c.sembrada)).toEqual([2]);
    for (let i = 0; i < MAX_CUENTAS_GUARDADAS + 2; i++) {
      const otraLlave = aBase64url(p256.getPublicKey(hash(texto(`otra-${i}`)), false));
      sembrarCuenta("testnet", llaveEn(cuentaDe(`y${i}`), { publicKey: otraLlave }), a);
    }
    expect(cuentasDelAparato("testnet", a)).toHaveLength(MAX_CUENTAS_GUARDADAS);
  });

  it("no siembra nada a medias, y lo que se lee roto se ignora", () => {
    const a = almacen();
    expect(() => sembrarCuenta("testnet", llaveEn("no-es-una-c"), a)).toThrow(/llave-cuenta-mal-formada/);
    expect(() => sembrarCuenta("testnet", llaveEn(cuentaDe("z"), { publicKey: aBase64url(new Uint8Array(65).fill(4)) }), a)).toThrow();
    expect(() => sembrarCuenta("testnet", llaveEn(cuentaDe("z"), { nacimiento: { hash: "x", ledger: 1, confianza: "plena" } }), a)).toThrow();
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
    a.datos.set(claveDe("testnet", "cuentas"), "{roto");
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
    a.datos.set(claveDe("testnet", "cuentas"), JSON.stringify([llaveEn(cuentaDe("w")), { credentialId: 1 }, null]));
    expect(cuentasDelAparato("testnet", a).map((c) => c.cuenta)).toEqual([cuentaDe("w")]);
    // Un almacén que falla no tumba nada.
    const roto: AlmacenLocal = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("lleno");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(cuentasDelAparato("testnet", roto)).toEqual([]);
    expect(() => sembrarCuenta("testnet", llaveEn(cuentaDe("v")), roto)).not.toThrow();
    expect(cuentasDelAparato("testnet", null)).toEqual([]);
  });

  it("sembrar dice si pudo escribir: con el almacén lleno, bloqueado o sin almacén, no", () => {
    const a = almacen();
    expect(sembrarCuenta("testnet", llaveEn(cuentaDe("s")), a)).toBe(true);
    const lleno = almacenLleno();
    expect(sembrarCuenta("testnet", llaveEn(cuentaDe("s")), lleno)).toBe(false);
    expect(cuentasDelAparato("testnet", lleno)).toEqual([]);
    expect(sembrarCuenta("testnet", llaveEn(cuentaDe("s")), null)).toBe(false);
  });

  it("lo guardado no trae nombre, correo ni sesión: solo lo público de la cadena", () => {
    const a = almacen();
    sembrarCuenta("mainnet", { ...llaveEn(cuentaDe("p")), ...({ nombre: "Ana", correo: "ana@example.com", sesion: "tk1.x.y" } as object) } as LlaveDelAparato, a);
    const guardado = a.datos.get(claveDe("mainnet", "cuentas")) ?? "";
    for (const nada of ["Ana", "@", "tk1."]) expect(guardado).not.toContain(nada);
  });
});

describe("la creación a medias, por red", () => {
  /** Una hora de hoy: lo guardado vale 7 días desde ahí. */
  const HOY = Date.now();
  const creacion = (o: Partial<CreacionGuardada> = {}): CreacionGuardada => ({
    credentialId: CREDENCIAL,
    publicKey: LLAVE,
    etiqueta: "celular",
    clientDataJSON: aBase64url(texto('{"type":"webauthn.create"}')),
    authenticatorData: aBase64url(new Uint8Array(37).fill(5)),
    hora: HOY,
    ...o,
  });

  it("se guarda por red, se lee entera, y una nueva reemplaza a la anterior", () => {
    const a = almacen();
    guardarCreacion("testnet", creacion(), a);
    expect(creacionGuardada("testnet", a)).toEqual(creacion());
    expect(creacionGuardada("mainnet", a)).toBeNull();
    guardarCreacion("testnet", creacion({ hora: HOY + 2_000 }), a);
    expect(creacionGuardada("testnet", a)?.hora).toBe(HOY + 2_000);
    expect([...a.datos.keys()]).toEqual([claveDe("testnet", "creacion")]);
  });

  it("guardar dice si pudo escribir: con el almacén lleno, bloqueado o sin almacén, no", () => {
    expect(guardarCreacion("testnet", creacion(), almacen())).toBe(true);
    const lleno = almacenLleno();
    expect(guardarCreacion("testnet", creacion(), lleno)).toBe(false);
    expect(creacionGuardada("testnet", lleno)).toBeNull();
    expect(guardarCreacion("testnet", creacion(), null)).toBe(false);
    // Mal formada sigue lanzando: nunca se guarda algo a medias.
    expect(() => guardarCreacion("testnet", creacion({ hora: -1 }), lleno)).toThrow(/llave-creacion-mal-formada/);
  });

  it("se olvida entera, o solo si es la del mismo par credencial y llave", () => {
    const a = almacen();
    guardarCreacion("testnet", creacion(), a);
    guardarCreacion("mainnet", creacion(), a);
    const otraLlave = aBase64url(p256.getPublicKey(hash(texto("estado-otra-llave")), false));
    olvidarCreacion("testnet", a, { credentialId: CREDENCIAL, publicKey: otraLlave });
    olvidarCreacion("testnet", a, { credentialId: "otra", publicKey: LLAVE });
    expect(creacionGuardada("testnet", a)).not.toBeNull();
    olvidarCreacion("testnet", a, { credentialId: CREDENCIAL, publicKey: LLAVE });
    expect(creacionGuardada("testnet", a)).toBeNull();
    expect(creacionGuardada("mainnet", a)).not.toBeNull();
    olvidarCreacion("mainnet", a);
    expect(creacionGuardada("mainnet", a)).toBeNull();
  });

  it("nunca guarda algo a medias, y lo que se lee roto se ignora", () => {
    const a = almacen();
    const malas: Array<[string, CreacionGuardada]> = [
      ["una llave fuera de la curva", creacion({ publicKey: aBase64url(Uint8Array.of(4, ...new Uint8Array(64).fill(1))) })],
      ["una credencial de más", creacion({ credentialId: aBase64url(new Uint8Array(192)) })],
      ["otra etiqueta", creacion({ etiqueta: "tablet" as never })],
      ["datos del autenticador cortos", creacion({ authenticatorData: aBase64url(new Uint8Array(36)) })],
      ["sin el JSON del cliente", creacion({ clientDataJSON: "" })],
      ["una hora rota", creacion({ hora: -1 })],
    ];
    for (const [nombre, mala] of malas) {
      expect(creacionValida(mala), nombre).toBeNull();
      expect(() => guardarCreacion("testnet", mala, a), nombre).toThrow(/llave-creacion-mal-formada/);
    }
    expect(a.datos.size).toBe(0);
    a.datos.set(claveDe("testnet", "creacion"), "{roto");
    expect(creacionGuardada("testnet", a)).toBeNull();
    a.datos.set(claveDe("testnet", "creacion"), JSON.stringify({ ...creacion(), token: "x" }));
    expect(creacionGuardada("testnet", a)).toEqual(creacion());
  });

  it("con más de 7 días, o con la hora en el futuro, se descarta, se borra y su passkey queda anotada sin cuenta", () => {
    const a = almacen();
    guardarCreacion("testnet", creacion({ hora: 1_000 }), a);
    expect(creacionGuardada("testnet", a, 1_000 + VIDA_DE_LA_CREACION_MS)).not.toBeNull();
    expect(huerfanaAnotada("testnet", a, 1_000 + VIDA_DE_LA_CREACION_MS)).toBeNull();
    expect(creacionGuardada("testnet", a, 1_000 + VIDA_DE_LA_CREACION_MS + 1)).toBeNull();
    expect(a.datos.has(claveDe("testnet", "creacion"))).toBe(false);
    // Con lo que identifica a su passkey: cuándo se creó y el final de su credencial.
    expect(huerfanaAnotada("testnet", a, 1_000 + VIDA_DE_LA_CREACION_MS + 1)).toEqual({ hora: 1_000 + VIDA_DE_LA_CREACION_MS + 1, codigo: "vencida", creada: 1_000, fin: CREDENCIAL.slice(-4) });
    const ahora = 5 * VIDA_DE_LA_CREACION_MS;
    const b = almacen();
    guardarCreacion("testnet", creacion({ hora: ahora + 2 * 24 * 60 * 60 * 1000 }), b);
    expect(creacionGuardada("testnet", b, ahora)).toBeNull();
    expect(huerfanaAnotada("testnet", b, ahora)?.codigo).toBe("hora-futura");
    const c = almacen();
    guardarCreacion("testnet", creacion({ hora: ahora + 60_000 }), c);
    expect(creacionGuardada("testnet", c, ahora)).not.toBeNull();
    expect(c.datos.has(claveDe("testnet", "huerfana"))).toBe(false);
  });

  it("olvidar devuelve la creación del par que borró (con de quién era), o null si no había", () => {
    const a = almacen();
    expect(olvidarCreacion("testnet", a)).toBeNull();
    guardarCreacion("testnet", creacion({ sujeto: "ef".repeat(32) }), a);
    expect(olvidarCreacion("testnet", a, { credentialId: "otra", publicKey: LLAVE })).toBeNull();
    expect(creacionGuardada("testnet", a)).not.toBeNull();
    expect(olvidarCreacion("testnet", a, { credentialId: CREDENCIAL, publicKey: LLAVE })).toEqual(creacion({ sujeto: "ef".repeat(32) }));
    expect(olvidarCreacion("testnet", a, { credentialId: CREDENCIAL, publicKey: LLAVE })).toBeNull();
  });

  it("guarda el resumen de quién la empezó, y uno sin forma se descarta sin perder la creación", () => {
    const a = almacen();
    const sujeto = "ab".repeat(32);
    guardarCreacion("testnet", creacion({ sujeto }), a);
    expect(creacionGuardada("testnet", a)).toEqual(creacion({ sujeto }));
    // Sin resumen se lee igual, sin el campo: quien la sigue la toma por de otra persona.
    guardarCreacion("testnet", creacion(), a);
    expect(creacionGuardada("testnet", a)).toEqual(creacion());
    expect(creacionGuardada("testnet", a)).not.toHaveProperty("sujeto");
    // Un resumen roto (mayúsculas, corto, otro tipo o el sub en claro) no se guarda ni se lee, pero la creación sigue.
    for (const roto of ["AB".repeat(32), "ab".repeat(31), 7, "108843210987654321098"]) {
      expect(creacionValida(creacion({ sujeto: roto as string })), String(roto)).toEqual(creacion());
      a.datos.set(claveDe("testnet", "creacion"), JSON.stringify(creacion({ sujeto: roto as string })));
      expect(creacionGuardada("testnet", a), String(roto)).toEqual(creacion());
    }
  });

  it("lo guardado no trae token ni sesión, aunque se los pasen", () => {
    const a = almacen();
    guardarCreacion("testnet", { ...creacion(), token: "eyJ.token.x", sesion: "tk1.s.m" } as CreacionGuardada, a);
    const texto = a.datos.get(claveDe("testnet", "creacion")) ?? "";
    expect(Object.keys((JSON.parse(texto) as object[])[0] ?? {}).sort()).toEqual(["authenticatorData", "clientDataJSON", "credentialId", "etiqueta", "hora", "publicKey"]);
    // Con el resumen de quién la empezó, solo se suma ese campo.
    guardarCreacion("testnet", { ...creacion({ sujeto: "cd".repeat(32) }), sub: "108843210987654321098", correo: "ana@example.com" } as CreacionGuardada, a);
    const conSujeto = a.datos.get(claveDe("testnet", "creacion")) ?? "";
    expect(Object.keys((JSON.parse(conSujeto) as object[])[0] ?? {}).sort()).toEqual(["authenticatorData", "clientDataJSON", "credentialId", "etiqueta", "hora", "publicKey", "sujeto"]);
    for (const nada of ["108843210987654321098", "@"]) expect(conSujeto).not.toContain(nada);
  });
});

describe("la creación a medias, una por persona", () => {
  const de = (n: number, o: Partial<CreacionGuardada> = {}): CreacionGuardada => ({
    credentialId: aBase64url(hash(texto(`credencial-${n}`)).slice(0, 20)),
    publicKey: aBase64url(p256.getPublicKey(hash(texto(`llave-${n}`)), false)),
    etiqueta: "celular",
    clientDataJSON: aBase64url(texto("{}")),
    authenticatorData: aBase64url(new Uint8Array(37)),
    hora: 1_000 + n,
    sujeto: String(n).padStart(2, "0").repeat(32),
    ...o,
  });

  it("la de una persona no pisa la de otra, y la nueva de la misma reemplaza la suya", () => {
    const a = almacen();
    guardarCreacion("testnet", de(1), a);
    guardarCreacion("testnet", de(2), a);
    expect(creacionesGuardadas("testnet", a, 2_000)).toEqual([de(1), de(2)]);
    const otraDeUno = de(3, { sujeto: de(1).sujeto as string });
    guardarCreacion("testnet", otraDeUno, a);
    expect(creacionesGuardadas("testnet", a, 2_000)).toEqual([de(2), otraDeUno]);
    // La passkey que se dejó de seguir quedó en el aparato: se le avisa a su persona.
    expect(huerfanaAnotada("testnet", a, 2_000, de(1).sujeto)).toMatchObject({ codigo: "reemplazada", creada: 1_001 });
    expect(huerfanaAnotada("testnet", a, 2_000, de(2).sujeto)).toBeNull();
    // Olvidar la de un par deja las demás.
    expect(olvidarCreacion("testnet", a, de(2))).toEqual(de(2));
    expect(creacionesGuardadas("testnet", a, 2_000)).toEqual([otraDeUno]);
  });

  it("recuerda pocas: con más personas se deja la más vieja, y su passkey queda anotada a su nombre", () => {
    const a = almacen();
    for (let i = 1; i <= MAX_CREACIONES + 1; i++) guardarCreacion("testnet", de(i), a);
    expect(creacionesGuardadas("testnet", a, 2_000)).toHaveLength(MAX_CREACIONES);
    expect(huerfanaAnotada("testnet", a, 2_000, de(1).sujeto)).toMatchObject({ codigo: "reemplazada" });
  });

  it("vence cada una por su lado", () => {
    const a = almacen();
    guardarCreacion("testnet", de(1), a);
    guardarCreacion("testnet", de(2, { hora: 1_000 + VIDA_DE_LA_CREACION_MS }), a);
    const ahora = 1_500 + VIDA_DE_LA_CREACION_MS;
    expect(creacionesGuardadas("testnet", a, ahora).map((c) => c.sujeto)).toEqual([de(2).sujeto]);
    expect(huerfanaAnotada("testnet", a, ahora, de(1).sujeto)).toMatchObject({ codigo: "vencida" });
  });
});

describe("la passkey sin cuenta, por red", () => {
  it("se anota con la hora y el código, nada más, y vale 7 días", () => {
    const a = almacen();
    const hoy = Date.now();
    anotarHuerfana("testnet", { hora: hoy, codigo: "registro" }, a);
    expect(huerfanaAnotada("testnet", a, hoy)).toEqual({ hora: hoy, codigo: "registro" });
    expect(huerfanaAnotada("mainnet", a, hoy)).toBeNull();
    expect(JSON.parse(a.datos.get(claveDe("testnet", "huerfana")) ?? "{}")).toEqual([{ hora: hoy, codigo: "registro" }]);
    expect(huerfanaAnotada("testnet", a, hoy + VIDA_DE_LA_CREACION_MS)).not.toBeNull();
    expect(huerfanaAnotada("testnet", a, hoy + VIDA_DE_LA_CREACION_MS + 1)).toBeNull();
    expect(a.datos.has(claveDe("testnet", "huerfana"))).toBe(false);
  });

  it("lo que la distingue (cuándo se creó y los últimos 4 de su credencial) se guarda y se lee solo con su forma", () => {
    const a = almacen();
    anotarHuerfana("testnet", { hora: 5, codigo: "otra-pestana", creada: 4, fin: "aB-_" }, a);
    expect(huerfanaAnotada("testnet", a, 5)).toEqual({ hora: 5, codigo: "otra-pestana", creada: 4, fin: "aB-_" });
    // Un detalle sin forma no se guarda, pero la passkey sin cuenta igual queda anotada.
    for (const [creada, fin] of [
      [4.5, "abcde"],
      [-1, "ab c"],
      [Number.NaN, "abc"],
      ["4", 1234],
    ] as const) {
      const b = almacen();
      anotarHuerfana("testnet", { hora: 5, codigo: "otra-pestana", creada, fin } as never, b);
      expect(JSON.parse(b.datos.get(claveDe("testnet", "huerfana")) ?? "{}"), String(fin)).toEqual([{ hora: 5, codigo: "otra-pestana" }]);
    }
    // Uno roto escrito a mano tampoco se lee (escrito como antes, un solo objeto).
    a.datos.set(claveDe("testnet", "huerfana"), JSON.stringify({ hora: 5, codigo: "tarde", creada: "ayer", fin: "<b>x" }));
    expect(huerfanaAnotada("testnet", a, 5)).toEqual({ hora: 5, codigo: "tarde" });
  });

  it("se olvida, y lo roto se ignora", () => {
    const a = almacen();
    anotarHuerfana("testnet", { hora: 5, codigo: "rp" }, a);
    olvidarHuerfana("testnet", a);
    expect(huerfanaAnotada("testnet", a, 5)).toBeNull();
    for (const roto of ["{roto", "[]", JSON.stringify({ hora: "5", codigo: "rp" }), JSON.stringify({ hora: 5, codigo: "Ana" })]) {
      a.datos.set(claveDe("testnet", "huerfana"), roto);
      expect(huerfanaAnotada("testnet", a, 5), roto).toBeNull();
    }
    // Un código con otra forma (un nombre, por ejemplo) no se anota.
    const b = almacen();
    anotarHuerfana("testnet", { hora: 5, codigo: "Sorteos de Ana" }, b);
    expect(b.datos.size).toBe(0);
  });

  it("cada una con su sujeto: el aviso solo para ese sujeto, y la de otra persona no se pierde", () => {
    const ANA = "a1".repeat(32);
    const BRUNO = "b2".repeat(32);
    const a = almacen();
    anotarHuerfana("testnet", { hora: 10, codigo: "registro", sujeto: ANA }, a);
    anotarHuerfana("testnet", { hora: 11, codigo: "tarde", creada: 11, fin: "abcd", sujeto: BRUNO }, a);
    expect(huerfanaAnotada("testnet", a, 12, ANA)).toEqual({ hora: 10, codigo: "registro", sujeto: ANA });
    expect(huerfanaAnotada("testnet", a, 12, BRUNO)).toEqual({ hora: 11, codigo: "tarde", creada: 11, fin: "abcd", sujeto: BRUNO });
    expect(huerfanaAnotada("testnet", a, 12, "c3".repeat(32))).toBeNull();
    // Otra de Ana se suma a la suya, sin tocar la de Bruno.
    anotarHuerfana("testnet", { hora: 13, codigo: "otra-pestana", sujeto: ANA }, a);
    expect(huerfanasAnotadas("testnet", a, 14).map((h) => [h.codigo, h.sujeto])).toEqual([
      ["registro", ANA],
      ["tarde", BRUNO],
      ["otra-pestana", ANA],
    ]);
    // Olvidar las de Bruno deja las de Ana, también con el reloj de la página corrido.
    olvidarHuerfana("testnet", a, BRUNO);
    expect(huerfanasAnotadas("testnet", a, 14).map((h) => h.sujeto)).toEqual([ANA, ANA]);
    // Cada una vence por su cuenta.
    anotarHuerfana("testnet", { hora: 20 + VIDA_DE_LA_CREACION_MS, codigo: "registro", sujeto: BRUNO }, a);
    expect(huerfanasAnotadas("testnet", a, 20 + VIDA_DE_LA_CREACION_MS).map((h) => h.sujeto)).toEqual([BRUNO]);
    // Un sujeto sin forma no se guarda: la anotación queda sin dueño, y no se le muestra a nadie que pregunte por uno.
    const b = almacen();
    anotarHuerfana("testnet", { hora: 5, codigo: "registro", sujeto: "108843210987654321098" }, b);
    expect(JSON.parse(b.datos.get(claveDe("testnet", "huerfana")) ?? "{}")).toEqual([{ hora: 5, codigo: "registro" }]);
    expect(huerfanaAnotada("testnet", b, 5, ANA)).toBeNull();
    // Se recuerdan hasta 8 personas: con más, se deja la más vieja.
    expect(MAX_HUERFANAS).toBe(8);
    const c = almacen();
    for (let i = 0; i < 10; i++) anotarHuerfana("testnet", { hora: 100 + i, codigo: "registro", sujeto: String(i).repeat(64) }, c);
    expect(huerfanasAnotadas("testnet", c, 110).map((h) => h.hora)).toEqual([102, 103, 104, 105, 106, 107, 108, 109]);
  });

  it("varias de la misma persona: la segunda no pisa a la primera, la misma passkey se reemplaza en su lugar, hasta 3 por persona, y se avisan y se olvidan de a una, la más vieja primero", () => {
    const ANA = "a1".repeat(32);
    const BRUNO = "b2".repeat(32);
    expect(MAX_HUERFANAS_POR_PERSONA).toBe(3);
    const a = almacen();
    const deAna = (n: number, o: Partial<HuerfanaAnotada> = {}): HuerfanaAnotada => ({ hora: 100 + n, codigo: "registro", creada: n, fin: `f${n}x_`, sujeto: ANA, ...o });
    anotarHuerfana("testnet", deAna(1), a);
    anotarHuerfana("testnet", { hora: 101, codigo: "tarde", creada: 50, fin: "brun", sujeto: BRUNO }, a);
    anotarHuerfana("testnet", deAna(2), a);
    // La segunda de Ana no pisó a la primera, y se avisa primero la más vieja.
    expect(huerfanaAnotada("testnet", a, 200, ANA)).toEqual(deAna(1));
    // Lo que la identifica: cuándo se creó y el final de su credencial; sin eso, la hora en que se anotó.
    expect(idDeHuerfana(deAna(1))).toBe("1.f1x_");
    expect(idDeHuerfana({ hora: 7, codigo: "registro", creada: 3 })).toBe("3.");
    expect(idDeHuerfana({ hora: 7, codigo: "registro" })).toBe("h7");
    // La misma passkey otra vez se reemplaza en su lugar: sigue siendo la más vieja.
    anotarHuerfana("testnet", deAna(1, { hora: 150, codigo: "tarde" }), a);
    expect(huerfanasAnotadas("testnet", a, 200).filter((h) => h.sujeto === ANA).map((h) => [h.creada, h.codigo])).toEqual([
      [1, "tarde"],
      [2, "registro"],
    ]);
    // Hasta 3 por persona: con la cuarta se deja de recordar su más vieja, y la de Bruno queda.
    anotarHuerfana("testnet", deAna(3), a);
    anotarHuerfana("testnet", deAna(4), a);
    expect(huerfanasAnotadas("testnet", a, 200).filter((h) => h.sujeto === ANA).map((h) => h.creada)).toEqual([2, 3, 4]);
    expect(huerfanaAnotada("testnet", a, 200, BRUNO)?.fin).toBe("brun");
    // Se olvidan de a una: la que se avisó, y la siguiente pasa a ser la del aviso.
    olvidarHuerfana("testnet", a, ANA, idDeHuerfana(deAna(2)));
    expect(huerfanaAnotada("testnet", a, 200, ANA)?.creada).toBe(3);
    expect(huerfanasAnotadas("testnet", a, 200).filter((h) => h.sujeto === ANA)).toHaveLength(2);
    // Un id que no es de Ana no olvida nada de ella, aunque sea el de una de Bruno.
    olvidarHuerfana("testnet", a, ANA, "50.brun");
    expect(huerfanasAnotadas("testnet", a, 200)).toHaveLength(3);
  });

  it("una anotación de antes, sin sujeto, no se le muestra a nadie y no se borra al anotar otra", () => {
    const ANA = "a1".repeat(32);
    const a = almacen();
    a.datos.set(claveDe("testnet", "huerfana"), JSON.stringify({ hora: 5, codigo: "registro" }));
    expect(huerfanaAnotada("testnet", a, 6, ANA)).toBeNull();
    // Olvidar la de Ana no la toca.
    olvidarHuerfana("testnet", a, ANA);
    expect(a.datos.get(claveDe("testnet", "huerfana"))).toBe(JSON.stringify({ hora: 5, codigo: "registro" }));
    // Anotar la de Ana la conserva al lado.
    anotarHuerfana("testnet", { hora: 6, codigo: "tarde", sujeto: ANA }, a);
    expect(huerfanasAnotadas("testnet", a, 7)).toEqual([
      { hora: 5, codigo: "registro" },
      { hora: 6, codigo: "tarde", sujeto: ANA },
    ]);
    expect(huerfanaAnotada("testnet", a, 7, ANA)?.codigo).toBe("tarde");
  });
});

describe("qué cuenta abre un Google, según lo último que dijo el portero", () => {
  const [GOOGLE, CUENTA, OTRO] = ["1".repeat(64), "2".repeat(64), "3".repeat(64)] as [string, string, string];

  it("sin nada anotado es el suyo. Anotado, el de la cuenta, por red, y si la unión se deshace vuelve al suyo", () => {
    const a = almacen();
    expect(sujetoDeLaCuenta("mainnet", GOOGLE, a)).toBe(GOOGLE);
    expect(sujetoDeLaCuenta("mainnet", null, a)).toBeNull();
    anotarUnida("mainnet", GOOGLE, undefined, a);
    expect(a.datos.size).toBe(0);
    anotarUnida("mainnet", GOOGLE, CUENTA, a);
    expect(sujetoDeLaCuenta("mainnet", GOOGLE, a)).toBe(CUENTA);
    expect(sujetoDeLaCuenta("mainnet", OTRO, a)).toBe(OTRO);
    expect(sujetoDeLaCuenta("testnet", GOOGLE, a)).toBe(GOOGLE);
    anotarUnida("mainnet", GOOGLE, undefined, a);
    expect(sujetoDeLaCuenta("mainnet", GOOGLE, a)).toBe(GOOGLE);
    expect(a.datos.size).toBe(0);
  });

  it("recuerda doce como mucho, y lo que no tiene la forma se ignora", () => {
    const a = almacen();
    const de = (i: number) => i.toString(16).padStart(64, "0");
    for (let i = 1; i <= 13; i++) anotarUnida("mainnet", de(i), CUENTA, a);
    expect(sujetoDeLaCuenta("mainnet", de(1), a)).toBe(de(1));
    expect(sujetoDeLaCuenta("mainnet", de(2), a)).toBe(CUENTA);
    for (const roto of ["{", "{}", "[1]", JSON.stringify([[GOOGLE, "ana"]])]) {
      a.datos.set(claveDe("mainnet", "unidas"), roto);
      expect(sujetoDeLaCuenta("mainnet", GOOGLE, a), roto).toBe(GOOGLE);
    }
  });
});

describe("el desbloqueo lento, también por red", () => {
  it("más de 20 s es lento, y cada red guarda el suyo", () => {
    const a = almacen();
    expect(ultimoDesbloqueoLento("mainnet", a)).toBe(false);
    anotarDesbloqueo("mainnet", 25_000, a);
    expect(ultimoDesbloqueoLento("mainnet", a)).toBe(true);
    expect(ultimoDesbloqueoLento("testnet", a)).toBe(false);
    anotarDesbloqueo("mainnet", 20_000, a);
    expect(ultimoDesbloqueoLento("mainnet", a)).toBe(false);
    anotarDesbloqueo("mainnet", -5, a);
    expect(ultimoDesbloqueoLento("mainnet", a)).toBe(false);
    // Solo el tiempo, redondeado.
    anotarDesbloqueo("testnet", 21_234, a);
    expect(a.datos.get(claveDe("testnet", "desbloqueo"))).toBe("21200");
  });
});
