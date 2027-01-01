#!/usr/bin/env node
/**
 * La corrida local del portero: lo levanta en esta máquina con `wrangler dev` (`scripts/lib/wrangler-local.mjs`: solo en
 * local, entorno en lista blanca, ningún `.env`) por la entrada de prueba (`entrada.mjs`), contra la red de prueba y con
 * Google de mentira, y corre sus pruebas.
 *
 *   node workers/patrocinio/prueba-local/correr.mjs           la llave: previo, almacén limpio, una creación real en la red
 *                                                             de prueba que cruza el reinicio en el aire, reinicio y salidas
 *   node workers/patrocinio/prueba-local/correr.mjs --hoy     probar.mjs de hoy, sin cambiarlo, con la llave apagada
 *   node workers/patrocinio/prueba-local/correr.mjs --servir [--puerto 8794] [--hoy]
 *                                                             deja el portero arriba (para el recorrido con navegador) y
 *                                                             al apagarlo mira las salidas
 *   node workers/patrocinio/prueba-local/correr.mjs --renta   la renta de la llave (paquete G): siembra las cuentas de la tanda
 *                                                             en vivo (`renta-en-vivo.mjs`), lee su vida en la red de prueba,
 *                                                             levanta el portero y deja que su alarma las extienda y restaure
 *                                                             de verdad (`probar-renta.mjs`), y mira el almacén
 *   node workers/patrocinio/prueba-local/correr.mjs --evento [C…]
 *                                                             los eventos del contrato v3 (`probar-evento.mjs`), con la llave
 *                                                             apagada: el contrato que se le diga o el oficial de la red de prueba
 *   --con LLAVE_PERMISO=1,CORREO_PROPIO=1
 *                  prende además lo que nace apagado (la lista cerrada está en configuracion.mjs). Con la llave, no con --hoy
 *   --sin-previo   no mira la red de prueba antes de arrancar (la creación de la llave igual la usa: lo que falte se ve
 *                  recién en la prueba)
 *
 * Con --servir, el portero se apaga (y antes se miran las salidas) cuando se cierra la entrada de este programa, si es un
 * caño (quien lo levantó la cierra, o termina, aunque sea de golpe), cuando aparece el archivo de parada que dice la línea
 * `PORTERO_LOCAL <dirección> <proceso de wrangler> <archivo de parada>`, o con Ctrl+C. No depende de SIGTERM: en Windows
 * cerrar este programa desde otro lo termina sin que corra nada suyo, y las salidas quedan sin mirar (`parada.mjs`). Con
 * Ctrl+C en Windows, wrangler recibe el corte también y puede irse antes de que se miren las salidas: para mirarlas, el
 * archivo de parada o cerrar la entrada. Un segundo Ctrl+C apaga y sale ahí mismo, y la lectura de las salidas tiene tope.
 *
 * Lo que hace, en orden:
 *  1. El previo (`previo.mjs`): las cuentas de `.prueba.json` con sus pesos, el código de la cuenta y el verificador.
 *  2. La configuración (`configuracion.mjs`): del `wrangler.toml` de verdad, lo de la red de prueba, más lo de la corrida. Los
 *     secretos de sesión, persona y correo y la llave RSA de Google nacen al azar en cada corrida y no se guardan: van al
 *     `.dev.vars` de la carpeta de la corrida (`.wrangler/prueba-local/portero-<hora>/`, que git ignora), que vive solo
 *     mientras wrangler arranca (`levantarWrangler` lo borra apenas el Worker contesta).
 *  3. El arranque, y antes de probar nada: que el Worker vea en su entorno exactamente los nombres que puso la corrida (ni uno
 *     más: nada de un `.env` ni del entorno de quien corre) y que alcance la red de prueba a través de la entrada.
 *  4. `probar-llave.mjs --fase limpio`, que hace UNA creación real en la red de prueba y la deja en el aire (la guarda retiene
 *     las confirmaciones). Se apaga el portero (esperando que wrangler termine de verdad, con tope y corte forzado) y se mira
 *     el almacén en disco: lo escrito quedó, la persona que calcula el corredor es la que guardó el portero, la creación sigue
 *     en el aire (una fila `creando`, mandada y sin nacimiento, con un solo gasto de crear), y en ninguna tabla ni columna de
 *     ningún SQLite hay un correo, un identificador de Google, un token o una sesión de la prueba. Con el portero apagado se
 *     siembra una cuenta de sellar para una persona (la cuenta de referencia de `.prueba.json`, como la dejaría la creación)
 *     y se bloquea otra.
 *  5. Se levanta otra vez con la misma carpeta y los mismos secretos: `probar-llave.mjs --fase reinicio`, que espera que la
 *     alarma termine la creación y la mira entera (el sobre, la huella, la cuenta en la red y los saldos). Con el portero
 *     apagado, la creación quedó activa y cobrada en el almacén, el registro del portero dice que la terminó la alarma y que
 *     nada se reservó de nuevo, y se vuelve a recorrer el almacén con lo que sumó el reinicio.
 *  6. Después de cada arranque, lo anotado por la guarda de salidas: la corrida falla si algo intentó salir a la red principal
 *     o a cualquier lado que no sea la red de prueba o las llaves de Google de mentira, y si la verificación de los tokens no
 *     pasó por las llaves de mentira (sería la señal de que la guarda no ve lo que hace el objeto).
 *
 * Todo lo que imprime, también la salida de los programas que levanta y lo que escribe wrangler en su registro, pasa por
 * `redactar.mjs`: sin semillas, sesiones, tokens ni los valores de `.prueba.json`, de `.dev.vars` y de los secretos de la
 * corrida. El proceso de wrangler se anota apenas nace: un Ctrl+C en pleno arranque lo apaga y lo espera antes de salir.
 *
 * Termina con 0 si todo está en verde, 1 si falló una prueba y 2 si no se pudo correr.
 */
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { crearAutenticador } from "../../../scripts/lib/autenticador-de-programa.mjs";
import { RAIZ, armarToml, levantarWrangler } from "../../../scripts/lib/wrangler-local.mjs";
import { buscarEnElAlmacen, esperarAlmacenLibre, leerTablas, personaDeSub, sembrar, sembrarParaLaRenta } from "./almacen.mjs";
import { NOMBRE_DE_LA_CORRIDA, RP_ID_LOCAL, configuracionDeLaCorrida, contratoDelEvento, leerTomlDelPortero, loQueSePrende } from "./configuracion.mjs";
import { resultadosDeCrear, revisarCreacionEnElAlmacen } from "./creacion-en-vivo.mjs";
import { crearApagado, crearCorte, esperarParada } from "./parada.mjs";
import { correrPrevio } from "./previo.mjs";
import { crearProgramas } from "./programas.mjs";
import { crearRedactor, secretosParaRedactar } from "./redactar.mjs";
import { cuentasDeLaTanda, filaDeLaTanda, leerVidas, personaDeLaTanda, planDeLaTanda, sinTrabajo } from "./renta-en-vivo.mjs";
import { juzgarSalidas, leerSalidas } from "./salidas.mjs";
import { saldosDe } from "./creacion-en-vivo.mjs";
import { cuentasPublicas } from "./testnet-llave.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PORTERO = resolve(AQUI, "..");
const args = process.argv.slice(2);
/** El contrato v3 de la corrida, o null si no es la de los eventos. */
let evento = null;
/** Lo que nace apagado y esta corrida prende. */
let con = {};
try {
  con = loQueSePrende(args);
  evento = contratoDelEvento(args, JSON.parse(readFileSync(join(RAIZ, "src", "stellar", "deployments.json"), "utf8")).testnet.v3);
} catch (e) {
  console.error(String(e?.message ?? e));
  process.exit(2);
}
if (evento !== null) console.log(`El contrato v3 que se prueba: ${evento}`);
if (Object.keys(con).length) console.log(`Prendido además: ${Object.keys(con).join(", ")}`);
const hoy = args.includes("--hoy") || evento !== null;
const sinPrevio = args.includes("--sin-previo");
const servir = args.includes("--servir");
const renta = args.includes("--renta");
if (renta && (hoy || servir)) {
  console.error("--renta va sola: ni con --hoy ni con --servir");
  process.exit(2);
}
const puerto = args.includes("--puerto") ? Number(args[args.indexOf("--puerto") + 1]) : null;
if (puerto !== null && !(Number.isInteger(puerto) && puerto > 1024 && puerto < 65536)) {
  console.error("--puerto: un número de 1025 a 65535");
  process.exit(2);
}
const b64url = (b) => Buffer.from(b).toString("base64url");

