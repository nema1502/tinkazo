/**
 * El portero de mentira de la llave: sirve las mismas rutas del contrato (`src/llave/contrato-portero.ts`) con casos
 * guionados por la cabecera `x-caso-prueba`, que solo lee este archivo (el portero de verdad nunca la mira). Contra él corre
 * la tanda del contrato, y el sitio se puede probar sin red ni portero.
 *
 * Lo que hace, en orden, igual que el portero:
 *  - Fuera de `/v1/llave/` o con `apagado`, contesta 404 `no-existe`, y 204 con el CORS de hoy a un preflight, como el portero
 *    con la llave apagada.
 *  - La capa común del contrato (`revisarEncabezado` y `revisarCuerpo`): ruta, método, origen, largo, JSON, forma y forma
 *    de la sesión. Un pedido mal armado recibe el error del contrato aunque traiga un caso.
 *  - El caso: sin cabecera, `ok`. Si no, uno de `casosDe(ruta)`: un éxito con nombre (`creando`, `repetido`, `vacio`...),
 *    un motivo de error de la ruta (`token`) o un motivo con su variante (`token:viejo`, `red:sin-saber`). Un caso que la
 *    ruta no tiene es un error de quien prueba: `atender` lo rechaza.
 *
 * Guarda poco: las cuentas que creó, por el par credencial y llave (el mismo par da la misma cuenta y otra llave da otra
 * cuenta, como en el portero), para que `estado` las muestre. La cuenta sale de un hash de mentira, NO es la dirección de
 * verdad (esa la arma el portero con su desplegador). Nada de esto firma, gasta ni sale a la red.
 *
 *   import { crearPorteroFalso, servirPorteroFalso } from "./lib/portero-falso.mjs";
 *   const falso = crearPorteroFalso();            // falso.atender(new Request(...)) → Response
 *   const { url, cerrar } = await servirPorteroFalso({ puerto: 0 });
 */
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { Address, StrKey, xdr } from "@stellar/stellar-sdk/base";
import {
  DETALLES_APAGADO,
  ERRORES,
  ESTADOS_SELLO,
  ESTADOS_VIVOS,
  FRENOS_REGALO,
  LARGO_LLAVE,
  MAX_CREDENCIAL_BYTES,
  PREFIJO_RUTAS,
  RAZONES_EVENTO,
  RAZONES_FIRMA,
  RAZONES_NO_PERMITIDA,
  RAZONES_POLLAR,
  RAZONES_SESION,
  RAZONES_TOKEN,
  RUTAS,
  SIN_SABER,
  TOPES_CREAR,
  TOPES_PERSONA,
  aBase64url,
  deBase64url,
  revisarCuerpo,
  revisarEncabezado,
} from "../../src/llave/contrato-portero.ts";

/** La cabecera que elige el caso. Solo la lee el falso. */
export const CABECERA_CASO = "x-caso-prueba";

const HORA_MS = 3_600_000;
const sha256 = (x) => createHash("sha256").update(x).digest();
const hex = (x) => sha256(x).toString("hex");

/** Los orígenes que acepta, los mismos que el portero (`workers/patrocinio/src/http.ts`). */
export function origenPermitido(origen) {
  if (!origen) return false;
  if (origen === "https://tinkazo.app" || origen === "https://www.tinkazo.app") return true;
  if (/^https:\/\/tinkazo(-[a-z0-9-]+)?\.vercel\.app$/.test(origen)) return true;
  return /^http:\/\/localhost:\d{2,5}$/.test(origen);
}

