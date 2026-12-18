// Prueba la llave de quien organiza contra el portero local de la corrida de prueba, sin navegador. Lo levanta y lo corre
// prueba-local/correr.mjs, que es la forma de usarlo:
//
//   node workers/patrocinio/prueba-local/correr.mjs
//
// A mano, contra un portero ya levantado por el corredor (con --servir):
//
//   PORTERO_PRUEBA_ADMIN=<clave de administración de la corrida> node workers/patrocinio/probar-llave.mjs http://127.0.0.1:<puerto> --fase limpio --estado <archivo>
//
// El archivo de estado lleva sesiones vivas, un token y los datos de las personas de la prueba: solo se acepta dentro de la
// carpeta ignorada de las corridas (.wrangler/prueba-local/<corrida>/) y si git la ignora de verdad (prueba-local/ruta-de-estado.mjs).
//
// Dos fases, cada una sobre el mismo almacén:
//   limpio    con el almacén recién creado: el desafío, entrar con el token de Google, la sesión, el regalo, cerrar las
//             sesiones y marcar perdida, con sus errores, dos pedidos a la vez, Google caído, y que el exporte no muestre
//             correos, identificadores de Google, tokens ni sesiones. Y UNA creación real en la red de prueba (ruta 5), con
//             una passkey del autenticador de programa, que queda en el aire a propósito: la guarda del portero retiene las
//             confirmaciones, así el portero manda la creación y contesta 202 sin saber que entró. Deja en el archivo de
//             estado lo que mira el reinicio y todo lo de la prueba que el almacén no puede guardar: el corredor lo busca en
//             todas las tablas y columnas del SQLite con el portero apagado.
//   reinicio  después de apagar y levantar el portero con la misma carpeta (y la siembra del corredor: una cuenta de sellar
//             para una persona y otra persona bloqueada): lo de antes sigue, y marcar perdida corta las sesiones. La
//             creación en el aire la termina la alarma: queda activa, el mismo pedido no crea otra, el sobre que entró pasa
//             `comprobarCreacion` del sitio, su huella es la de `src/llave/crear-muestra.json`, la cuenta existe en la red
//             con su código y su llave, y el desplegador y las selladoras no gastaron ni un stroop (paga la patrocinadora).
//
// Cada respuesta de /v1/llave/ se pasa además por el contrato de las rutas (src/llave/contrato-portero.ts). Imprime OK o
// FALLA por prueba y sale con 1 si alguna falla (con 2 si no pudo seguir). Lo que imprime, las respuestas de una prueba que
// falla y los errores pasan por prueba-local/redactar.mjs: sin sesiones, tokens, autorizaciones ni semillas. Se niega a
// correr contra otra cosa que 127.0.0.1 o localhost. Fuera del portero local, sale solo a la red de prueba, con la política
// de prueba-local/red-de-prueba.mjs (el corredor ya la carga; a mano, la pone este programa): lee las cuentas públicas de
// .prueba.json, sus saldos, la transacción y la cuenta creada. Nada en la red principal. El sello (paquete D) tiene su lugar
// marcado abajo.

import { readFileSync, writeFileSync } from "node:fs";
import { request as pedidoHttp } from "node:http";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Address, StrKey } from "@stellar/stellar-sdk";
import { crearAutenticador } from "../../scripts/lib/autenticador-de-programa.mjs";
import { problemaDeRespuesta } from "../../src/llave/contrato-portero.ts";
import { cambiosDeSaldos, compararHuellas, huellaDelSobre, huellaEsperadaDeLaMuestra, leerCuentaEnLaRed, recursosComparados, reintentar, revisarCuentaEnLaRed, saldosDe, transaccionEnHorizon } from "./prueba-local/creacion-en-vivo.mjs";
import { importarDelSitio } from "./prueba-local/del-sitio.mjs";
import { instalarFetchDePrueba, politicaDeEsteProceso } from "./prueba-local/red-de-prueba.mjs";
import { crearRedactor, secretosParaRedactar } from "./prueba-local/redactar.mjs";
import { revisarRutaDeEstado } from "./prueba-local/ruta-de-estado.mjs";
import { VERIFICADOR_DE_PRUEBA, cuentasPublicas, direccionDeLaCuenta, firmanteDeLaCuenta, salDeLaCuenta } from "./prueba-local/testnet-llave.mjs";
import { servidor } from "./testnet.mjs";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(base)) {
  console.error("probar-llave.mjs solo corre contra el portero local de la corrida de prueba (http://127.0.0.1:<puerto>).");
  process.exit(2);
}
// Lo que sale de este programa: el portero local y la red de prueba, nada más. El corredor carga la política antes que él
// (`precarga-red.mjs`); a mano, se pone acá, con este portero como el único de la máquina.
if (!politicaDeEsteProceso()) instalarFetchDePrueba({ locales: [base] });
const AQUI = dirname(fileURLToPath(import.meta.url));
const opcion = (nombre) => (process.argv.includes(nombre) ? process.argv[process.argv.indexOf(nombre) + 1] : null);
const fase = opcion("--fase") ?? "limpio";
const ADMIN = process.env.PORTERO_PRUEBA_ADMIN ?? "";
/** Lo que se imprime, tapado: los secretos de esta máquina (`.prueba.json` y `.dev.vars` del portero) y la clave de administración. */
const redactor = crearRedactor([...secretosParaRedactar(AQUI), ADMIN]);
let archivoEstado = opcion("--estado");
if (archivoEstado !== null) {
  try {
    archivoEstado = revisarRutaDeEstado(archivoEstado);
  } catch (e) {
    console.error(redactor.texto(String(e?.message ?? e)));
    process.exit(2);
  }
}
if (fase !== "limpio" && fase !== "reinicio") {
  console.error("--fase limpio o --fase reinicio");
  process.exit(2);
}
if (fase === "reinicio" && !archivoEstado) {
  console.error("el reinicio necesita el archivo de estado de la fase limpio (--estado)");
  process.exit(2);
}

/** El origen del sitio armado con la llave de prueba: el único que aceptan las rutas de la llave en la corrida local. */
const ORIGEN = "http://localhost:4173";
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

let fallas = 0;
let total = 0;
function ver(nombre, ok, detalle = "") {
  total++;
  if (!ok) fallas++;
  console.log(redactor.texto(`${ok ? "OK   " : "FALLA"} ${nombre}${!ok && detalle ? ` (${detalle})` : ""}`));
}

/**
 * Los tokens y las sesiones que vio la prueba, de cualquier respuesta: el corredor los busca en el almacén con el portero
 * apagado (junto con los correos y los identificadores de Google de las personas).
 */
const vistos = { tokens: new Set(), sesiones: new Set() };
function anotarVistos(x) {
  if (!x || typeof x !== "object") return;
  for (const [k, v] of Object.entries(x)) {
    if (k === "token" && typeof v === "string") vistos.tokens.add(v);
    else if (k === "sesion" && typeof v === "string") vistos.sesiones.add(v);
    else anotarVistos(v);
  }
}

/** Las formas de un correo que no pueden estar guardadas: tal cual, en minúsculas y como lo junta Google (sin puntos ni +etiqueta). */
function formasDelCorreo(correo) {
  const c = correo.toLowerCase();
  const [local, dominio] = c.split("@");
  const formas = [correo, c];
  if (dominio === "gmail.com" || dominio === "googlemail.com") formas.push(`${local.split("+")[0].replace(/\./g, "")}@gmail.com`);
  return formas;
}

