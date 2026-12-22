/**
 * El contrato v3 en la red propia, subido con el guion de verdad (scripts/deploy-v3.mjs) y con todos sus frenos: el archivo del release
 * con su firma de GitHub, la herramienta de Stellar de la versión que corresponde, la primera sala, el contrato v2 y el saldo.
 *
 * Corre en una copia de los archivos que toca, que se tira al terminar: la lista de esa copia dice dónde están el RPC y el contrato v2 de
 * esta red. En el repositorio no se escribe nada.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BYTES_DEL_V3, HUELLA_DEL_V3, REPOSITORIO } from "../huella-v3.mjs";
import { PRIMERA_SALA } from "../despliegue-v3.mjs";
import { huellaDe } from "../prevuelo.mjs";
import { RAIZ } from "./cargar.mjs";
import { FRASE, correr } from "./red.mjs";
import { hastaQue } from "./util.mjs";

/** Los dos archivos firmados: el del v3, y el del v2 que corre en la red principal, que solo hace falta para que su freno lo mire. */
const RELEASES = `https://github.com/${REPOSITORIO}/releases/download`;
export const EL_V3 = { url: `${RELEASES}/v0.3.0_tinkazo-raffle-v3_cli30.1.0/tinkazo-raffle-v3.wasm`, sha256: HUELLA_DEL_V3, bytes: BYTES_DEL_V3 };
const elV2 = () => ({ url: `${RELEASES}/v0.2.0_tinkazo-raffle_cli28.1.0/tinkazo-raffle_v0.2.0.wasm`, sha256: JSON.parse(readFileSync(join(RAIZ, "src/stellar/deployments.json"), "utf8")).mainnet.wasmSha256 });
const IDENTIDAD = "ensayo-v3";