function cors(origen) {
  return {
    "Access-Control-Allow-Origin": origenPermitido(origen) ? origen : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    // La del caso va en la lista para que un navegador de prueba la pueda mandar.
    "Access-Control-Allow-Headers": `Content-Type, Authorization, ${CABECERA_CASO}`,
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

/**
 * Lo que contesta hoy el portero de verdad a un preflight que no es de la llave prendida (`cors(origen, false)` de
 * `workers/patrocinio/src/http.ts`): 204, sin `Authorization` entre las cabeceras permitidas.
 */
function corsDeHoy(origen) {
  return {
    "Access-Control-Allow-Origin": origenPermitido(origen) && origen ? origen : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

const json = (cuerpo, estado, cabeceras = {}) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cabeceras } });

// ---------- los casos ----------

/** Los éxitos con nombre de cada ruta. `ok` es el de siempre. */
const EXITOS = {
  desafio: ["ok"],
  entrar: ["ok"],
  estado: ["ok", "vacio"],
  regalo: ["ok", "ya", "otro-camino", "cerrado"],
  crear: ["ok", "creando"],
  perdida: ["ok"],
  "cerrar-sesiones": ["ok"],
  sellar: ["ok", "repetido"],
  // `ajeno-con-sorteo`: el ajeno con el número del sorteo que la entrada dejó en el contrato, cuando el portero lo leyó.
  sello: ["ok", ...ESTADOS_SELLO.filter((e) => e !== "ok"), "ajeno-con-sorteo"],
  // 18-dic (#552): lo comprado y el cupón con la llave.
  cupon: ["ok", "repetido"],
  orden: ["ok"],
  pago: ["ok", "pendiente"],
  // `ok`: el cupón y la venta; `solo-cupon`: la venta cerrada (en pausa o fuera del piloto); `nada`: sin los cupones ni los pagos.
  // `bolsa` (#570): el cupón y la venta, con la bolsa única de la persona y de su cuenta de antes.
  // `permiso` (issue 850): además atiende el permiso por horas.
  comprado: ["ok", "solo-cupon", "nada", "bolsa", "permiso"],
  // `ok`: el permiso quedó abierto en la cuenta. `enviado`: la red lo tomó y todavía no entró.
  permiso: ["ok", "enviado"],
  // `sin-cuentas`: unida una cuenta de antes que todavía no tiene dirección.
  unir: ["ok", "sin-cuentas"],
};

/** Las variantes de un motivo en una ruta, o null si no tiene. La primera es la que vale sin variante. */
function variantesDe(ruta, motivo) {
  switch (motivo) {
    case "apagado":
      return DETALLES_APAGADO;
    case "token":
      return RAZONES_TOKEN;
    case "sesion":
      return RAZONES_SESION;
    case "pollar":
      return RAZONES_POLLAR;
    case "firma":
      return RAZONES_FIRMA;
    case "evento":
      return RAZONES_EVENTO;
    case "no-permitida":
      return RAZONES_NO_PERMITIDA[ruta] ?? null;
    case "freno":
      return FRENOS_REGALO;
    case "tope-persona":
      return TOPES_PERSONA;
    case "tope-crear":
      return TOPES_CREAR;
    case "red":
      return ["rpc-corte", SIN_SABER];
    case "en-curso":
      return ESTADOS_VIVOS;
    case "fallaria":
      // El contrato pide el número del error del contrato: no hay `fallaria` sin él.
      return ["5", "1"];
    default:
      return null;
  }
}

/** Todos los casos de una ruta: sus éxitos y cada motivo de error con cada variante. */
export function casosDe(ruta) {
  const errores = RUTAS[ruta].errores.flatMap((m) => {
    const v = variantesDe(ruta, m);
    return v ? v.map((x) => `${m}:${x}`) : [m];
  });
  return [...EXITOS[ruta], ...errores];
}

/** El caso pedido, ya separado, o null si la ruta no lo tiene. */
function leerCaso(ruta, texto) {
  const caso = (texto ?? "").trim() || "ok";
  if (EXITOS[ruta].includes(caso)) return { exito: caso };
  const [motivo, variante] = caso.split(":", 2);
  if (!RUTAS[ruta].errores.includes(motivo)) return null;
  const v = variantesDe(ruta, motivo);
  if (variante === undefined) return { motivo, variante: v ? v[0] : undefined };
  return v?.includes(variante) ? { motivo, variante } : null;
}

// ---------- lo que contesta ----------

/** El punto generador de P-256 sin comprimir: una llave pública válida para los ejemplos. */
const LLAVE_EJEMPLO = aBase64url(
  Uint8Array.from(Buffer.from("046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5", "hex")),
);
const CREDENCIAL_EJEMPLO = aBase64url(sha256("falso:credencial").subarray(0, 16));
const CUENTA_EJEMPLO = StrKey.encodeContract(sha256("falso:cuenta"));
const CUENTA_CREANDO = StrKey.encodeContract(sha256("falso:cuenta-creando"));
const HASH_A = hex("falso:a");
const HASH_B = hex("falso:b");
const SOBRE_EJEMPLO = sha256("falso:sobre").toString("base64");
const LEDGER_EJEMPLO = 1_000_000;
/** La cuenta de cobros de mentira y el emisor del USDC de Circle, para la orden de ejemplo. */
const COBROS_EJEMPLO = StrKey.encodeEd25519PublicKey(sha256("falso:cobros"));
const EMISOR_USDC = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const ORDEN_EJEMPLO = "ABCD2345";
const ALFABETO_ORDEN = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** La orden de ejemplo, armada como la arma el portero (`cobros.ts`): la nota, su número y el enlace que cuadra. */
function ordenFalsa(pedido, t) {
  const sorteos = pedido.producto === "sorteo" ? pedido.cantidad : pedido.producto === "p50" ? 50 : 10;
  const centavos = pedido.producto === "sorteo" ? 50 * sorteos : sorteos === 50 ? 2000 : 500;
  const usdc = centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2).replace(/0$/, "");
  const nota = `tk:o:${ORDEN_EJEMPLO}`;
  let n = 0n;
  for (const c of ORDEN_EJEMPLO) n = n * 32n + BigInt(ALFABETO_ORDEN.indexOf(c));
  const q = new URLSearchParams({ destination: COBROS_EJEMPLO, amount: usdc, asset_code: "USDC", asset_issuer: EMISOR_USDC, memo: nota, memo_type: "MEMO_TEXT" });
  return { id: ORDEN_EJEMPLO, producto: pedido.producto, usdc, sorteos, destino: COBROS_EJEMPLO, nota, memoId: n.toString(), enlace: `web+stellar:pay?${q.toString()}`, vence: t + 72 * HORA_MS };
}

