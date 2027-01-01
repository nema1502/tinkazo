import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Address, StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { CABECERA_CASO, casosDe, crearPorteroFalso, origenPermitido as origenDelFalso, servirPorteroFalso } from "../../scripts/lib/portero-falso.mjs";
import { cors as corsDelPortero, origenPermitido as origenDelPortero } from "../../workers/patrocinio/src/http";
import {
  ERRORES,
  ESTADOS_REGALO,
  MAX_CUERPO,
  MOTIVOS,
  NOMBRES_DE_RUTAS,
  RUTAS,
  type Motivo,
  type RutaLlave,
  aBase64url,
  deBase64url,
  esBase64,
  esBase64url,
  esHash,
  esNonce,
  esNumeroDeSorteo,
  esSesion,
  problemaDeRespuesta,
  pudoSalir,
  revisarCuerpo,
  revisarEncabezado,
  rutaDeCamino,
  sesionDeCabecera,
  validarConsultaSello,
  validarPedido,
} from "./contrato-portero";

/**
 * El contrato de las rutas de la llave: sus formatos y validadores, la tabla ERRORES contra lo que dice el contrato escrito, y
 * la tanda del contrato contra el portero de mentira (cada caso de cada ruta tiene que salir con la forma del contrato).
 */

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const C = StrKey.encodeContract(hash(texto("contrato-cuenta")));
const OTRA_C = StrKey.encodeContract(hash(texto("contrato-otra")));
const CONTRATO_SORTEO = StrKey.encodeContract(hash(texto("contrato-sorteo")));
const TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lu";
const SESION = `tk1.${aBase64url(texto('{"v":1}'))}.${aBase64url(hash(texto("mac")))}`;
/** El punto generador de P-256 sin comprimir: una llave válida. */
const LLAVE = aBase64url(Uint8Array.from("046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5".match(/../g) ?? [], (x) => parseInt(x, 16)));
const CREDENCIAL = aBase64url(hash(texto("credencial")).slice(0, 16));
const DATOS_AUTENTICADOR = aBase64url(new Uint8Array(37).fill(5));
const JSON_CLIENTE = aBase64url(texto('{"type":"webauthn.create"}'));
/** Un token del proveedor de cuentas, por su forma: lo que el sitio manda a unir. */
const DEL_PROVEEDOR = "pollar-token-de-prueba-1234567890";

function entradaDe(cuenta: string, nonce: bigint): string {
  const args = [xdr.ScVal.scvAddress(Address.fromString(cuenta).toScAddress()), xdr.ScVal.scvBytes(new Uint8Array(32)), xdr.ScVal.scvU32(10), xdr.ScVal.scvU32(1), xdr.ScVal.scvU64(1n), xdr.ScVal.scvString("")];
  const invocacion = new xdr.InvokeContractArgs({ contractAddress: Address.fromString(CONTRATO_SORTEO).toScAddress(), functionName: "seal", args });
  const raiz = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invocacion), subInvocations: [] });
  const credenciales = new xdr.SorobanAddressCredentials({ address: Address.fromString(cuenta).toScAddress(), nonce, signatureExpirationLedger: 100, signature: xdr.ScVal.scvVoid() });
  return new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales), rootInvocation: raiz }).toXdr("base64");
}
const FUNC = xdr.HostFunction.hostFunctionTypeInvokeContract(
  new xdr.InvokeContractArgs({ contractAddress: Address.fromString(CONTRATO_SORTEO).toScAddress(), functionName: "seal", args: [] }),
).toXdr("base64");
const AUTH = entradaDe(C, -42n);

/** Un pedido bien armado de cada ruta. */
const CUERPOS: Record<RutaLlave, unknown> = {
  desafio: { proposito: "crear" },
  entrar: { token: TOKEN },
  estado: null,
  regalo: {},
  crear: { token: TOKEN, credentialId: CREDENCIAL, publicKey: LLAVE, clientDataJSON: JSON_CLIENTE, authenticatorData: DATOS_AUTENTICADOR, etiqueta: "celular" },
  perdida: { token: TOKEN, cuenta: C },
  "cerrar-sesiones": {},
  sellar: { cuenta: C, func: FUNC, auth: AUTH },
  sello: null,
  unir: { pollar: DEL_PROVEEDOR },
  cupon: { cupon: "ABCD-EFGH-JKMN" },
  orden: { producto: "p10" },
  pago: { orden: "ABCD2345" },
  comprado: null,
  permiso: { cuenta: C, func: FUNC, auth: AUTH },
};

describe("los formatos", () => {
  it("base64url: ida y vuelta, y solo la forma canónica sin relleno", () => {
    for (const largo of [1, 2, 3, 16, 32, 65]) {
      const b = hash(texto(`x${largo}`)).slice(0, Math.min(largo, 32));
      expect(deBase64url(aBase64url(b))).toEqual(b);
    }
    expect(deBase64url("AQ")).toEqual(Uint8Array.of(1));
    expect(deBase64url("")).toEqual(new Uint8Array(0));
    for (const malo of ["AQ==", "A+", "A/", "AR", "A", "AQ ", "é"]) expect(deBase64url(malo), malo).toBeNull();
    expect(deBase64url(17)).toBeNull();
    expect(esBase64url("", 1)).toBe(false);
    expect(esBase64url(CREDENCIAL, 1, 16)).toBe(true);
    expect(esBase64url(CREDENCIAL, 1, 15)).toBe(false);
  });

  it("base64 estándar: con relleno y canónico", () => {
    expect(esBase64("AQ==")).toBe(true);
    expect(esBase64(FUNC)).toBe(true);
    for (const malo of ["AQ", "AR==", "A-==", "A_==", "", "AQ==AQ==", 5]) expect(esBase64(malo), String(malo)).toBe(false);
    expect(esBase64("AQID", 4)).toBe(false);
  });

  it("hash, nonce y número de sorteo", () => {
    expect(esHash("a".repeat(64))).toBe(true);
    for (const malo of ["A".repeat(64), "a".repeat(63), "g".repeat(64), 0]) expect(esHash(malo)).toBe(false);
    for (const bueno of ["0", "1", "-1", "9223372036854775807", "-9223372036854775808"]) expect(esNonce(bueno), bueno).toBe(true);
    for (const malo of ["01", "-0", "+1", "9223372036854775808", "-9223372036854775809", "1.5", " 1", "", 1]) expect(esNonce(malo), String(malo)).toBe(false);
    expect(esNumeroDeSorteo("18446744073709551615")).toBe(true);
    for (const malo of ["18446744073709551616", "-1", "01", 17]) expect(esNumeroDeSorteo(malo), String(malo)).toBe(false);
  });

  it("la sesión: solo tk1 con su forma, y un token del proveedor no se parsea", () => {
    expect(esSesion(SESION)).toBe(true);
    expect(sesionDeCabecera(`Bearer ${SESION}`)).toBe(SESION);
    for (const mala of [null, "", SESION, `bearer ${SESION}`, `Bearer ${TOKEN}`, "Bearer tk1.", `Bearer ${SESION}x`, `Bearer tk2${SESION.slice(3)}`]) expect(sesionDeCabecera(mala), String(mala)).toBeNull();
  });
});