// Lo que se imprime, tapado: los secretos de la máquina ya, y los de la corrida apenas nacen.
const redactor = crearRedactor(secretosParaRedactar(PORTERO));
let fallas = 0;
const ver = (nombre, ok, detalle = "") => {
  if (!ok) fallas++;
  console.log(redactor.texto(`${ok ? "OK   " : "FALLA"} ${nombre}${!ok && detalle ? ` (${detalle})` : ""}`));
};

// ---------- 1. el previo y la configuración ----------

let prueba;
try {
  prueba = JSON.parse(readFileSync(join(PORTERO, ".prueba.json"), "utf8"));
} catch {
  console.error(`No hay workers/patrocinio/.prueba.json: corré node workers/patrocinio/preparar-testnet.mjs${hoy ? "" : " --llave"}`);
  process.exit(2);
}
if (!sinPrevio && (await correrPrevio(prueba, { conLlave: !hoy, redactor })) !== 0) {
  console.error("El previo no pasó: la corrida no arranca (--sin-previo lo saltea, y lo que falte se ve recién en la prueba).");
  process.exit(2);
}

const modo = hoy ? "hoy" : "llave";
const toml = leerTomlDelPortero(readFileSync(join(PORTERO, "wrangler.toml"), "utf8"));
const azar = { sesion: b64url(randomBytes(32)), persona: b64url(randomBytes(32)), correo: b64url(randomBytes(32)) };
const jwk = hoy ? null : b64url(JSON.stringify(generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ format: "jwk" })));
let cfg;
try {
  cfg = configuracionDeLaCorrida({ toml, prueba, modo, cuentaDeFondos: Keypair.fromSecret(prueba.pollarDePrueba).publicKey(), azar, jwk, evento, con });
} catch (e) {
  console.error(redactor.texto(String(e?.message ?? e)));
  process.exit(2);
}
redactor.sumar([...Object.values(cfg.secretos), ...Object.values(azar), jwk]);
const tomlTexto = armarToml({ nombre: NOMBRE_DE_LA_CORRIDA, main: join(AQUI, "entrada.mjs"), compatibilidad: toml.compatibilidad, banderas: toml.banderas, objetos: toml.objetos, migraciones: toml.migraciones, vars: cfg.vars });
const carpeta = join(RAIZ, ".wrangler", "prueba-local", `portero-${Date.now()}`);
const almacen = join(carpeta, "almacen");
const archivoEstado = join(carpeta, "estado-entre-fases.json");
const archivoDeParada = join(carpeta, "parar");
const ADMIN = cfg.secretos.ADMIN_TOKEN;