/** Lo que la prueba sabe que el almacén no puede guardar, sumado a lo que ya traía `antes`. */
function prohibidosDe(personas, antes = {}) {
  const juntar = (a, b) => [...new Set([...(a ?? []), ...b])];
  return {
    correos: juntar(antes.correos, personas.flatMap((p) => formasDelCorreo(p.correo))),
    subs: juntar(antes.subs, personas.map((p) => p.sub)),
    tokens: juntar(antes.tokens, [...vistos.tokens]),
    sesiones: juntar(antes.sesiones, [...vistos.sesiones]),
  };
}

// ---------- ayudas ----------

const RUTAS = { "/v1/llave/desafio": "desafio", "/v1/llave/entrar": "entrar", "/v1/llave/estado": "estado", "/v1/llave/regalo": "regalo", "/v1/llave/crear": "crear", "/v1/llave/perdida": "perdida", "/v1/llave/cerrar-sesiones": "cerrar-sesiones", "/v1/llave/sellar": "sellar", "/v1/llave/sello": "sello" };
let fueraDeContrato = [];

/** Un pedido al portero. Lo que contesta una ruta de la llave se pasa también por el contrato. */
async function pedir(metodo, ruta, { cuerpo, sesion, origen = ORIGEN, cabeceras = {}, crudo } = {}) {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { ...(origen ? { Origin: origen } : {}), ...(cuerpo !== undefined || crudo !== undefined ? { "Content-Type": "application/json" } : {}), ...(sesion ? { Authorization: `Bearer ${sesion}` } : {}), ...cabeceras },
    ...(crudo !== undefined ? { body: crudo } : cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
  });
  let json = null;
  try {
    json = await r.json();
  } catch {}
  anotarVistos(json);
  const nombre = RUTAS[ruta.split("?")[0]];
  if (nombre && r.status !== 204) {
    const problema = problemaDeRespuesta(nombre, r.status, json);
    if (problema) fueraDeContrato.push(`${metodo} ${ruta.split("?")[0]} ${r.status} ${problema}`);
  }
  return { estado: r.status, json, cabeceras: r.headers };
}

/** Un pedido con otro anfitrión en la cabecera Host (lo que no deja hacer fetch): como si llegara a otro nombre. */
function pedirConAnfitrion(metodo, ruta, anfitrion, { cuerpo, cabeceras = {} } = {}) {
  const u = new URL(base + ruta);
  const texto = cuerpo === undefined ? null : JSON.stringify(cuerpo);
  return new Promise((listo, mal) => {
    const req = pedidoHttp(
      { host: u.hostname, port: u.port, path: u.pathname + u.search, method: metodo, headers: { Host: anfitrion, ...(texto ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(texto) } : {}), ...cabeceras } },
      (res) => {
        let datos = "";
        res.on("data", (c) => (datos += c));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(datos);
          } catch {}
          anotarVistos(json);
          listo({ estado: res.statusCode, json });
        });
      },
    );
    req.on("error", mal);
    if (texto) req.write(texto);
    req.end();
  });
}

const ajustar = (clave, valor) => pedir("PUT", "/v1/patrocinio/ajustes", { origen: null, cabeceras: { Authorization: `Bearer ${ADMIN}` }, cuerpo: { clave, valor } });

/** Un token de Google de mentira, emitido por la entrada de prueba del portero. */
async function token(pedido = {}) {
  const r = await pedir("POST", "/__prueba/token", { origen: null, cuerpo: pedido });
  if (r.estado !== 200 || typeof r.json?.token !== "string") throw new Error(`el emisor de tokens de prueba contestó ${r.estado} ${redactor.json(r.json)}`);
  return r.json.token;
}

async function desafio(proposito) {
  const r = await pedir("POST", "/v1/llave/desafio", { cuerpo: { proposito } });
  if (r.estado !== 200) throw new Error(`el desafío de ${proposito} dio ${r.estado}`);
  return r.json.desafio;
}

/**
 * Una persona de prueba: un sub de Google al azar y su correo. El sub lleva letras y rayas que un hash en hex no tiene: así
 * buscarlo en el almacén no puede dar un falso positivo dentro de una huella.
 */
/** Un correo de Gmail que no es de nadie: Gmail no deja crear nombres de menos de seis letras. */
const enGmail = (nombre) => `${nombre}@${"gmail.com"}`;
const persona = (correo) => ({ sub: `sub-prueba-${randomBytes(12).toString("base64url")}`, correo });
const reclamosDe = (p, extra = {}) => ({ sub: p.sub, email: p.correo, ...extra });

/** Entra con un token nuevo y un desafío de entrar. Devuelve la respuesta y el token usado. */
async function entrar(p, { reclamos = {}, quitar, cabecera, firma, nonce } = {}) {
  const n = nonce === undefined ? await desafio("entrar") : nonce;
  const t = await token({ reclamos: reclamosDe(p, n === null ? reclamos : { nonce: n, ...reclamos }), ...(quitar ? { quitar } : {}), ...(cabecera ? { cabecera } : {}), ...(firma ? { firma } : {}) });
  return { ...(await pedir("POST", "/v1/llave/entrar", { cuerpo: { token: t } })), token: t };
}

async function sesionDe(p) {
  const r = await entrar(p);
  if (r.estado !== 200) throw new Error(`entrar dio ${r.estado} ${redactor.json(r.json)}`);
  return r.json.sesion;
}

const estadoDe = (sesion) => pedir("GET", "/v1/llave/estado", { sesion });
/** Lo que se muestra de una respuesta cuando una prueba falla: el estado y el cuerpo, con sesiones, tokens y secretos tapados. */
const motivo = (r) => `${r.estado} ${redactor.json(r.json)}`;
const esError = (r, estado, m, extra = {}) => r.estado === estado && r.json?.motivo === m && Object.entries(extra).every(([k, v]) => r.json?.[k] === v);
const cuentaC = () => StrKey.encodeContract(randomBytes(32));

// ---------- 0. el portero local ----------

console.log(`# la llave contra el portero local en ${base} (fase ${fase})\n`);
let r;
try {
  await todo();
} catch (e) {
  // Un error que corta la prueba se imprime tapado, como todo lo demás, y la prueba sale con 2.
  console.error(redactor.texto(`la prueba no pudo seguir: ${e?.stack ?? e}`));
  process.exit(2);
}
if (fueraDeContrato.length) for (const x of [...new Set(fueraDeContrato)]) console.log(redactor.texto(`      fuera del contrato: ${x}`));
ver("todas las respuestas de /v1/llave/ cumplen el contrato de las rutas", fueraDeContrato.length === 0, `${fueraDeContrato.length} fuera`);
console.log(`\n${total - fallas} de ${total} pruebas en verde${fallas ? `; ${fallas} FALLAN` : ""}`);
process.exit(fallas ? 1 : 0);