describe("lo que piden las rutas", () => {
  it("cada cuerpo bueno pasa y devuelve solo sus campos", () => {
    for (const ruta of NOMBRES_DE_RUTAS) {
      if (ruta === "sello") continue;
      const v = validarPedido(ruta, CUERPOS[ruta]);
      expect(v.ok, ruta).toBe(true);
      if (v.ok) expect(v.valor, ruta).toEqual(CUERPOS[ruta]);
    }
  });

  it("un campo de más, uno de menos o uno mal escrito no pasa", () => {
    for (const ruta of NOMBRES_DE_RUTAS) {
      const cuerpo = CUERPOS[ruta];
      if (cuerpo === null) continue;
      expect(validarPedido(ruta, { ...(cuerpo as object), otro: 1 }).ok, `${ruta} con otro`).toBe(false);
      for (const clave of Object.keys(cuerpo as object)) {
        const sin = { ...(cuerpo as Record<string, unknown>) };
        delete sin[clave];
        // Crear sin el token de Google pasa la forma: lo reemplaza la sesión recién hecha (la mira el portero).
        expect(validarPedido(ruta, sin).ok, `${ruta} sin ${clave}`).toBe(ruta === "crear" && clave === "token");
        expect(validarPedido(ruta, { ...(cuerpo as object), [clave]: 7 }).ok, `${ruta} con ${clave} numérico`).toBe(false);
      }
    }
    expect(validarPedido("desafio", { proposito: "otro" }).ok).toBe(false);
    expect(validarPedido("crear", { ...(CUERPOS.crear as object), etiqueta: "tablet" }).ok).toBe(false);
    expect(validarPedido("crear", { ...(CUERPOS.crear as object), credentialId: `${CREDENCIAL}=` }).ok).toBe(false);
    expect(validarPedido("perdida", { token: TOKEN, cuenta: StrKey.encodeEd25519PublicKey(hash(texto("g"))) }).ok).toBe(false);
    expect(validarPedido("sellar", { cuenta: C, func: FUNC, auth: AUTH.slice(1) }).ok).toBe(false);
    expect(validarPedido("sellar", { cuenta: C, func: "A-B_", auth: AUTH }).ok).toBe(false);
    expect(validarPedido("entrar", { token: "no-es-un-jwt" }).ok).toBe(false);
    for (const raro of [[], "texto", 3, null]) expect(validarPedido("regalo", raro).ok, JSON.stringify(raro)).toBe(false);
  });

  it("lo que tiene su propio motivo no es de forma: una credencial de 192 bytes o una llave de 64 pasan la forma", () => {
    const larga = aBase64url(new Uint8Array(192).fill(1));
    expect(validarPedido("crear", { ...(CUERPOS.crear as object), credentialId: larga }).ok).toBe(true);
    expect(validarPedido("crear", { ...(CUERPOS.crear as object), publicKey: aBase64url(new Uint8Array(64).fill(4)) }).ok).toBe(true);
    // Pero no una de más de 1023, el tope de WebAuthn.
    expect(validarPedido("crear", { ...(CUERPOS.crear as object), credentialId: aBase64url(new Uint8Array(1024).fill(1)) }).ok).toBe(false);
  });

  it("la consulta del sello: cuenta C y nonce, sin claves repetidas ni de más", () => {
    expect(validarConsultaSello(new URLSearchParams({ cuenta: C, nonce: "-5" })).ok).toBe(true);
    expect(validarConsultaSello(new URLSearchParams(`cuenta=${C}&nonce=1&nonce=2`)).ok).toBe(false);
    expect(validarConsultaSello(new URLSearchParams({ cuenta: C, nonce: "1", otra: "x" })).ok).toBe(false);
    // Las claves que en un objeto común tocan el prototipo cuentan como claves de más.
    for (const rara of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      expect(validarConsultaSello(new URLSearchParams(`cuenta=${C}&nonce=1&${rara}=x`)).ok, rara).toBe(false);
      expect(revisarCuerpo("sello", null, new URLSearchParams(`cuenta=${C}&nonce=1&${rara}=x`)).ok, rara).toBe(false);
    }
    expect(validarConsultaSello(new URLSearchParams({ cuenta: C, nonce: "01" })).ok).toBe(false);
    expect(validarConsultaSello(new URLSearchParams({ cuenta: "G", nonce: "1" })).ok).toBe(false);
    expect(validarConsultaSello({ cuenta: C, nonce: "1" }).ok).toBe(true);
  });

  it("las rutas: quince, en su orden, con su método y su sesión", () => {
    // El orden es el de su número: unir es la 10, el cupón, la orden y el pago la 11 a la 13, lo que se atiende la 14 y el permiso por horas la 15.
    expect(NOMBRES_DE_RUTAS).toEqual(["desafio", "entrar", "estado", "regalo", "crear", "perdida", "cerrar-sesiones", "sellar", "sello", "unir", "cupon", "orden", "pago", "comprado", "permiso"]);
    expect(NOMBRES_DE_RUTAS.filter((r) => RUTAS[r].metodo === "GET").sort()).toEqual(["comprado", "estado", "sello"]);
    expect(NOMBRES_DE_RUTAS.filter((r) => RUTAS[r].sesion === true).sort()).toEqual(["cerrar-sesiones", "cupon", "estado", "orden", "pago", "permiso", "regalo", "unir"]);
    expect(NOMBRES_DE_RUTAS.filter((r) => RUTAS[r].sesion === "opcional")).toEqual(["crear"]);
    // Issue 850: sellar no exige sesión ni rechaza una rara. Solo la usa un sello firmado con el permiso por horas.
    expect(NOMBRES_DE_RUTAS.filter((r) => RUTAS[r].sesion === "si-viene")).toEqual(["sellar"]);
    const conCabecera = (autorizacion: string | null) => revisarEncabezado({ metodo: "POST", camino: "/v1/llave/sellar", origen: SITIO, autorizacion, largoDeclarado: null }, () => true);
    expect(conCabecera(null)).toEqual({ ok: true, ruta: "sellar", sesion: null });
    expect(conCabecera("Bearer otra-cosa")).toEqual({ ok: true, ruta: "sellar", sesion: null });
    expect(conCabecera(`Bearer ${SESION}`)).toEqual({ ok: true, ruta: "sellar", sesion: SESION });
    expect(rutaDeCamino("/v1/llave/crear")).toBe("crear");
    for (const malo of ["/v1/llave/", "/v1/llave/crear/", "/v1/llave/toString", "/v1/llave/__proto__", "/v1/alta/crear"]) expect(rutaDeCamino(malo), malo).toBeNull();
  });
});

/**
 * Lo que dice el contrato escrito, motivo por motivo: el estado de cada error y en qué rutas sale. Es una copia a mano a
 * propósito: si la tabla del código se mueve sola, esta prueba lo nota.
 */