let servidor = null;
/** Los programas que levanta la corrida, con su tope, y cortados si a la corrida la cortan. */
const programas = crearProgramas({ redactor });
/**
 * El apagado del portero: se anota apenas nace el proceso de wrangler (un corte en pleno arranque también lo apaga), y hay uno
 * a la vez (un segundo corte espera el mismo). Espera que wrangler termine de verdad (su salida y lo que abrió, con tope y
 * corte forzado por su número) y que el almacén quede suelto (cada SQLite se abre y se lee: en Windows se sueltan un momento
 * después): recién entonces se abre el almacén o se levanta otro. Si no terminó ni a la fuerza, o el almacén sigue tomado,
 * lanza: el almacén no se toca.
 */
const portero = crearApagado(async (p) => {
  const r = await p.apagar();
  if (!r.terminado) throw new Error(`wrangler (proceso ${p.pid}) no terminó ni con el corte forzado${r.aviso ? ` (${r.aviso})` : ""}: el almacén no se abre ni se siembra`);
  await esperarAlmacenLibre(almacen);
});
const apagar = () => portero.apagar();
/**
 * Lo que tiene secretos se borra siempre al terminar: el `.dev.vars` (que `levantarWrangler` ya borró al arrancar, y acá se
 * borra por si acaso) y las sesiones del estado entre fases. También el archivo de parada, si quedó. Con reintentos si
 * está tomado; lo que no se puede borrar se nombra y hace fallar la corrida.
 */