/** Una cuenta de antes, del proveedor: una G de mentira. */
const CUENTA_DE_ANTES = StrKey.encodeEd25519PublicKey(sha256("falso:cuenta-de-antes"));

/** Una sesión con la forma del portero (`tk1.{carga}.{mac}`). El mac es de mentira: el falso no tiene secreto. */
function sesionFalsa(ahora) {
  const carga = aBase64url(new TextEncoder().encode(JSON.stringify({ v: 1, p: "v1:falso", i: ahora, e: ahora + 12 * HORA_MS })));
  return { sesion: `tk1.${carga}.${aBase64url(sha256(`falso:mac:${carga}`))}`, vence: ahora + 12 * HORA_MS };
}

const nacimiento = () => ({ hash: HASH_A, hashInterno: HASH_B, ledger: LEDGER_EJEMPLO, sobre: SOBRE_EJEMPLO });

/** La cuenta de mentira de un par credencial y llave: la misma para el mismo par, otra para otra llave. */
const cuentaFalsa = (credentialId, publicKey) => StrKey.encodeContract(sha256(`portero-falso:${credentialId}:${publicKey}`));

/** El nonce y la cuenta de una entrada firmada en base64, o null si no es una entrada de dirección. */
function credencialDeEntrada(auth) {
  try {
    const e = xdr.SorobanAuthorizationEntry.fromXdr(auth, "base64");
    const c = e.credentials.type === "sorobanCredentialsAddress" ? e.credentials.address : e.credentials.type === "sorobanCredentialsAddressV2" ? e.credentials.addressV2 : null;
    return c ? { cuenta: Address.fromScAddress(c.address).toString(), nonce: String(c.nonce) } : null;
  } catch {
    return null;
  }
}

/** Lo que acompaña a un motivo de error en el caso guionado. */
function camposDeError(ruta, motivo, variante, ahora, pedido) {
  switch (motivo) {
    case "ip":
    case "ocupado":
      return { reintentarEn: ahora + 30_000 };
    case "apagado":
      return { detalle: variante };
    case "token":
    case "sesion":
    case "firma":
    case "evento":
    case "pollar":
    case "no-permitida":
      return { razon: variante };
    case "freno":
    case "tope-crear":
      return { que: variante };
    case "tope-persona":
      return { que: variante, liberaEn: ahora + 24 * HORA_MS };
    case "archivado":
      return { que: "compartido" };
    case "red": {
      if (variante !== SIN_SABER) return { detalle: variante };
      // En sellar, el envío que pudo salir viaja con el nonce del pedido: con él pregunta el sitio en la ruta 9.
      return ruta === "sellar" ? { detalle: SIN_SABER, nonce: credencialDeEntrada(pedido.auth)?.nonce ?? "0" } : { detalle: SIN_SABER };
    }
    case "en-curso":
      return { nonce: "77", hash: HASH_B, estado: variante };
    case "cupo-mes":
      return { liberaEn: ahora + 24 * HORA_MS, max: 20 };
    case "intentos":
      return { reintentarEn: ahora + HORA_MS };
    case "cupon-vencido":
      return { vence: ahora - 24 * HORA_MS };
    case "sin-sorteos":
      return { vencieron: 2 };
    case "fallaria":
      return { codigoContrato: Number(variante) };
    default:
      return {};
  }
}

