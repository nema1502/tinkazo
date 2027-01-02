#!/usr/bin/env node
/**
 * El armado en seco del portero que se despliega, para la red de prueba y para la principal: `wrangler deploy --dry-run` con
 * carpeta de salida (`scripts/lib/wrangler-local.mjs`, sin la sesión de Cloudflare: no despliega ni sube nada, ni tiene
 * cómo), con el `wrangler.toml` de verdad. Antes de armar, el toml pasa por su lista blanca (`PERMITIDO_EN_EL_PORTERO`): con
 * algo fuera de ella no se arma (un `build` correría su comando) y es una falla. Después revisa lo armado y lo que dijo
 * wrangler:
 *  - nada de la corrida local: ni las rutas `__prueba`, ni la audiencia de prueba, ni la carpeta `prueba-local`, ni el
 *    emisor de tokens;
 *  - ningún secreto: ni una semilla de Stellar válida, ni un valor de los archivos de prueba de esta máquina (`.prueba.json`
 *    y `.dev.vars` del portero, que se leen para buscarlos y nunca se muestran), ni un secreto escrito como variable;
 *  - `LLAVE_PRUEBA` no es una variable de ninguna de las dos redes.
 * Y dice cuánto pesa lo armado.
 *
 *   node workers/patrocinio/prueba-local/armado.mjs
 *
 * Sale con 0 si las dos redes salen limpias, con 1 si algo de lo de arriba aparece (aunque la otra red no se haya podido
 * armar) o si el toml trae algo fuera de su lista blanca, y con 2 si no se pudo armar (sin wrangler, con un `.env` en la
 * carpeta del armado, o wrangler falló). Lo que dijo wrangler cuando falla, y los errores, se imprimen tapados
 * (`redactar.mjs`): sin semillas, sesiones, tokens ni valores de los archivos de prueba. Se corre a mano antes de desplegar
 * el portero, en las dos redes (README del portero), y la corre el ensayo con un botón: wrangler no es dependencia del
 * repositorio. `revisarArmado` y `revisarTomlDelPortero` son puras: se prueban en `armado.test.mjs` y en
 * `aislamiento.test.mjs`. La sala se arma y se revisa igual, con lo suyo (`workers/sala/prueba-local/armado.mjs`).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import { RAIZ, armarEnSeco, revisarTomlContra } from "../../../scripts/lib/wrangler-local.mjs";
import { crearRedactor, secretosDeLaMaquina as secretosDeLaMaquinaEn, secretosParaRedactar } from "./redactar.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PORTERO = resolve(AQUI, "..");

const OBJETO = Object.freeze({ name: "texto", class_name: "texto" });
const MIGRACION = Object.freeze({ tag: "texto", new_sqlite_classes: "lista" });

/**
 * Lo único que puede traer el `wrangler.toml` del portero, con el mismo lector estricto del toml de una corrida: por sección
 * (escrita tal cual, con sus corchetes), sus claves y la forma de cada valor. `main` solo arriba y solo `src/index.ts`, así
 * ningún entorno cambia el programa. Nada que cambie qué código se arma o cómo: ni `tsconfig` (podría llevar un import a
 * otro archivo), ni `minify`, ni `keep_names`, ni `alias`, `define`, `rules`, `build`, `no_bundle`, `base_dir`,
 * `find_additional_modules` o `upload_source_maps`, ni otra sección. Las tablas en línea no pasan, salvo las rutas del dominio
 * propio en su forma exacta (el patrón y `custom_domain = true`). Una clave nueva del toml se suma acá, con su forma, en el
 * mismo cambio que la agrega.
 */
