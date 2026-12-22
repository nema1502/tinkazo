/**
 * La red propia del ensayo: la imagen oficial de Stellar (stellar/quickstart) en modo local, que trae los mismos programas que la red de
 * prueba. Nace y muere en cada corrida. Va con el protocolo 30, los límites de la red de prueba y su misma frase, así que un pedido
 * firmado para ella es, letra por letra, uno de la red de prueba. Por eso solo se escucha en esta máquina.
 *
 * La imagen va fijada por su huella: `latest` cambia sola, y un ensayo tiene que poder repetirse. Es la del 17 de diciembre de 2026, con
 * stellar-core 30.0.0, stellar-rpc 30.0.1 y Horizon 30.0.1.
 */
import { spawn } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hastaQue, primerRenglon } from "./util.mjs";

export const IMAGEN = "stellar/quickstart@sha256:f71acf58972277966ca954ae24c8cec4c028b1dd7e0ee2d588d50e099e6ae14c";
export const FRASE = "Test SDF Network ; September 2015";
export const PROTOCOLO = 30;
const PUERTO = 8000;
const PUERTO_DEL_NUCLEO = 11626;
export const DIRECCION = `http://localhost:${PUERTO}`;
const DE_FABRICA = "/opt/stellar-default/local";

/** Corre un programa con tope. Devuelve lo que escribió, o lanza con el final de su error. */
export function correr(programa, args, { tope = 120_000, puedeFallar = false, entorno = process.env, carpeta = undefined } = {}) {
  return new Promise((listo, mal) => {
    const hijo = spawn(programa, args, { stdio: ["ignore", "pipe", "pipe"], env: entorno, cwd: carpeta, timeout: tope, killSignal: "SIGKILL" });
    let salida = "";
    let error = "";
    hijo.stdout.on("data", (d) => (salida += d));
    hijo.stderr.on("data", (d) => (error += d));
    hijo.on("error", (e) => mal(new Error(`no se pudo correr ${programa}: ${e.message}`)));
    hijo.on("close", (codigo, senal) => {
      if (codigo === 0 || (puedeFallar && codigo !== null)) return listo({ codigo, salida, error });
      mal(new Error(`${programa} ${args[0]} terminó con ${senal ?? codigo}: ${error.trim().split("\n").slice(-3).join(" | ").slice(0, 500)}`));
    });
  });
}

/**
 * Levanta la red y espera a que contesten de verdad la red, el RPC, el historial y el grifo. `hora`: los segundos con que empieza el reloj
 * de los bloques, si lo va a poner el ensayo (reloj.c). Sin ella, la red va con la hora de verdad.
 * `cambios`: campos de `state_archival` que van distintos de los de la red de prueba, solo para la clave durable (durable.mjs).
 */