/**
 * Un portero de mentira. `ahora` fija el reloj (para pruebas). Con `apagado`, todo contesta 404 como el portero con la
 * llave apagada. Con `sinLoComprado`, el cupón, la orden, el pago y lo que se atiende contestan 404 `no-existe`, como el portero de
 * antes de esas rutas.
 * `llamadas` anota cada pedido que llegó a una ruta: `{ruta, caso, estado}`.
 */
export function crearPorteroFalso({ ahora = () => Date.now(), apagado = false, sinLoComprado = false } = {}) {
  /** Las cuentas creadas, por el par `credentialId|publicKey`. */
  const cuentas = new Map();
  const llamadas = [];

  function exito(ruta, caso, pedido, t) {
    // Un ajeno de la ruta 9 con el número de su sorteo (paquete D, vuelta 3): sin hash, como todo ajeno, y con el vencimiento.
    if (ruta === "sello" && caso === "ajeno-con-sorteo") return { estado: 200, cuerpo: { estado: "ajeno", sorteo: "17", venceLedger: LEDGER_EJEMPLO } };
    switch (ruta) {
      case "desafio":
        return { estado: 200, cuerpo: { desafio: aBase64url(randomBytes(32)), vence: t + 5 * 60_000 } };
      case "entrar":
        return { estado: 200, cuerpo: sesionFalsa(t) };
      case "estado": {
        const ejemplo =
          caso === "vacio"
            ? []
            : [
                { credentialId: CREDENCIAL_EJEMPLO, cuenta: CUENTA_EJEMPLO, publicKey: LLAVE_EJEMPLO, rpId: "localhost", estado: "activa", etiqueta: "celular", creada: t - 24 * HORA_MS, nacimiento: nacimiento() },
                { credentialId: aBase64url(sha256("falso:otra").subarray(0, 16)), cuenta: CUENTA_CREANDO, publicKey: LLAVE_EJEMPLO, rpId: "localhost", estado: "creando", etiqueta: "compu", creada: t, nacimiento: null },
              ];
        const creadas = caso === "vacio" ? [] : [...cuentas.values()].map((c) => ({ ...c, nacimiento: c.estado === "activa" ? nacimiento() : null }));
        const llaves = [...ejemplo, ...creadas];
        return {
          estado: 200,
          cuerpo: {
            llaves,
            sorteos: { quedan: 3, venceProximo: t + 60 * 24 * HORA_MS },
            cupoMes: { sellos: 1, max: 20, liberaEn: t + 10 * 24 * HORA_MS },
            regalo: { estado: "dado" },
            topes: { activas: llaves.filter((l) => l.estado === "activa" || l.estado === "creando").length, maxActivas: 4, puedeCrear: true, proximaEn: null },
          },
        };
      }
      case "regalo":
        return { estado: 200, cuerpo: caso === "ok" ? { dado: true, sorteos: 3, vence: t + 60 * 24 * HORA_MS } : { dado: false, motivo: caso } };
      case "crear": {
        // Las dos comprobaciones baratas que el portero hace antes de crear y que tienen su propio motivo.
        const llave = deBase64url(pedido.publicKey);
        if ((deBase64url(pedido.credentialId)?.length ?? 0) > MAX_CREDENCIAL_BYTES) return { estado: ERRORES["no-permitida"].estado, cuerpo: { motivo: "no-permitida", razon: "credencial-larga" } };
        if (!llave || llave.length !== LARGO_LLAVE || llave[0] !== 0x04) return { estado: ERRORES["no-permitida"].estado, cuerpo: { motivo: "no-permitida", razon: "llave" } };
        const par = `${pedido.credentialId}|${pedido.publicKey}`;
        // El mismo par es la misma fila y la misma cuenta, con una sesión nueva: nunca otra cuenta. El caso dice en qué
        // está (`creando` o, sin caso, ya activa: como una creación que terminó entre dos pedidos).
        const fila = cuentas.get(par) ?? { credentialId: pedido.credentialId, cuenta: cuentaFalsa(pedido.credentialId, pedido.publicKey), publicKey: pedido.publicKey, rpId: "localhost", estado: "activa", etiqueta: pedido.etiqueta, creada: t };
        fila.estado = caso === "creando" ? "creando" : "activa";
        cuentas.set(par, fila);
        const s = sesionFalsa(t);
        return fila.estado === "creando"
          ? { estado: 202, cuerpo: { estado: "creando", credentialId: fila.credentialId, cuenta: fila.cuenta, reintentarEn: t + 3_000, ...s } }
          : { estado: 200, cuerpo: { estado: "activa", credentialId: fila.credentialId, cuenta: fila.cuenta, publicKey: fila.publicKey, nacimiento: nacimiento(), ...s } };
      }
      case "perdida":
        return { estado: 200, cuerpo: { estado: "perdida", ...sesionFalsa(t) } };
      case "cerrar-sesiones":
        return { estado: 200, cuerpo: {} };
      case "sellar": {
        const c = credencialDeEntrada(pedido.auth);
        // Como el portero: la entrada tiene que ser de dirección y de la misma cuenta del cuerpo.
        if (!c || c.cuenta !== pedido.cuenta) return { estado: ERRORES["no-permitida"].estado, cuerpo: { motivo: "no-permitida", razon: "credencial" } };
        const hash = createHash("sha256").update(pedido.auth).digest("hex");
        return caso === "repetido" ? { estado: 200, cuerpo: { estado: "ok", hash, nonce: c.nonce, sorteo: "17" } } : { estado: 200, cuerpo: { estado: "enviado", hash, nonce: c.nonce } };
      }
      case "cupon":
        return { estado: 200, cuerpo: { repetido: caso === "repetido", sorteosSumados: caso === "repetido" ? 0 : 3, sorteos: { quedan: 6, proximoVence: { fecha: t + 60 * 24 * HORA_MS, cuantos: 3 } } } };
      case "orden": {
        // Como el portero de verdad: el primer paquete y lo que no se vende son `producto`, y la cantidad va solo con el de por unidad.
        if (!["sorteo", "p10", "p50"].includes(pedido.producto)) return { estado: 400, cuerpo: { motivo: "producto" } };
        if ((pedido.producto === "sorteo") !== (pedido.cantidad !== undefined)) return { estado: 400, cuerpo: { motivo: "forma" } };
        return { estado: 200, cuerpo: { orden: ordenFalsa(pedido, t) } };
      }
      case "comprado":
        return { estado: 200, cuerpo: { cupon: caso !== "nada", venta: caso === "ok" || caso === "bolsa" || caso === "permiso", ...(caso === "bolsa" ? { bolsa: true } : {}), ...(caso === "permiso" ? { permiso: true } : {}) } };
      case "permiso":
        return { estado: 200, cuerpo: { estado: caso === "enviado" ? "enviado" : "abierto", hash: HASH_A } };
      case "pago":
        return caso === "pendiente"
          ? { estado: 200, cuerpo: { pagada: false, recibido: "0", total: "5", minimo: "4.75" } }
          : { estado: 200, cuerpo: { pagada: true, sorteos: { quedan: 13, proximoVence: { fecha: t + 60 * 24 * HORA_MS, cuantos: 3 } } } };
      case "unir":
        return { estado: 200, cuerpo: { cuentas: caso === "sin-cuentas" ? [] : [CUENTA_DE_ANTES] } };
      case "sello":
        // Como el portero de verdad: sin fila no hay vencimiento, y el hash viaja solo con lo que tiene una transacción propia en
        // la red (reservado, enviado, ok y fallo), nunca con `devuelto` ni con `ajeno`.
        if (caso === "ok") return { estado: 200, cuerpo: { estado: "ok", hash: HASH_A, sorteo: "17", venceLedger: LEDGER_EJEMPLO } };
        if (caso === "no-recibido") return { estado: 200, cuerpo: { estado: "no-recibido" } };
        if (caso === "devuelto" || caso === "ajeno") return { estado: 200, cuerpo: { estado: caso, venceLedger: LEDGER_EJEMPLO } };
        return { estado: 200, cuerpo: { estado: caso, hash: HASH_A, venceLedger: LEDGER_EJEMPLO } };
    }
    throw new Error(`ruta sin éxito: ${ruta}`);
  }

  async function atender(request) {
    const url = new URL(request.url);
    const origen = request.headers.get("Origin");
    const deLoComprado = ["cupon", "orden", "pago", "comprado"].some((r) => url.pathname === `${PREFIJO_RUTAS}${r}`);
    if (!url.pathname.startsWith(PREFIJO_RUTAS) || apagado) {
      // Como el portero de hoy: al preflight le contesta 204 con el CORS de siempre, y a lo demás, 404.
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsDeHoy(origen) });
      return json({ motivo: "no-existe" }, 404);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origen) });
    const cabeceras = cors(origen);
    // El portero de antes del cupón y la compra con la llave: no conoce esas rutas.
    if (sinLoComprado && deLoComprado) return json({ motivo: "no-existe" }, 404, cabeceras);
    const declarado = Number(request.headers.get("Content-Length") ?? "");
    const enc = revisarEncabezado(
      { metodo: request.method, camino: url.pathname, origen, autorizacion: request.headers.get("Authorization"), largoDeclarado: Number.isFinite(declarado) && request.headers.has("Content-Length") ? declarado : null },
      origenPermitido,
    );
    if (!enc.ok) return json(enc.cuerpo, enc.estado, cabeceras);
    const texto = RUTAS[enc.ruta].metodo === "POST" ? await request.text() : null;
    const rev = revisarCuerpo(enc.ruta, texto, url.searchParams);
    if (!rev.ok) return json(rev.cuerpo, rev.estado, cabeceras);
    const textoDelCaso = request.headers.get(CABECERA_CASO);
    const caso = leerCaso(enc.ruta, textoDelCaso);
    if (!caso) throw new Error(`el portero falso no tiene el caso ${JSON.stringify(textoDelCaso)} en ${enc.ruta}`);
    const t = ahora();
    const r = caso.exito ? exito(enc.ruta, caso.exito, rev.pedido, t) : { estado: ERRORES[caso.motivo].estado, cuerpo: { motivo: caso.motivo, ...camposDeError(enc.ruta, caso.motivo, caso.variante, t, rev.pedido) } };
    llamadas.push({ ruta: enc.ruta, caso: caso.exito ?? (caso.variante === undefined ? caso.motivo : `${caso.motivo}:${caso.variante}`), estado: r.estado });
    return json(r.cuerpo, r.estado, cabeceras);
  }

  return { atender, llamadas, cuentas };
}