export const PERMITIDO_EN_EL_PORTERO = Object.freeze({
  "": Object.freeze({ name: "texto", account_id: "texto", main: Object.freeze({ exacto: "src/index.ts" }), compatibility_date: "texto", compatibility_flags: "lista", workers_dev: "falso", routes: "ruta" }),
  "[observability]": Object.freeze({ enabled: "booleano" }),
  // Los registros de cada pedido guardarían la dirección de red y el país de quien entra: acá solo pueden ir apagados.
  "[observability.logs]": Object.freeze({ enabled: "booleano", invocation_logs: "falso" }),
  "[env.mainnet.observability]": Object.freeze({ enabled: "booleano" }),
  "[env.mainnet.observability.logs]": Object.freeze({ enabled: "booleano", invocation_logs: "falso" }),
  "[[durable_objects.bindings]]": OBJETO,
  "[[migrations]]": MIGRACION,
  "[vars]": "variables",
  "[env.mainnet]": Object.freeze({ name: "texto", workers_dev: "falso", routes: "ruta" }),
  "[[env.mainnet.durable_objects.bindings]]": OBJETO,
  "[[env.mainnet.migrations]]": MIGRACION,
  "[[env.mainnet.send_email]]": Object.freeze({ name: "texto" }),
  "[env.mainnet.vars]": "variables",
});

/** Revisa el `wrangler.toml` del portero contra su lista blanca: lanza nombrando lo que no está permitido, nunca un valor. */
export function revisarTomlDelPortero(texto) {
  revisarTomlContra(texto, PERMITIDO_EN_EL_PORTERO, "el wrangler.toml del portero");
}

/** Lo de la corrida local que no puede estar en lo armado ni en lo que dice wrangler. */
export const DE_LA_CORRIDA_LOCAL = Object.freeze([
  ["las rutas __prueba", /__prueba/],
  ["la audiencia de prueba", /prueba\.tinkazo\.invalid/],
  ["la carpeta de la corrida local", /prueba-local/],
  ["el emisor de tokens de prueba", /armarToken|llaveDeLaCorrida|PRUEBA_GOOGLE_JWK|sin-salida-en-la-prueba/],
]);

/** Los secretos del portero: ninguno puede aparecer como variable en lo que lista wrangler. */
export const SECRETOS_DEL_PORTERO = Object.freeze([
  "CLAVE_PATROCINADOR",
  "ADMIN_TOKEN",
  "TOKEN_LECTURA",
  "CUPONES_TOKEN",
  "POLLAR_SECRETO",
  "CUPON_SECRETO",
  "SALA_SECRETO",
  "CLAVE_SORTEADORA",
  "SESION_SECRETO",
  "PERSONA_SECRETO_V1",
  "CORREO_SECRETO_V1",
  "CLAVE_DESPLEGADOR",
  "CLAVE_SELLADORAS",
  "CLAVE_RENTA",
  "DIDIT_CLAVE",
  "DIDIT_AVISO_SECRETO",
  "IDENTIDAD_VALE_SECRETO",
  "PACKS_QR_LLAVE",
  "PACKS_QR_AVISO_SECRETO",
  "PACKS_QR_LLAVE_COBRO",
  "PRUEBA_GOOGLE_JWK",
]);

/** Las semillas de Stellar válidas (con su suma de control) que hay en un texto. */
export const semillasEn = (texto) => [...String(texto).matchAll(/S[A-Z2-7]{55}/g)].map((m) => m[0]).filter((s) => StrKey.isValidEd25519SecretSeed(s));

/** Un nombre de variable que parece de un secreto: ninguno puede ir como variable, esté o no en la lista de arriba. */
export const PARECE_SECRETO = /SECRET|TOKEN|CLAVE|PASS|KEY|JWK/i;

/**
 * Lo que está mal en un armado: `archivos` son `{ruta, texto}` de la carpeta de salida, `salida` lo que escribió wrangler,
 * `config` el `wrangler.toml` de donde salen las variables (wrangler recorta los valores largos en lo que imprime, así que
 * una semilla escrita como variable solo se ve en el toml), `red` la red armada y `secretos` los valores que no pueden aparecer
 * (los de los archivos de prueba de esta máquina). Con `red`, lo que dijo wrangler tiene que traer la lista de variables con
 * `env.RED` de esa red: si no la trae, no se miró nada y es una falla. Un servicio sin `RED` dice con `variable` cuál de las suyas
 * tiene que estar en esa lista. `noVariables` son los nombres que no pueden ir como variable. Los problemas nombran el archivo y
 * qué apareció, nunca el valor.
 */
