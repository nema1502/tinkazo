/**
 * El mundo de mentira de una empresa que organiza con su cuenta de Tinkazo (#557), para mirarlo en un navegador: la sala es la de verdad,
 * entera y en este mismo proceso (`src/sala/activar-mundo.ts`, con su SQLite en memoria), y el portero, Horizon y la red son de mentira.
 * Nada sale a un servicio. Lo usa `scripts/recorrido-empresa.mjs`.
 *
 * La red de mentira guarda el sello que firmó la página tal como lo firmó (`seal` con sus datos), así lo que la sala y el sitio comprueban
 * contra la red se comprueba de verdad.
 */
import "./importar-ts.mjs";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const raiz = new URL("../../", import.meta.url);
const deAca = (ruta) => import(new URL(ruta, raiz).href);
const ayuda = await deAca("src/llave/ayuda-de-pruebas.ts");
const { FILA_PRINCIPAL } = await deAca("src/llave/fila-principal.ts");
const { aBase64url } = await deAca("src/llave/contrato-portero.ts");
const { marcaPara } = await deAca("src/llave/dueno.ts");
const { Address, scValToNative, xdr } = await import("@stellar/stellar-sdk/base");

const SITIO = "https://tinkazo.app";
const PORTERO = "https://pm.tinkazo.app";
const SALA = "https://s.tinkazo.app";
const DIA = 86_400_000;
export const PERSONA = `v1:${"a".repeat(64)}`;
export const CORREO = "ana@example.org";
const HASH = "ab".repeat(32);
const SORTEO = "42";

const simbolo = (s) => xdr.ScVal.scvSymbol(s);
/** Un `struct` del contrato: un mapa con sus claves en orden. */
const estructura = (campos) => xdr.ScVal.scvMap(Object.keys(campos).sort().map((k) => new xdr.ScMapEntry({ key: simbolo(k), val: campos[k] })));
const u32 = (n) => xdr.ScVal.scvU32(Number(n));
const u64 = (n) => xdr.ScVal.scvU64(BigInt(n));
const bytes = (b) => xdr.ScVal.scvBytes(b);

/** La sala entera en Node. Lo que ella pide afuera (el portero, Horizon, la red) lo contesta este archivo o su propio mundo. */
async function levantarLaSala(rpc) {
  const { createServer } = await import("vite");
  const deVerdad = globalThis.fetch;
  let suyo = deVerdad;
  // El mundo de la sala se escribió para las pruebas: de su herramienta usa solo estas dos cosas.
  globalThis.__mundoDeEmpresa = {
    vi: {
      resetModules: () => undefined,
      stubGlobal: (nombre, valor) => {
        if (nombre === "fetch") suyo = valor;
        else globalThis[nombre] = valor;
      },
    },
  };
  const vite = await createServer({
    root: fileURLToPath(raiz),
    configFile: false,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { "cloudflare:workers": fileURLToPath(new URL("src/sala/cloudflare-falso.ts", raiz)), vitest: fileURLToPath(new URL("scripts/lib/vi-del-recorrido.mjs", raiz)) } },
    // El mundo pide el Worker por una ruta que se sabe recién al correr, y en Windows esa no se encuentra fuera de las pruebas: va desde la raíz.
    plugins: [{ name: "el-worker-de-la-sala", enforce: "pre", transform: (codigo, id) => (id.endsWith("/src/sala/mundo-sala.ts") ? codigo.replace('"../../workers/sala/src/index"', '"/workers/sala/src/index.ts"') : null) }],
  });
  globalThis.fetch = async (entrada, init) => {
    const u = new URL(String(entrada instanceof Request ? entrada.url : entrada));
    if (u.hostname === "127.0.0.1" || u.hostname === "localhost") return deVerdad(entrada, init);
    if (rpc.es(u)) {
      const r = await rpc.contestar(String(init?.body ?? "{}"));
      return new Response(r.cuerpo, { status: r.estado });
    }
    return suyo(String(u), init);
  };
  const { montarMundoDeActivar, PERSONAS_PRENDIDAS } = await vite.ssrLoadModule("/src/sala/activar-mundo.ts");
  const { cifrarEquipo } = await vite.ssrLoadModule("/src/equipos/datos.ts");
  const m = await montarMundoDeActivar({ ...PERSONAS_PRENDIDAS, EMPRESA_PROPIA: "1", TUS_CAMPANAS: "1", EVENTO_EMPRESA_PERSONAS: "250", RPC_MAINNET: rpc.direccion, CORREO_GANADORAS: "1", CORREO_DE: "hola@tinkazo.app", CORREO_TOMA: "1" }, { campana: "personas" });
  const correos = [];
  m.mundo.env.CORREO = { send: async (c) => (correos.push(c), { messageId: "m0" }) };
  return { m, correos, cifrarEquipo, cerrar: () => vite.close().then(() => void (globalThis.fetch = deVerdad)) };
}