/** La prueba entera: lo común y la fase pedida. */
async function todo() {
  r = await pedir("GET", "/", { origen: null });
  ver("el portero contesta", r.estado === 200 && r.json?.servicio === "tinkazo-patrocinio", motivo(r));
  r = await pedirConAnfitrion("POST", "/__prueba/token", "p.tinkazo.app", { cuerpo: {} });
  ver("el emisor de tokens de prueba no contesta a otro anfitrión que esta máquina (sigue al 404 del portero)", r.estado === 404 && r.json?.motivo === "no-existe", motivo(r));
  r = await pedirConAnfitrion("POST", "/__prueba/token", "127.0.0.1", { cuerpo: {}, cabeceras: { Origin: ORIGEN } });
  ver("ni a un pedido con Origin, como el de una página", r.estado === 404 && r.json?.motivo === "no-existe", motivo(r));
  r = await pedirConAnfitrion("POST", "/__prueba/token", "127.0.0.1", { cuerpo: {}, cabeceras: { "Sec-Fetch-Site": "same-site" } });
  ver("ni a un pedido con Sec-Fetch-Site, que manda todo navegador", r.estado === 404 && r.json?.motivo === "no-existe", motivo(r));
  r = await pedirConAnfitrion("POST", "/__prueba/token", "127.0.0.1", { cuerpo: {} });
  ver("a un programa de esta máquina sí le contesta", r.estado === 200 && typeof r.json?.token === "string", motivo(r));
  r = await pedir("POST", "/__prueba/token", { origen: null, cuerpo: { otro: 1 } });
  ver("el emisor rechaza un pedido con campos que no conoce", r.estado === 400, motivo(r));

  if (fase === "limpio") await limpio();
  else await reinicio();
}

// ==================================================================================================== fase limpio