/**
 * El falso detrás de un servidor HTTP local, para un navegador de prueba. Escucha solo en 127.0.0.1. `puerto` 0 elige uno
 * libre. Devuelve la dirección y cómo cerrarlo.
 */
export async function servirPorteroFalso({ puerto = 0, ...opciones } = {}) {
  const falso = crearPorteroFalso(opciones);
  const servidor = createServer(async (req, res) => {
    try {
      const partes = [];
      for await (const p of req) partes.push(p);
      const cuerpo = Buffer.concat(partes);
      const cabeceras = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") cabeceras.set(k, v);
      const metodo = req.method ?? "GET";
      const pedido = new Request(`http://127.0.0.1${req.url ?? "/"}`, { method: metodo, headers: cabeceras, ...(metodo === "GET" || metodo === "HEAD" || metodo === "OPTIONS" ? {} : { body: cuerpo }) });
      const r = await falso.atender(pedido);
      res.writeHead(r.status, Object.fromEntries(r.headers.entries()));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ motivo: "interno", falso: String(e instanceof Error ? e.message : e).slice(0, 200) }));
    }
  });
  await new Promise((listo) => servidor.listen(puerto, "127.0.0.1", listo));
  const direccion = servidor.address();
  const url = `http://127.0.0.1:${typeof direccion === "object" && direccion ? direccion.port : puerto}`;
  return { url, falso, cerrar: () => new Promise((listo) => servidor.close(() => listo())) };
}