const ESTADO_EN_EL_CONTRATO: Record<Motivo, number> = {
  cuerpo: 400,
  forma: 400,
  "no-existe": 404,
  metodo: 405,
  origen: 403,
  ip: 429,
  apagado: 503,
  interno: 500,
  token: 401,
  bloqueada: 403,
  google: 503,
  sesion: 401,
  freno: 429,
  ajena: 403,
  "sin-llave": 404,
  creando: 409,
  "falta-codigo": 409,
  "no-permitida": 400,
  "de-otra-persona": 409,
  "tope-persona": 429,
  "tope-crear": 429,
  bolsa: 503,
  archivado: 503,
  ocupado: 503,
  red: 502,
  "fallo-en-red": 502,
  vencimiento: 400,
  firma: 400,
  fallaria: 400,
  "sin-sorteos": 402,
  "llave-desconocida": 403,
  "llave-perdida": 403,
  "cuenta-alterada": 409,
  "firma-vieja": 409,
  "ronda-cerca": 409,
  "nonce-repetido": 409,
  "en-curso": 409,
  "cupo-mes": 429,
  evento: 409,
  "otra-cuenta": 409,
  "union-ocupada": 409,
  pollar: 502,
  "cupon-no-existe": 404,
  "cupon-vencido": 410,
  "cupon-anulado": 410,
  "cupon-usado": 409,
  "lote-usado": 409,
  intentos: 429,
  producto: 400,
  "venta-pausada": 503,
  "fuera-del-piloto": 503,
  orden: 404,
  "orden-cerrada": 410,
};
const PROPIOS_EN_EL_CONTRATO: Record<RutaLlave, Motivo[]> = {
  desafio: [],
  entrar: ["token", "bloqueada", "google", "falta-codigo"],
  estado: ["sesion"],
  regalo: ["freno", "sesion"],
  crear: ["sesion", "no-permitida", "token", "google", "bloqueada", "de-otra-persona", "tope-persona", "tope-crear", "bolsa", "archivado", "ocupado", "red", "fallo-en-red", "falta-codigo"],
  perdida: ["token", "google", "ajena", "sin-llave", "bloqueada", "creando", "falta-codigo"],
  "cerrar-sesiones": ["sesion"],
  // 9-dic (paquete D): `bloqueada`, la persona dueña de la cuenta está bloqueada.
  sellar: ["no-permitida", "vencimiento", "firma", "fallaria", "sin-sorteos", "llave-desconocida", "llave-perdida", "cuenta-alterada", "firma-vieja", "ronda-cerca", "nonce-repetido", "en-curso", "cupo-mes", "evento", "bolsa", "ocupado", "archivado", "red", "bloqueada", "sesion"],
  sello: [],
  unir: ["sesion", "otra-cuenta", "union-ocupada", "pollar", "freno"],
  // 18-dic (#552): lo comprado y el cupón con la llave.
  cupon: ["sesion", "intentos", "cupon-no-existe", "cupon-vencido", "cupon-anulado", "cupon-usado", "lote-usado"],
  orden: ["sesion", "producto", "venta-pausada", "fuera-del-piloto", "bolsa"],
  pago: ["sesion", "orden", "orden-cerrada", "red"],
  comprado: [],
  // Issue 850: el permiso por horas.
  permiso: ["sesion", "ajena", "no-permitida", "vencimiento", "firma", "firma-vieja", "sin-sorteos", "llave-desconocida", "llave-perdida", "cuenta-alterada", "bloqueada", "tope-persona", "bolsa", "ocupado", "archivado", "red", "fallo-en-red"],
};
const COMUNES: Motivo[] = ["cuerpo", "forma", "no-existe", "metodo", "origen", "ip", "apagado", "interno"];

describe("la tabla ERRORES", () => {
  it("cada motivo sale con el estado que dice el contrato", () => {
    expect(Object.fromEntries(MOTIVOS.map((m) => [m, ERRORES[m].estado]))).toEqual(ESTADO_EN_EL_CONTRATO);
  });

  it("cada ruta contesta los comunes y los suyos, y nada más", () => {
    for (const ruta of NOMBRES_DE_RUTAS) expect([...RUTAS[ruta].errores].sort(), ruta).toEqual([...COMUNES, ...PROPIOS_EN_EL_CONTRATO[ruta]].sort());
    // Ningún motivo de la tabla queda sin ruta.
    const usados = new Set(NOMBRES_DE_RUTAS.flatMap((r) => RUTAS[r].errores));
    expect(MOTIVOS.filter((m) => !usados.has(m))).toEqual([]);
  });

  it("pudo salir: la intención en curso y la falla interna por motivo, y en las tres rutas que mandan, lo que dice el contrato", () => {
    expect(MOTIVOS.filter((m) => ERRORES[m].pudoSalir).sort()).toEqual(["en-curso", "interno"]);
    expect(pudoSalir("crear", 202, {})).toBe(true);
    expect(pudoSalir("crear", 200, {})).toBe(false);
    expect(pudoSalir("crear", 502, { motivo: "red", detalle: "sin-saber" })).toBe(true);
    expect(pudoSalir("crear", 502, { motivo: "red", detalle: "rpc-corte" })).toBe(false);
    expect(pudoSalir("crear", 409, { motivo: "en-curso" })).toBe(false);
    expect(pudoSalir("sellar", 200, {})).toBe(true);
    expect(pudoSalir("sellar", 409, { motivo: "en-curso" })).toBe(true);
    expect(pudoSalir("sellar", 409, { motivo: "ronda-cerca" })).toBe(false);
    expect(pudoSalir("sellar", 502, { motivo: "red", detalle: "sin-saber", nonce: "1" })).toBe(true);
    // El despacho del portero convierte en 500 `interno` cualquier excepción, también una que llega después de mandar: en las
    // dos rutas que mandan, el sitio pregunta antes de repetir nada.
    expect(pudoSalir("sellar", 500, { motivo: "interno" })).toBe(true);
    expect(pudoSalir("crear", 500, { motivo: "interno" })).toBe(true);
    expect(pudoSalir("crear", 503, { motivo: "interno" })).toBe(false);
    expect([pudoSalir("permiso", 200, {}), pudoSalir("permiso", 500, { motivo: "interno" }), pudoSalir("permiso", 502, { motivo: "red", detalle: "sin-saber" }), pudoSalir("permiso", 502, { motivo: "red", detalle: "control" })]).toEqual([true, true, true, false]);
    for (const ruta of NOMBRES_DE_RUTAS.filter((r) => r !== "crear" && r !== "sellar" && r !== "permiso")) {
      expect(pudoSalir(ruta, 200, {}), ruta).toBe(false);
      expect(pudoSalir(ruta, 500, { motivo: "interno" }), ruta).toBe(false);
    }
  });

  it("se repite solo lo que no cambia nada al repetirse, y la salida es una de las seis", () => {
    expect(MOTIVOS.filter((m) => ERRORES[m].reintentable).sort()).toEqual(["google", "interno", "ip", "ocupado", "red"]);
    for (const m of MOTIVOS) expect(["reintentar", "otra-forma", "esperar", "entrar", "preparar", "ayuda"], m).toContain(ERRORES[m].salida);
    // Lo que pide otra entrada con Google ofrece entrar.
    expect(ERRORES.token.salida).toBe("entrar");
    expect(ERRORES.sesion.salida).toBe("entrar");
  });
});