async function limpio() {
  const A = persona(enGmail("Ana.B"));
  // El mismo correo que A según Google: sin puntos y sin la etiqueta con signo más. Es otra cuenta de Google, el mismo regalo.
  const B = persona(enGmail("a.na.b+tinkazo"));
  const C = persona("carla.quispe@example.com");
  const D = persona("diego.mamani@example.com");
  const E = persona("elena.choque@example.com");

  // ---------- 1. el desafío y la capa común ----------
  console.log("\n## 1. el desafío y la capa común");
  const antes = Date.now();
  r = await pedir("POST", "/v1/llave/desafio", { cuerpo: { proposito: "entrar" } });
  ver("el desafío: 200 con 32 bytes en base64url y 5 minutos de vida", r.estado === 200 && /^[A-Za-z0-9_-]{43}$/.test(r.json?.desafio ?? "") && Math.abs(r.json.vence - antes - 300_000) < 15_000, motivo(r));
  const otro = await pedir("POST", "/v1/llave/desafio", { cuerpo: { proposito: "entrar" } });
  ver("cada pedido da uno nuevo", otro.estado === 200 && otro.json?.desafio !== r.json?.desafio);
  r = await pedir("GET", "/v1/llave/desafio");
  ver("otro método: 405 metodo", esError(r, 405, "metodo"), motivo(r));
  r = await pedir("POST", "/v1/llave/desafio", { origen: null, cuerpo: { proposito: "entrar" } });
  ver("sin Origin: 403 origen", esError(r, 403, "origen"), motivo(r));
  r = await pedir("POST", "/v1/llave/desafio", { origen: "https://otro.example", cuerpo: { proposito: "entrar" } });
  ver("desde otro sitio: 403 origen", esError(r, 403, "origen"), motivo(r));
  r = await pedir("POST", "/v1/llave/desafio", { crudo: "esto no es json" });
  ver("un cuerpo que no es JSON: 400 cuerpo", esError(r, 400, "cuerpo"), motivo(r));
  r = await pedir("POST", "/v1/llave/desafio", { crudo: JSON.stringify({ proposito: "entrar", relleno: "x".repeat(9000) }) });
  ver("un cuerpo de más de 8 KB: 400 cuerpo", esError(r, 400, "cuerpo"), motivo(r));
  r = await pedir("POST", "/v1/llave/desafio", { cuerpo: { proposito: "otro" } });
  ver("un propósito que no existe: 400 forma", esError(r, 400, "forma"), motivo(r));
  r = await pedir("POST", "/v1/llave/desafio", { cuerpo: { proposito: "entrar", extra: 1 } });
  ver("un campo de más: 400 forma", esError(r, 400, "forma"), motivo(r));
  r = await pedir("POST", "/v1/llave/nada", { cuerpo: {} });
  ver("una ruta de la llave que no existe: 404 no-existe", esError(r, 404, "no-existe"), motivo(r));
  r = await pedirConAnfitrion("POST", "/v1/llave/desafio", "p.tinkazo.app", { cuerpo: { proposito: "entrar" }, cabeceras: { Origin: ORIGEN } });
  ver("en la red de prueba la llave atiende solo a esta máquina: con otro anfitrión, 404 como apagada", esError(r, 404, "no-existe"), motivo(r));
  {
    const pre = await fetch(`${base}/v1/llave/estado`, { method: "OPTIONS", headers: { Origin: ORIGEN, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" } });
    ver("el preflight deja al sitio local mandar la sesión", pre.status === 204 && pre.headers.get("access-control-allow-origin") === ORIGEN && /authorization/i.test(pre.headers.get("access-control-allow-headers") ?? ""), `${pre.status} ${pre.headers.get("access-control-allow-origin")}`);
  }

  // ---------- 2. Google sin contestar: lo primero que verifica este arranque ----------
  console.log("\n## 2. Google sin contestar");
  {
    const n = await desafio("entrar");
    const t = await token({ reclamos: reclamosDe(A, { nonce: n }) });
    await pedir("POST", "/__prueba/google", { origen: null, cuerpo: { caidas: true } });
    r = await pedir("POST", "/v1/llave/entrar", { cuerpo: { token: t } });
    ver("sin las llaves de Google: 503 google", esError(r, 503, "google"), motivo(r));
    await pedir("POST", "/__prueba/google", { origen: null, cuerpo: { caidas: false } });
    // El verificador no vuelve a pedirlas antes de 3 s desde la falla.
    await dormir(3_300);
    r = await pedir("POST", "/v1/llave/entrar", { cuerpo: { token: t } });
    ver("con Google de vuelta, el mismo token entra: la falla no gastó el desafío", r.estado === 200 && typeof r.json?.sesion === "string", motivo(r));
  }

  // ---------- 3. el token de Google ----------
  console.log("\n## 3. el token de Google");
  const ahora = () => Math.floor(Date.now() / 1000);
  const casos = [
    ["firmado con otra llave", { firma: "ajena" }, "firma"],
    ["con alg none", { cabecera: { alg: "none" } }, "firma"],
    ["con alg HS256", { cabecera: { alg: "HS256" } }, "firma"],
    ["con una llave que Google no publicó", { cabecera: { kid: "otra-llave" } }, "firma"],
    ["de otro emisor", { reclamos: { iss: "https://accounts.otro.example" } }, "emisor"],
    ["de otra audiencia", { reclamos: { aud: "otra.tinkazo.invalid" } }, "audiencia"],
    ["vencido", { reclamos: { exp: ahora() - 10 } }, "vencido"],
    ["sin correo verificado", { reclamos: { email_verified: false } }, "correo-sin-verificar"],
    ["de una cuenta de servicio", { reclamos: { email: ["robot", "proyecto.iam.gserviceaccount.com"].join("@") } }, "correo-sin-verificar"],
    ["emitido hace más de 300 s", { reclamos: { iat: ahora() - 400 } }, "viejo"],
    ["sin la hora de emisión", { quitar: ["iat"] }, "viejo"],
    ["con un sub que no es de Google", { reclamos: { sub: "google:dos-puntos" } }, "mal-formado"],
  ];
  for (const [nombre, variante, razon] of casos) {
    r = await entrar(A, variante);
    ver(`token ${nombre}: 401 token ${razon}`, esError(r, 401, "token", { razon }), motivo(r));
  }
  for (const [nombre, nonce] of [
    ["sin nonce", null],
    ["con un nonce que no tiene la forma de un desafío", "abc"],
    ["con un desafío que el portero nunca emitió", randomBytes(32).toString("base64url")],
    ["con un desafío de crear", await desafio("crear")],
    ["con un desafío de perdida", await desafio("perdida")],
    ["con un desafío con un carácter cambiado", (() => {
      const d = otro.json.desafio;
      return `${d.slice(0, 20)}${d[20] === "A" ? "B" : "A"}${d.slice(21)}`;
    })()],
  ]) {
    r = await entrar(A, nonce === null ? { nonce: null, quitar: ["nonce"] } : { nonce });
    ver(`token ${nombre}: 401 token nonce`, esError(r, 401, "token", { razon: "nonce" }), motivo(r));
  }
  r = await pedir("POST", "/v1/llave/entrar", { cuerpo: { token: "uno.dos" } });
  ver("un token sin forma de token: 400 forma", esError(r, 400, "forma"), motivo(r));

  // ---------- 4. entrar ----------
  console.log("\n## 4. entrar");
  const e1 = await entrar(A);
  ver("entrar con un token bueno: 200 con una sesión tk1. de 30 días", e1.estado === 200 && e1.json?.sesion?.startsWith("tk1.") && Math.abs(e1.json.vence - Date.now() - 30 * 24 * 3_600_000) < 60_000, motivo(e1));
  r = await pedir("POST", "/v1/llave/entrar", { cuerpo: { token: e1.token } });
  ver("el mismo token otra vez: 401 token nonce (el desafío sirve una vez)", esError(r, 401, "token", { razon: "nonce" }), motivo(r));
  {
    const n = await desafio("entrar");
    const t = await token({ reclamos: reclamosDe(B, { nonce: n }) });
    const dos = await Promise.all([pedir("POST", "/v1/llave/entrar", { cuerpo: { token: t } }), pedir("POST", "/v1/llave/entrar", { cuerpo: { token: t } })]);
    const buenas = dos.filter((x) => x.estado === 200).length;
    const nonce = dos.filter((x) => esError(x, 401, "token", { razon: "nonce" })).length;
    ver("el mismo token dos veces a la vez: entra una sola", buenas === 1 && nonce === 1, dos.map(motivo).join(" | "));
  }
  const A1 = e1.json.sesion;
  const A2 = await sesionDe(A);
  ver("la misma persona puede tener dos sesiones a la vez", (await estadoDe(A1)).estado === 200 && (await estadoDe(A2)).estado === 200);

  // ---------- 5. la sesión y el estado ----------
  console.log("\n## 5. la sesión y el estado");
  r = await pedir("GET", "/v1/llave/estado");
  ver("el estado sin sesión: 401 sesion forma", esError(r, 401, "sesion", { razon: "forma" }), motivo(r));
  r = await pedir("GET", "/v1/llave/estado", { cabeceras: { Authorization: "Bearer eyJhbGciOi.otra.cosa" } });
  ver("con algo que no es una sesión tk1.: 401 sesion forma", esError(r, 401, "sesion", { razon: "forma" }), motivo(r));
  {
    const [pre, carga, mac] = A1.split(".");
    const tocada = `${pre}.${carga.slice(0, -2)}${carga.slice(-2, -1) === "A" ? "B" : "A"}${carga.slice(-1)}.${mac}`;
    r = await estadoDe(tocada);
    ver("una sesión con la carga tocada: 401 sesion forma", esError(r, 401, "sesion", { razon: "forma" }), motivo(r));
  }
  r = await estadoDe(A1);
  const e = r.json ?? {};
  ver(
    "el estado de una persona nueva: sin cuentas, sin sorteos, el regalo disponible y puede crear",
    r.estado === 200 && Array.isArray(e.llaves) && e.llaves.length === 0 && e.sorteos?.quedan === 0 && e.sorteos?.venceProximo === null && e.cupoMes?.sellos === 0 && e.cupoMes?.max >= 1 && e.regalo?.estado === "disponible" && e.topes?.activas === 0 && e.topes?.maxActivas === 4 && e.topes?.puedeCrear === true && e.topes?.proximaEn === null,
    motivo(r),
  );

  // ---------- 6. el regalo ----------
  console.log("\n## 6. el regalo");
  r = await pedir("POST", "/v1/llave/regalo", { sesion: A1, cuerpo: {} });
  const sorteosDelRegalo = r.json?.sorteos;
  ver("el regalo de una persona nueva: 200 dado, con sus sorteos y su vencimiento", r.estado === 200 && r.json?.dado === true && sorteosDelRegalo >= 1 && r.json?.vence > Date.now(), motivo(r));
  const venceRegalo = r.json?.vence;
  r = await estadoDe(A2);
  ver("el estado dice regalo dado y los sorteos, con otra sesión de la misma persona", r.json?.regalo?.estado === "dado" && r.json?.sorteos?.quedan === sorteosDelRegalo && r.json?.sorteos?.venceProximo === venceRegalo, motivo(r));
  r = await pedir("POST", "/v1/llave/regalo", { sesion: A2, cuerpo: {} });
  ver("pedirlo otra vez: 200 dado:false ya (uno por persona)", r.estado === 200 && r.json?.dado === false && r.json?.motivo === "ya", motivo(r));
  const B1 = await sesionDe(B);
  r = await estadoDe(B1);
  ver("otra cuenta de Google con el mismo correo (puntos y +etiqueta): el estado dice otro-camino", r.json?.regalo?.estado === "otro-camino", motivo(r));
  r = await pedir("POST", "/v1/llave/regalo", { sesion: B1, cuerpo: {} });
  ver("y el regalo no se da otra vez: 200 dado:false otro-camino", r.estado === 200 && r.json?.dado === false && r.json?.motivo === "otro-camino", motivo(r));
  {
    const D1 = await sesionDe(D);
    const dos = await Promise.all([pedir("POST", "/v1/llave/regalo", { sesion: D1, cuerpo: {} }), pedir("POST", "/v1/llave/regalo", { sesion: D1, cuerpo: {} })]);
    const dados = dos.filter((x) => x.json?.dado === true).length;
    const ya = dos.filter((x) => x.json?.dado === false && x.json?.motivo === "ya").length;
    ver("el regalo pedido dos veces a la vez: se da una sola vez", dados === 1 && ya === 1, dos.map(motivo).join(" | "));
    r = await estadoDe(D1);
    ver("y la persona tiene los sorteos de un solo regalo", r.json?.sorteos?.quedan === sorteosDelRegalo, motivo(r));
  }
  {
    const C1 = await sesionDe(C);
    const a = await ajustar("llave_regalo_hora", 1);
    ver("el freno de regalos por hora se baja a 1 con la clave de administración", a.estado === 200, motivo(a));
    r = await pedir("POST", "/v1/llave/regalo", { sesion: C1, cuerpo: {} });
    ver("con el freno lleno: 429 freno hora", esError(r, 429, "freno", { que: "hora" }), motivo(r));
    r = await estadoDe(C1);
    ver("y el estado dice freno", r.json?.regalo?.estado === "freno", motivo(r));
    // Vuelve al valor de siempre (10): con 0, después de la revisión de B, el regalo queda cerrado.
    await ajustar("llave_regalo_hora", 10);
    r = await pedir("POST", "/v1/llave/regalo", { sesion: C1, cuerpo: {} });
    ver("con el freno de vuelta, se da", r.estado === 200 && r.json?.dado === true, motivo(r));
  }

  // ---------- 7. cerrar las sesiones ----------
  console.log("\n## 7. cerrar las sesiones");
  r = await pedir("POST", "/v1/llave/cerrar-sesiones", { cuerpo: {} });
  ver("cerrar sin sesión: 401 sesion forma", esError(r, 401, "sesion", { razon: "forma" }), motivo(r));
  r = await pedir("POST", "/v1/llave/cerrar-sesiones", { sesion: A1, cuerpo: {} });
  ver("cerrar las sesiones: 200 {}", r.estado === 200 && r.json && Object.keys(r.json).length === 0, motivo(r));
  r = await estadoDe(A1);
  ver("la sesión con que se cerró queda cortada: 401 sesion cortada", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));
  r = await estadoDe(A2);
  ver("y la otra sesión de la persona también", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));
  r = await pedir("POST", "/v1/llave/cerrar-sesiones", { sesion: A1, cuerpo: {} });
  ver("cerrar con una sesión ya cortada: 401 sesion cortada", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));
  r = await estadoDe(B1);
  ver("las sesiones de otra persona siguen", r.estado === 200, motivo(r));
  const eA3 = await entrar(A);
  const A3 = eA3.json?.sesion;
  r = await estadoDe(A3);
  ver("entrar de nuevo da una sesión que vale, y el regalo sigue", r.estado === 200 && r.json?.regalo?.estado === "dado", motivo(r));

  // ---------- 8. marcar perdida, sin cuentas todavía ----------
  console.log("\n## 8. marcar perdida, sin cuentas todavía");
  {
    const n = await desafio("perdida");
    const t = await token({ reclamos: reclamosDe(A, { nonce: n }) });
    r = await pedir("POST", "/v1/llave/perdida", { cuerpo: { token: t, cuenta: cuentaC() } });
    ver("una cuenta sin fila: 404 sin-llave", esError(r, 404, "sin-llave"), motivo(r));
    const n2 = await desafio("entrar");
    const t2 = await token({ reclamos: reclamosDe(A, { nonce: n2 }) });
    r = await pedir("POST", "/v1/llave/perdida", { cuerpo: { token: t2, cuenta: cuentaC() } });
    ver("con un desafío de entrar: 401 token nonce", esError(r, 401, "token", { razon: "nonce" }), motivo(r));
    r = await pedir("POST", "/v1/llave/perdida", { cuerpo: { token: t2, cuenta: "GAYWGZ4P5NHJU2UL7TGWSP6ZF5BYEBZ4WP7TZDBDZ3FXUN5DHGAMDGKU" } });
    ver("con una cuenta G en lugar de una C: 400 forma", esError(r, 400, "forma"), motivo(r));
  }

  // ---------- 9. crear: una cuenta de verdad en la red de prueba, que queda en el aire ----------
  // Una sola creación real, para D, con una passkey del autenticador de programa. Antes se pone la retención de la guarda: la
  // consulta de la transacción no sale, así que el portero manda la creación, la red la toma y el portero contesta 202 sin saber
  // que entró. La retención queda puesta hasta que el corredor apaga el portero: la creación cruza el reinicio en el aire y la
  // tiene que terminar la alarma (fase reinicio, sección 4). Sellar y la consulta del sello (paquete D) todavía no tienen
  // manejador: si llega uno y esta sección no cambia, esas dos pruebas fallan a propósito.
  console.log("\n## 9. crear: una cuenta de verdad en la red de prueba, que queda en el aire");
  const cuentas = cuentasPublicas(JSON.parse(readFileSync(join(AQUI, ".prueba.json"), "utf8")));
  const saldosAntes = await saldosDe([cuentas.patrocinadora, cuentas.desplegador, ...cuentas.selladoras]);
  const autenticador = crearAutenticador({ rpId: "localhost", origen: ORIGEN });
  const nCrear = await desafio("crear");
  const registro = autenticador.registrar({ desafio: nCrear });
  const credencial = Buffer.from(registro.credentialId, "base64url");
  const llave = Buffer.from(registro.publicKey, "base64url");
  const cuentaEsperada = direccionDeLaCuenta(cuentas.desplegador, salDeLaCuenta(credencial, llave));
  const pedidoCrear = { credentialId: registro.credentialId, publicKey: registro.publicKey, clientDataJSON: registro.clientDataJSON, authenticatorData: registro.authenticatorData, etiqueta: "compu" };
  const tCrear = await token({ reclamos: reclamosDe(D, { nonce: nCrear }) });
  r = await pedir("POST", "/__prueba/retener", { origen: null, cuerpo: { confirmaciones: true } });
  ver("la guarda retiene las confirmaciones de la red de prueba: la consulta de la transacción no sale", r.estado === 200 && r.json?.confirmaciones === true && r.json?.retenidas === 0, motivo(r));
  const desdeCrear = Date.now();
  r = await pedir("POST", "/v1/llave/crear", { cuerpo: { token: tCrear, ...pedidoCrear } });
  const sesionCrear = r.json?.sesion;
  ver(
    `crear con el autenticador de programa: 202 creando, con la cuenta que sale del desplegador y la passkey, y una sesión (${Math.round((Date.now() - desdeCrear) / 1000)} s)`,
    r.estado === 202 && r.json?.estado === "creando" && r.json?.cuenta === cuentaEsperada && r.json?.credentialId === registro.credentialId && typeof sesionCrear === "string" && sesionCrear.startsWith("tk1."),
    motivo(r),
  );
  r = await pedir("GET", "/__prueba/retener", { origen: null });
  ver("la guarda retuvo las consultas de la transacción: por eso el portero no supo que entró", r.json?.confirmaciones === true && r.json?.retenidas > 0, motivo(r));
  r = await pedir("POST", "/v1/llave/crear", { cuerpo: { token: tCrear, ...pedidoCrear } });
  ver("el mismo pedido otra vez, con la creación en el aire: 202 creando, la misma cuenta y su sesión, sin crear otra", r.estado === 202 && r.json?.estado === "creando" && r.json?.cuenta === cuentaEsperada && r.json?.sesion?.startsWith("tk1."), motivo(r));
  {
    // La red de prueba la tiene (la creación entró) y el portero la sigue teniendo creando: está en el aire.
    const firmante = firmanteDeLaCuenta(VERIFICADOR_DE_PRUEBA, llave, credencial);
    let enLaRed = null;
    let corte = null;
    const hasta = Date.now() + 90_000;
    while (Date.now() < hasta) {
      // Un corte de la red de prueba no corta la prueba: se vuelve a preguntar hasta el tope, y si no vuelve se dice.
      try {
        enLaRed = await leerCuentaEnLaRed(cuentaEsperada, firmante);
        corte = null;
        if (enLaRed.entradas.instancia) break;
      } catch (e) {
        corte = e;
      }
      await dormir(3_000);
    }
    r = await estadoDe(sesionCrear);
    const suya = (r.json?.llaves ?? []).filter((l) => l.credentialId === registro.credentialId);
    ver(
      "la creación quedó en el aire: la cuenta ya existe en la red de prueba y el portero la tiene creando, sin nacimiento",
      !!enLaRed?.entradas.instancia && r.estado === 200 && suya.length === 1 && suya[0].estado === "creando" && suya[0].cuenta === cuentaEsperada && suya[0].nacimiento === null,
      `${enLaRed?.entradas.instancia ? "está en la red" : corte ? `la red de prueba no contestó (${String(corte?.message ?? corte)})` : "no está en la red"}, ${motivo(r)}`,
    );
    const x = await pedir("GET", "/v1/patrocinio/exportar", { origen: null, cabeceras: { Authorization: `Bearer ${ADMIN}` } });
    const filas = (x.json?.tablas?.cuentas_llave ?? []).filter((f) => f.credencial === registro.credentialId);
    const gastos = (x.json?.tablas?.uso ?? []).filter((u) => u.metodo === "crear");
    ver(
      "en el almacén, una sola fila creando para esa passkey, mandada (sus dos hashes y su sobre), y un solo gasto de crear",
      filas.length === 1 && filas[0].estado === "creando" && /^[0-9a-f]{64}$/.test(filas[0].hash_interno ?? "") && /^[0-9a-f]{64}$/.test(filas[0].hash_externo ?? "") && typeof filas[0].sobre === "string" && gastos.length === 1 && gastos[0].hash === filas[0].hash_interno,
      `${filas.length} filas, ${gastos.length} gastos`,
    );
  }
  r = await pedir("POST", "/v1/llave/sellar", { cuerpo: { cuenta: cuentaC(), func: "AAAA", auth: "AAAA" } });
  ver("sellar (paquete D): todavía 404 no-existe", esError(r, 404, "no-existe"), motivo(r));
  r = await pedir("GET", `/v1/llave/sello?cuenta=${cuentaC()}&nonce=1`);
  ver("la consulta del sello (paquete D): todavía 404 no-existe", esError(r, 404, "no-existe"), motivo(r));

  // ---------- 10. lo que guarda el portero ----------
  console.log("\n## 10. lo que guarda el portero");
  const E1 = await sesionDe(E);
  {
    const x = await pedir("GET", "/v1/patrocinio/exportar", { origen: null, cabeceras: { Authorization: `Bearer ${ADMIN}` } });
    const tablas = x.json?.tablas ?? {};
    const texto = JSON.stringify(tablas).toLowerCase();
    const personas = tablas.personas ?? [];
    ver("el exporte trae las personas de la llave, una por cuenta de Google", x.estado === 200 && personas.length === 5, `${x.estado} ${personas.length}`);
    ver("cada persona es v1: y un HMAC, con la huella de su correo c1: y otro HMAC", personas.every((p) => /^v1:[0-9a-f]{64}$/.test(p.persona) && /^c1:[0-9a-f]{64}$/.test(p.huella_correo ?? "")));
    const buscados = [A, B, C, D, E].flatMap((p) => [p.sub, p.correo.toLowerCase(), enGmail("anab")]);
    const secretos = [A1, A2, A3, B1, E1, e1.token, eA3.token];
    ver("no guarda ningún correo ni identificador de Google", buscados.every((s) => !texto.includes(s.toLowerCase())));
    ver("ni tokens ni sesiones, ni la dirección de quien pide", secretos.every((s) => !texto.includes(String(s).toLowerCase())) && !texto.includes("127.0.0.1"));
    // A, D y C recibieron el regalo; B comparte el correo de A y no suma fila; E no lo pidió.
    ver("el regalo de la llave quedó una vez por correo", (tablas.regalos_unicos ?? []).length === 3, `${(tablas.regalos_unicos ?? []).length}`);
  }

  // ---------- lo que mira el reinicio ----------
  const ultimo = await entrar(A);
  ver("una entrada más antes de apagar", ultimo.estado === 200, motivo(ultimo));
  const sinUsar = await desafio("entrar");
  const estado = {
    personas: { A, B, C, D, E },
    sesiones: { A: ultimo.json?.sesion, Acortada: A1, B: B1, E: E1 },
    tokenUsado: ultimo.token,
    desafioSinUsar: sinUsar,
    sorteosDelRegalo,
    // Lo que el corredor siembra con el portero apagado: una cuenta de sellar para A, como la dejaría la creación, y E bloqueada.
    sembrar: { cuentaPara: "A", bloquear: ["E"] },
    // La creación que quedó en el aire, con lo que hace falta para ver cómo la terminó la alarma después del reinicio: el pedido
    // (sin el token), la cuenta, las cuentas públicas de la red de prueba y sus saldos de antes.
    creacion: { persona: "D", sesion: sesionCrear, pedido: pedidoCrear, cuenta: cuentaEsperada, cuentas, saldosAntes },
    // Lo que el corredor busca en todas las tablas y columnas del almacén con el portero apagado.
    prohibidos: prohibidosDe([A, B, C, D, E]),
  };
  if (archivoEstado) writeFileSync(archivoEstado, JSON.stringify(estado, null, 2), { mode: 0o600 });
}