/** Las entradas del contrato de sorteos en la red de mentira. */
function contratoDeSorteos(red) {
  const contrato = Address.fromString(FILA_PRINCIPAL.contrato).toScAddress();
  const entradas = new Map();
  const clave = (k) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: contrato, key: k, durability: xdr.ContractDataDurability.persistent })).toXdr("base64");
  const poner = (k, val) =>
    entradas.set(clave(k), xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: contrato, key: k, durability: xdr.ContractDataDurability.persistent, val })).toXdr("base64"));
  const instancia = (siguiente, wasm) =>
    poner(
      xdr.ScVal.scvLedgerKeyContractInstance(),
      xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(wasm, "hex")), storage: [new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([simbolo("NextId")]), val: u64(siguiente) })] })),
    );
  let sello = null;
  const ponerSello = (estado) =>
    poner(
      xdr.ScVal.scvVec([simbolo("Raffle"), u64(SORTEO)]),
      estructura({ id: u64(SORTEO), organizer: sello.organizer, list_hash: sello.list_hash, count: sello.count, num_winners: sello.num_winners, round: sello.round, sealed_at: sello.sealed_at, sealed_ledger: u32(red.ultimoLedger), meta: sello.meta, status: xdr.ScVal.scvVec([simbolo(estado)]) }),
    );
  return {
    instancia,
    leer: (k) => entradas.get(k) ?? null,
    /** El `seal` que firmó la página, entrado: `seal(organizer, list_hash, count, num_winners, round, meta)`. */
    sellar(func) {
      const args = xdr.HostFunction.fromXdr(func, "base64").invokeContract.args;
      const [organizer, list_hash, count, num_winners, round, meta] = args;
      sello = { organizer, list_hash, count, num_winners, round, meta, sealed_at: u64(Math.floor(Date.now() / 1000)) };
      ponerSello("Sealed");
      return { organizer: scValToNative(organizer), count: scValToNative(count), ganadores: scValToNative(num_winners), round: Number(scValToNative(round)) };
    },
    /** Lo que hace el servicio del sorteo: la ronda que ya salió, y los puestos que da el protocolo. */
    async sortear(faro) {
      const { select } = await deAca("src/protocol/select.ts");
      const { signature } = await faro(Number(scValToNative(sello.round)));
      const firma = Buffer.from(signature, "hex");
      const azar = createHash("sha256").update(firma).digest();
      const ganan = select(new Uint8Array(azar), new Uint8Array(scValToNative(sello.list_hash)), scValToNative(sello.count), scValToNative(sello.num_winners));
      ponerSello("Drawn");
      poner(
        xdr.ScVal.scvVec([simbolo("Draw"), u64(SORTEO)]),
        estructura({ raffle_id: u64(SORTEO), round: sello.round, signature: bytes(firma), randomness: bytes(azar), winners: xdr.ScVal.scvVec(ganan.map(u32)), drawn_at: u64(Math.floor(Date.now() / 1000)), drawn_ledger: u32(red.ultimoLedger) }),
      );
    },
  };
}

/** Una llave de este aparato ya preparada: la credencial para el autenticador del navegador y la cuenta en la red de mentira. */
function prepararUnaLlave(red) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spki = publicKey.export({ format: "der", type: "spki" });
  const llave = new Uint8Array(spki.subarray(spki.length - 65));
  const credencial = new Uint8Array(randomBytes(16));
  const n = ayuda.cuentaNacida(FILA_PRINCIPAL, llave, credencial);
  red.cuentas.set(n.cuenta, n);
  const credentialId = aBase64url(credencial), pub = aBase64url(llave);
  return {
    cuenta: n.cuenta,
    virtual: { credentialId: Buffer.from(credencial).toString("base64"), isResidentCredential: true, rpId: "tinkazo.app", privateKey: privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"), signCount: 0, userHandle: randomBytes(16).toString("base64") },
    guardada: { credentialId, publicKey: pub, cuenta: n.cuenta, rpId: "tinkazo.app", etiqueta: "celular", nacimiento: { hash: n.hash, ledger: n.ledger, confianza: "plena" }, sembrada: Date.now(), dueno: marcaPara(`tk:${"a".repeat(64)}`) },
    delEstado: { credentialId, cuenta: n.cuenta, publicKey: pub, rpId: "tinkazo.app", estado: "activa", etiqueta: "celular", creada: Date.now() - DIA, nacimiento: { hash: n.hash, hashInterno: n.hashInterno, ledger: n.ledger, sobre: n.sobre } },
  };
}