export function revisarArmado({ archivos, salida, config = null, red = null, variable = null, secretos = [], noVariables = [...SECRETOS_DEL_PORTERO, "LLAVE_PRUEBA"] }) {
  const problemas = [];
  const buscados = secretos.filter((s) => typeof s === "string" && s.length >= 16);
  for (const { ruta, texto } of config ? [...archivos, config] : archivos) {
    for (const [que, re] of DE_LA_CORRIDA_LOCAL) if (re.test(texto)) problemas.push(`${ruta} trae ${que}`);
    if (semillasEn(texto).length) problemas.push(`${ruta} trae una semilla de Stellar`);
    if (buscados.some((s) => texto.includes(s))) problemas.push(`${ruta} trae un secreto de los archivos de prueba`);
  }
  if (config && /LLAVE_PRUEBA/.test(config.texto)) problemas.push(`${config.ruta} nombra LLAVE_PRUEBA`);
  for (const [que, re] of DE_LA_CORRIDA_LOCAL) if (re.test(salida)) problemas.push(`lo que dijo wrangler trae ${que}`);
  if (semillasEn(salida).length) problemas.push("lo que dijo wrangler trae una semilla de Stellar");
  if (buscados.some((s) => salida.includes(s))) problemas.push("lo que dijo wrangler trae un secreto de los archivos de prueba");
  for (const nombre of noVariables) {
    if (new RegExp(`env\\.${nombre}\\b[^\\n]*Environment Variable`).test(salida)) problemas.push(`${nombre} está escrita como variable`);
  }
  for (const m of salida.matchAll(/env\.([A-Za-z0-9_]+)\b[^\n]*Environment Variable/g)) {
    if (PARECE_SECRETO.test(m[1]) && !noVariables.includes(m[1])) problemas.push(`${m[1]} parece un secreto y está escrita como variable`);
  }
  if (red && !new RegExp(`env\\.RED \\("${red}"\\)[^\\n]*Environment Variable`).test(salida)) problemas.push(`lo que dijo wrangler no trae la lista de variables con env.RED de ${red}: no se pudo mirar si hay un secreto escrito como variable`);
  if (variable && !new RegExp(`env\\.${variable}\\b[^\\n]*Environment Variable`).test(salida)) problemas.push(`lo que dijo wrangler no trae la lista de variables con env.${variable}: no se pudo mirar si hay un secreto escrito como variable`);
  return problemas;
}

/** Los valores de los archivos de prueba de esta máquina, para buscarlos en lo armado (`redactar.mjs`). Nunca se imprimen. */
export const secretosDeLaMaquina = (portero = PORTERO) => secretosDeLaMaquinaEn(portero);

function archivosDe(dir) {
  const salida = [];
  const recorrer = (d) => {
    for (const f of readdirSync(d)) {
      const ruta = join(d, f);
      if (statSync(ruta).isDirectory()) recorrer(ruta);
      else salida.push(ruta);
    }
  };
  recorrer(dir);
  return salida;
}

/** El armado en seco del portero en las dos redes, con su revisión. Las opciones son las de `armarElServicio`. */
export const armarElPortero = ({ portero = PORTERO, ...opciones } = {}) =>
  armarElServicio({
    servicio: portero,
    nombre: "portero",
    revisarToml: revisarTomlDelPortero,
    armados: [
      { nombre: "testnet", env: null, revisar: { red: "testnet" } },
      { nombre: "mainnet", env: "mainnet", revisar: { red: "mainnet" } },
    ],
    limpio: "El portero que se despliega sale limpio en las dos redes.",
    ...opciones,
  });