// ==================================================================================================== fase reinicio

async function reinicio() {
  const est = JSON.parse(readFileSync(archivoEstado, "utf8"));
  const personasDelReinicio = [];
  const { A, B, E } = est.personas;
  const sembrada = est.sembrada;
  console.log("\n## 1. lo de antes del reinicio sigue");
  r = await estadoDe(est.sesiones.A);
  const llaves = r.json?.llaves ?? [];
  ver("la sesión de antes sigue valiendo (el secreto de sesión es el mismo)", r.estado === 200, motivo(r));
  ver("el regalo sigue dado, con sus sorteos", r.json?.regalo?.estado === "dado" && r.json?.sorteos?.quedan === est.sorteosDelRegalo, motivo(r));
  ver("la cuenta sembrada aparece en el estado, activa y con su nacimiento si lo tiene", !!sembrada && llaves.length === 1 && llaves[0].cuenta === sembrada.cuenta && llaves[0].estado === sembrada.estado && r.json?.topes?.activas === 1, motivo(r));
  r = await estadoDe(est.sesiones.Acortada);
  ver("la sesión cortada antes sigue cortada", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));
  r = await pedir("POST", "/v1/llave/entrar", { cuerpo: { token: est.tokenUsado } });
  ver("el token cuyo desafío se gastó antes no entra: 401 token nonce", esError(r, 401, "token", { razon: "nonce" }), motivo(r));
  r = await entrar(B, { nonce: est.desafioSinUsar });
  ver("un desafío emitido antes del reinicio y sin usar sirve", r.estado === 200, motivo(r));
  const B2 = r.json?.sesion;
  r = await pedir("POST", "/v1/llave/regalo", { sesion: est.sesiones.A, cuerpo: {} });
  ver("el regalo no se da otra vez después del reinicio", r.estado === 200 && r.json?.dado === false && r.json?.motivo === "ya", motivo(r));
  // Lo de arriba depende de la persona (su secreto); esto, de la huella del correo (el otro secreto): si el reinicio cambiara
  // el secreto de correo, el regalo de B se daría otra vez.
  r = await estadoDe(B2);
  ver("la otra cuenta de Google con el mismo correo sigue en otro-camino después del reinicio", r.estado === 200 && r.json?.regalo?.estado === "otro-camino", motivo(r));
  r = await pedir("POST", "/v1/llave/regalo", { sesion: B2, cuerpo: {} });
  ver("y pedir el regalo le da dado:false otro-camino", r.estado === 200 && r.json?.dado === false && r.json?.motivo === "otro-camino", motivo(r));
  {
    const G = persona(enGmail("anab+despues.del.reinicio"));
    personasDelReinicio.push(G);
    const G1 = await sesionDe(G);
    r = await pedir("POST", "/v1/llave/regalo", { sesion: G1, cuerpo: {} });
    ver("una cuenta de Google nueva, nacida después del reinicio, con el mismo correo según Google: otro-camino", r.estado === 200 && r.json?.dado === false && r.json?.motivo === "otro-camino", motivo(r));
  }

  console.log("\n## 2. una persona bloqueada");
  r = await estadoDe(est.sesiones.E);
  ver("la sesión de una persona bloqueada: 401 sesion cortada", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));
  r = await entrar(E);
  ver("y no puede entrar: 403 bloqueada", esError(r, 403, "bloqueada"), motivo(r));
  r = await pedir("POST", "/v1/llave/regalo", { sesion: est.sesiones.E, cuerpo: {} });
  ver("ni pedir el regalo: 401 sesion cortada", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));

  console.log("\n## 3. marcar perdida una cuenta");
  const perdida = async (p, cuenta, proposito = "perdida") => {
    const n = await desafio(proposito);
    const t = await token({ reclamos: reclamosDe(p, { nonce: n }) });
    return pedir("POST", "/v1/llave/perdida", { cuerpo: { token: t, cuenta } });
  };
  /** La cuenta sembrada sigue como estaba y la sesión de la dueña sigue viva: un intento rechazado no cambió nada. */
  const intacta = async (cuando) => {
    const x = await estadoDe(est.sesiones.A);
    ver(`${cuando}: la cuenta sigue ${sembrada?.estado} entre las activas y la sesión de la dueña sigue viva`, x.estado === 200 && x.json?.llaves?.[0]?.estado === sembrada?.estado && x.json?.topes?.activas === 1, motivo(x));
  };
  r = await perdida(B, sembrada?.cuenta);
  ver("otra persona no puede marcarla: 403 ajena", esError(r, 403, "ajena"), motivo(r));
  r = await estadoDe(B2);
  ver("y su sesión sigue (no corta las de nadie)", r.estado === 200, motivo(r));
  await intacta("después de la persona equivocada");
  r = await perdida(A, sembrada?.cuenta, "entrar");
  ver("la dueña con un desafío de entrar: 401 token nonce", esError(r, 401, "token", { razon: "nonce" }), motivo(r));
  await intacta("después del desafío malo");
  {
    const n = await desafio("perdida");
    const t = await token({ reclamos: reclamosDe(A, { nonce: n }), firma: "ajena" });
    r = await pedir("POST", "/v1/llave/perdida", { cuerpo: { token: t, cuenta: sembrada?.cuenta } });
    ver("la dueña con un token de firma mala: 401 token firma", esError(r, 401, "token", { razon: "firma" }), motivo(r));
    await intacta("después del token de firma mala");
  }
  r = await perdida(A, sembrada?.cuenta);
  ver("la dueña la marca: 200 perdida con una sesión nueva", r.estado === 200 && r.json?.estado === "perdida" && r.json?.sesion?.startsWith("tk1."), motivo(r));
  const nueva = r.json?.sesion;
  r = await estadoDe(est.sesiones.A);
  ver("las sesiones de antes de marcarla quedan cortadas", esError(r, 401, "sesion", { razon: "cortada" }), motivo(r));
  r = await estadoDe(nueva);
  ver("con la nueva, la cuenta figura perdida y ya no cuenta entre las activas", r.estado === 200 && r.json?.llaves?.[0]?.estado === "perdida" && r.json?.topes?.activas === 0, motivo(r));
  r = await perdida(A, sembrada?.cuenta);
  ver("marcarla otra vez: 200 igual (idempotente)", r.estado === 200 && r.json?.estado === "perdida", motivo(r));
  {
    const x = await pedir("GET", "/v1/patrocinio/exportar", { origen: null, cabeceras: { Authorization: `Bearer ${ADMIN}` } });
    const fila = (x.json?.tablas?.cuentas_llave ?? []).find((f) => f.cuenta === sembrada?.cuenta);
    ver("en el almacén la cuenta quedó perdida", fila?.estado === "perdida", redactor.json(fila ?? null));
  }

  await creacionTerminada(est);
  // Lo que sumó el reinicio (otra persona, sus tokens y sus sesiones), para la segunda búsqueda del corredor en el almacén.
  writeFileSync(archivoEstado, JSON.stringify({ ...est, prohibidos: prohibidosDe([A, B, E, ...personasDelReinicio], est.prohibidos) }, null, 2), { mode: 0o600 });
}