const limpiar = () => {
  for (const f of [join(carpeta, ".dev.vars"), archivoEstado, archivoDeParada]) {
    try {
      rmSync(f, { force: true, recursive: true, maxRetries: 5, retryDelay: 200 });
    } catch (e) {
      ver(`se borró ${f}`, false, String(e?.code ?? e?.message ?? e));
    }
  }
};
// Con --servir, mientras el portero está arriba, el primer corte pide la parada y el apagado sigue su camino (mira las
// salidas). Un segundo corte, o uno fuera de eso, apaga, limpia y sale ahí mismo.
const corte = crearCorte(async () => {
  // Primero los programas que levantó (por su manejador), después el portero.
  programas.cortarTodos();
  try {
    await apagar();
  } catch (e) {
    console.error(redactor.texto(String(e?.message ?? e)));
  }
  limpiar();
  process.exit(130);
});
process.on("SIGINT", corte.alCortar);
process.on("SIGTERM", corte.alCortar);

// Una corrida cortada de golpe mientras wrangler arrancaba puede dejar su .dev.vars: se borran los de hace más de diez
// minutos (una corrida que arranca lo tiene a lo sumo dos, lo que wrangler tarda en abrir). El estado entre fases, con las
// sesiones de la corrida, se borra al día: una corrida que sigue arriba lo usa entre una fase y otra.
{
  const anteriores = join(RAIZ, ".wrangler", "prueba-local");
  const limites = { ".dev.vars": Date.now() - 600_000, "estado-entre-fases.json": Date.now() - 86_400_000 };
  if (existsSync(anteriores))
    for (const d of readdirSync(anteriores))
      if (d.startsWith("portero-"))
        for (const [f, limite] of Object.entries(limites)) {
          const ruta = join(anteriores, d, f);
          if (existsSync(ruta) && statSync(ruta).mtimeMs < limite) rmSync(ruta, { force: true });
        }
}

// ---------- lo que se mira de cada arranque ----------

async function levantar(etiqueta) {
  // Anotado apenas nace, y con lo que escribe wrangler tapado antes de llegar a su registro.
  servidor = await levantarWrangler({ toml: tomlTexto, secretos: cfg.secretos, carpeta, persistir: almacen, etiqueta, salud: "/", puerto, alNacer: (p) => portero.registrar(p), redactar: redactor.texto });
  console.log(`\nportero local (${etiqueta}) en ${servidor.base}, pid ${servidor.pid}`);
  const entorno = await (await fetch(`${servidor.base}/__prueba/entorno`)).json();
  const nombres = entorno?.nombres ?? [];
  const deMas = nombres.filter((n) => !cfg.nombres.includes(n));
  const faltan = cfg.nombres.filter((n) => !nombres.includes(n));
  ver("el Worker ve en su entorno exactamente lo que puso la corrida: nada de un .env ni del entorno de quien la corre", deMas.length === 0 && faltan.length === 0, `de más: ${deMas.join(", ") || "-"}; faltan: ${faltan.join(", ") || "-"}`);
  const est = await fetch(`${servidor.base}/v1/patrocinio/estado`, { headers: { Authorization: `Bearer ${ADMIN}` } });
  const j = await est.json().catch(() => null);
  ver("el portero alcanza la red de prueba a través de la entrada (el saldo de la patrocinadora)", est.status === 200 && j?.patrocinadora === prueba.patrocinadora && Number(j?.balanceStroops) > 0, `${est.status} ${j?.patrocinadora ?? ""} ${j?.balanceStroops ?? ""}`);
  // El nombre de este arranque del registro de salidas: si el Worker se recarga, el registro nace vacío con otro nombre.
  servidor.arranque = (await leerSalidas(servidor.base))?.arranque ?? null;
  ver("el registro de salidas de este arranque se pudo leer", typeof servidor.arranque === "string");
}

async function revisarSalidas(base, { conGoogle, arranque }) {
  const s = await leerSalidas(base);
  const j = juzgarSalidas(s);
  ver("lo anotado por la guarda de salidas se pudo leer y tiene su forma", !j.formaMala, JSON.stringify(s)?.slice(0, 120) ?? "sin respuesta");
  if (j.formaMala) return;
  for (const x of s.salidas) console.log(redactor.texto(`      salida ${String(x.clase).padEnd(11)} ${x.veces}× ${x.destino}`));
  ver("es el registro del mismo arranque: el portero no se recargó en el medio y no se perdió nada", s.arranque === arranque, `${arranque} y ahora ${s.arranque}`);
  ver("la guarda vio la salida a la red de prueba del arranque (un registro vacío es uno que se perdió)", !j.sinPrueba);
  ver("nada intentó salir a la red principal ni a producción", j.principal.length === 0, j.principal.join(", "));
  ver("nada intentó salir fuera de la red de prueba y las llaves de mentira, ni por una redirección", j.rechazadas.length === 0, j.rechazadas.join(", "));
  ver("lo anotado por la guarda no se desbordó (nada quedó sin anotar)", !j.desbordado, `${s.sinGuardar ?? "?"} sin guardar`);
  if (conGoogle) ver("la verificación de los tokens pasó por las llaves de Google de mentira (la guarda ve lo que hace el objeto)", s.salidas.some((x) => x.clase === "google"));
}

