// Prueba scripts/deploy-v3.mjs contra una red de mentira (red-falsa-v3.mjs), en una copia temporal de los dos archivos del
// registro: ninguna prueba sale a la red, corre la herramienta de Stellar ni escribe en el repositorio.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { direccionDeContrato } from "../../src/llave/nacimiento.ts";
import { RPC_LISTAS } from "../../src/stellar/config.ts";
import { passphraseDe } from "../../src/stellar/oficiales.ts";
import { entornoLimpio, hacerCorrer } from "./correr-orden.mjs";
import {
  CLI_DEL_V3,
  DE_ENSAYO,
  DISTANCIA_MINIMA,
  FLUJO_DEL_RELEASE,
  HUELLA_DEL_V3,
  PRIMERA_SALA,
  REDES_DEL_V3,
  UMBRAL_DE_EXTEND,
  desplegarV3,
  direccionPrevista,
  filaDeLaSala,
  filaOficial,
  fueraDeMain,
  ordenDelV3,
  origenDelWasm,
  ponerFila,
  ponerOficial,
  ponerV3,
  salDelDespliegue,
} from "./despliegue-v3.mjs";
import { filaDelRegistro, problemasDeLaEntrada } from "./ensayo-oficial.mjs";
import { huellaDe } from "./prevuelo.mjs";
import { COMMIT_DEL_RELEASE, CUENTA_FALSA, OTRO_CONTRATO, atestacionFalsa, redFalsa } from "./red-falsa-v3.mjs";
import { vigiladosDe } from "./renta.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Con saltos de línea de Linux, los tenga como los tenga esta copia: git puede bajar los archivos con los de Windows. */
const leer = (ruta) => readFileSync(join(RAIZ, ruta), "utf8").replace(/\r\n/g, "\n");
/** Las dos filas de hoy, sin el v3 que tengan cuando esté desplegado. */
const DESPLIEGUES = JSON.parse(leer("src/stellar/deployments.json"));
delete DESPLIEGUES.mainnet.v3;
delete DESPLIEGUES.testnet.v3;

/** §13.1 como está mientras no hay ninguno: las pruebas valen igual cuando la de verdad ya tenga los suyos. */
const SIN_OFICIALES = ["### 13.1 El recibo", "", "| Red | Contrato | sha256 del `.wasm` | Transacción que lo creó | Primera sala | Último bloque |", "|---|---|---|---|---|---|", "", "Todavía no hay ninguno.", "", "Lo que sigue.", ""].join("\n");

let dir, lista, tabla, especificacion, wasm, sha256;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-v3-"));
  mkdirSync(join(dir, "docs"));
  mkdirSync(join(dir, "src", "stellar"), { recursive: true });
  lista = join(dir, "src", "stellar", "deployments.json");
  tabla = join(dir, "docs", "deployments.md");
  writeFileSync(lista, `${JSON.stringify(DESPLIEGUES, null, 2)}\n`);
  especificacion = join(dir, "docs", "protocolo-v3.md");
  writeFileSync(tabla, leer("docs/deployments.md"));
  writeFileSync(especificacion, SIN_OFICIALES);
  wasm = join(dir, "tinkazo-raffle-v3.wasm");
  writeFileSync(wasm, "\0asm\x01\0\0\0 protocol tinkazo-v3 de prueba");
  sha256 = huellaDe(readFileSync(wasm));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const marcaDe = (red) => join(dir, ".despliegue", `${red}-v3.en-curso`);
const laDireccion = (red, primeraSala = PRIMERA_SALA[red]) => direccionPrevista({ cuenta: CUENTA_FALSA, sha256, primeraSala, passphrase: REDES_DEL_V3[red].passphrase });
const losDatos = (red, primeraSala = PRIMERA_SALA[red]) => [red, ...(red === "mainnet" ? ["tinkazo-mainnet"] : []), "--wasm", wasm, "--sha256", sha256, "--first-room", String(primeraSala)];

/**
 * Corre el despliegue contra una red de mentira. Una red ya usada se puede pasar entera, para retomar. A la principal se llega con
 * el .wasm ya registrado y vivo en la de prueba, salvo que `enPrueba` diga otra huella, o null si ahí no hay ninguno. `alla(red)`
 * cambia lo que hay en la de prueba. `alPedir(url)` corre antes de cada pregunta, para que algo pase en el medio. `huella` es la del
 * archivo que se despliega: la del de mentira, o null para que valga la que está escrita en el repositorio.
 */
async function correr(argv, fallasORed = {}, { enPrueba = sha256, alla = () => {}, alPedir = () => {}, huella = sha256 } = {}) {
  const red = argv.includes("mainnet") ? "mainnet" : "testnet";
  const falsa = fallasORed.pedir ? fallasORed : redFalsa({ red, despliegues: DESPLIEGUES, fallas: fallasORed });
  if (red === "mainnet" && enPrueba) {
    writeFileSync(lista, ponerV3(readFileSync(lista, "utf8"), "testnet", { contractId: OTRO_CONTRATO, wasmSha256: enPrueba, firstRoom: 100_001 }));
  }
  if (falsa.prueba) {
    falsa.prueba.poner(OTRO_CONTRATO, readFileSync(wasm));
    alla(falsa.prueba);
  }
  const antes = readFileSync(lista, "utf8");
  const dicho = [];
  const quejas = [];
  falsa.mandadas.length = 0;
  /** La carpeta temporal que se conocía al dar cada orden: es la que borra un corte (scripts/deploy-v3.mjs). */
  const temporales = [];
  const entorno = {
    ...{ pedir: (url, o) => (alPedir(url), falsa.pedir(url, o)), correr: (orden, args) => (temporales.push(entorno.temporal), falsa.correr(orden, args)), esperar: falsa.esperar, raiz: dir, ahora: () => new Date("2026-12-24T12:00:00Z"), ...(huella === null ? {} : { huella }) },
    decir: (t) => dicho.push(t),
    quejarse: (t) => quejas.push(t),
  };
  const codigo = await desplegarV3(argv, entorno);
  return { codigo, dicho: dicho.join("\n"), quejas: quejas.join("\n"), falsa, antes, entorno, temporales };
}

/** Que no se mandó nada, no quedó marca y el registro sigue igual. */
function nadaSeMando(r, red) {
  expect(r.falsa.mandadas).toEqual([]);
  expect(existsSync(marcaDe(red))).toBe(false);
  sinRegistrar(r);
}
/** Que los tres archivos del registro siguen como estaban. */
function sinRegistrar(r) {
  expect(readFileSync(tabla, "utf8")).toBe(leer("docs/deployments.md"));
  expect(readFileSync(especificacion, "utf8")).toBe(SIN_OFICIALES);
  expect(readFileSync(lista, "utf8")).toBe(r.antes);
}