export async function levantarRed({ nombre = "ensayo-v3", hora = null, cambios = null, decir = () => {} } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), "ensayo-v3-"));
  const montados = [];
  let reloj = null;
  /** La hora del próximo bloque: los que sigan quedan un milisegundo después cada uno, hasta que se ponga otra. */
  const poner = (segundos, milisegundos = 0) => {
    const b = Buffer.alloc(8);
    b.writeBigInt64LE(BigInt(segundos) * 1_000_000_000n + BigInt(milisegundos) * 1_000_000n);
    writeSync(reloj, b, 0, 8, 0);
  };

  await correr("docker", ["rm", "-f", nombre], { puedeFallar: true });
  decir(`Bajando la imagen ${IMAGEN}`);
  await correr("docker", ["pull", "-q", IMAGEN], { tope: 300_000 });

  if (hora !== null) {
    const suya = join(carpeta, "reloj");
    mkdirSync(suya, { mode: 0o755 });
    await correr("gcc", ["-shared", "-fPIC", "-O2", "-Wall", "-Werror", "-o", join(suya, "reloj.so"), join(dirname(fileURLToPath(import.meta.url)), "reloj.c")]);
    writeFileSync(join(suya, "ahora"), Buffer.alloc(8), { mode: 0o644 });
    reloj = openSync(join(suya, "ahora"), "r+");
    poner(hora);
    writeFileSync(join(carpeta, "precarga"), "/reloj/reloj.so\n", { mode: 0o644 });
    // El RPC se da por enfermo si el último bloque es viejo, y acá los bloques tienen la hora que se les pone.
    await correr("docker", ["create", "--name", `${nombre}-molde`, IMAGEN]);
    await correr("docker", ["cp", `${nombre}-molde:${DE_FABRICA}/stellar-rpc/etc/stellar-rpc.cfg`, join(carpeta, "rpc.cfg")]);
    await correr("docker", ["rm", "-f", `${nombre}-molde`]);
    writeFileSync(join(carpeta, "rpc.cfg"), `${readFileSync(join(carpeta, "rpc.cfg"), "utf8")}\nMAX_HEALTHY_LEDGER_LATENCY="87600h"\n`, { mode: 0o644 });
    montados.push("-v", `${suya}:/reloj:ro`, "-v", `${join(carpeta, "precarga")}:/etc/ld.so.preload:ro`, "-v", `${join(carpeta, "rpc.cfg")}:${DE_FABRICA}/stellar-rpc/etc/stellar-rpc.cfg:ro`);
  }

  if (cambios) {
    const suyos = `${DE_FABRICA}/core/etc/config-settings/p${PROTOCOLO}/testnet.json`;
    const limites = JSON.parse((await correr("docker", ["run", "--rm", "--entrypoint", "cat", IMAGEN, suyos])).salida);
    const vidas = limites.updated_entry.find((e) => e.state_archival)?.state_archival;
    if (!vidas || Object.keys(cambios).some((k) => !(k in vidas))) throw new Error("la imagen no trae los límites como se esperaba");
    Object.assign(vidas, cambios);
    writeFileSync(join(carpeta, "limites.json"), JSON.stringify(limites), { mode: 0o644 });
    montados.push("-v", `${join(carpeta, "limites.json")}:${suyos}:ro`);
  }

  await correr("docker", [
    ...["run", "-d", "--name", nombre, "-p", `127.0.0.1:${PUERTO}:8000`, "-p", `127.0.0.1:${PUERTO_DEL_NUCLEO}:11626`, "-e", `NETWORK_PASSPHRASE=${FRASE}`, ...montados],
    ...[IMAGEN, "--local", "--protocol-version", String(PROTOCOLO), "--limits", "testnet", "--core-log-level", "warning"],
  ]);

  const red = {
    nombre,
    raiz: DIRECCION,
    nucleo: `http://localhost:${PUERTO_DEL_NUCLEO}`,
    ponerHora: poner,
    correrAdentro: (args, opciones) => correr("docker", ["exec", nombre, ...args], opciones),
    async apagar() {
      await correr("docker", ["rm", "-f", nombre], { puedeFallar: true });
      if (reloj !== null) closeSync(reloj);
      rmSync(carpeta, { recursive: true, force: true });
    },
  };
  try {
    await esperarQueConteste(red);
  } catch (e) {
    // Lo último que dijo la red, sin la llave de su cuenta raíz, que la imagen escribe al empezar.
    const { salida, error } = await correr("docker", ["logs", "--tail", "40", nombre], { puedeFallar: true });
    decir(`${salida}\n${error}`.split("\n").filter((l) => !/secret|password/i.test(l)).join("\n"));
    await red.apagar();
    throw new Error(`la red no levantó: ${primerRenglon(e)}`);
  }
  return red;
}

async function esperarQueConteste({ raiz }) {
  const json = async (url, opciones) => {
    const r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`${new URL(url).pathname} contestó HTTP ${r.status}`);
    return r.json();
  };
  const rpc = async (method) => (await json(`${raiz}/rpc`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method }) })).result;
  const tope = { tope: 240_000, pausa: 1_000 };
  await hastaQue("que el RPC de la red propia estuviera sano", async () => (await rpc("getHealth"))?.status === "healthy", tope);
  const suya = await rpc("getNetwork");
  if (suya.passphrase !== FRASE || Number(suya.protocolVersion) !== PROTOCOLO) throw new Error(`la red dice ser ${suya.passphrase}, protocolo ${suya.protocolVersion}`);
  await hastaQue("que el historial de la red propia estuviera al día", async () => {
    const h = await json(raiz);
    return h.network_passphrase === FRASE && h.history_latest_ledger > 1 && h.history_latest_ledger >= h.core_latest_ledger - 2;
  }, tope);
  // El grifo arranca último, cuando los límites de la red ya están puestos: si contesta algo que no es un corte, está.
  await hastaQue("que el grifo de la red propia contestara", async () => {
    const r = await fetch(`${raiz}/friendbot`, { signal: AbortSignal.timeout(10_000) });
    return r.status < 500;
  }, tope);
  const antes = (await rpc("getLatestLedger")).sequence;
  await hastaQue("que la red propia cerrara bloques", async () => (await rpc("getLatestLedger")).sequence > antes + 1, tope);
}
