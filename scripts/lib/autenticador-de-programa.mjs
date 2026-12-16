/**
 * Un autenticador WebAuthn de programa: una passkey P-256 de `node:crypto`, sin navegador. Hace lo que harían juntos el
 * navegador y el aparato: arma el `clientDataJSON` con el tipo, el desafío y el origen, los datos del autenticador con el
 * hash del RP ID, las banderas y el contador, la llave en COSE dentro del registro (con su atestación `none`), y la firma
 * ECDSA en DER sobre `authenticatorData || sha256(clientDataJSON)`, como la da un aparato de verdad (con s alto o bajo, al
 * azar: quien la usa la pasa a 64 bytes con s bajo).
 *
 * Sirve para tres cosas:
 *  - Como la opción `webAuthn` del kit en Node (`startRegistration` y `startAuthentication`, con la forma JSON de
 *    @simplewebauthn/browser): el kit hace de oráculo en las pruebas.
 *  - Para las pruebas del portero sin navegador: `registrar` da lo que pide la ruta de crear (credencial, llave de 65 bytes,
 *    `clientDataJSON` y `authenticatorData` del registro) y `firmar` lo que lleva una entrada firmada.
 *  - Para las cuentas de la red de prueba que tienen que seguir firmando días después: `exportar` y `autenticadorDesde`
 *    guardan y recuperan sus llaves (van a `.prueba.json`, que no se versiona).
 *
 * Las variantes para las pruebas negativas van por opciones de cada llamada (otro origen, otro RP ID, otro tipo, banderas sin
 * verificación, credencial larga, otro desafío en el `clientDataJSON`, firma con s alto). Nada de esto toca la red.
 */
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign as firmarNode } from "node:crypto";

const sha256 = (b) => createHash("sha256").update(b).digest();
const aB64url = (b) => Buffer.from(b).toString("base64url");

/** Las banderas de los datos del autenticador. */
export const BANDERAS = Object.freeze({ UP: 0x01, UV: 0x04, BE: 0x08, BS: 0x10, AT: 0x40, ED: 0x80 });
/** El orden de la curva P-256. */
export const ORDEN_P256 = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
/** ES256 en COSE. */
export const ALG_ES256 = -7;

/** Bytes de un desafío dado en bytes o en base64url. */
function bytesDe(x) {
  if (typeof x === "string") return Buffer.from(x, "base64url");
  if (x instanceof Uint8Array) return Buffer.from(x);
  throw new TypeError("el desafío tiene que ser bytes o base64url");
}

/** Un error con el nombre que da el navegador (`InvalidStateError`, `NotAllowedError`, `NotSupportedError`). */
function errorDelNavegador(nombre, mensaje) {
  const e = new Error(mensaje);
  e.name = nombre;
  return e;
}

// ---------- CBOR, lo justo para la llave COSE y la atestación `none` ----------

function cabeceraCbor(mayor, n) {
  if (n < 24) return Buffer.from([(mayor << 5) | n]);
  if (n < 0x100) return Buffer.from([(mayor << 5) | 24, n]);
  if (n < 0x10000) return Buffer.from([(mayor << 5) | 25, n >> 8, n & 0xff]);
  throw new RangeError("cbor: demasiado largo");
}
const cborBytes = (b) => Buffer.concat([cabeceraCbor(2, b.length), b]);
const cborTexto = (s) => Buffer.concat([cabeceraCbor(3, Buffer.byteLength(s)), Buffer.from(s, "utf8")]);
const cborEntero = (n) => (n >= 0 ? cabeceraCbor(0, n) : cabeceraCbor(1, -1 - n));

/** La llave pública en COSE (EC2, ES256, P-256): {1: 2, 3: -7, -1: 1, -2: x, -3: y}. */
export function llaveCose(llave65) {
  if (llave65.length !== 65 || llave65[0] !== 0x04) throw new Error("la llave tiene que ser un punto P-256 sin comprimir de 65 bytes");
  return Buffer.concat([
    Buffer.from([0xa5]),
    cborEntero(1),
    cborEntero(2),
    cborEntero(3),
    cborEntero(ALG_ES256),
    cborEntero(-1),
    cborEntero(1),
    cborEntero(-2),
    cborBytes(llave65.subarray(1, 33)),
    cborEntero(-3),
    cborBytes(llave65.subarray(33, 65)),
  ]);
}