describe("las opciones", () => {
  const LLAVE = StrKey.encodeEd25519SecretSeed(Buffer.alloc(32, 3));
  it.each([
    ["sin red", () => ["tinkazo-mainnet"], /falta la red/],
    ["la principal sin identidad", () => losDatos("mainnet").filter((a) => a !== "tinkazo-mainnet"), /nombrar la identidad/],
    ["la principal con la identidad de prueba", () => losDatos("mainnet").map((a) => (a === "tinkazo-mainnet" ? "tinkazo-deployer" : a)), /red de prueba/],
    ["una llave en lugar de la identidad", () => losDatos("mainnet").map((a) => (a === "tinkazo-mainnet" ? LLAVE : a)), /no una llave secreta/],
    ["la principal sin la huella", () => ["mainnet", "tinkazo-mainnet", "--wasm", wasm, "--first-room", "10001"], /--sha256/],
    ["una huella corta", () => ["testnet", "--wasm", wasm, "--sha256", "abc", "--first-room", "100001"], /64 caracteres/],
    ["sin el .wasm", () => ["testnet", "--first-room", "100001"], /falta --wasm/],
    ["un .wasm que no está", () => ["testnet", "--wasm", "no-esta.wasm", "--first-room", "100001"], /no se pudo leer el \.wasm no-esta\.wasm/],
    ["sin la primera sala", () => ["testnet", "--wasm", wasm], /falta --first-room.*100001/],
    ["la primera sala sin valor", () => ["testnet", "--first-room", "--wasm", wasm], /necesita un valor/],
    ["la primera sala con puntos", () => ["testnet", "--wasm", wasm, "--first-room", "100.001"], /sin puntos/],
    ["la primera sala en cero", () => ["testnet", "--wasm", wasm, "--first-room", "0"], /número entero/],
    ["un --id que no es un contrato", () => [...losDatos("testnet"), "--id", CUENTA_FALSA], /--id/],
    ["una opción que no existe", () => [...losDatos("testnet"), "--ensallo"], /desconocida/],
    ["un dato de más", () => [...losDatos("mainnet"), "otra"], /sobra un dato/],
  ])("%s sale con 2 sin llamar a nadie", async (_, argv, motivo) => {
    const r = await correr(argv());
    expect(r.codigo).toBe(2);
    expect(r.quejas).toMatch(motivo);
    expect(r.quejas).not.toContain(LLAVE);
    expect([...r.falsa.ordenes, ...r.falsa.preguntas]).toEqual([]);
  });

  it("también se escriben con el signo igual", async () => {
    expect((await correr(["testnet", `--wasm=${wasm}`, `--sha256=${sha256.toUpperCase()}`, "--first-room=100001", "--ensayo"])).codigo).toBe(0);
  });
});

describe("el archivo se mira antes de llamar a nadie", () => {
  it("con otra huella sale con 1 y muestra las dos", async () => {
    const r = await correr(["mainnet", "tinkazo-mainnet", "--wasm", wasm, "--sha256", "ab".repeat(32), "--first-room", "10001"]);
    expect(r.codigo).toBe(1);
    expect(r.quejas).toContain(sha256);
    expect(r.quejas).toContain("ab".repeat(32));
    expect([...r.falsa.ordenes, ...r.falsa.preguntas]).toEqual([]);
  });

  it("un .wasm que no es del v3 sale con 1", async () => {
    writeFileSync(wasm, "\0asm\x01\0\0\0 el v2");
    const r = await correr(["testnet", "--wasm", wasm, "--first-room", "100001"]);
    expect(r.codigo).toBe(1);
    expect(r.quejas).toContain("scripts/deploy.sh");
    expect([...r.falsa.ordenes, ...r.falsa.preguntas]).toEqual([]);
  });
});