/** Baja un archivo de un release y compara su huella. Si no es la escrita en el repositorio, no sigue nada. */
export async function bajar({ url, sha256, bytes }, { alBajar = (b) => b } = {}) {
  const crudo = await hastaQue(`que GitHub diera ${url}`, async () => {
    const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`GitHub contestó HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }, { tope: 180_000, pausa: 3_000 });
  const contenido = alBajar(crudo);
  const suya = huellaDe(contenido);
  if (suya !== sha256 || (bytes && contenido.length !== bytes)) throw new Error(`el archivo del release no es el escrito en el repositorio: tiene ${contenido.length} bytes y la huella ${suya}, y se esperaba ${sha256}`);
  return contenido;
}

/** La copia donde trabaja el guion: solo lo que lee y escribe, y los paquetes de Node por un enlace. */
function copiaDelRepositorio(carpeta, { rpcUrl, v2, sha256DelV2 }) {
  const copia = join(carpeta, "repositorio");
  for (const d of ["docs", "src/stellar"]) mkdirSync(join(copia, d), { recursive: true });
  cpSync(join(RAIZ, "scripts"), join(copia, "scripts"), { recursive: true });
  for (const f of ["package.json", "docs/deployments.md", "docs/protocolo-v3.md"]) cpSync(join(RAIZ, f), join(copia, f));
  symlinkSync(join(RAIZ, "node_modules"), join(copia, "node_modules"));
  const lista = JSON.parse(readFileSync(join(RAIZ, "src/stellar/deployments.json"), "utf8"));
  Object.assign(lista.testnet, { contractId: v2, wasmSha256: sha256DelV2, rpcUrl });
  // Con el v3 de verdad ya registrado, el guion frenaría: en la copia queda como antes de subirlo.
  if (lista.testnet.v3 && !lista.testnet.v3.ensayo) delete lista.testnet.v3;
  writeFileSync(join(copia, "src/stellar/deployments.json"), `${JSON.stringify(lista, null, 2)}\n`);
  return copia;
}

/**
 * Despliega y devuelve `{ contrato, sha256, primeraSala, registro, borrar }`. Lo que escribe el guion sale tal cual, y además se
 * comprueba acá: el ensayo previo no manda nada, la misma orden otra vez no crea otro contrato, y quedan escritos los tres registros.
 */
export async function desplegar({ red, decir }) {
  const carpeta = mkdtempSync(join(tmpdir(), "ensayo-v3-despliegue-"));
  const entorno = { ...process.env, STELLAR_CONFIG_HOME: join(carpeta, "stellar") };
  const guardar = (nombre, contenido) => {
    writeFileSync(join(carpeta, nombre), contenido);
    return join(carpeta, nombre);
  };
  const wasm = guardar("tinkazo-raffle-v3.wasm", await bajar(EL_V3));
  const v2 = elV2();
  const wasmDelV2 = guardar("tinkazo-raffle-v2.wasm", await bajar(v2));

  const rpcUrl = `${red.raiz}/rpc`;
  const stellar = (...args) => correr("stellar", args, { entorno, tope: 180_000 });
  await stellar("keys", "generate", IDENTIDAD);
  const cuenta = (await stellar("keys", "address", IDENTIDAD)).salida.trim();
  await hastaQue("que el grifo diera la cuenta que despliega", async () => (await fetch(`${red.raiz}/friendbot?addr=${cuenta}`, { signal: AbortSignal.timeout(30_000) })).ok, { tope: 90_000, pausa: 1_000 });
  // El guion lee el saldo del historial, que va un poco atrás: con la cuenta recién nacida diría que no existe.
  await hastaQue("que el historial tuviera la cuenta que despliega", async () => (await fetch(`${red.raiz}/accounts/${cuenta}`, { signal: AbortSignal.timeout(20_000) })).ok);
  const deEstaRed = ["--source-account", IDENTIDAD, "--rpc-url", rpcUrl, "--network-passphrase", FRASE];
  const contratoV2 = (await stellar("contract", "deploy", "--wasm", wasmDelV2, ...deEstaRed)).salida.trim().split("\n").pop();

  const copia = copiaDelRepositorio(carpeta, { rpcUrl, v2: contratoV2, sha256DelV2: v2.sha256 });
  const leer = (f) => readFileSync(join(copia, f), "utf8");
  const lista = "src/stellar/deployments.json";
  const primeraSala = PRIMERA_SALA.testnet;
  const orden = ["scripts/deploy-v3.mjs", "testnet", IDENTIDAD, "--wasm", wasm, "--sha256", HUELLA_DEL_V3, "--first-room", String(primeraSala), "--red-propia", red.raiz];
  const guion = async (...mas) => {
    const r = await correr("node", [...orden, ...mas], { entorno, carpeta: copia, tope: 300_000, puedeFallar: true });
    return { codigo: r.codigo, texto: `${r.salida}\n${r.error}`.trim() };
  };

  const antes = leer(lista);
  const ensayo = await guion("--ensayo");
  if (ensayo.codigo !== 0 || leer(lista) !== antes) throw new Error(`el ensayo del despliegue no dio bien:\n${ensayo.texto}`);
  const empezo = Date.now();
  const hecho = await guion();
  decir(hecho.texto.split("\n").map((l) => `  | ${l}`).join("\n"));
  if (hecho.codigo !== 0) throw new Error("el despliegue falló: lo que dijo está arriba");
  const segundos = Math.round((Date.now() - empezo) / 1000);

  const v3 = JSON.parse(leer(lista)).testnet.v3;
  if (!v3 || v3.ensayo || v3.wasmSha256 !== HUELLA_DEL_V3 || v3.firstRoom !== primeraSala || !v3.creation?.envelope) throw new Error("el despliegue no dejó bien escrita la lista de contratos");
  for (const f of ["docs/deployments.md", "docs/protocolo-v3.md"]) if (!leer(f).includes(v3.contractId)) throw new Error(`el despliegue no anotó el contrato en ${f}`);
  if (existsSync(join(copia, ".despliegue", "testnet-v3.en-curso"))) throw new Error("el despliegue dejó su marca puesta");

  // La misma orden otra vez: no puede haber dos.
  const otra = await guion();
  if (otra.codigo !== 1 || !/No se mandó nada/.test(otra.texto)) throw new Error(`repetir el despliegue tenía que frenar y dio ${otra.codigo}:\n${otra.texto}`);
  // Y retomar uno ya terminado no cambia nada.
  const retomado = await guion("--id", v3.contractId);
  if (retomado.codigo !== 0) throw new Error(`retomar el despliegue ya hecho tenía que andar:\n${retomado.texto}`);

  // Lo que cobró la red por cada transacción del despliegue, en el orden en que entraron. La primera es la del contrato v2.
  const { _embedded } = await (await fetch(`${red.raiz}/accounts/${cuenta}/transactions?order=asc&limit=50`, { signal: AbortSignal.timeout(20_000) })).json();
  const suyas = _embedded.records.filter((t) => t.source_account === cuenta).map((t) => Number(t.fee_charged) / 1e7);

  /** El mismo guion con el archivo cambiado: lo que dice al frenar, o null si siguió. */
  const conOtroArchivo = async (cambiar) => {
    const otro = guardar("otro.wasm", cambiar(readFileSync(wasm)));
    const r = await correr("node", orden.map((a) => (a === wasm ? otro : a)), { entorno, carpeta: copia, tope: 300_000, puedeFallar: true });
    return r.codigo === 0 ? null : `${r.salida} ${r.error}`.trim();
  };

  return { conOtroArchivo, contrato: v3.contractId, sha256: HUELLA_DEL_V3, primeraSala, creacion: v3.creation, segundos, cobrado: suyas, borrar: () => rmSync(carpeta, { recursive: true, force: true }) };
}
