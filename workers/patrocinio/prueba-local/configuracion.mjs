/**
 * La configuración de una corrida local del portero (`correr.mjs`), sin red ni archivos: qué se toma del `wrangler.toml` de
 * verdad y qué agrega la corrida. Se prueba en Node (`configuracion.test.mjs`), y una prueba exige que con la configuración
 * de la llave `leerConfigLlave` del portero la dé por prendida, sin nada en `falta`.
 *
 * Del toml de verdad se toma solo lo de arriba, el portero de la red de prueba: la fecha de compatibilidad, el objeto con
 * sus migraciones y las variables de `[vars]`. Nada de `[env.mainnet]`, ni la cuenta, ni las rutas.
 *
 * Dos modos:
 *  - `llave`: lo que pide el contrato de las rutas para la corrida local. `LLAVE`, `LLAVE_PRUEBA`, la audiencia de prueba,
 *    el RP ID `localhost` y su origen, el sorteo del servidor, las cuentas de `.prueba.json` (desplegador, selladoras y
 *    sorteadora) y los secretos al azar de la corrida (sesión, persona y correo), más la llave RSA de Google de mentira.
 *  - `hoy`: el portero de la red de prueba como está hoy, con la llave apagada, para correr `probar.mjs` sin cambiarlo. Lleva
 *    las mismas marcas de corrida local (`LLAVE_PRUEBA` y la audiencia de prueba) para que la guarda de salidas y sus rutas
 *    de prueba atiendan, pero sin `LLAVE` la llave no se lee.
 * Con `con` (`--con`), el modo `llave` prende además lo que nace apagado, de una lista cerrada (`SE_PUEDEN_PRENDER`).
 * Con `evento` (un contrato v3), el modo `hoy` prende además los eventos de ese contrato (`probar-evento.mjs`).
 * En los dos, la patrocinadora y la billetera de fondos de mentira son las de `.prueba.json`, como en el `.dev.vars` que deja
 * `preparar-testnet.mjs`, y `RED` es siempre "testnet", escrita por la corrida después de copiar `[vars]`: la guarda de las
 * rutas de prueba (`guarda.mjs`) exige ese valor exacto, así que sin él no atienden.
 */
import { StrKey } from "@stellar/stellar-sdk";
import { AUDIENCIA_DE_PRUEBA } from "./google-falso.mjs";

/** El nombre del Worker de la corrida: otro que el publicado, así un despliegue por error no pisa a nadie. */
export const NOMBRE_DE_LA_CORRIDA = "tinkazo-patrocinio-prueba-local";
/** El RP ID y el origen de la corrida local: el sitio armado con la llave de prueba se abre en localhost:4173. */
export const RP_ID_LOCAL = "localhost";
export const ORIGEN_LOCAL = "http://localhost:4173";
/** La billetera de fondos de Pollar de la red de prueba que ya está en el toml de verdad (la otra es la de mentira). */
const FONDOS_DE_POLLAR_DE_PRUEBA = "GAYWGZ4P5NHJU2UL7TGWSP6ZF5BYEBZ4WP7TZDBDZ3FXUN5DHGAMDGKU";