/** Lo que escribió wrangler en el registro de un arranque (ya tapado), o vacío si no se puede leer. */
const registroDe = (etiqueta) => {
  try {
    return readFileSync(join(carpeta, `wrangler.${etiqueta}.log`), "utf8");
  } catch {
    return "";
  }
};

/** Un programa de la corrida (`programas.mjs`): entorno en lista blanca, la política de salidas, su salida tapada y su tope. */
const correrNode = (guion, argumentos, extra = {}) => programas.correr(guion, argumentos, { extra, portero: servidor?.base ?? null });

/**
 * Con el portero apagado, recorre todas las tablas y columnas de los SQLite del almacén buscando lo de la prueba que el
 * portero no puede guardar (`prohibidos` del estado entre fases: correos, identificadores de Google, tokens y sesiones).
 * Antes comprueba que la búsqueda ve los datos: la persona guardada de `testigo` tiene que aparecer.
 */
function revisarElAlmacen(cuando, prohibidos, testigo) {
  const p = prohibidos ?? {};
  const listas = { correos: p.correos ?? [], subs: p.subs ?? [], tokens: p.tokens ?? [], sesiones: p.sesiones ?? [] };
  ver(`${cuando}: la prueba dejó qué buscar (correos, identificadores de Google, tokens y sesiones)`, Object.values(listas).every((l) => Array.isArray(l) && l.length >= 3), Object.entries(listas).map(([k, l]) => `${k} ${l.length}`).join(", "));
  const control = buscarEnElAlmacen(almacen, [testigo]);
  ver(`${cuando}: la búsqueda en el almacén ve lo que guardó el portero (encuentra una persona guardada)`, control.encontrados.length > 0 && control.tablas > 0, `${control.archivos} archivos, ${control.tablas} tablas`);
  const r = buscarEnElAlmacen(almacen, Object.values(listas).flat());
  ver(
    `${cuando}: en el almacén en disco no hay ningún correo, identificador de Google, token ni sesión (${r.archivos} archivos, ${r.tablas} tablas, ${r.celdas} celdas)`,
    r.encontrados.length === 0,
    r.encontrados.map((x) => `${x.tabla}.${x.columna ?? "?"}: ${x.cual}`).join(", "),
  );
}

/** La fila de `cuentas_llave` que siembra el corredor para la persona: la cuenta de referencia de la red de prueba, o una de mentira. */
function filaSembrada(persona) {
  const ahora = Date.now();
  const r = prueba.llave?.referencia;
  if (r?.estado === "creada" && r.nacimiento) {
    return {
      credencial: r.credentialId,
      cuenta: r.cuenta,
      persona,
      pub: r.publicKey,
      rp_id: r.rpId ?? RP_ID_LOCAL,
      estado: "activa",
      etiqueta: "compu",
      gastada: 1,
      hash_interno: r.nacimiento.hashInterno,
      hash_externo: r.nacimiento.hash,
      ledger_nacimiento: r.nacimiento.ledger,
      sobre: r.nacimiento.sobre,
      creada: ahora,
      actualizada: ahora,
    };
  }
  const registro = crearAutenticador({ rpId: RP_ID_LOCAL }).registrar({ desafio: randomBytes(32) });
  return { credencial: registro.credentialId, cuenta: StrKey.encodeContract(randomBytes(32)), persona, pub: registro.publicKey, rp_id: RP_ID_LOCAL, estado: "creando", etiqueta: "compu", gastada: 0, creada: ahora, actualizada: ahora };
}