/** El objeto de atestación `none`: {fmt: "none", attStmt: {}, authData}. */
export function objetoDeAtestacion(authData) {
  return Buffer.concat([Buffer.from([0xa3]), cborTexto("fmt"), cborTexto("none"), cborTexto("attStmt"), Buffer.from([0xa0]), cborTexto("authData"), cborBytes(authData)]);
}

/**
 * Los datos del autenticador: el hash del RP ID, las banderas, el contador y, en un registro, los datos de la credencial
 * (aaguid, largo de la credencial, la credencial y su llave en COSE).
 */
export function datosDelAutenticador({ rpId, banderas, contador = 0, credencial = null }) {
  const cabecera = Buffer.alloc(37);
  sha256(Buffer.from(rpId, "utf8")).copy(cabecera, 0);
  cabecera[32] = banderas;
  cabecera.writeUInt32BE(contador >>> 0, 33);
  if (!credencial) return cabecera;
  const largo = Buffer.alloc(2);
  largo.writeUInt16BE(credencial.id.length, 0);
  return Buffer.concat([cabecera, credencial.aaguid ?? Buffer.alloc(16), largo, credencial.id, llaveCose(credencial.llave)]);
}

/** El `clientDataJSON` en el orden en que lo arma un navegador. */
export function datosDelCliente({ tipo, desafio, origen, crossOrigin = false }) {
  return Buffer.from(JSON.stringify({ type: tipo, challenge: aB64url(desafio), origin: origen, crossOrigin }), "utf8");
}

// ---------- la firma ----------