/**
 * Arma el mundo. `atraso`: cuánto va atrasado el reloj de todos (ms, de 0 a 5 minutos), para no esperar a la hora de anotarse: con él, la
 * ronda del sorteo ya salió y el faro la da enseguida.
 */
export async function crearMundoDeEmpresa({ atraso = 0 } = {}) {
  const deVerdad = globalThis.fetch;
  const ahoraDeVerdad = Date.now.bind(Date);
  Date.now = () => ahoraDeVerdad() - atraso;
  const red = ayuda.redDeMentira([], { ultimoLedger: 60_000_000 });
  const contrato = contratoDeSorteos(red);
  const oficial = (await deAca("src/stellar/deployments.json")).default.mainnet;
  contrato.instancia(Number(SORTEO), oficial.wasmSha256);
  const json = (c, estado = 200) => ({ estado, cuerpo: typeof c === "string" ? c : JSON.stringify(c), tipo: "application/json" });
  const faro = async (ronda) => (await deVerdad(`https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/${ronda}`, { signal: AbortSignal.timeout(20_000) })).json();

  async function contestar(cuerpo) {
    const pedido = JSON.parse(cuerpo);
    const resultado = (r) => json({ jsonrpc: "2.0", id: pedido.id ?? 1, result: r });
    if (pedido.method === "getNetwork") return resultado({ passphrase: oficial.networkPassphrase, protocolVersion: 30 });
    if (pedido.method === "getFeeStats") return resultado({ sorobanInclusionFee: { p90: "100" } });
    if (pedido.method === "getLatestLedger") return resultado({ id: HASH, sequence: red.ultimoLedger, protocolVersion: 30, closeTime: String(Math.floor(Date.now() / 1000)) });
    if (pedido.method === "getLedgerEntries") {
      const suyas = pedido.params.keys.map((k) => [k, contrato.leer(k)]).filter(([, v]) => v !== null);
      const otras = await (await red.fetch(ayuda.RPC_DE_MENTIRA, { method: "POST", body: cuerpo })).json();
      return resultado({ entries: [...suyas.map(([key, x]) => ({ key, xdr: x, lastModifiedLedgerSeq: red.ultimoLedger - 10, liveUntilLedgerSeq: red.ultimoLedger + 1_000_000 })), ...(otras.result?.entries ?? [])], latestLedger: red.ultimoLedger });
    }
    const r = await red.fetch(ayuda.RPC_DE_MENTIRA, { method: "POST", body: cuerpo });
    return { estado: r.status, cuerpo: await r.text(), tipo: "application/json" };
  }
  const rpc = { direccion: oficial.rpcUrl, es: (u) => u.host === new URL(oficial.rpcUrl).host || u.host === "rpc.lightsail.network", contestar };
  const { m, correos, cifrarEquipo, cerrar } = await levantarLaSala(rpc);

  const sesion = { sesion: `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`, vence: Date.now() + 25 * DIA, sujeto: "a".repeat(64), google: Date.now() - 3_600_000, acepto: Date.now() - 3_600_000, nombre: "Ana Flores", foto: "", correo: CORREO };
  const llave = prepararUnaLlave(red);
  const e = m.portero.empresa;
  e.sesiones.set(sesion.sesion, PERSONA);
  e.personas.set(PERSONA, { cuentas: [llave.cuenta], antes: [], correo: CORREO });
  e.piloto.add(PERSONA);
  // `seCortaAlSellar`: el sello entra y el portero se lo lleva a la sala, y la respuesta a la página se pierde.
  // `noVaLaFirma`: el servicio no acepta la firma de este aparato, y no paga nada.
  const opciones = { preparada: true, avisaElPortero: true, seCortaAlSellar: false, noVaLaFirma: false };
  const visto = { aLaSala: [], sellos: [], portero: [], sala: [], afuera: [] };
  const aLaSala = (ruta, cuerpo) => m.mundo.pedir(ruta, { cuerpo, cabeceras: { "x-sala-secreto": "secreto-de-sala-de-prueba-0123456789" } }).then((r) => r.json());

  /** El sello con el permiso de un evento, como el portero: le pregunta antes a la sala, lo manda y se lo lleva. */
  async function sellar(cuerpo) {
    if (opciones.noVaLaFirma) return json({ motivo: "firma", razon: "curva" }, 400);
    const p = JSON.parse(cuerpo);
    const entrada = xdr.SorobanAuthorizationEntry.fromXdr(p.auth, "base64");
    const c = entrada.credentials.type === "sorobanCredentialsAddress" ? entrada.credentials.address : entrada.credentials.addressV2;
    const nonce = String(c.nonce);
    const quedo = p.evento === undefined ? null : await aLaSala("/v1/campana/como-quedo", { evento: p.evento });
    const s = contrato.sellar(p.func);
    visto.sellos.push({ evento: p.evento ?? null, ...s, quedo });
    if (p.evento === undefined) return json({ motivo: "sin-sorteos", vencieron: 0 }, 402);
    if (opciones.avisaElPortero) setTimeout(() => void aLaSala("/v1/campana/sello", { evento: p.evento, sorteo: SORTEO }).then((r) => visto.sala.push(r)), 800);
    return opciones.seCortaAlSellar ? null : json({ estado: "ok", hash: HASH, nonce, sorteo: SORTEO });
  }

  async function portero(u, cuerpo) {
    visto.portero.push(u.pathname);
    switch (u.pathname) {
      case "/v1/llave/desafio":
        return json({ desafio: aBase64url(randomBytes(32)), vence: Date.now() + 300_000 });
      case "/v1/llave/estado":
        return json({ llaves: opciones.preparada ? [llave.delEstado] : [], sorteos: { quedan: 0, venceProximo: null }, cupoMes: { sellos: 0, max: 60, liberaEn: Date.now() + 9 * DIA }, regalo: { estado: "dado" }, topes: { activas: opciones.preparada ? 1 : 0, maxActivas: 4, puedeCrear: true, proximaEn: null } });
      case "/v1/llave/comprado":
        return json({ cupon: true, venta: false });
      case "/v1/llave/sellar":
        return sellar(cuerpo);
      case "/v1/llave/sello":
        if (opciones.seCortaAlSellar) return null;
        return json({ estado: "ok", hash: HASH, sorteo: SORTEO, venceLedger: red.ultimoLedger + 100 });
      case "/v1/sorteo":
        await contrato.sortear(faro);
        return json({ ya: true });
      case "/v1/patrocinio/cupo":
        return json({ red: "mainnet", prendido: true });
      default:
        return json({ motivo: "no-existe" }, 404);
    }
  }

  return {
    sesion,
    llave,
    opciones,
    visto,
    empresa: e,
    /** Los correos que mandó la sala. */
    correos,
    /** Lo que contesta el mundo a un pedido de la página, o null si eso no existe acá. El sitio lo sirve quien llama. */
    async pedido({ url, method, headers, postData }) {
      const u = new URL(url);
      if (u.origin === SALA) {
        const cabeceras = { "CF-Connecting-IP": "190.129.10.20" };
        for (const k of ["Authorization", "authorization", "Origin", "origin", "Access-Control-Request-Method", "Access-Control-Request-Headers"]) if (headers[k]) cabeceras[k] = headers[k];
        const r = await m.mundo.pedir(u.pathname + u.search, { metodo: method, cabeceras, ...(postData ? { cuerpo: JSON.parse(postData) } : {}) });
        const dijo = await r.text();
        if (method !== "OPTIONS" && u.pathname !== "/v1/campana" && !/\/nombres$|\/campana\/estado|\/equipos$/.test(u.pathname)) visto.aLaSala.push(`${method} ${u.pathname} ${r.status}${r.status >= 400 ? ` ${dijo.slice(0, 80)}` : ""}`);
        return { estado: r.status, cuerpo: dijo, cabeceras: [...r.headers] };
      }
      if (u.origin === PORTERO) return method === "OPTIONS" ? { estado: 204, cuerpo: "", tipo: "text/plain" } : portero(u, postData ?? "");
      if (rpc.es(u)) return method === "OPTIONS" ? { estado: 204, cuerpo: "", tipo: "text/plain" } : contestar(postData ?? "{}");
      if (u.hostname.includes("drand")) {
        const r = await deVerdad(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
        return r ? { estado: r.status, cuerpo: await r.text(), tipo: "application/json" } : null;
      }
      visto.afuera.push(`${u.origin}${u.pathname}`);
      return null;
    },
    /** Se anota alguien: la fila que deja su celular en la sala, con su nombre tapado con la clave del código. */
    async anotar(sala, clave, n, nombre) {
      const d = await cifrarEquipo(clave, { nombre, integrantes: [] });
      m.mundo.ejecutar(`sala:${sala}`, "INSERT INTO equipos (cuenta, d, estado, v, llave) VALUES (?, ?, 'aceptado', ?, ?)", `p1:${String.fromCharCode(96 + n).repeat(25)}a`, d, n, `l${n}`);
    },
    fase: (sala) => m.mundo.ejecutar(`sala:${sala}`, "SELECT v FROM sala WHERE k = 'fase'")[0]?.v,
    textoPublico: (sala) => m.mundo.pedir(`/v1/sala/${sala}/campana`).then((r) => r.text()),
    SITIO,
    cerrar: async () => {
      Date.now = ahoraDeVerdad;
      await cerrar();
    },
  };
}