/** Un valor del toml: texto entre comillas, lista de textos, número o verdadero o falso, con o sin un comentario detrás. */
function valorToml(crudo) {
  const v = crudo.trim();
  const texto = /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/.exec(v);
  if (texto) return texto[1].replace(/\\(["\\])/g, "$1");
  const lista = /^(\[.*\])\s*(?:#.*)?$/.exec(v);
  if (lista) return [...lista[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  const otro = /^([^\s#]+)\s*(?:#.*)?$/.exec(v)?.[1];
  if (otro === "true" || otro === "false") return otro === "true";
  if (otro !== undefined && /^-?\d+$/.test(otro)) return Number(otro);
  return undefined;
}

/**
 * Lo que la corrida toma del `wrangler.toml` de verdad, leído línea por línea: lo de arriba de todo, los objetos durables,
 * las migraciones y `[vars]`, hasta la primera sección de un entorno. Lanza si falta algo.
 */
export function leerTomlDelPortero(texto) {
  const lineas = texto.replace(/\r\n/g, "\n").split("\n");
  const arriba = {};
  const objetos = [];
  const migraciones = [];
  const vars = {};
  let seccion = "";
  let actual = null;
  for (const linea of lineas) {
    const sinComentario = linea.replace(/^\s*#.*$/, "").trim();
    if (!sinComentario) continue;
    const tabla = /^\[\[?([^\]]+)\]\]?$/.exec(sinComentario);
    if (tabla) {
      seccion = tabla[1].trim();
      if (seccion.startsWith("env.")) break;
      actual = null;
      if (seccion === "durable_objects.bindings") objetos.push((actual = {}));
      else if (seccion === "migrations") migraciones.push((actual = {}));
      continue;
    }
    const par = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(sinComentario);
    if (!par) continue;
    const valor = valorToml(par[2]);
    if (seccion === "") arriba[par[1]] = valor;
    else if (seccion === "vars") vars[par[1]] = valor;
    else if (actual) actual[par[1]] = valor;
  }
  if (typeof arriba.compatibility_date !== "string") throw new Error("el wrangler.toml del portero no tiene compatibility_date");
  if (!objetos.length || !migraciones.length) throw new Error("el wrangler.toml del portero no tiene su objeto o sus migraciones");
  for (const [k, v] of Object.entries(vars)) if (typeof v !== "string") throw new Error(`la variable ${k} del toml no es texto`);
  return {
    compatibilidad: arriba.compatibility_date,
    banderas: Array.isArray(arriba.compatibility_flags) ? arriba.compatibility_flags : [],
    objetos: objetos.map((o) => ({ name: o.name, class_name: o.class_name })),
    migraciones: migraciones.map((m) => ({ tag: m.tag, new_sqlite_classes: m.new_sqlite_classes })),
    vars,
  };
}

const G = /^G[A-Z2-7]{55}$/;
const S = /^S[A-Z2-7]{55}$/;

/** Lo que tiene que traer `.prueba.json` para cada modo. Lanza con lo que falta y cómo conseguirlo. */
export function revisarPrueba(prueba, modo) {
  const falta = [];
  if (!G.test(prueba?.patrocinadora ?? "")) falta.push("patrocinadora");
  for (const k of ["worker", "pollarDePrueba"]) if (!S.test(prueba?.[k] ?? "")) falta.push(k);
  if (typeof prueba?.adminToken !== "string" || prueba.adminToken.length < 32) falta.push("adminToken");
  if (modo === "llave") {
    const l = prueba?.llave;
    if (!l) falta.push("llave");
    else {
      if (!G.test(l.desplegador?.cuenta ?? "") || !S.test(l.desplegador?.clave ?? "")) falta.push("llave.desplegador");
      if (!Array.isArray(l.selladoras?.cuentas) || l.selladoras.cuentas.length < 1 || !l.selladoras.cuentas.every((c) => G.test(c)) || !S.test(l.selladoras?.clave ?? "")) falta.push("llave.selladoras");
      if (!G.test(l.sorteadora?.cuenta ?? "") || !S.test(l.sorteadora?.clave ?? "")) falta.push("llave.sorteadora");
    }
  }
  if (falta.length) {
    const como = modo === "llave" ? "node workers/patrocinio/preparar-testnet.mjs --llave" : "node workers/patrocinio/preparar-testnet.mjs";
    throw new Error(`a .prueba.json le falta ${falta.join(", ")}: corré ${como}`);
  }
}

/**
 * El contrato v3 que prueba la corrida con `--evento`, o null si no es la de los eventos. `v3` es lo que dice la red de prueba en
 * `src/stellar/deployments.json`. El oficial vale solo si no se escribió ninguno: uno mal escrito lanza, para que nadie dé por probado
 * un despliegue nuevo habiendo corrido el anterior.
 */
export function contratoDelEvento(args, v3) {
  const i = args.indexOf("--evento");
  if (i < 0) return null;
  const dicho = args[i + 1];
  if (dicho !== undefined && !dicho.startsWith("--")) {
    if (!StrKey.isValidContract(dicho)) throw new Error(`--evento: ${dicho} no es un contrato (C…, 56 letras y números)`);
    return dicho;
  }
  if (v3?.contractId && !v3.ensayo) return v3.contractId;
  throw new Error("--evento: la red de prueba no tiene un contrato v3 oficial en src/stellar/deployments.json; hay que decir cuál (C…)");
}

/** Lo que nace apagado y una corrida puede prender con `--con`. Ninguna es un secreto, y ninguna cambia la red ni las cuentas. */
export const SE_PUEDEN_PRENDER = ["LLAVE_PERMISO", "CORREO_PROPIO", "SELLA_TINKAZO", "UNA_CUENTA", "PUERTAS"];
/** El remitente de la corrida: el de verdad está solo en la parte de la red principal, y sin uno el correo propio no atiende. */
const REMITENTE_DE_PRUEBA = "prueba@example.org";

/** Lo que pide `--con LLAVE_PERMISO=1,CORREO_PROPIO=1`, leído: un objeto con cada variable, vacío sin `--con`. Algo que no está en la lista lanza. */
export function loQueSePrende(args) {
  const i = args.indexOf("--con");
  if (i < 0) return {};
  const con = {};
  for (const par of (args[i + 1] ?? "").split(",")) {
    const [, nombre, valor] = /^([A-Z_]+)=(1|cuentas)$/.exec(par) ?? [];
    if (!SE_PUEDEN_PRENDER.includes(nombre) || (valor === "cuentas" && nombre !== "CORREO_PROPIO")) throw new Error(`--con: va NOMBRE=1, separados por coma, de ${SE_PUEDEN_PRENDER.join(", ")}`);
    con[nombre] = valor;
  }
  return con;
}

/**
 * Las variables y los secretos de una corrida. `toml` es lo que dio `leerTomlDelPortero`, `prueba` el `.prueba.json`,
 * `cuentaDeFondos` la cuenta pública de la billetera de fondos de mentira (sale de `prueba.pollarDePrueba`), `azar` los tres
 * secretos al azar de la corrida y `jwk` la llave RSA de Google de mentira en base64url. Devuelve las variables (van al toml),
 * los secretos (van a `.dev.vars`) y los nombres que tiene que ver el Worker en su entorno, ni uno más.
 */
export function configuracionDeLaCorrida({ toml, prueba, modo, cuentaDeFondos, azar = null, jwk = null, evento = null, con = {} }) {
  if (modo !== "llave" && modo !== "hoy") throw new Error("modo: llave u hoy");
  if (modo !== "llave" && Object.keys(con).length) throw new Error("--con prende partes de la llave: no va con --hoy ni con --evento");
  revisarPrueba(prueba, modo);
  if (!G.test(cuentaDeFondos ?? "")) throw new Error("la cuenta de la billetera de fondos de mentira");
  const vars = {
    ...toml.vars,
    CUENTA_PATROCINADORA: prueba.patrocinadora,
    PATROCINADORES_APP: `${FONDOS_DE_POLLAR_DE_PRUEBA},${cuentaDeFondos}`,
    // Las marcas de la corrida local: LLAVE_PRUEBA no está en ningún wrangler.toml y la audiencia no puede existir.
    LLAVE_PRUEBA: "1",
    GOOGLE_CLIENT_ID: AUDIENCIA_DE_PRUEBA,
    // La red, escrita por la corrida después de copiar el toml: nunca la que traiga (o le falte a) su [vars].
    RED: "testnet",
  };
  const secretos = { CLAVE_PATROCINADOR: prueba.worker, ADMIN_TOKEN: prueba.adminToken };
  if (modo === "hoy") {
    // Como lo pide probar.mjs: su prueba de tope por dirección lo cuenta con 300.
    vars.POR_IP_POR_HORA = "300";
    delete vars.LLAVE;
    if (evento) Object.assign(vars, { CONTRATO_V3: "1", CONTRATO_V3_PRUEBA: evento });
  } else {
    if (!azar || !["sesion", "persona", "correo"].every((k) => typeof azar[k] === "string" && azar[k].length >= 32)) throw new Error("faltan los secretos al azar de la corrida");
    if (typeof jwk !== "string" || !jwk) throw new Error("falta la llave de Google de la corrida");
    const l = prueba.llave;
    Object.assign(vars, {
      LLAVE: "1",
      LLAVE_RP_ID: RP_ID_LOCAL,
      LLAVE_ORIGENES: ORIGEN_LOCAL,
      SORTEO_SERVIDOR: "1",
      CUENTA_DESPLEGADOR: l.desplegador.cuenta,
      CUENTAS_SELLADORAS: l.selladoras.cuentas.join(","),
      CUENTA_SORTEADORA: l.sorteadora.cuenta,
      LLAVE_AVISO_CORREO: "0",
      // La cuenta propia de la renta, si ya está creada (preparar-testnet.mjs --llave la crea): sin ella la renta no corre.
      ...(l.renta?.estado === "lista" ? { CUENTA_RENTA: l.renta.cuenta } : {}),
      ...con,
      ...(con.CORREO_PROPIO ? { CORREO_DE: REMITENTE_DE_PRUEBA } : {}),
    });
    Object.assign(secretos, {
      SESION_SECRETO: azar.sesion,
      PERSONA_SECRETO_V1: azar.persona,
      CORREO_SECRETO_V1: azar.correo,
      CLAVE_DESPLEGADOR: l.desplegador.clave,
      CLAVE_SELLADORAS: l.selladoras.clave,
      CLAVE_SORTEADORA: l.sorteadora.clave,
      PRUEBA_GOOGLE_JWK: jwk,
      ...(l.renta?.estado === "lista" ? { CLAVE_RENTA: l.renta.clave } : {}),
    });
  }
  for (const k of Object.keys(secretos)) delete vars[k];
  const nombres = [...new Set([...Object.keys(vars), ...Object.keys(secretos), ...toml.objetos.map((o) => o.name)])].sort();
  return { vars, secretos, nombres };
}