const entero = (b) => b.reduce((n, x) => (n << 8n) | BigInt(x), 0n);
function a32(n) {
  const b = Buffer.alloc(32);
  let x = n;
  for (let i = 31; i >= 0; i--) {
    b[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return b;
}
function enteroDer(n) {
  let hex = n.toString(16);
  if (hex.length % 2) hex = `0${hex}`;
  let b = Buffer.from(hex, "hex");
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return Buffer.concat([Buffer.from([0x02, b.length]), b]);
}

/** r y s de una firma DER. */
export function rsDeDer(der) {
  if (der[0] !== 0x30 || der[1] !== der.length - 2 || der[2] !== 0x02) throw new Error("firma DER mal formada");
  const largoR = der[3];
  const r = entero(der.subarray(4, 4 + largoR));
  if (der[4 + largoR] !== 0x02) throw new Error("firma DER mal formada");
  const s = entero(der.subarray(6 + largoR, 6 + largoR + der[5 + largoR]));
  return { r, s };
}

/** La firma DER con r y s dados. */
export function derDe(r, s) {
  const cuerpo = Buffer.concat([enteroDer(r), enteroDer(s)]);
  return Buffer.concat([Buffer.from([0x30, cuerpo.length]), cuerpo]);
}

/** La misma firma con s alto (n − s si era bajo): sigue siendo válida para ECDSA, y la red pide la de s bajo. */
export function conSAlto(der) {
  const { r, s } = rsDeDer(der);
  return derDe(r, s > ORDEN_P256 / 2n ? s : ORDEN_P256 - s);
}

/** De DER a los 64 bytes `r || s` con s bajo, como los pide la red. */
export function derA64(der) {
  const { r, s } = rsDeDer(der);
  return Buffer.concat([a32(r), a32(s > ORDEN_P256 / 2n ? ORDEN_P256 - s : s)]);
}

// ---------- las llaves ----------

/** La llave pública en 65 bytes (04 || x || y) de una llave de `node:crypto`. */
function llave65De(publica) {
  const jwk = publica.export({ format: "jwk" });
  return Buffer.concat([Buffer.from([0x04]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
}

function nuevaCredencial({ rpId, largoCredencial = 16, usuario = null }) {
  if (!Number.isInteger(largoCredencial) || largoCredencial < 1 || largoCredencial > 1023) throw new RangeError("largoCredencial va de 1 a 1023");
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return { id: randomBytes(largoCredencial), privada: privateKey, publica: publicKey, llave: llave65De(publicKey), rpId, usuario: usuario ? Buffer.from(usuario) : randomBytes(16), contador: 0 };
}

// ---------- el autenticador ----------

/**
 * Un autenticador nuevo. `rpId` y `origen` son los de cada llamada si no se dicen otros. Con `sincronizada`, las banderas
 * dicen que la credencial se respalda (BE y BS), como una passkey de un llavero en la nube. El contador queda en 0, como en
 * las passkeys de hoy, salvo que una llamada pida otro.
 */
export function crearAutenticador({ rpId = "localhost", origen = "http://localhost:4173", sincronizada = false } = {}) {
  return armar({ rpId, origen, sincronizada, credenciales: new Map() });
}

/** Un autenticador recuperado de lo que dio `exportar`. */
export function autenticadorDesde(exportado) {
  if (!exportado || exportado.formato !== "autenticador-de-programa-1" || !Array.isArray(exportado.credenciales)) throw new Error("no es un autenticador exportado");
  const credenciales = new Map();
  for (const c of exportado.credenciales) {
    const privada = createPrivateKey({ key: c.jwk, format: "jwk" });
    const publica = createPublicKey(privada);
    const llave = llave65De(publica);
    if (aB64url(llave) !== c.publicKey) throw new Error("la llave exportada no coincide con su llave pública");
    credenciales.set(c.credentialId, { id: Buffer.from(c.credentialId, "base64url"), privada, publica, llave, rpId: c.rpId, usuario: Buffer.from(c.usuario, "base64url"), contador: c.contador ?? 0 });
  }
  return armar({ rpId: exportado.rpId, origen: exportado.origen, sincronizada: exportado.sincronizada === true, credenciales });
}

function armar({ rpId, origen, sincronizada, credenciales }) {
  const respaldo = sincronizada ? BANDERAS.BE | BANDERAS.BS : 0;

  /** Una credencial nueva y su registro. */
  function registrar({ desafio, rpId: rp = rpId, origen: o = origen, tipo = "webauthn.create", banderas = null, largoCredencial = 16, usuario = null, aaguid = null, crossOrigin = false } = {}) {
    const c = nuevaCredencial({ rpId: rp, largoCredencial, usuario });
    const authData = datosDelAutenticador({ rpId: rp, banderas: banderas ?? (BANDERAS.UP | BANDERAS.UV | BANDERAS.AT | respaldo), contador: 0, credencial: { id: c.id, llave: c.llave, aaguid } });
    const clientData = datosDelCliente({ tipo, desafio: bytesDe(desafio), origen: o, crossOrigin });
    const atestacion = objetoDeAtestacion(authData);
    const credentialId = aB64url(c.id);
    credenciales.set(credentialId, c);
    const spki = c.publica.export({ format: "der", type: "spki" });
    return {
      credentialId,
      publicKey: aB64url(c.llave),
      clientDataJSON: aB64url(clientData),
      authenticatorData: aB64url(authData),
      attestationObject: aB64url(atestacion),
      respuesta: {
        id: credentialId,
        rawId: credentialId,
        type: "public-key",
        response: {
          clientDataJSON: aB64url(clientData),
          attestationObject: aB64url(atestacion),
          authenticatorData: aB64url(authData),
          transports: ["internal", "hybrid"],
          publicKeyAlgorithm: ALG_ES256,
          publicKey: aB64url(spki),
        },
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
      },
    };
  }

  /**
   * La firma de un desafío con una credencial (la primera, si no se dice cuál). `desafioEnCliente` pone otro desafío en el
   * `clientDataJSON` que el que se firma de verdad no cambia: sirve para una firma de otro desafío.
   */
  function firmar({ credentialId = null, desafio, rpId: rp = null, origen: o = origen, tipo = "webauthn.get", banderas = null, contador = null, sAlto = false, desafioEnCliente = null, crossOrigin = false } = {}) {
    const id = credentialId ?? [...credenciales.keys()][0];
    const c = credenciales.get(id);
    if (!c) throw errorDelNavegador("NotAllowedError", "este autenticador no tiene esa credencial");
    if (contador !== null) c.contador = contador;
    const authData = datosDelAutenticador({ rpId: rp ?? c.rpId, banderas: banderas ?? (BANDERAS.UP | BANDERAS.UV | respaldo), contador: c.contador });
    const clientData = datosDelCliente({ tipo, desafio: bytesDe(desafioEnCliente ?? desafio), origen: o, crossOrigin });
    let der = firmarNode("sha256", Buffer.concat([authData, sha256(clientData)]), { key: c.privada, dsaEncoding: "der" });
    if (sAlto) der = conSAlto(der);
    return {
      credentialId: id,
      publicKey: aB64url(c.llave),
      authenticatorData: aB64url(authData),
      clientDataJSON: aB64url(clientData),
      firma: aB64url(der),
      firma64: derA64(der),
      respuesta: {
        id,
        rawId: id,
        type: "public-key",
        response: { clientDataJSON: aB64url(clientData), authenticatorData: aB64url(authData), signature: aB64url(der), userHandle: aB64url(c.usuario) },
        clientExtensionResults: {},
        authenticatorAttachment: "platform",
      },
    };
  }

  /** Como `startRegistration` de @simplewebauthn/browser: respeta `excludeCredentials` y pide ES256 entre los algoritmos. */
  async function startRegistration({ optionsJSON }) {
    const rp = optionsJSON?.rp?.id ?? rpId;
    const excluidas = (optionsJSON?.excludeCredentials ?? []).map((x) => x.id);
    if (excluidas.some((id) => credenciales.get(id)?.rpId === rp)) throw errorDelNavegador("InvalidStateError", "el autenticador ya tiene una de las credenciales excluidas");
    const algoritmos = (optionsJSON?.pubKeyCredParams ?? []).map((p) => p.alg);
    if (algoritmos.length && !algoritmos.includes(ALG_ES256)) throw errorDelNavegador("NotSupportedError", "solo ES256");
    return registrar({ desafio: optionsJSON.challenge, rpId: rp, usuario: optionsJSON?.user?.id ? Buffer.from(optionsJSON.user.id, "base64url") : null }).respuesta;
  }

  /** Como `startAuthentication`: con `allowCredentials`, solo una de esas; sin la lista, la más nueva de este RP ID. */
  async function startAuthentication({ optionsJSON }) {
    const rp = optionsJSON?.rpId ?? rpId;
    const permitidas = (optionsJSON?.allowCredentials ?? []).map((x) => x.id);
    const mias = [...credenciales.entries()].filter(([, c]) => c.rpId === rp).map(([id]) => id);
    const elegida = permitidas.length ? mias.find((id) => permitidas.includes(id)) : mias[mias.length - 1];
    if (!elegida) throw errorDelNavegador("NotAllowedError", "ninguna credencial de este autenticador sirve para el pedido");
    return firmar({ credentialId: elegida, desafio: optionsJSON.challenge, rpId: rp }).respuesta;
  }

  return {
    get rpId() {
      return rpId;
    },
    get origen() {
      return origen;
    },
    registrar,
    firmar,
    startRegistration,
    startAuthentication,
    /** Las credenciales, sin sus llaves privadas. */
    credenciales: () => [...credenciales.entries()].map(([credentialId, c]) => ({ credentialId, publicKey: aB64url(c.llave), rpId: c.rpId })),
    /** Todo, con las llaves privadas: solo para guardarlo donde no se versiona. */
    exportar: () => ({
      formato: "autenticador-de-programa-1",
      rpId,
      origen,
      sincronizada,
      credenciales: [...credenciales.entries()].map(([credentialId, c]) => ({ credentialId, publicKey: aB64url(c.llave), rpId: c.rpId, usuario: aB64url(c.usuario), contador: c.contador, jwk: c.privada.export({ format: "jwk" }) })),
    }),
  };
}