/**
 * La tanda en vivo de la renta (paquete G). El primer arranque solo deja creado el almacén. Con el portero apagado se siembran las
 * cuentas de la tanda (`renta-en-vivo.mjs`: la de referencia y la que se deja archivar, de `.prueba.json`, y la de la creación real
 * archivada en parte) con sus personas, y se lee su vida en la red de prueba y los saldos. Se levanta de nuevo: al arrancar, el
 * objeto pide su alarma por las cuentas que mantener, y la renta corre sola. `probar-renta.mjs` espera que termine y mira la red.
 * Al final, con el portero apagado, el almacén: ninguna cuenta alterada, cada renta cerrada con lo que cobró la red y la nota de
 * cada cuenta como se esperaba.
 */
async function correrLaRenta() {
  await apagar();
  console.log("\n# la renta en vivo: la siembra, con el portero apagado");
  const cuentas = cuentasDeLaTanda(prueba);
  const msAntes = Date.now();
  const antes = await leerVidas(cuentas.flatMap((c) => c.claves));
  const plan = planDeLaTanda({ cuentas, vidas: antes.vidas, ledger: antes.ledger });
  for (const p of plan) console.log(`  ${p.etiqueta.padEnd(10)} ${p.cuenta}  se espera: ${p.espera}${p.archivadas.length ? ` (${p.archivadas.length} clave(s) archivada(s))` : ""}`);
  // Sin nada que extender ni restaurar, la tanda no probaría el envío: no da verde. Una cuenta fresca lo arregla.
  if (sinTrabajo(plan)) throw new Error("la tanda no tiene nada que extender ni restaurar: no probaría el envío. Para una tanda con trabajo: node workers/patrocinio/preparar-testnet.mjs --llave --fresca (una cuenta de sellar nueva, con la vida mínima)");
  const corrida = String(msAntes);
  const persona = (etiqueta) => personaDeLaTanda(corrida, etiqueta);
  const ahora = Date.now();
  // La real se mantiene por los sorteos de su persona. Las de .prueba.json, por un sello de hace una hora; la que no se mantiene
  // (la que se deja archivar, mientras no se archivó), con su último sello de hace cien días y sin sorteos.
  const filas = cuentas.map((c) => {
    const espera = plan.find((p) => p.etiqueta === c.etiqueta)?.espera;
    const ultimoSello = c.etiqueta === "real" ? null : espera === "intacta" ? ahora - 100 * 86_400_000 : ahora - 3_600_000;
    return filaDeLaTanda(c, { persona: persona(c.etiqueta), ahora, ultimoSello });
  });
  const escritas = sembrarParaLaRenta(almacen, { personas: cuentas.map((c) => persona(c.etiqueta)), cuentas: filas, derechos: [{ persona: persona("real"), sorteos: 3, vence: ahora + 30 * 86_400_000 }], ahora });
  ver(`se sembraron las ${cuentas.length} cuentas de la tanda, sus personas y los sorteos de la real`, escritas === 2 * cuentas.length + 1, `${escritas} filas`);
  const publicas = cuentasPublicas(prueba);
  if (!publicas.renta) throw new Error("falta la cuenta propia de la renta en .prueba.json: node workers/patrocinio/preparar-testnet.mjs --llave");
  // La de la renta paga nada y manda las rentas; el desplegador no se toca (la renta nunca lo usa).
  const saldosAntes = await saldosDe([publicas.patrocinadora, publicas.desplegador, publicas.renta]);
  const referencia = cuentas.find((c) => c.etiqueta === "referencia");
  writeFileSync(
    archivoEstado,
    JSON.stringify({ plan, antes: { ledger: antes.ledger, ms: msAntes, vidas: [...antes.vidas] }, saldosAntes, cuentas: publicas, nacimientoReferencia: referencia?.nacimiento?.ledger ?? null }, null, 2),
    { mode: 0o600 },
  );

  await levantar("renta");
  const c = await correrNode(join(PORTERO, "probar-renta.mjs"), [servidor.base, "--estado", archivoEstado], { PORTERO_PRUEBA_ADMIN: ADMIN });
  ver("probar-renta.mjs: la renta corrió sola en la alarma y la red quedó como se esperaba", c === 0, `salió con ${c}`);
  await revisarSalidas(servidor.base, { conGoogle: false, arranque: servidor.arranque });
  await apagar();

  console.log("\n# el almacén en disco, otra vez con el portero apagado");
  const t = leerTablas(almacen, ["cuentas_llave", "uso", "renta_llave"]);
  ver("ninguna cuenta de la tanda quedó alterada ni cambió de estado", (t.cuentas_llave ?? []).length === cuentas.length && t.cuentas_llave.every((f) => f.estado === "activa"), (t.cuentas_llave ?? []).map((f) => f.estado).join(", "));
  const rentas = (t.uso ?? []).filter((f) => f.metodo === "extender");
  const esperadas = (plan.some((p) => p.espera === "extender") ? 1 : 0) + plan.filter((p) => p.espera === "restaurar").length;
  ver(
    `cada renta quedó cerrada en uso con lo que cobró la red: ${esperadas} transacción(es) de la bolsa de renta, sin titular ni nada en el aire`,
    rentas.length === esperadas && rentas.every((f) => f.estado === "ok" && Number(f.real) > 0 && f.titular === null),
    JSON.stringify(rentas.map((f) => [f.estado, f.real, f.titular])),
  );
  ver("lo de la llave en uso es solo la renta: ni creaciones ni sellos", (t.uso ?? []).every((f) => f.metodo === "extender"), (t.uso ?? []).map((f) => f.metodo).join(", "));
  const nota = (cuenta) => (t.renta_llave ?? []).find((f) => f.cuenta === cuenta)?.nota ?? null;
  const esperada = { extender: "extendida", restaurar: "restaurada", viva: "viva", intacta: null };
  ver(
    "la nota de cada cuenta en renta_llave es la esperada (la intacta, sin fila: la renta no la miró)",
    plan.every((p) => nota(p.cuenta) === esperada[p.espera]),
    plan.map((p) => `${p.etiqueta} ${nota(p.cuenta)}`).join(", "),
  );
}