describe("cada freno, y nada se manda", () => {
  it.each([
    ["otra versión de la herramienta de Stellar", { cli: "30.0.1" }, /es la 30\.1\.0: esta máquina tiene la 30\.0\.1/],
    ["sin la herramienta de Stellar", { sinPrograma: "stellar" }, /No encontré stellar/],
    ["sin la identidad", { sinIdentidad: true }, /no tiene la identidad tinkazo-mainnet/],
    ["sin gh para comprobar la firma", { sinPrograma: "gh" }, /no encontré gh/],
    ["un RPC de otra red", { passphrase: "Test SDF Network ; September 2015" }, /no contesta la red principal/],
    ["una red con un protocolo más viejo", { protocolo: 29 }, /protocolo 29 y el contrato pide el 30/],
    ["un contrato v2 que corre otro código", { codigoDelV2: "cd".repeat(32) }, /corre otro código/],
    ["el v2 demasiado cerca de la primera sala", { siguienteDelV2: 5_002n }, /menos de 5\.000 números/],
    ["un saldo que no alcanza", { saldo: "60.0000000" }, /el saldo alcanza: 60\.00 XLM/],
    ["un saldo sin el margen", { saldo: "65.0000000" }, /sin el margen del 10 %/],
    ["una cuenta que no existe", { sinCuenta: true }, /no existe en la red principal/],
    ["un RPC que no dice su red", { rpcCaido: "getNetwork" }, /no se pudo comprobar.*503/],
    ["un RPC que no lee", { rpcCaido: "getLedgerEntries" }, /no se pudo comprobar.*503/],
    ["un RPC que no simula", { rpcCaido: "simulateTransaction" }, /no se pudo comprobar.*503/],
  ])("%s", async (_, fallas, motivo) => {
    const r = await correr(losDatos("mainnet"), fallas);
    expect(r.codigo).toBe(1);
    expect(`${r.dicho}\n${r.quejas}`).toMatch(motivo);
    nadaSeMando(r, "mainnet");
  });

  // Es lo único que no se puede deshacer: con cualquiera de estos frena, en las dos redes.
  describe.each(["testnet", "mainnet"])("en %s, el archivo equivocado", (red) => {
    it.each([
      ["sin firma", { firma: "ninguna" }, /uno armado a mano no se sube/],
      ["firmado desde una rama y no desde un release", { firma: { ref: "refs/heads/main" } }, /no es del tag de una versión \(refs\/heads\/main\)/],
      ["firmado con otra etiqueta", { firma: { ref: "refs/tags/v0.3.0_x" } }, /no es del tag de una versión \(refs\/tags\/v0\.3\.0_x\)/],
      ["firmado con una etiqueta a medias", { firma: { ref: "refs/tags/v0.3" } }, /no es del tag de una versión/],
      ["con la firma de otro archivo", { firma: { sha256: "ab".repeat(32) } }, /la firma es de otro archivo/],
      ["firmado por otro repositorio", { firma: { repo: "https://github.com/otra/copia" } }, /la firma es de otro repositorio/],
      ["firmado por otro flujo", { firma: { flujo: "https://github.com/nema1502/tinkazo/.github/workflows/ci.yml@refs/tags/v0.3.0" } }, /no lo firmó el flujo del release/],
      ["con una firma que no dice bien su commit", { firma: { commit: "a1b2c3d" } }, /la firma no dice de qué commit salió/],
      ["firmado por el flujo de otro commit", { firma: { commitDelFlujo: "9".repeat(40) } }, /no lo firmó el flujo del release de ese mismo commit/],
      ["de un commit que se abrió de main", { enMain: "diverged" }, /v0\.3\.0: el commit a1b2c3d no está en main/],
      ["de un commit que todavía no llegó a main", { enMain: "ahead" }, /el commit a1b2c3d no está en main/],
      ["de un commit que GitHub no conoce", { sinComparar: true }, /no se pudo comprobar que el commit a1b2c3d esté en main/],
    ])("%s", async (_, fallas, motivo) => {
      const r = await correr(losDatos(red), fallas);
      expect(r.codigo).toBe(1);
      expect(r.dicho).toMatch(new RegExp(`mal +el \\.wasm es el de un release, con su firma de GitHub: .*${motivo.source}`));
      expect(r.quejas).toContain("hay una comprobación en rojo");
      nadaSeMando(r, red);
    });

    it("con otra huella que la escrita en el repositorio, aunque la firma sea buena", async () => {
      const r = await correr(losDatos(red), {}, { huella: null });
      expect(r.codigo).toBe(1);
      expect(r.dicho).toMatch(new RegExp(`mal +el \\.wasm es el revisado, el que está escrito en el repositorio: el escrito es ${HUELLA_DEL_V3}, y este es ${sha256}`));
      nadaSeMando(r, red);
    });
  });

  it.each([
    ["mainnet", 10_000, /10\.000 no es la primera sala de la red principal, que es la 10\.001/],
    ["mainnet", 10_002, /10\.002 no es la primera sala de la red principal/],
    ["mainnet", 100_001, /100\.001 no es la primera sala de la red principal, que es la 10\.001/],
    ["testnet", 10_001, /10\.001 no es la primera sala de la red de prueba, que es la 100\.001/],
    ["testnet", 100_002, /100\.002 no es la primera sala de la red de prueba/],
  ])("en %s, la primera sala %i", async (red, sala, motivo) => {
    const r = await correr(losDatos(red, sala));
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(motivo);
    nadaSeMando(r, red);
  });

  it.each([
    ["no pasó por la red de prueba", null, /la red de prueba todavía no tiene un contrato v3/],
    ["es otro que el de la red de prueba", "ab".repeat(32), /en la red de prueba corre abababa.*se sube el mismo/],
  ])("a la principal no va un .wasm que %s", async (_, enPrueba, motivo) => {
    const r = await correr(losDatos("mainnet"), {}, { enPrueba });
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(motivo);
    expect(r.quejas).toContain("hay una comprobación en rojo");
    nadaSeMando(r, "mainnet");
  });

  it.each([
    ["el contrato no existe", (red) => red.instancias.delete(OTRO_CONTRATO), /ese contrato no está vivo en la red de prueba/],
    ["el contrato ya venció", (red) => (red.instancias.get(OTRO_CONTRATO).hasta = red.ultimo), /ese contrato no está vivo en la red de prueba/],
    ["el contrato corre otro código", (red) => (red.instancias.get(OTRO_CONTRATO).executable = red.instancias.get(DESPLIEGUES.testnet.contractId).executable), /corre otro código \(c2403e08/],
    ["el código ya venció", (red) => (red.codigos.get(sha256).hasta = red.ultimo), /el código de C\w+ no está vivo en la red de prueba/],
    ["el RPC es de otra red", (red) => (red.fallas.passphrase = "otra"), /el RPC de la red de prueba contesta otra red/],
    ["la red no contesta", (red) => (red.fallas.rpcCaido = "getLedgerEntries"), /no se pudo comprobar.*503/],
  ])("la lista dice que ya corre en la red de prueba y %s: a la principal no va", async (_, alla, motivo) => {
    const r = await correr(losDatos("mainnet"), {}, { alla });
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(new RegExp(`mal +es el mismo \\.wasm que corre en la red de prueba: .*${motivo.source}`));
    expect(r.quejas).toContain("hay una comprobación en rojo");
    nadaSeMando(r, "mainnet");
  });

  it("si otra terminal empieza en el medio, su marca frena y queda como estaba", async () => {
    // El saldo se pregunta al final, con la marca ya mirada: es el hueco donde entra la otra.
    const otra = JSON.stringify({ desde: "2026-12-24T11:59:59Z", contrato: OTRO_CONTRATO, primeraSala: 10_001 });
    const alPedir = (url) => {
      if (new URL(url).origin !== new URL(REDES_DEL_V3.mainnet.horizon).origin) return;
      mkdirSync(join(dir, ".despliegue"), { recursive: true });
      writeFileSync(marcaDe("mainnet"), otra);
    };
    const r = await correr(losDatos("mainnet"), {}, { alPedir });
    expect(r.codigo).toBe(1);
    expect(r.quejas).toMatch(/No se mandó nada: quedó la marca de un despliegue/);
    expect(r.quejas).toContain(OTRO_CONTRATO);
    expect(r.falsa.mandadas).toEqual([]);
    expect(readFileSync(marcaDe("mainnet"), "utf8")).toBe(otra);
  });

  it("si la marca no se puede dejar, no se manda nada", async () => {
    const alPedir = (url) => {
      if (new URL(url).origin === new URL(REDES_DEL_V3.mainnet.horizon).origin) writeFileSync(join(dir, ".despliegue"), "un archivo donde va la carpeta");
    };
    const r = await correr(losDatos("mainnet"), {}, { alPedir });
    expect(r.codigo).toBe(1);
    expect(r.falsa.mandadas).toEqual([]);
    expect(r.quejas).toMatch(/^No se mandó nada: no se pudo dejar la marca/);
  });

  it("la distancia con el v2 se cuenta justo", () => {
    const fila = (siguienteDelV2) => filaDeLaSala({ red: "mainnet", primeraSala: 10_001, siguienteDelV2 })[0];
    expect(DISTANCIA_MINIMA).toBe(5_000);
    expect(fila(5_001)).toBe("ok");
    expect(fila(5_002)).toBe("mal");
    expect(fila(Number.NaN)).toBe("mal");
  });

  it("una red que ya tiene su v3 registrado", async () => {
    writeFileSync(lista, ponerV3(readFileSync(lista, "utf8"), "mainnet", { contractId: OTRO_CONTRATO, wasmSha256: sha256, firstRoom: 10_001 }));
    const r = await correr(losDatos("mainnet"));
    expect(r.codigo).toBe(1);
    expect(r.dicho).toContain(`ya tiene un contrato v3 (${OTRO_CONTRATO})`);
    expect(r.falsa.mandadas).toEqual([]);
  });

  it("una tabla donde no se puede anotar: se sabe antes de pagar", async () => {
    writeFileSync(tabla, "# Sin tabla\n");
    const r = await correr(losDatos("mainnet"));
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(/el registro se puede escribir: no se pudo comprobar/);
    expect(r.falsa.mandadas).toEqual([]);
  });

  it("una especificación sin su tabla de contratos oficiales, también", async () => {
    writeFileSync(especificacion, "# Sin tabla\n");
    const r = await correr(losDatos("mainnet"));
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(/el registro se puede escribir: no se pudo comprobar: docs\/protocolo-v3\.md no tiene la tabla/);
    expect(r.falsa.mandadas).toEqual([]);
  });

  it("la marca de un despliegue a medias, aunque no se entienda", async () => {
    mkdirSync(join(dir, ".despliegue"));
    for (const texto of ["", JSON.stringify({ desde: "2026-12-23T10:00:00Z", contrato: OTRO_CONTRATO, primeraSala: 10_001 })]) {
      writeFileSync(marcaDe("mainnet"), texto);
      const r = await correr([...losDatos("mainnet"), "--ensayo"]);
      expect(r.codigo).toBe(1);
      expect(r.dicho).toContain("quedó la marca de un despliegue");
      if (texto) expect(r.dicho).toContain(OTRO_CONTRATO);
      expect(r.falsa.mandadas).toEqual([]);
      expect(readFileSync(marcaDe("mainnet"), "utf8")).toBe(texto);
    }
  });
});

describe("el ensayo", () => {
  it("muestra qué se sube, con qué cuenta, cuánto cuesta y cuánto queda, y para ahí", async () => {
    const r = await correr([...losDatos("mainnet"), "--ensayo"]);
    expect(r.quejas).toBe("");
    expect(r.codigo).toBe(0);
    for (const dato of [
      "tinkazo-raffle-v3.wasm",
      sha256,
      `release v0.3.0, commit ${COMMIT_DEL_RELEASE.slice(0, 7)}`,
      `tinkazo-mainnet (${CUENTA_FALSA})`,
      "10.001, y el contrato v2 va por el 26",
      laDireccion("mainnet"),
      "40,0000 XLM, simulado ahora",
      "0,0400 XLM, estimado",
      // De 120 días a 180: la mitad de lo que cuesta subirlo.
      "20,0000 XLM, estimado",
      "60,0400 XLM",
      "200,0000 XLM. Quedarían 139,9600 XLM",
      "nace con 120 días y extend lo lleva hasta 180",
    ]) {
      expect(r.dicho).toContain(dato);
    }
    expect(r.dicho).not.toMatch(/^ {2}mal/m);
    nadaSeMando(r, "mainnet");
  });

  it("comprueba la firma del release de este repositorio, no solo que exista una", async () => {
    const { ordenes } = (await correr([...losDatos("mainnet"), "--ensayo"])).falsa;
    const firma = ordenes.find((o) => o.startsWith("gh attestation"));
    expect(firma).toMatch(/^gh attestation verify \S.*tinkazo-raffle-v3\.wasm --repo /);
    expect(firma.endsWith(` --repo nema1502/tinkazo --signer-workflow ${FLUJO_DEL_RELEASE} --deny-self-hosted-runners --format json`)).toBe(true);
  });

  it("le pregunta a GitHub si el commit de la firma está en main", async () => {
    const { ordenes } = (await correr([...losDatos("testnet"), "--ensayo"])).falsa;
    expect(ordenes).toContain(`gh api repos/nema1502/tinkazo/compare/main...${COMMIT_DEL_RELEASE} --jq .status`);
  });

  it("con el código ya en la red no vuelve a pagarlo, simula crear y dice que la vida de la instancia es una estimación", async () => {
    const falsa = redFalsa({ red: "testnet", despliegues: DESPLIEGUES });
    falsa.codigos.set(sha256, { bytes: readFileSync(wasm), hasta: falsa.ultimo + 1_000 });
    const r = await correr([...losDatos("testnet"), "--ensayo"], falsa);
    expect(r.codigo).toBe(0);
    expect(r.dicho).toContain("nada, ya está en la red");
    expect(r.dicho).toMatch(/Crear el contrato +0,0200 XLM, simulado ahora/);
    // 1 del código, simulado, más los 0,02 de la instancia por los 173 días que faltan de 7 a 180.
    expect(r.dicho).toMatch(/Alargar su vida +1,4943 XLM, el código simulado ahora y la instancia estimada/);
    expect(r.dicho).toMatch(/Total +1,5143 XLM/);
    expect(falsa.salaSimulada).toBe(100_001n);
  });
});

it("un código que ya venció en la red se vuelve a subir y se paga", async () => {
  const falsa = redFalsa({ red: "testnet", despliegues: DESPLIEGUES });
  falsa.codigos.set(sha256, { bytes: readFileSync(wasm), hasta: falsa.ultimo - 1 });
  const r = await correr([...losDatos("testnet"), "--ensayo"], falsa);
  expect(r.dicho).toContain("2,0000 XLM, simulado ahora");
});

it("con un RPC de otra red no se le pregunta nada más", async () => {
  const r = await correr(losDatos("mainnet"), { passphrase: "otra" });
  expect(r.falsa.preguntas).toEqual(["getNetwork"]);
});

describe("el despliegue entero", () => {
  it.each(["testnet", "mainnet"])("en %s sube, crea con su primera sala, comprueba, alarga la vida y registra", async (red) => {
    const r = await correr(losDatos(red));
    expect(r.quejas).toBe("");
    expect(r.codigo).toBe(0);
    const contrato = laDireccion(red);
    expect(r.falsa.mandadas).toEqual(["upload", "deploy", "invoke"]);
    const crear = r.falsa.ordenes.find((o) => o.startsWith("stellar contract deploy"));
    expect(crear).toContain(`--wasm-hash ${sha256} --salt ${salDelDespliegue({ sha256, primeraSala: PRIMERA_SALA[red] }).toString("hex")}`);
    expect(crear.endsWith(`-- --first_room ${PRIMERA_SALA[red]}`)).toBe(true);
    expect(r.falsa.salaSimulada).toBe(BigInt(PRIMERA_SALA[red]));
    expect(r.dicho).toMatch(/la instancia vive hasta el bloque 69\.110\.399, cerca del 2027-06-22 \(179 días\)/);
    expect(r.dicho).toMatch(/el código vive hasta el bloque 69\.110\.399/);

    // El registro: solo se suma el v3 con la transacción que lo creó, y la fila va al final de la tabla con la huella entera.
    const creada = r.falsa.historial.find((t) => t.ledger === r.falsa.ultimo + 7);
    const despues = JSON.parse(readFileSync(lista, "utf8"));
    const creation = { tx: creada.hash, ledger: creada.ledger, envelope: creada.envelope_xdr };
    expect(despues[red].v3).toEqual({ contractId: contrato, wasmSha256: sha256, firstRoom: PRIMERA_SALA[red], creation });
    delete despues[red].v3;
    expect(despues).toEqual(JSON.parse(r.antes));
    const docs = readFileSync(tabla, "utf8");
    const fila = filaDelRegistro(docs, red, contrato, sha256, { huellaEntera: true });
    expect(fila).toContain(`| ${COMMIT_DEL_RELEASE.slice(0, 7)} |`);
    expect(fila).toContain(creada.hash);
    expect(docs.replace(`${fila}\n`, "")).toBe(leer("docs/deployments.md"));
    // Y en la especificación, de donde lo saca quien comprueba sin Tinkazo.
    const oficial = filaOficial({ red, contrato, sha256, primeraSala: PRIMERA_SALA[red], creada: creation });
    expect(readFileSync(especificacion, "utf8")).toBe(SIN_OFICIALES.replace("\n\nTodavía no hay ninguno.\n", `\n${oficial}\n`));
    // La red, como la escribe un recibo en `net`.
    expect(oficial).toMatch(new RegExp(`^\\| ${red} \\| .${contrato}. \\| .${sha256}. \\| .${creada.hash}., bloque 66\\.000\\.007 \\| [\\d.]+ \\| ninguno \\|$`));
    expect(existsSync(marcaDe(red))).toBe(false);
  });

  describe("sube los mismos bytes que comprobó", () => {
    /** Las rutas del .wasm que recibieron `gh` y la herramienta de Stellar. */
    const rutas = (falsa) => falsa.ordenes.flatMap((o) => /^(?:gh attestation verify|stellar contract upload --wasm) (.+?) --/.exec(o)?.[1] ?? []);

    it("si el archivo que se pasó cambia en el medio, sube igual el comprobado, desde una copia propia que después borra", async () => {
      const bytes = readFileSync(wasm);
      // El cambio llega apenas se empieza a preguntar, antes de comprobar la firma y de subir nada.
      const falsa = redFalsa({ red: "testnet", despliegues: DESPLIEGUES });
      const deVerdad = falsa.correr;
      falsa.correr = (orden, args) => (writeFileSync(wasm, "\0asm\x01\0\0\0 protocol tinkazo-v3 cambiado"), deVerdad(orden, args));
      const r = await correr(losDatos("testnet"), falsa);
      expect(r.quejas).toBe("");
      expect(r.codigo).toBe(0);
      expect(falsa.codigos.get(sha256).bytes).toEqual(bytes);
      expect(falsa.codigos.has(huellaDe(readFileSync(wasm)))).toBe(false);
      const [verificada, subida, ...sobran] = rutas(falsa);
      expect(sobran).toEqual([]);
      expect(subida).toBe(verificada);
      expect(subida).not.toBe(wasm);
      expect(existsSync(dirname(subida))).toBe(false);
      // Un corte (Ctrl+C) borra la copia: mientras se manda, quien atiende el corte sabe cuál es, y al terminar ya no hay nada que borrar.
      expect(new Set(r.temporales)).toEqual(new Set([dirname(subida)]));
      expect(r.entorno.temporal).toBe(null);
      // Lo que se muestra y la orden para copiar nombran el archivo que se pasó, no la copia.
      expect(r.dicho).not.toContain(dirname(subida));
    });

    it("si cambia la copia, no se manda nada", async () => {
      const falsa = redFalsa({ red: "testnet", despliegues: DESPLIEGUES });
      const deVerdad = falsa.correr;
      falsa.correr = async (orden, args) => {
        const contesta = await deVerdad(orden, args);
        if (args[0] === "attestation") writeFileSync(args[2], "\0asm\x01\0\0\0 protocol tinkazo-v3 cambiado");
        return contesta;
      };
      const r = await correr(losDatos("testnet"), falsa);
      expect(r.codigo).toBe(1);
      expect(r.quejas).toMatch(/^No se mandó nada: la copia del \.wasm que se comprobó cambió/);
      nadaSeMando(r, "testnet");
      expect(existsSync(dirname(rutas(falsa)[0]))).toBe(false);
    });
  });

  it("lo que escribe lo entienden la guardia de la lista y la vigilancia de la renta", async () => {
    expect((await correr(losDatos("mainnet"))).codigo).toBe(0);
    const { mainnet } = JSON.parse(readFileSync(lista, "utf8"));
    const guardia = { red: "mainnet", passphrase: passphraseDe("mainnet"), rpcs: RPC_LISTAS.mainnet, docs: readFileSync(tabla, "utf8") };
    expect(problemasDeLaEntrada(mainnet, guardia)).toEqual([]);
    const delV3 = vigiladosDe("mainnet", mainnet).filter((v) => v.de === "sorteo-v3");
    expect(delV3.map((v) => v.contrato ?? v.hash)).toEqual([laDireccion("mainnet"), sha256]);
  });

  it("en la red de prueba ocupa el lugar del contrato de ensayo, y el ensayo no pasa a la especificación", async () => {
    const conEnsayo = structuredClone(DESPLIEGUES);
    conEnsayo.testnet.v3 = { contractId: DE_ENSAYO.testnet, ensayo: true, deployedAt: "2026-12-21", wasmSha256: "86".repeat(32), firstRoom: 1_000_001 };
    writeFileSync(lista, `${JSON.stringify(conEnsayo, null, 2)}\n`);
    const ensayo = await correr([...losDatos("testnet"), "--ensayo"]);
    expect(ensayo.codigo).toBe(0);
    expect(ensayo.dicho).toContain(`ok   el registro se puede escribir: reemplaza al contrato de ensayo (${DE_ENSAYO.testnet})`);
    expect(readFileSync(lista, "utf8")).toBe(ensayo.antes);
    expect((await correr(losDatos("testnet"))).codigo).toBe(0);
    const { testnet } = JSON.parse(readFileSync(lista, "utf8"));
    expect(testnet.v3).toMatchObject({ contractId: laDireccion("testnet"), wasmSha256: sha256, firstRoom: 100_001 });
    for (const campo of ["deployedAt", "ensayo"]) expect(testnet.v3).not.toHaveProperty(campo);
    for (const f of [lista, especificacion]) expect(readFileSync(f, "utf8")).not.toContain(DE_ENSAYO.testnet);
    // La guía lo sigue nombrando, porque es historia, pero nunca en la tabla de los despliegues.
    expect(readFileSync(tabla, "utf8").split("\n").filter((r) => r.startsWith("|") && r.includes(DE_ENSAYO.testnet))).toEqual([]);
    // Ya con el nuevo, no se reemplaza otra vez: eso se decide aparte.
    expect(() => ponerV3(readFileSync(lista, "utf8"), "testnet", { contractId: OTRO_CONTRATO, wasmSha256: sha256, firstRoom: 1 })).toThrow(/ya tiene otro/);
  });

  it("en la principal el de ensayo de la otra red no cuenta como probado", async () => {
    const conEnsayo = structuredClone(DESPLIEGUES);
    conEnsayo.testnet.v3 = { contractId: DE_ENSAYO.testnet, wasmSha256: "86".repeat(32), firstRoom: 1_000_001 };
    writeFileSync(lista, `${JSON.stringify(conEnsayo, null, 2)}\n`);
    const r = await correr(losDatos("mainnet"), {}, { enPrueba: null });
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(/mal +es el mismo \.wasm que corre en la red de prueba: en la red de prueba corre 8686/);
  });

  it("espera a un RPC que va atrás", async () => {
    const r = await correr(losDatos("testnet"), { atraso: 4 });
    expect(r.codigo).toBe(0);
    expect(r.falsa.esperas).toBeGreaterThan(0);
  });
});

describe("una red propia, solo en esta máquina", () => {
  const RAIZ_PROPIA = "http://localhost:8000";
  const propios = () => {
    const d = JSON.parse(JSON.stringify(DESPLIEGUES));
    d.testnet.rpcUrl = `${RAIZ_PROPIA}/rpc`;
    return d;
  };
  const conLaPropia = (...mas) => [...losDatos("testnet"), "--red-propia", RAIZ_PROPIA, ...mas];

  it.each([
    ["con la red principal", () => [...losDatos("mainnet"), "--red-propia", RAIZ_PROPIA], /con la red principal no va/],
    ["el RPC de la red de prueba", () => [...losDatos("testnet"), "--red-propia", new URL(DESPLIEGUES.testnet.rpcUrl).origin], /de esta máquina/],
    ["el RPC de la red de prueba sin cifrar", () => [...losDatos("testnet"), "--red-propia", `http://${new URL(DESPLIEGUES.testnet.rpcUrl).host}`], /de esta máquina/],
    ["el Horizon de la red principal", () => [...losDatos("testnet"), "--red-propia", REDES_DEL_V3.mainnet.horizon], /de esta máquina/],
    ["un nombre que empieza como el de esta máquina", () => [...losDatos("testnet"), "--red-propia", "http://localhost.example.org:8000"], /de esta máquina/],
    ["otra dirección con esta máquina de usuario", () => [...losDatos("testnet"), "--red-propia", "http://localhost@example.org"], /de esta máquina/],
    ["una ruta de más", () => [...losDatos("testnet"), "--red-propia", `${RAIZ_PROPIA}/rpc`], /de esta máquina/],
    ["algo que no es una dirección", () => [...losDatos("testnet"), "--red-propia", "localhost"], /de esta máquina/],
  ])("%s sale con 2 sin llamar a nadie", async (_, argv, motivo) => {
    const r = await correr(argv());
    expect(r.codigo).toBe(2);
    expect(r.quejas).toMatch(motivo);
    expect([...r.falsa.ordenes, ...r.falsa.preguntas]).toEqual([]);
    nadaSeMando(r, argv().includes("mainnet") ? "mainnet" : "testnet");
  });

  it("no toca la lista de verdad: con ella frena y no manda nada", async () => {
    const r = await correr(conLaPropia());
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(/mal +el registro se puede escribir: .*es el de verdad/);
    nadaSeMando(r, "testnet");
  });

  it("y la lista de una red propia no sirve para las de verdad", async () => {
    writeFileSync(lista, `${JSON.stringify(propios(), null, 2)}\n`);
    const r = await correr(losDatos("testnet"), redFalsa({ red: "testnet", despliegues: propios() }));
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(/mal +el registro se puede escribir: .*le falta --red-propia/);
    nadaSeMando(r, "testnet");
  });

  it("con todo preparado despliega, y no le pregunta nada a otra dirección", async () => {
    writeFileSync(lista, `${JSON.stringify(propios(), null, 2)}\n`);
    const direcciones = new Set();
    const r = await correr(conLaPropia(), redFalsa({ red: "testnet", despliegues: propios() }), { alPedir: (url) => direcciones.add(new URL(url).origin) });
    expect(r.quejas).toBe("");
    expect(r.codigo).toBe(0);
    expect([...direcciones]).toEqual([RAIZ_PROPIA]);
    expect(r.dicho).toContain(`una red propia en ${RAIZ_PROPIA}, no la red de prueba`);
    expect(r.falsa.mandadas).toEqual(["upload", "deploy", "invoke"]);
    expect(JSON.parse(readFileSync(lista, "utf8")).testnet.v3.contractId).toBe(laDireccion("testnet"));
  });

  it("la orden para retomar la lleva", () => {
    const datos = { red: "testnet", identidad: "una", ruta: "a.wasm", sha256, primeraSala: 100_001 };
    expect(ordenDelV3({ ...datos, redPropia: RAIZ_PROPIA })).toMatch(/--red-propia http:\/\/localhost:8000$/);
    expect(ordenDelV3(datos)).not.toContain("--red-propia");
  });
});

describe("si algo no da después de empezar", () => {
  it.each([
    ["subir el código falla", { subirFalla: true }, ["upload"], /subir el código falló/],
    ["el código que quedó no es el del archivo", { bytesCambiados: true }, ["upload"], /no se crea el contrato/],
    ["la simulación crea otra dirección", { simulaOtraDireccion: true }, ["upload"], /la simulación crea C.*no se crea el contrato/],
    ["crear falla", { crearFalla: "sin entrar" }, ["upload", "deploy"], /puede haber entrado igual/],
    ["la herramienta devuelve otra cosa", { devuelveOtraCosa: true }, ["upload", "deploy"], /devolvió otra cosa.*listo/],
    ["el contrato usa el código que diga otro", { refExterna: true }, ["upload", "deploy"], /no tiene código propio/],
    ["el contrato corre otro código", { otroCodigoAlCrear: "cd".repeat(32) }, ["upload", "deploy"], /corre otro código \(cdcd/],
    ["la próxima sala es otra", { salaCorrida: 1 }, ["upload", "deploy"], /next_room da 10002/],
    ["extend falla", { extendFalla: true }, ["upload", "deploy", "invoke"], /extend falló/],
    ["extend no alarga la vida", { extendSinEfecto: true }, ["upload", "deploy", "invoke"], /vida corta/],
    ["extend alarga solo la instancia", { extendSolo: "instancia" }, ["upload", "deploy", "invoke"], /vida corta/],
    ["extend alarga solo el código", { extendSolo: "codigo" }, ["upload", "deploy", "invoke"], /vida corta/],
    ["la transacción que lo creó no aparece", { sinHistorial: true }, ["upload", "deploy", "invoke"], /no se encontró la transacción que creó el contrato/],
    ["el constructor recibió otra primera sala", { salaDelConstructor: 77_000n }, ["upload", "deploy", "invoke"], /se creó con otra primera sala/],
  ])("%s: no se registra, queda la marca y dice cómo retomar", async (_, fallas, mandadas, motivo) => {
    const r = await correr(losDatos("mainnet"), fallas);
    expect(r.codigo).toBe(1);
    expect(r.quejas).toMatch(motivo);
    expect(r.quejas).toContain(`--first-room 10001 --id ${laDireccion("mainnet")}`);
    expect(r.falsa.mandadas).toEqual(mandadas);
    expect(JSON.parse(readFileSync(marcaDe("mainnet"), "utf8"))).toMatchObject({ contrato: laDireccion("mainnet"), primeraSala: 10_001, sha256 });
    sinRegistrar(r);
  });

  it("si la creación entró aunque la herramienta falló, no se crea otro: se retoma con --id y se registra", async () => {
    const { falsa, codigo } = await correr(losDatos("mainnet"), { crearFalla: "ya entró" });
    expect(codigo).toBe(1);
    const deNuevo = await correr(losDatos("mainnet"), falsa);
    expect(deNuevo.codigo).toBe(1);
    expect(deNuevo.dicho).toContain("ya existe");
    expect(falsa.mandadas).toEqual([]);
    const retomado = await correr([...losDatos("mainnet"), "--id", laDireccion("mainnet")], falsa);
    expect(retomado.quejas).toBe("");
    expect(retomado.codigo).toBe(0);
    expect(falsa.mandadas).toEqual(["invoke"]);
    expect(JSON.parse(readFileSync(lista, "utf8")).mainnet.v3.contractId).toBe(laDireccion("mainnet"));
    expect(existsSync(marcaDe("mainnet"))).toBe(false);
  });
});

describe("retomar con --id", () => {
  /** Una red donde el contrato ya se creó y no se llegó a registrar. */
  async function aMedias(fallas = {}) {
    const { falsa } = await correr(losDatos("mainnet"), { ...fallas, extendFalla: true });
    falsa.fallas.extendFalla = false;
    return falsa;
  }
  const conId = (id = laDireccion("mainnet"), sala = 10_001) => [...losDatos("mainnet", sala), "--id", id];

  it("el ensayo dice que no se sube nada y no manda nada", async () => {
    const r = await correr([...conId(), "--ensayo"], await aMedias());
    expect(r.codigo).toBe(0);
    expect(r.dicho).toContain("nada: el contrato ya existe y se retoma");
    expect(r.falsa.mandadas).toEqual([]);
  });

  it("si la lista de la red de prueba cambió en el medio, se registra igual: el contrato ya existe", async () => {
    const falsa = await aMedias();
    writeFileSync(lista, `${JSON.stringify(DESPLIEGUES, null, 2)}\n`);
    const r = await correr(conId(), falsa, { enPrueba: null });
    expect(r.codigo).toBe(0);
    expect(r.dicho).toMatch(/ojo +es el mismo \.wasm que corre en la red de prueba/);
  });

  it("si la red de prueba no contesta, se registra igual y lo dice", async () => {
    const r = await correr(conId(), await aMedias(), { alla: (red) => (red.fallas.rpcCaido = "getLedgerEntries") });
    expect(r.codigo).toBe(0);
    expect(r.dicho).toMatch(/ojo +es el mismo \.wasm que corre en la red de prueba: no se pudo comprobar.*503/);
  });

  it.each([
    ["la de otro contrato", JSON.stringify({ desde: "2026-12-23T10:00:00Z", contrato: OTRO_CONTRATO, primeraSala: 10_001 }), OTRO_CONTRATO],
    ["una que no se entiende", "", "borrá ese archivo"],
  ])("la marca de otro despliegue no se borra, y se avisa: %s", async (_, otra, dice) => {
    const falsa = await aMedias();
    writeFileSync(marcaDe("mainnet"), otra);
    const r = await correr(conId(), falsa);
    expect(r.codigo).toBe(0);
    expect(readFileSync(marcaDe("mainnet"), "utf8")).toBe(otra);
    expect(r.dicho).toContain("hay otro despliegue a medias y no se tocó");
    expect(r.dicho).toContain(dice);
  });

  it("si falla con la marca de otro puesta, no la nombra como suya", async () => {
    const falsa = await aMedias();
    writeFileSync(marcaDe("mainnet"), JSON.stringify({ contrato: OTRO_CONTRATO, primeraSala: 10_001 }));
    falsa.fallas.extendFalla = true;
    const r = await correr(conId(), falsa);
    expect(r.codigo).toBe(1);
    expect(r.quejas).not.toContain("La marca de este despliegue");
    expect(existsSync(marcaDe("mainnet"))).toBe(true);
  });

  it("con otra primera sala o con otro contrato frena: no es el mismo despliegue", async () => {
    const falsa = await aMedias();
    for (const argv of [conId(laDireccion("mainnet"), 10_002), conId(OTRO_CONTRATO)]) {
      const r = await correr(argv, falsa);
      expect(r.codigo).toBe(1);
      expect(r.dicho).toMatch(/no sale de esta cuenta, este \.wasm y esta primera sala/);
      expect(falsa.mandadas).toEqual([]);
    }
  });

  it("si el contrato no está en la red, frena", async () => {
    const r = await correr(conId());
    expect(r.codigo).toBe(1);
    expect(r.dicho).toContain("todavía no está en la red");
    expect(r.falsa.mandadas).toEqual([]);
  });

  it("si en el medio alguien abrió eventos, se registra igual y lo dice", async () => {
    const falsa = await aMedias();
    falsa.instancias.get(laDireccion("mainnet")).valor = 10_004n;
    const r = await correr(conId(), falsa);
    expect(r.codigo).toBe(0);
    expect(r.dicho).toContain(`ok   se retoma el mismo despliegue: ${laDireccion("mainnet")}`);
    expect(r.dicho).toContain("próxima sala: 10.004. Empezó en la 10.001, así que ya se abrieron 3");
  });

  it("con salas abiertas y sin su marca, la primera sala sale de la transacción que lo creó", async () => {
    const falsa = await aMedias();
    rmSync(marcaDe("mainnet"));
    falsa.instancias.get(laDireccion("mainnet")).valor = 10_004n;
    const r = await correr([...conId(), "--ensayo"], falsa);
    expect(r.codigo).toBe(0);
    expect(r.dicho).toMatch(/ok +se retoma el mismo despliegue/);
  });

  it.each([
    ["se creó con otra primera sala", { salaDelConstructor: 77_000n }, {}, /se creó con la primera sala 77\.000, no con la 10\.001 \(transacción [0-9a-f]{64}\)/],
    ["no aparece la transacción que lo creó", {}, { sinHistorial: true }, /no se encontró la transacción que creó C\w+ entre las de esta cuenta/],
  ])("si %s, frena: no se registra una sala sin comprobar", async (_, alCrear, despues, motivo) => {
    const falsa = await aMedias(alCrear);
    Object.assign(falsa.fallas, despues);
    // Aunque la próxima sala parezca buena.
    falsa.instancias.get(laDireccion("mainnet")).valor = 77_003n;
    const r = await correr(conId(), falsa);
    expect(r.codigo).toBe(1);
    expect(r.dicho).toMatch(motivo);
    expect(falsa.mandadas).toEqual([]);
    sinRegistrar(r);
  });

  it("si los bytes del código en la red no dan su huella, no se registra", async () => {
    const falsa = await aMedias();
    falsa.codigos.get(sha256).bytes = Buffer.from("otra cosa");
    const r = await correr(conId(), falsa);
    expect(r.codigo).toBe(1);
    expect(r.quejas).toContain("los bytes del código en la red no dan la huella");
    expect(falsa.mandadas).toEqual([]);
  });

  it("si la próxima sala quedó por debajo, no se registra", async () => {
    const falsa = await aMedias();
    falsa.instancias.get(laDireccion("mainnet")).valor = 10_000n;
    const r = await correr(conId(), falsa);
    expect(r.codigo).toBe(1);
    expect(r.quejas).toContain("next_room da 10000");
    expect(readFileSync(lista, "utf8")).toBe(r.antes);
  });

  it("un registro que quedó por la mitad se completa sin repetir la fila", async () => {
    expect((await correr(losDatos("mainnet"))).codigo).toBe(0);
    const [docs, norma, json] = [readFileSync(tabla, "utf8"), readFileSync(especificacion, "utf8"), readFileSync(lista, "utf8")];
    writeFileSync(lista, `${JSON.stringify(DESPLIEGUES, null, 2)}\n`);
    const falsa = await aMedias();
    expect((await correr(conId(), falsa)).codigo).toBe(0);
    expect(readFileSync(tabla, "utf8")).toBe(docs);
    expect(readFileSync(especificacion, "utf8")).toBe(norma);
    expect(readFileSync(lista, "utf8")).toBe(json);
  });
});

describe("las piezas", () => {
  it.each([
    ["un nombre simple va tal cual", "tinkazo-raffle-v3.wasm", "tinkazo-raffle-v3.wasm"],
    ["con espacios o barras de Windows, comillas dobles", "C:\\Mis cosas\\v3.wasm", '"C:\\Mis cosas\\v3.wasm"'],
    ["con algo que la consola cambiaría, comillas simples", "a$b's.wasm", "'a$b'\\''s.wasm'"],
  ])("la orden para copiar: %s", (_, ruta, escrita) => {
    expect(ordenDelV3({ red: "testnet", identidad: "x", ruta, sha256, primeraSala: 100_001 })).toContain(` --wasm ${escrita} --sha256 `);
  });

  /**
   * Lo que le falta al registro de verdad de una red: la lista, la tabla y §13.1 de la especificación dicen lo mismo, o ninguna dice
   * nada. Un v3 en la lista con §13.1 vacía deja a quien comprueba sin Tinkazo sin saber cuál es el oficial. El de ensayo no lo es.
   */
  const faltaEnElRegistro = (red, v3, docs, norma) => {
    const oficiales = norma.split("### 13.2")[0].split("\n").filter((r) => r.startsWith(`| ${red} | \`C`));
    if (!v3 || v3.contractId === DE_ENSAYO[red]) return oficiales.length ? ["§13.1 nombra un contrato que la lista no tiene"] : [];
    const falta = [];
    if (!StrKey.isValidContract(v3.contractId) || v3.wasmSha256 !== HUELLA_DEL_V3 || v3.firstRoom !== PRIMERA_SALA[red]) falta.push("la lista no tiene el contrato que se despliega");
    if (!/^[0-9a-f]{64}$/.test(v3.creation?.tx ?? "") || !v3.creation?.envelope || !(v3.creation?.ledger > 0)) falta.push("la lista no tiene la transacción que lo creó");
    const fila = filaDelRegistro(docs, red, v3.contractId, v3.wasmSha256, { huellaEntera: true });
    if (!fila?.includes(String(v3.creation?.tx))) falta.push("la tabla de docs/deployments.md no lo tiene entero");
    const suya = oficiales.find((r) => r.includes(v3.contractId)) ?? "";
    if (!suya.includes(v3.wasmSha256) || !suya.includes(String(v3.creation?.tx))) falta.push("§13.1 de docs/protocolo-v3.md no lo tiene entero");
    return falta;
  };
  it.each(["testnet", "mainnet"])("el registro de verdad de %s dice lo mismo en la lista, en la tabla y en la especificación", (red) => {
    const v3 = JSON.parse(leer("src/stellar/deployments.json"))[red].v3;
    expect(faltaEnElRegistro(red, v3, leer("docs/deployments.md"), leer("docs/protocolo-v3.md"))).toEqual([]);
  });

  it("el de ensayo dice que es de ensayo, él y ningún otro, y la guía da su dirección y su huella", () => {
    const registro = JSON.parse(leer("src/stellar/deployments.json"));
    for (const red of ["testnet", "mainnet"]) {
      const v3 = registro[red].v3;
      expect(v3?.ensayo === true, red).toBe(v3 !== undefined && v3.contractId === DE_ENSAYO[red]);
      if (v3?.ensayo) for (const dato of [v3.contractId, v3.wasmSha256]) expect(leer("docs/deployments.md")).toContain(`\`${dato}\``);
    }
  });

  it("y se nota si a uno de los tres le falta", () => {
    const creation = { tx: "cd".repeat(32), ledger: 7, envelope: "AAAA" };
    const v3 = { contractId: OTRO_CONTRATO, wasmSha256: HUELLA_DEL_V3, firstRoom: 10_001, creation };
    const datos = { red: "mainnet", contrato: OTRO_CONTRATO, sha256: HUELLA_DEL_V3, primeraSala: 10_001, creada: creation };
    const norma = ponerOficial(SIN_OFICIALES, filaOficial(datos), OTRO_CONTRATO);
    const docs = ponerFila(leer("docs/deployments.md"), `| 2026-12-24 | mainnet | \`${OTRO_CONTRATO}\` | \`${HUELLA_DEL_V3}\` | a | b | ${creation.tx} |`, "mainnet", OTRO_CONTRATO);
    expect(faltaEnElRegistro("mainnet", v3, docs, norma)).toEqual([]);
    expect(faltaEnElRegistro("mainnet", v3, docs, SIN_OFICIALES)).toEqual(["§13.1 de docs/protocolo-v3.md no lo tiene entero"]);
    expect(faltaEnElRegistro("mainnet", v3, leer("docs/deployments.md"), norma)).toEqual(["la tabla de docs/deployments.md no lo tiene entero"]);
    expect(faltaEnElRegistro("mainnet", { ...v3, creation: undefined }, docs, norma)).toHaveLength(3);
    expect(faltaEnElRegistro("mainnet", { ...v3, wasmSha256: "ab".repeat(32) }, docs, norma)).toContain("la lista no tiene el contrato que se despliega");
    expect(faltaEnElRegistro("mainnet", undefined, docs, norma)).toEqual(["§13.1 nombra un contrato que la lista no tiene"]);
    expect(faltaEnElRegistro("testnet", { contractId: DE_ENSAYO.testnet }, "", SIN_OFICIALES)).toEqual([]);
  });

  it("la tabla de §13.1 conserva el salto de línea, no repite un contrato y suma el segundo debajo", () => {
    const datos = { red: "testnet", contrato: OTRO_CONTRATO, sha256: "ab".repeat(32), primeraSala: 100_001, creada: { tx: "cd".repeat(32), ledger: 7 } };
    const uno = ponerOficial(SIN_OFICIALES, filaOficial(datos), OTRO_CONTRATO);
    expect(uno).not.toContain("Todavía no hay ninguno.");
    expect(uno).toContain("|\n\nLo que sigue.");
    expect(ponerOficial(uno, filaOficial(datos), OTRO_CONTRATO)).toBe(uno);
    const otra = DESPLIEGUES.mainnet.contractId;
    const dos = ponerOficial(uno, filaOficial({ ...datos, red: "mainnet", contrato: otra }), otra);
    expect(dos.split("\n").filter((r) => /^\| (testnet|mainnet) /.test(r))).toEqual([expect.stringContaining(OTRO_CONTRATO), expect.stringContaining(otra)]);
    expect(dos).toContain("|\n\nLo que sigue.");
    expect(ponerOficial(SIN_OFICIALES.replace(/\n/g, "\r\n"), filaOficial(datos), OTRO_CONTRATO)).toBe(uno.replace(/\n/g, "\r\n"));
  });

  it("de varias firmas alcanza con una buena, y si ninguna sirve dice por qué", () => {
    const [buena, rama] = [atestacionFalsa({ sha256 }), atestacionFalsa({ sha256, ref: "refs/heads/main" })];
    expect(origenDelWasm(JSON.stringify([rama, buena]), sha256)).toEqual({ commit: COMMIT_DEL_RELEASE, tag: "v0.3.0" });
    expect(origenDelWasm(JSON.stringify([rama]), sha256).motivo).toMatch(/no es del tag de una versión/);
    for (const raro of ["", "{}", "[]", "[null]", '[{"verificationResult":{}}]']) expect(origenDelWasm(raro, sha256).motivo, raro).toBeTruthy();
  });

  it("un commit está en main si es el último o quedó atrás, y nada más", () => {
    const dice = (salida, codigo = 0) => fueraDeMain(COMMIT_DEL_RELEASE, { codigo, salida });
    expect([dice("identical\n"), dice("behind\n")]).toEqual([null, null]);
    for (const mal of [dice("ahead"), dice("diverged"), dice(""), dice("behind", 1), dice("", null), dice("null")]) expect(mal).toContain("a1b2c3d");
  });

  it("la dirección prevista es la que da la red, y cambia con el .wasm y con la primera sala", () => {
    const datos = { cuenta: CUENTA_FALSA, sha256, primeraSala: 10_001, passphrase: REDES_DEL_V3.mainnet.passphrase };
    expect(direccionPrevista(datos)).toBe(direccionDeContrato(CUENTA_FALSA, salDelDespliegue(datos), datos.passphrase));
    expect(new Set([datos, { ...datos, primeraSala: 10_002 }, { ...datos, sha256: "ab".repeat(32) }].map(direccionPrevista)).size).toBe(3);
  });

  it("la lista y la tabla conservan el salto de línea del archivo, y lo demás queda byte por byte", () => {
    const v3 = { contractId: OTRO_CONTRATO, wasmSha256: "ab".repeat(32), firstRoom: 10_001 };
    const json = leer("src/stellar/deployments.json").replace(/\r\n/g, "\n");
    expect(`${JSON.stringify(JSON.parse(json), null, 2)}\n`).toBe(json);
    const conCrlf = ponerV3(`${JSON.stringify(DESPLIEGUES, null, 2)}\n`.replace(/\n/g, "\r\n"), "testnet", v3);
    expect(conCrlf.replace(/\r\n/g, "")).not.toContain("\n");
    expect(JSON.parse(conCrlf).testnet.v3).toEqual(v3);
    const docs = "a\r\n| Fecha | Red | Dirección del contrato |\r\n|---|\r\n\r\nz";
    expect(ponerFila(docs, "| x |", "testnet", OTRO_CONTRATO)).toBe("a\r\n| Fecha | Red | Dirección del contrato |\r\n|---|\r\n| x |\r\n\r\nz");
  });

  it("no pisa otro v3 ni escribe en una red sin contrato", () => {
    const v3 = { contractId: OTRO_CONTRATO, wasmSha256: sha256, firstRoom: 1 };
    const texto = ponerV3(JSON.stringify(DESPLIEGUES), "mainnet", v3);
    expect(() => ponerV3(texto, "mainnet", { ...v3, contractId: DESPLIEGUES.mainnet.contractId })).toThrow(/ya tiene otro/);
    expect(() => ponerV3("{}", "mainnet", v3)).toThrow(/no tiene el contrato/);
  });

  it("la versión de la herramienta y el umbral de extend son los del flujo y los del contrato", () => {
    const release = leer(".github/workflows/release.yml");
    expect(release).toContain(`version: v${CLI_DEL_V3}\n`);
    expect(existsSync(join(RAIZ, FLUJO_DEL_RELEASE.split("/").slice(2).join("/")))).toBe(true);
    const diasDelContrato = Number(/const INSTANCE_THRESHOLD_SECS: u64 = (\d+) \* DAY_SECS;/.exec(leer("contracts/raffle-v3/src/lib.rs"))?.[1]);
    expect((diasDelContrato * 86_400 * 2) / 5).toBe(UMBRAL_DE_EXTEND);
  });
});

describe("el guion", () => {
  it("a la herramienta de Stellar no le llega ninguna variable suya que cambie lo que se manda", () => {
    const env = { PATH: "x", STELLAR_SEND: "no", STELLAR_RPC_URL: "x", SOROBAN_FEE: "1", stellar_network: "x", STELLAR_CONFIG_HOME: "y" };
    expect(entornoLimpio(env)).toEqual({ PATH: "x", STELLAR_CONFIG_HOME: "y" });
  });

  it("corre una orden con sus argumentos tal cual, y un programa que no está da null", async () => {
    const orden = hacerCorrer({ ...process.env, STELLAR_SEND: "no" });
    const r = await orden(process.execPath, ["-e", "console.log(JSON.stringify([process.argv.slice(1), process.env.STELLAR_SEND ?? null])); process.exitCode = 3", "a b", "; ' ;"]);
    expect(r.codigo).toBe(3);
    expect(JSON.parse(r.salida)).toEqual([["a b", "; ' ;"], null]);
    expect((await orden("un-programa-que-no-esta", [])).codigo).toBe(null);
  });

  it("sin datos explica cómo se usa y sale con 2", () => {
    const r = spawnSync(process.execPath, [join(RAIZ, "scripts", "deploy-v3.mjs")], { encoding: "utf8", timeout: 50_000 });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("--first-room N");
  });
});