describe("las respuestas, a mano", () => {
  const nacimiento = { hash: "a".repeat(64), hashInterno: "b".repeat(64), ledger: 5, sobre: "AQ==" };
  const activa = { credentialId: CREDENCIAL, cuenta: C, publicKey: LLAVE, rpId: "tinkazo.app", estado: "activa", etiqueta: "celular", creada: 1, nacimiento };
  const estado = (llaves: unknown[]) => ({ llaves, sorteos: { quedan: 1, venceProximo: null }, cupoMes: { sellos: 0, max: 20, liberaEn: 9 }, regalo: { estado: "dado" }, topes: { activas: 1, maxActivas: 4, puedeCrear: true, proximaEn: null } });

  it("crear contesta con sesión en 200 y en 202, o sin ella (la mirada idempotente fuera del mismo pedido): las dos claves o ninguna", () => {
    const base = { credentialId: CREDENCIAL, cuenta: C, sesion: SESION, vence: 10 };
    expect(problemaDeRespuesta("crear", 200, { estado: "activa", publicKey: LLAVE, nacimiento, ...base })).toBeNull();
    expect(problemaDeRespuesta("crear", 202, { estado: "creando", reintentarEn: 5, ...base })).toBeNull();
    expect(problemaDeRespuesta("crear", 200, { estado: "activa", credentialId: CREDENCIAL, cuenta: C, publicKey: LLAVE, nacimiento })).toBeNull();
    expect(problemaDeRespuesta("crear", 202, { estado: "creando", credentialId: CREDENCIAL, cuenta: C, reintentarEn: 5 })).toBeNull();
    expect(problemaDeRespuesta("crear", 200, { estado: "activa", credentialId: CREDENCIAL, cuenta: C, publicKey: LLAVE, nacimiento, sesion: SESION })).toBe("crear-sesion");
    expect(problemaDeRespuesta("crear", 202, { estado: "creando", credentialId: CREDENCIAL, cuenta: C, reintentarEn: 5, vence: 10 })).toBe("crear-sesion");
    expect(problemaDeRespuesta("crear", 202, { estado: "creando", credentialId: CREDENCIAL, cuenta: C, reintentarEn: 5, sesion: "tk1.malo", vence: 10 })).not.toBeNull();
    expect(problemaDeRespuesta("crear", 200, { estado: "creando", reintentarEn: 5, ...base })).not.toBeNull();
    expect(problemaDeRespuesta("sellar", 202, { estado: "enviado", hash: "a".repeat(64), nonce: "1" })).toBe("202-fuera-de-crear");
  });

  it("entrar: con el sujeto solo si viene bien escrito, y nada más", () => {
    expect(problemaDeRespuesta("entrar", 200, { sesion: SESION, vence: 1 })).toBeNull();
    expect(problemaDeRespuesta("entrar", 200, { sesion: SESION, vence: 1, sujeto: "a".repeat(64) })).toBeNull();
    expect(problemaDeRespuesta("entrar", 200, { sesion: SESION, vence: 1, sujeto: "ana" })).toBe("sesion");
    expect(problemaDeRespuesta("entrar", 409, { motivo: "falta-codigo" })).toBeNull();
  });

  it("crear y perdida: el sujeto va solo con la sesión y bien escrito", () => {
    const sujeto = "a".repeat(64);
    const creando = { estado: "creando", credentialId: CREDENCIAL, cuenta: C, reintentarEn: 5 };
    const activa200 = { estado: "activa", credentialId: CREDENCIAL, cuenta: C, publicKey: LLAVE, nacimiento };
    for (const [estado, base, falla] of [[202, creando, "crear-creando"], [200, activa200, "crear-activa"]] as const) {
      expect(problemaDeRespuesta("crear", estado, { ...base, sesion: SESION, vence: 10, sujeto })).toBeNull();
      expect(problemaDeRespuesta("crear", estado, { ...base, sesion: SESION, vence: 10, sujeto: "ana" })).toBe(falla);
      expect(problemaDeRespuesta("crear", estado, { ...base, sujeto })).toBe(falla);
    }
    const perdida = { estado: "perdida", sesion: SESION, vence: 10 };
    expect(problemaDeRespuesta("perdida", 200, { ...perdida, sujeto })).toBeNull();
    expect(problemaDeRespuesta("perdida", 200, { ...perdida, sujeto: "ana" })).toBe("perdida");
  });

  it("el estado: una activa con nacimiento, una que se crea sin él", () => {
    expect(problemaDeRespuesta("estado", 200, estado([activa, { ...activa, estado: "creando", nacimiento: null }]))).toBeNull();
    expect(problemaDeRespuesta("estado", 200, estado([{ ...activa, nacimiento: null }]))).toBe("llave-nacimiento");
    expect(problemaDeRespuesta("estado", 200, estado([{ ...activa, estado: "creando" }]))).toBe("llave-nacimiento");
    expect(problemaDeRespuesta("estado", 200, estado([{ ...activa, publicKey: CREDENCIAL }]))).toBe("llave-publica");
    expect(problemaDeRespuesta("estado", 200, { ...estado([]), extra: 1 })).toBe("estado");
  });

  it("un error trae su motivo, el estado de la tabla y exactamente sus campos", () => {
    expect(problemaDeRespuesta("sellar", 409, { motivo: "en-curso", nonce: "1", hash: "a".repeat(64), estado: "enviado" })).toBeNull();
    expect(problemaDeRespuesta("sellar", 400, { motivo: "en-curso", nonce: "1", hash: "a".repeat(64), estado: "enviado" })).toBe("estado-distinto");
    expect(problemaDeRespuesta("sellar", 409, { motivo: "en-curso", nonce: "1", hash: "a".repeat(64), estado: "fallo" })).toBe("estado");
    expect(problemaDeRespuesta("sellar", 409, { motivo: "en-curso", nonce: "1", hash: "a".repeat(64), estado: "enviado", pista: 1 })).toBe("campos");
    expect(problemaDeRespuesta("desafio", 401, { motivo: "token", razon: "firma" })).toBe("motivo-de-otra-ruta");
    expect(problemaDeRespuesta("crear", 400, { motivo: "no-permitida", razon: "huella" })).toBe("razon");
    expect(problemaDeRespuesta("sellar", 400, { motivo: "no-permitida", razon: "huella" })).toBeNull();
    expect(problemaDeRespuesta("sellar", 502, { motivo: "red", detalle: "sin-saber" })).toBe("campos");
    expect(problemaDeRespuesta("crear", 502, { motivo: "red", detalle: "sin-saber" })).toBeNull();
    // `fallaria` trae el número del error del contrato, siempre y entero.
    expect(problemaDeRespuesta("sellar", 400, { motivo: "fallaria", codigoContrato: 5 })).toBeNull();
    expect(problemaDeRespuesta("sellar", 400, { motivo: "fallaria" })).toBe("campos");
    expect(problemaDeRespuesta("sellar", 400, { motivo: "fallaria", codigoContrato: "5" })).toBe("codigoContrato");
    expect(problemaDeRespuesta("sellar", 400, { motivo: "fallaria", codigoContrato: 1.5 })).toBe("codigoContrato");
    expect(problemaDeRespuesta("sello", 404, { motivo: "no-existe" })).toBeNull();
    expect(problemaDeRespuesta("sello", 418, { motivo: "te" })).toBe("motivo-desconocido");
    expect(problemaDeRespuesta("sello", 404, "no-existe")).toBe("no-es-objeto");
  });

  it("el regalo cerrado (8-dic): en la ruta 4 como motivo y en el estado como estado del regalo; otro motivo no", () => {
    expect(problemaDeRespuesta("regalo", 200, { dado: false, motivo: "cerrado" })).toBeNull();
    for (const motivo of ["ya", "otro-camino"]) expect(problemaDeRespuesta("regalo", 200, { dado: false, motivo }), motivo).toBeNull();
    expect(problemaDeRespuesta("regalo", 200, { dado: false, motivo: "lleno" })).toBe("regalo");
    expect(problemaDeRespuesta("estado", 200, { ...estado([]), regalo: { estado: "cerrado" } })).toBeNull();
    expect(problemaDeRespuesta("estado", 200, { ...estado([]), regalo: { estado: "lleno" } })).toBe("regalo");
    // Se suma al final: los de antes no cambian de lugar.
    expect(ESTADOS_REGALO).toEqual(["disponible", "dado", "otro-camino", "freno", "cerrado"]);
  });

  it("los gratis de cada mes: en el estado, si es una renovación y el mes; en el freno, el tope; y en el sello sin sorteos, si están para pedir", () => {
    const con = (regalo: unknown, gratisMes?: unknown) => problemaDeRespuesta("estado", 200, { ...estado([]), regalo, ...(gratisMes === undefined ? {} : { gratisMes }) });
    expect(con({ estado: "disponible", renovacion: true }, { mes: "2026-12", faltaMs: 0 })).toBeNull();
    expect(con({ estado: "dado" }, { mes: "2026-12", faltaMs: 31 * 86_400_000 })).toBeNull();
    for (const malo of [{ estado: "disponible", renovacion: false }, { estado: "disponible", renovacion: 1 }, { estado: "disponible", mes: "2026-12" }]) expect(con(malo), JSON.stringify(malo)).toBe("regalo");
    for (const malo of [{ mes: "2026-13", faltaMs: 0 }, { mes: "2026-12" }, { mes: "2026-12", faltaMs: -1 }, { mes: "2026-12", faltaMs: 40 * 86_400_000 }, { mes: "2026-12", faltaMs: 1, tope: 3 }, null, "2026-12"])
      expect(con({ estado: "dado" }, malo), JSON.stringify(malo)).toBe("gratisMes");
    expect(problemaDeRespuesta("regalo", 429, { motivo: "freno", que: "mes" })).toBeNull();
    // El de una misma conexión, que se dice aparte, sigue al lado del tope del mes.
    expect(problemaDeRespuesta("regalo", 429, { motivo: "freno", que: "ip" })).toBeNull();
    expect(problemaDeRespuesta("regalo", 429, { motivo: "freno", que: "conexion" })).toBe("que");
    expect(problemaDeRespuesta("sellar", 402, { motivo: "sin-sorteos", vencieron: 0 })).toBeNull();
    expect(problemaDeRespuesta("sellar", 402, { motivo: "sin-sorteos", vencieron: 0, regalo: true })).toBeNull();
    expect(problemaDeRespuesta("sellar", 402, { motivo: "sin-sorteos", vencieron: 0, regalo: false })).toBe("regalo");
    expect(problemaDeRespuesta("sellar", 402, { motivo: "sin-sorteos", regalo: true })).toBe("campos");
  });

  it("el sello: el número del sorteo con ok, siempre, y fuera de ok solo con ajeno (el sorteo que dejó la entrada en el contrato)", () => {
    expect(problemaDeRespuesta("sello", 200, { estado: "ok", hash: "a".repeat(64), sorteo: "3" })).toBeNull();
    expect(problemaDeRespuesta("sello", 200, { estado: "ok", hash: "a".repeat(64) })).toBe("sello-ok-sin-sorteo");
    expect(problemaDeRespuesta("sello", 200, { estado: "ok" })).toBe("sello-ok-sin-sorteo");
    expect(problemaDeRespuesta("sello", 200, { estado: "enviado", sorteo: "3" })).toBe("sello-sorteo-sin-ok");
    expect(problemaDeRespuesta("sello", 200, { estado: "ajeno", sorteo: "3", venceLedger: 9 })).toBeNull();
    expect(problemaDeRespuesta("sello", 200, { estado: "ajeno", venceLedger: 9 })).toBeNull();
    expect(problemaDeRespuesta("sello", 200, { estado: "devuelto", sorteo: "3", venceLedger: 9 })).toBe("sello-sorteo-sin-ok");
    expect(problemaDeRespuesta("sellar", 200, { estado: "no-recibido", hash: "a".repeat(64), nonce: "1" })).toBe("sellar");
  });

  it("el sello (paquete D): el hash solo con una transacción propia en la red, y sin fila no hay vencimiento", () => {
    const hash = "a".repeat(64);
    for (const estado of ["reservado", "enviado", "fallo"]) {
      expect(problemaDeRespuesta("sello", 200, { estado, hash, venceLedger: 9 }), estado).toBeNull();
      expect(problemaDeRespuesta("sello", 200, { estado, venceLedger: 9 }), estado).toBeNull();
    }
    expect(problemaDeRespuesta("sello", 200, { estado: "ok", hash, sorteo: "3", venceLedger: 9 })).toBeNull();
    for (const estado of ["devuelto", "ajeno"]) {
      expect(problemaDeRespuesta("sello", 200, { estado, venceLedger: 9 }), estado).toBeNull();
      expect(problemaDeRespuesta("sello", 200, { estado, hash, venceLedger: 9 }), estado).toBe("sello-hash-sin-transaccion");
    }
    expect(problemaDeRespuesta("sello", 200, { estado: "no-recibido" })).toBeNull();
    expect(problemaDeRespuesta("sello", 200, { estado: "no-recibido", venceLedger: 9 })).toBe("sello-vence-sin-fila");
    expect(problemaDeRespuesta("sello", 200, { estado: "no-recibido", hash })).toBe("sello-hash-sin-transaccion");
  });

  it("sellar (paquete D): el número del sorteo con ok, y fuera de ok solo con ajeno", () => {
    expect(problemaDeRespuesta("sellar", 200, { estado: "ok", hash: "a".repeat(64), nonce: "1", sorteo: "3" })).toBeNull();
    // Un ok sin el número es del contrato: el sitio pregunta por la ruta 9.
    expect(problemaDeRespuesta("sellar", 200, { estado: "ok", hash: "a".repeat(64), nonce: "1" })).toBeNull();
    expect(problemaDeRespuesta("sellar", 200, { estado: "ajeno", hash: "a".repeat(64), nonce: "1", sorteo: "3" })).toBeNull();
    for (const estado of ["reservado", "enviado", "fallo", "devuelto"]) {
      expect(problemaDeRespuesta("sellar", 200, { estado, hash: "a".repeat(64), nonce: "1", sorteo: "3" }), estado).toBe("sellar-sorteo-sin-ok");
      expect(problemaDeRespuesta("sellar", 200, { estado, hash: "a".repeat(64), nonce: "1" }), estado).toBeNull();
    }
    expect(problemaDeRespuesta("sellar", 200, { estado: "ajeno", hash: "a".repeat(64), nonce: "1" })).toBeNull();
    expect(problemaDeRespuesta("sellar", 403, { motivo: "bloqueada" })).toBeNull();
  });
});