// ---------- la corrida ----------

let codigo = 0;
try {
  await levantar(hoy ? "hoy" : renta ? "renta-arranque" : "limpio");
  if (servir) {
    // Si quien lo levantó terminó, su lado de la salida se cerró y escribir ahí falla: el apagado sigue igual, sin escribir.
    for (const s of [process.stdout, process.stderr]) s.on("error", () => {});
    const parada = esperarParada({ archivo: archivoDeParada });
    corte.conParada(parada);
    // Una línea para quien lo levanta desde otro programa (el recorrido con navegador): la dirección, el proceso de wrangler
    // y el archivo de parada (lo último de la línea).
    console.log(`\nPORTERO_LOCAL ${servidor.base} ${servidor.pid} ${archivoDeParada}`);
    console.log(`El portero queda arriba en ${servidor.base}. Para apagarlo y mirar las salidas: cerrar la entrada de este programa (si es un caño), crear ${archivoDeParada} o Ctrl+C.`);
    const motivo = await parada.promesa;
    console.log(`\nSe apaga el portero: ${motivo}.`);
    await revisarSalidas(servidor.base, { conGoogle: false, arranque: servidor.arranque });
  } else if (renta) {
    await correrLaRenta();
  } else if (evento !== null) {
    const c = await correrNode(join(AQUI, "probar-evento.mjs"), [servidor.base, evento]);
    ver("probar-evento.mjs: los eventos del contrato v3, en verde", c === 0, `salió con ${c}`);
    await revisarSalidas(servidor.base, { conGoogle: false, arranque: servidor.arranque });
  } else if (hoy) {
    console.log("\n# probar.mjs de hoy, sin cambios, contra el portero local\n");
    const c = await correrNode(join(PORTERO, "probar.mjs"), [servidor.base]);
    ver("probar.mjs de hoy en verde", c === 0, `salió con ${c}`);
    await revisarSalidas(servidor.base, { conGoogle: false, arranque: servidor.arranque });
  } else {
    const c1 = await correrNode(join(PORTERO, "probar-llave.mjs"), [servidor.base, "--fase", "limpio", "--estado", archivoEstado], { PORTERO_PRUEBA_ADMIN: ADMIN });
    ver("probar-llave.mjs con el almacén limpio", c1 === 0, `salió con ${c1}`);
    await revisarSalidas(servidor.base, { conGoogle: true, arranque: servidor.arranque });
    await apagar();

    console.log("\n# el almacén en disco, con el portero apagado");
    if (!existsSync(archivoEstado)) throw new Error("la fase limpio no dejó su estado");
    const estado = JSON.parse(readFileSync(archivoEstado, "utf8"));
    const tablas = leerTablas(almacen, ["personas", "regalos_unicos", "cuentas_llave"]);
    const quien = (k) => personaDeSub(estado.personas[k].sub, azar.persona);
    ver("lo que escribió el portero quedó en disco: las cinco personas y tres regalos", tablas.personas?.length === 5 && tablas.regalos_unicos?.length === 3, `${tablas.personas?.length} personas, ${tablas.regalos_unicos?.length} regalos`);
    ver("la persona que calcula el corredor es la que guardó el portero", ["A", "B", "C", "D", "E"].every((k) => tablas.personas?.some((p) => p.persona === quien(k))));
    // La creación de la fase limpio cruza el reinicio en el aire: así la tiene que terminar la alarma del portero que se levanta.
    const enElAire = estado.creacion ? revisarCreacionEnElAlmacen(leerTablas(almacen, ["cuentas_llave", "uso"]), estado.creacion.cuenta, "en-el-aire") : ["la fase limpio no dejó la creación en el estado"];
    ver("con el portero apagado, la creación sigue en el aire: una fila creando, mandada y sin nacimiento, y un solo gasto de crear", enElAire.length === 0, enElAire.join(", "));
    const deLimpio = resultadosDeCrear(registroDe("limpio"));
    ver("el registro del portero de la fase limpio: una sola creación reservada, que contestó creando, y su repetición", deLimpio.filter((x) => x === "reservada").length === 1 && deLimpio.includes("creando") && deLimpio.includes("repetida"), deLimpio.join(", ") || "sin resultados de crear");
    revisarElAlmacen("después de la fase limpio", estado.prohibidos, quien("A"));
    const fila = filaSembrada(quien(estado.sembrar.cuentaPara));
    const escritas = sembrar(almacen, { cuentas: [fila], bloquear: estado.sembrar.bloquear.map(quien) });
    ver(`se sembró la cuenta ${fila.estado === "activa" ? "de referencia de la red de prueba" : "de mentira (no hay de referencia)"} y la persona bloqueada`, escritas === 2, `${escritas} filas`);
    estado.sembrada = { cuenta: fila.cuenta, estado: fila.estado, credentialId: fila.credencial };
    writeFileSync(archivoEstado, JSON.stringify(estado, null, 2), { mode: 0o600 });

    await levantar("reinicio");
    const c2 = await correrNode(join(PORTERO, "probar-llave.mjs"), [servidor.base, "--fase", "reinicio", "--estado", archivoEstado], { PORTERO_PRUEBA_ADMIN: ADMIN });
    ver("probar-llave.mjs después del reinicio", c2 === 0, `salió con ${c2}`);
    await revisarSalidas(servidor.base, { conGoogle: true, arranque: servidor.arranque });
    await apagar();
    console.log("\n# el almacén en disco, otra vez con el portero apagado");
    const activa = revisarCreacionEnElAlmacen(leerTablas(almacen, ["cuentas_llave", "uso"]), estado.creacion?.cuenta, "activa");
    ver("con el portero apagado, la creación quedó activa y cobrada, con un solo gasto de crear cerrado con lo que cobró la red", activa.length === 0, activa.join(", "));
    const deReinicio = resultadosDeCrear(registroDe("reinicio"));
    ver("el registro del portero del reinicio: la terminó la alarma y nada se reservó de nuevo", deReinicio.some((x) => x === "activa-por-la-alarma" || x === "activa-por-la-instancia") && !deReinicio.includes("reservada"), deReinicio.join(", ") || "sin resultados de crear");
    revisarElAlmacen("después del reinicio", JSON.parse(readFileSync(archivoEstado, "utf8")).prohibidos, quien("A"));
  }
} catch (e) {
  console.error(redactor.texto(e));
  codigo = 2;
} finally {
  try {
    await apagar();
  } catch (e) {
    console.error(redactor.texto(String(e?.message ?? e)));
    codigo ||= 2;
  }
  limpiar();
}
// Un programa que al salir dejó algo vivo con su salida abierta: la corrida no queda limpia.
ver("ningún programa de la corrida dejó algo vivo con su salida abierta", programas.colgados.length === 0, programas.colgados.join(", "));
if (!codigo && fallas) codigo = 1;
if (existsSync(carpeta)) writeFileSync(join(carpeta, "resultado.txt"), codigo === 0 ? "Todo en verde\n" : `Código ${codigo}, ${fallas} fallas\n`);
console.log(`\n${codigo === 0 ? "Todo en verde" : `La corrida terminó con ${codigo} (${fallas} fallas)`}. Salida de wrangler en ${carpeta}`);
process.exit(codigo);