/**
 * El armado en seco de un servicio, con su revisión. Devuelve el código de salida (0, 1 o 2, como dice arriba) y cuenta lo que
 * pasa por `decir` y `avisar`. `servicio` es la carpeta del `wrangler.toml`, `revisarToml` su lista blanca, `armados` cada
 * armado (su nombre, su entorno del toml y lo propio que mira `revisarArmado`) y `limpio` lo que dice al final si todo salió
 * bien. `raiz` y `casa` son dónde se busca wrangler y `carpeta` dónde se arma (por defecto, en `.wrangler/` de la raíz): las
 * pruebas las cambian por carpetas propias, así no dependen de lo que tenga esta máquina ni dejan nada en el repositorio.
 */
export function armarElServicio({
  servicio,
  nombre,
  revisarToml,
  armados,
  limpio,
  raiz = RAIZ,
  casa = homedir(),
  entorno = process.env,
  // Fuera de `.wrangler/prueba-local/`: wrangler nombra la carpeta de salida en lo que imprime, y ese nombre no puede
  // confundirse con la carpeta de la corrida local que se busca en lo armado.
  carpeta = join(raiz, ".wrangler", `armado-${nombre}-${Date.now()}`),
  decir = console.log,
  avisar = console.error,
}) {
  const toml = join(servicio, "wrangler.toml");
  // Lo que se imprime de wrangler o de un error, tapado: puede traer un valor del toml o de los archivos de prueba.
  const redactor = crearRedactor(secretosParaRedactar(servicio));
  try {
    revisarToml(readFileSync(toml, "utf8"));
  } catch (e) {
    // Sin armar: con algo fuera de la lista, wrangler podría correr código del toml (un `build`) o armar otro programa.
    decir(`  FALLA ${redactor.texto(String(e?.message ?? e))}`);
    decir("El armado en seco no salió limpio.");
    return 1;
  }
  const secretos = secretosDeLaMaquina(servicio);
  let hallazgos = false;
  let sinArmar = false;
  for (const { nombre: cual, env, revisar } of armados) {
    const outdir = join(carpeta, `salida-${cual}`);
    let r;
    try {
      r = armarEnSeco({ config: toml, outdir, env, carpeta, entorno, raiz, casa });
    } catch (e) {
      // Sin wrangler, o con un .env en la carpeta del armado: no se pudo armar, que no es lo mismo que encontrar algo.
      avisar(redactor.texto(`${cual}: no se pudo armar en seco: ${String(e?.message ?? e)}`));
      sinArmar = true;
      continue;
    }
    if (r.codigo !== 0 || !/dry-run/i.test(r.salida)) {
      avisar(`${cual}: wrangler no armó en seco (salió con ${r.codigo}). Lo que dijo:\n${redactor.texto(r.salida).slice(-2000)}`);
      sinArmar = true;
      continue;
    }
    const archivos = archivosDe(outdir).map((ruta) => ({ ruta: relative(outdir, ruta).split(sep).join("/"), texto: readFileSync(ruta, "utf8") }));
    const config = { ruta: "wrangler.toml", texto: readFileSync(toml, "utf8") };
    const problemas = revisarArmado({ archivos, salida: r.salida, config, secretos, ...revisar });
    const bytes = archivosDe(outdir).filter((f) => f.endsWith(".js")).reduce((s, f) => s + statSync(f).size, 0);
    decir(`${cual}: ${archivos.length} archivos, ${(bytes / 1024).toFixed(1)} KB de código${problemas.length ? "" : ", limpio"}`);
    for (const p of problemas) decir(`  FALLA ${p}`);
    if (problemas.length) hallazgos = true;
  }
  // Algo encontrado pesa más que no haber podido armar.
  const codigo = hallazgos ? 1 : sinArmar ? 2 : 0;
  decir(codigo === 0 ? limpio : "El armado en seco no salió limpio.");
  return codigo;
}

const esPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) process.exit(armarElPortero());