/**
 * Fase reinicio, 4: la creación que la fase limpio dejó en el aire. Este arranque nace sin la retención, y la prueba solo mira el
 * estado (que no toca la red) hasta que la creación deja de estar `creando`: lo único que la puede terminar es la alarma. Después,
 * el mismo pedido otra vez, el sobre que entró contra `comprobarCreacion` del sitio y su huella contra la muestra, la transacción
 * y la cuenta en la red de prueba, y los saldos de antes y de ahora.
 */
async function creacionTerminada(est) {
  console.log("\n## 4. la creación que quedó en el aire, terminada por la alarma");
  const cr = est.creacion;
  if (!cr) throw new Error("la fase limpio no dejó la creación en el estado");
  r = await pedir("GET", "/__prueba/retener", { origen: null });
  ver("este arranque nació sin la retención: las confirmaciones salen", r.estado === 200 && r.json?.confirmaciones === false && r.json?.retenidas === 0, motivo(r));
  const desde = Date.now();
  let suya = null;
  while (Date.now() - desde < 240_000) {
    const e = await estadoDe(cr.sesion);
    suya = (e.json?.llaves ?? []).find((l) => l.credentialId === cr.pedido.credentialId) ?? null;
    if (e.estado !== 200 || (suya && suya.estado !== "creando")) break;
    await dormir(3_000);
  }
  ver(
    `la alarma terminó la creación después del reinicio: activa en el portero, con su nacimiento (${Math.round((Date.now() - desde) / 1000)} s mirando el estado)`,
    suya?.estado === "activa" && suya.cuenta === cr.cuenta && !!suya.nacimiento,
    redactor.json(suya),
  );
  const nac = suya?.nacimiento ?? null;
  // El mismo pedido, con un token nuevo (el de la fase limpio ya es viejo): la cuenta activa y su nacimiento, sin crear otra.
  {
    const n = await desafio("crear");
    const t = await token({ reclamos: reclamosDe(est.personas[cr.persona], { nonce: n }) });
    r = await pedir("POST", "/v1/llave/crear", { cuerpo: { token: t, ...cr.pedido } });
    ver(
      "el mismo pedido otra vez: 200 activa con el mismo nacimiento y sin sesión (es otro token), sin crear otra",
      r.estado === 200 && r.json?.estado === "activa" && r.json?.cuenta === cr.cuenta && !!nac && ["hash", "hashInterno", "ledger", "sobre"].every((k) => r.json?.nacimiento?.[k] === nac[k]) && r.json?.sesion === undefined,
      motivo(r),
    );
  }
  if (!nac) throw new Error("la creación no tiene nacimiento: no hay sobre que comprobar");
  const credencial = Buffer.from(cr.pedido.credentialId, "base64url");
  const llave = Buffer.from(cr.pedido.publicKey, "base64url");
  // La fila de la red de prueba y la comprobación del nacimiento son las del sitio, el mismo código que corre en el navegador.
  const { REDES_DE_LLAVE } = await importarDelSitio("src/llave/redes.ts");
  const { comprobarCreacion } = await importarDelSitio("src/llave/nacimiento.ts");
  const fila = REDES_DE_LLAVE.testnet;
  const comprobada = comprobarCreacion(nac.sobre, { hash: nac.hash, fila, desplegador: cr.cuentas.desplegador, cuenta: cr.cuenta, credencial, llave });
  ver("el sobre que entró pasa comprobarCreacion del sitio, y su interna es la del nacimiento", comprobada.ok && comprobada.hashInterno === nac.hashInterno, comprobada.ok ? "otra interna" : comprobada.motivo);

  const muestra = JSON.parse(readFileSync(join(AQUI, "src", "llave", "crear-muestra.json"), "utf8"));
  const real = huellaDelSobre(nac.sobre);
  const esperada = huellaEsperadaDeLaMuestra(muestra, { cuenta: cr.cuenta, verificador: fila.verificador, llave, credencial });
  const diferencias = compararHuellas(real, esperada, { cuenta: cr.cuenta, verificador: fila.verificador });
  for (const d of diferencias) console.log(`      huella: ${d}`);
  ver("la huella real es la de crear-muestra.json con la cuenta y la passkey de esta creación (lo que lee y lo que escribe, en el mismo orden)", diferencias.length === 0 && real.archivadas === 0, `${diferencias.length} diferencias, ${real.archivadas} archivadas`);
  for (const l of recursosComparados(real, esperada)) console.log(`      recursos: ${l}`);

  const tx = await transaccionEnHorizon(nac.hash);
  ver(
    "en la red de prueba la transacción entró en el ledger del nacimiento: un aumento de comisión de la patrocinadora sobre una interna del desplegador",
    tx?.exitosa === true && tx.ledger === nac.ledger && tx.pagadora === cr.cuentas.patrocinadora && tx.origen === cr.cuentas.desplegador && tx.interna === nac.hashInterno,
    tx ? `exitosa ${tx.exitosa}, ledger ${tx.ledger}, pagó ${tx.pagadora}, mandó ${tx.origen}` : "Horizon no la tiene",
  );
  const delRpc = await reintentar(() => servidor.getTransaction(nac.hash));
  const devuelta = delRpc.status === "SUCCESS" && delRpc.returnValue ? Address.fromScVal(delRpc.returnValue).toString() : null;
  ver("el RPC de la red de prueba dice que la creación devolvió la cuenta que dijo el portero", devuelta === cr.cuenta, `${delRpc.status} ${devuelta}`);
  const firmante = firmanteDeLaCuenta(fila.verificador, llave, credencial);
  const problemas = revisarCuentaEnLaRed((await leerCuentaEnLaRed(cr.cuenta, firmante)).entradas, { firmante });
  ver("la cuenta existe en la red de prueba con el código c514d35e y un solo firmante: esta passkey con el verificador", problemas.length === 0, problemas.join(", "));

  const saldosDespues = await saldosDe(Object.keys(cr.saldosAntes));
  const cambios = cambiosDeSaldos(cr.saldosAntes, saldosDespues);
  const nombre = (g) => (g === cr.cuentas.patrocinadora ? "la patrocinadora" : g === cr.cuentas.desplegador ? "el desplegador" : `la selladora ${cr.cuentas.selladoras.indexOf(g) + 1}`);
  for (const c of cambios) console.log(`      ${nombre(c.cuenta).padEnd(16)} ${c.cuenta}  antes ${cr.saldosAntes[c.cuenta].saldo}, después ${saldosDespues[c.cuenta].saldo} stroops (${c.saldo}), secuencia ${c.secuencia >= 0n ? "+" : ""}${c.secuencia}`);
  const de = (g) => cambios.find((c) => c.cuenta === g);
  const ajenas = [cr.cuentas.desplegador, ...cr.cuentas.selladoras];
  ver("el desplegador y las selladoras no cambiaron su saldo ni en un stroop", ajenas.every((g) => de(g)?.saldo === 0n), ajenas.map((g) => `${nombre(g)} ${de(g)?.saldo}`).join(", "));
  ver("el desplegador mandó una sola transacción en toda la prueba (su secuencia subió en uno) y las selladoras ninguna", de(cr.cuentas.desplegador)?.secuencia === 1n && cr.cuentas.selladoras.every((g) => de(g)?.secuencia === 0n));
  const pago = de(cr.cuentas.patrocinadora)?.saldo;
  ver("la patrocinadora pagó exactamente lo que cobró la red por la creación, y nada más", !!tx && pago === -tx.cobrado, `cambió ${pago}, la red cobró ${tx?.cobrado}`);
  {
    const x = await pedir("GET", "/v1/patrocinio/exportar", { origen: null, cabeceras: { Authorization: `Bearer ${ADMIN}` } });
    const filas = (x.json?.tablas?.cuentas_llave ?? []).filter((f) => f.credencial === cr.pedido.credentialId);
    const gastos = (x.json?.tablas?.uso ?? []).filter((u) => u.metodo === "crear");
    ver(
      "en el almacén la fila quedó activa y cobrada, con el ledger y el hash del nacimiento, y el único gasto de crear cerró con lo que cobró la red",
      filas.length === 1 && filas[0].estado === "activa" && filas[0].gastada === 1 && filas[0].ledger_nacimiento === nac.ledger && filas[0].hash_externo === nac.hash && gastos.length === 1 && gastos[0].estado === "ok" && !!tx && String(gastos[0].real) === String(tx.cobrado),
      redactor.json({ filas: filas.length, estado: filas[0]?.estado ?? null, gasto: gastos[0] ? { estado: gastos[0].estado, real: gastos[0].real } : null }),
    );
  }
  console.log(`\n      la creación: la cuenta ${cr.cuenta}, la transacción ${nac.hash} (interna ${nac.hashInterno}) en el ledger ${nac.ledger}, cobrada en ${tx?.cobrado ?? "?"} stroops`);
}