describe("la capa común", () => {
  const permitido = (o: string | null) => o === "http://localhost:4173";
  const enc = (o: Partial<Parameters<typeof revisarEncabezado>[0]> = {}) =>
    revisarEncabezado({ metodo: "POST", camino: "/v1/llave/desafio", origen: "http://localhost:4173", autorizacion: null, largoDeclarado: null, ...o }, permitido);

  it("en este orden: ruta, método, origen, largo declarado y forma de la sesión", () => {
    expect(enc()).toEqual({ ok: true, ruta: "desafio", sesion: null });
    expect(enc({ camino: "/v1/llave/nada", metodo: "PUT", origen: null })).toMatchObject({ ok: false, estado: 404, cuerpo: { motivo: "no-existe" } });
    expect(enc({ metodo: "GET", origen: null })).toMatchObject({ ok: false, estado: 405, cuerpo: { motivo: "metodo" } });
    expect(enc({ origen: "https://otro.example", largoDeclarado: MAX_CUERPO + 1 })).toMatchObject({ ok: false, estado: 403, cuerpo: { motivo: "origen" } });
    expect(enc({ largoDeclarado: MAX_CUERPO + 1 })).toMatchObject({ ok: false, estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(enc({ largoDeclarado: MAX_CUERPO })).toMatchObject({ ok: true });
    expect(enc({ camino: "/v1/llave/regalo" })).toMatchObject({ ok: false, estado: 401, cuerpo: { motivo: "sesion", razon: "forma" } });
    expect(enc({ camino: "/v1/llave/regalo", autorizacion: `Bearer ${TOKEN}` })).toMatchObject({ ok: false, cuerpo: { motivo: "sesion" } });
    expect(enc({ camino: "/v1/llave/regalo", autorizacion: `Bearer ${SESION}` })).toEqual({ ok: true, ruta: "regalo", sesion: SESION });
  });

  it("el cuerpo: largo real, JSON y forma", () => {
    const vacia = new URLSearchParams();
    expect(revisarCuerpo("desafio", '{"proposito":"entrar"}', vacia)).toEqual({ ok: true, pedido: { proposito: "entrar" } });
    expect(revisarCuerpo("desafio", "{", vacia)).toMatchObject({ ok: false, estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(revisarCuerpo("desafio", null, vacia)).toMatchObject({ ok: false, cuerpo: { motivo: "cuerpo" } });
    // Ocho KB de texto con letras de dos bytes pasan el tope en bytes aunque no en caracteres.
    expect(revisarCuerpo("entrar", JSON.stringify({ token: "ñ".repeat(MAX_CUERPO / 2) }), vacia)).toMatchObject({ ok: false, cuerpo: { motivo: "cuerpo" } });
    expect(revisarCuerpo("desafio", '{"proposito":"otro"}', vacia)).toMatchObject({ ok: false, estado: 400, cuerpo: { motivo: "forma" } });
    expect(revisarCuerpo("sello", null, new URLSearchParams({ cuenta: C, nonce: "3" }))).toEqual({ ok: true, pedido: { cuenta: C, nonce: "3" } });
    expect(revisarCuerpo("sello", null, new URLSearchParams({ cuenta: C }))).toMatchObject({ ok: false, cuerpo: { motivo: "forma" } });
    expect(revisarCuerpo("estado", null, vacia)).toEqual({ ok: true, pedido: null });
  });
});

describe("las cuentas de antes en el contrato", () => {
  const G1 = StrKey.encodeEd25519PublicKey(hash(texto("g1")));
  const G2 = StrKey.encodeEd25519PublicKey(hash(texto("g2")));
  const estado = { llaves: [], sorteos: { quedan: 1, venceProximo: null }, cupoMes: { sellos: 0, max: 20, liberaEn: 9 }, regalo: { estado: "dado" }, topes: { activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null } };

  it("el estado se lee igual con y sin el campo antes (las cuentas de antes y si queda alguna por unir)", () => {
    expect(problemaDeRespuesta("estado", 200, estado)).toBeNull();
    expect(problemaDeRespuesta("estado", 200, { ...estado, antes: { cuentas: [G1, G2], porUnir: false } })).toBeNull();
    expect(problemaDeRespuesta("estado", 200, { ...estado, antes: { cuentas: [], porUnir: true } })).toBeNull();
    for (const malo of [{ cuentas: [C], porUnir: false }, { cuentas: [G1, G1], porUnir: false }, { cuentas: [G1] }, { cuentas: [G1], porUnir: "no" }, { cuentas: G1, porUnir: true }, { cuentas: [], porUnir: true, otra: 1 }]) {
      expect(problemaDeRespuesta("estado", 200, { ...estado, antes: malo }), JSON.stringify(malo)).toBe("antes");
    }
  });

  it("unir: el token del proveedor en el cuerpo, la sesión propia en la cabecera; contesta las cuentas unidas", () => {
    expect(validarPedido("unir", { pollar: DEL_PROVEEDOR }).ok).toBe(true);
    // La sesión propia nunca va como token del proveedor.
    expect(validarPedido("unir", { pollar: SESION }).ok).toBe(false);
    for (const malo of ["corto", 7, "con espacios que no van 123456", "x".repeat(4097)]) expect(validarPedido("unir", { pollar: malo }).ok, String(malo)).toBe(false);
    expect(problemaDeRespuesta("unir", 200, { cuentas: [G1] })).toBeNull();
    expect(problemaDeRespuesta("unir", 200, { cuentas: [] })).toBeNull();
    expect(problemaDeRespuesta("unir", 200, { cuentas: [C] })).toBe("unir");
    expect(problemaDeRespuesta("unir", 409, { motivo: "otra-cuenta" })).toBeNull();
    expect(problemaDeRespuesta("unir", 409, { motivo: "union-ocupada" })).toBeNull();
    expect(problemaDeRespuesta("unir", 502, { motivo: "pollar", razon: "sesion" })).toBeNull();
    expect(problemaDeRespuesta("unir", 502, { motivo: "pollar", razon: "otra" })).toBe("razon");
    expect(problemaDeRespuesta("unir", 503, { motivo: "apagado", detalle: "pollar" })).toBeNull();
    expect(problemaDeRespuesta("crear", 409, { motivo: "otra-cuenta" })).toBe("motivo-de-otra-ruta");
  });

  it("crear acepta la sesión recién hecha en la cabecera, o el token de Google como siempre", () => {
    const permitido = (o: string | null) => o === "http://localhost:4173";
    const enc = (autorizacion: string | null) => revisarEncabezado({ metodo: "POST", camino: "/v1/llave/crear", origen: "http://localhost:4173", autorizacion, largoDeclarado: null }, permitido);
    expect(enc(null)).toEqual({ ok: true, ruta: "crear", sesion: null });
    expect(enc(`Bearer ${SESION}`)).toEqual({ ok: true, ruta: "crear", sesion: SESION });
    expect(enc(`Bearer ${TOKEN}`)).toMatchObject({ ok: false, estado: 401, cuerpo: { motivo: "sesion", razon: "forma" } });
    const { token: _sinToken, ...sinToken } = CUERPOS.crear as Record<string, unknown>;
    expect(validarPedido("crear", sinToken).ok).toBe(true);
    expect(problemaDeRespuesta("crear", 401, { motivo: "sesion", razon: "vieja" })).toBeNull();
  });
});

// ---------- la tanda del contrato, contra el portero de mentira ----------

const BASE = "http://127.0.0.1:8793";
const SITIO = "http://localhost:4173";

function pedido(ruta: RutaLlave, o: { caso?: string; cuerpo?: unknown; origen?: string | null; sesion?: string | null; metodo?: string; camino?: string; consulta?: string; texto?: string } = {}): Request {
  const def = RUTAS[ruta];
  const metodo = o.metodo ?? def.metodo;
  const cabeceras: Record<string, string> = { "Content-Type": "application/json" };
  const origen = o.origen === undefined ? SITIO : o.origen;
  if (origen) cabeceras.Origin = origen;
  const sesion = o.sesion === undefined ? (def.sesion ? SESION : null) : o.sesion;
  if (sesion) cabeceras.Authorization = `Bearer ${sesion}`;
  if (o.caso) cabeceras[CABECERA_CASO] = o.caso;
  const consulta = o.consulta ?? (ruta === "sello" ? `?${new URLSearchParams({ cuenta: C, nonce: "-42" }).toString()}` : "");
  const cuerpo = o.texto ?? (metodo === "POST" ? JSON.stringify(o.cuerpo === undefined ? CUERPOS[ruta] : o.cuerpo) : undefined);
  return new Request(`${BASE}${o.camino ?? `/v1/llave/${ruta}`}${consulta}`, { method: metodo, headers: cabeceras, ...(cuerpo === undefined ? {} : { body: cuerpo }) });
}

async function respuesta(r: Response): Promise<{ estado: number; cuerpo: unknown }> {
  return { estado: r.status, cuerpo: (await r.json().catch(() => null)) as unknown };
}

describe("la tanda del contrato contra el portero de mentira", () => {
  for (const ruta of NOMBRES_DE_RUTAS) {
    it(`${ruta}: cada caso sale con la forma del contrato, el estado de la tabla y su CORS`, async () => {
      const falso = crearPorteroFalso({ ahora: () => 1_800_000_000_000 });
      const motivos = new Set<string>();
      const exitos = new Set<number>();
      const conPudoSalir: string[] = [];
      for (const caso of casosDe(ruta)) {
        const r = await falso.atender(pedido(ruta, { caso }));
        const { estado, cuerpo } = await respuesta(r);
        expect(problemaDeRespuesta(ruta, estado, cuerpo), `${ruta} ${caso}: ${JSON.stringify(cuerpo)}`).toBeNull();
        expect(r.headers.get("Access-Control-Allow-Origin"), caso).toBe(SITIO);
        const motivo = (cuerpo as { motivo?: unknown }).motivo;
        if (estado === 200 || estado === 202) {
          exitos.add(estado);
          // Un éxito con nombre no puede salir como error, y un caso de error no puede salir como éxito.
          expect(caso.includes(":") || (RUTAS[ruta].errores as readonly string[]).includes(caso), caso).toBe(false);
        } else {
          expect(caso.split(":")[0], `el falso contestó otro motivo en ${caso}`).toBe(motivo);
          motivos.add(String(motivo));
        }
        if (pudoSalir(ruta, estado, cuerpo)) conPudoSalir.push(caso);
      }
      // Todos los motivos de la ruta salen, y ningún otro.
      expect([...motivos].sort(), ruta).toEqual([...RUTAS[ruta].errores].sort());
      expect([...exitos].sort(), ruta).toEqual(ruta === "crear" ? [200, 202] : [200]);
      const esperado: Record<string, string[]> = {
        crear: ["creando", "red:sin-saber", "interno"],
        sellar: ["ok", "repetido", "en-curso:reservado", "en-curso:enviado", "en-curso:ok", "en-curso:ajeno", "red:sin-saber", "interno"],
        permiso: ["ok", "enviado", "red:sin-saber", "interno"],
      };
      expect(conPudoSalir.sort(), ruta).toEqual((esperado[ruta] ?? []).sort());
      expect(falso.llamadas).toHaveLength(casosDe(ruta).length);
    });
  }

  it("un pedido mal armado recibe el error del contrato aunque traiga un caso", async () => {
    const falso = crearPorteroFalso();
    const casos: Array<[string, Request, number, string]> = [
      ["ruta que no existe", pedido("desafio", { camino: "/v1/llave/otra", caso: "ok" }), 404, "no-existe"],
      ["método", pedido("desafio", { metodo: "GET", caso: "ok" }), 405, "metodo"],
      ["sin origen", pedido("desafio", { origen: null, caso: "ok" }), 403, "origen"],
      ["otro origen", pedido("desafio", { origen: "https://otro.example", caso: "ok" }), 403, "origen"],
      ["cuerpo de más", pedido("entrar", { texto: JSON.stringify({ token: "a".repeat(MAX_CUERPO) }), caso: "ok" }), 400, "cuerpo"],
      ["JSON roto", pedido("desafio", { texto: "{", caso: "ok" }), 400, "cuerpo"],
      ["campo de más", pedido("desafio", { cuerpo: { proposito: "crear", otro: 1 }, caso: "ok" }), 400, "forma"],
      ["sin sesión", pedido("estado", { sesion: null, caso: "ok" }), 401, "sesion"],
      ["sesión del proveedor", pedido("regalo", { sesion: TOKEN, caso: "ok" }), 401, "sesion"],
      ["nonce con cero adelante", pedido("sello", { consulta: `?cuenta=${C}&nonce=05`, caso: "ok" }), 400, "forma"],
      ["nonce fuera del i64", pedido("sello", { consulta: `?cuenta=${C}&nonce=9223372036854775808` }), 400, "forma"],
    ];
    for (const [nombre, req, estado, motivo] of casos) {
      const r = await respuesta(await falso.atender(req));
      expect(r, nombre).toMatchObject({ estado, cuerpo: { motivo } });
    }
    expect(falso.llamadas).toEqual([]);
  });

  it("el preflight deja pasar la sesión, y apagado todo contesta 404 como hoy", async () => {
    const falso = crearPorteroFalso();
    const pre = await falso.atender(new Request(`${BASE}/v1/llave/estado`, { method: "OPTIONS", headers: { Origin: SITIO } }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
    const apagado = crearPorteroFalso({ apagado: true });
    for (const ruta of NOMBRES_DE_RUTAS) expect(await respuesta(await apagado.atender(pedido(ruta))), ruta).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
  });

  it("apagado, el preflight sale como en el portero de verdad: 204 con su CORS de hoy, sin Authorization", async () => {
    const apagado = crearPorteroFalso({ apagado: true });
    for (const origen of [SITIO, "https://tinkazo.app", "https://otro.example", null]) {
      for (const camino of ["/v1/llave/estado", "/v1/llave/sellar", "/v1/otra"]) {
        const r = await apagado.atender(new Request(`${BASE}${camino}`, { method: "OPTIONS", headers: origen ? { Origin: origen } : {} }));
        expect(r.status, `${camino} ${origen}`).toBe(204);
        // Las mismas cabeceras que arma el portero de hoy para un camino que no es el del cupo.
        const deVerdad = corsDelPortero(origen, false);
        for (const [clave, valor] of Object.entries(deVerdad)) expect(r.headers.get(clave), `${camino} ${origen} ${clave}`).toBe(valor);
        expect(r.headers.get("Access-Control-Allow-Headers")).not.toContain("Authorization");
      }
    }
    // Prendido, el preflight de una ruta de la llave sí deja pasar la sesión: es lo que cambia la bandera.
    const prendido = crearPorteroFalso();
    const pre = await prendido.atender(new Request(`${BASE}/v1/llave/estado`, { method: "OPTIONS", headers: { Origin: SITIO } }));
    expect(pre.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("el falso acepta los mismos orígenes que el portero de verdad", () => {
    for (const origen of ["https://tinkazo.app", "https://www.tinkazo.app", "https://tinkazo.vercel.app", "https://tinkazo-git-rama-x.vercel.app", "http://localhost:4173", "http://localhost:80", "https://otro.example", "http://127.0.0.1:4173", "http://localhost", "null", ""]) {
      expect(origenDelFalso(origen), origen).toBe(origenDelPortero(origen));
    }
  });

  it("crear es idempotente por el par credencial y llave: el mismo par da la misma cuenta con otra sesión, otra llave da otra cuenta", async () => {
    let t = 1_800_000_000_000;
    const falso = crearPorteroFalso({ ahora: () => t });
    const crear = async (cuerpo: object) => (await respuesta(await falso.atender(pedido("crear", { cuerpo })))).cuerpo as { cuenta: string; sesion: string; estado: string };
    const primera = await crear(CUERPOS.crear as object);
    t += 60_000;
    const repetida = await crear(CUERPOS.crear as object);
    expect(repetida.cuenta).toBe(primera.cuenta);
    expect(repetida.sesion).not.toBe(primera.sesion);
    const otraLlave = aBase64url(Uint8Array.of(4, ...new Uint8Array(64).fill(9)));
    const otra = await crear({ ...(CUERPOS.crear as object), publicKey: otraLlave });
    expect(otra.cuenta).not.toBe(primera.cuenta);
    expect(falso.cuentas.size).toBe(2);
    // Lo creado aparece en el estado.
    const estado = (await respuesta(await falso.atender(pedido("estado")))).cuerpo as { llaves: Array<{ cuenta: string }> };
    expect(estado.llaves.map((l) => l.cuenta)).toEqual(expect.arrayContaining([primera.cuenta, otra.cuenta]));
  });

  it("crear rechaza con su motivo una credencial de más de 191 bytes y una llave que no es P-256 sin comprimir", async () => {
    const falso = crearPorteroFalso();
    const larga = await respuesta(await falso.atender(pedido("crear", { cuerpo: { ...(CUERPOS.crear as object), credentialId: aBase64url(new Uint8Array(192).fill(1)) } })));
    expect(larga).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "credencial-larga" } });
    const llave = await respuesta(await falso.atender(pedido("crear", { cuerpo: { ...(CUERPOS.crear as object), publicKey: aBase64url(new Uint8Array(65).fill(2)) } })));
    expect(llave).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "llave" } });
  });

  it("sellar devuelve el nonce de la entrada, y rechaza una entrada de otra cuenta", async () => {
    const falso = crearPorteroFalso();
    expect(await respuesta(await falso.atender(pedido("sellar")))).toMatchObject({ estado: 200, cuerpo: { estado: "enviado", nonce: "-42" } });
    expect(await respuesta(await falso.atender(pedido("sellar", { caso: "red:sin-saber" })))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber", nonce: "-42" } });
    const ajena = await respuesta(await falso.atender(pedido("sellar", { cuerpo: { cuenta: C, func: FUNC, auth: entradaDe(OTRA_C, 1n) } })));
    expect(ajena).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "credencial" } });
  });

  it("un caso que la ruta no tiene es un error de quien prueba", async () => {
    const falso = crearPorteroFalso();
    await expect(falso.atender(pedido("desafio", { caso: "token" }))).rejects.toThrow(/no tiene el caso/);
    await expect(falso.atender(pedido("sellar", { caso: "firma:otra" }))).rejects.toThrow(/no tiene el caso/);
  });

  it("detrás de un servidor local contesta igual por HTTP", async () => {
    const { url, cerrar } = await servirPorteroFalso({ puerto: 0 });
    try {
      const r = await fetch(`${url}/v1/llave/desafio`, { method: "POST", headers: { Origin: SITIO, "Content-Type": "application/json", [CABECERA_CASO]: "ip" }, body: JSON.stringify({ proposito: "entrar" }) });
      const cuerpo = (await r.json()) as unknown;
      expect(r.status).toBe(429);
      expect(problemaDeRespuesta("desafio", r.status, cuerpo)).toBeNull();
    } finally {
      await cerrar();
    }
  });
});

describe("la cabecera del caso la lee solo el falso", () => {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const archivos = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(join(dir, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(dir, e.name)] : []));

  it("ningún archivo del portero ni del módulo de la llave del sitio la nombra", () => {
    const conCaso = [...archivos(join(raiz, "workers", "patrocinio", "src")), ...archivos(join(raiz, "src", "llave"))].filter((f) => /x-caso-prueba|CABECERA_CASO/i.test(readFileSync(f, "utf8")));
    expect(conCaso.map((f) => relative(raiz, f).split(sep).join("/"))).toEqual([]);
  });
});
