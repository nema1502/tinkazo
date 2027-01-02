/**
 * La puerta de entrada del Worker de la sala SOLO para probarlo en esta máquina con `wrangler dev` (ver `correr.mjs`).
 *
 * No se despliega nunca: el despliegue usa `src/index.ts` por `wrangler.toml`. Acá se reexportan los mismos objetos
 * (`Sala` y `Cupos`) y el mismo `fetch` sin tocar una línea del código de la sala. Lo único distinto es lo que hay
 * AFUERA del Worker, que se reemplaza por una imitación local para no salir a la red ni gastar nada:
 *
 *  - el proveedor de cuentas: `POST /v3/tokens/verify` contesta según las sesiones que la prueba registre;
 *  - el RPC de la red de Stellar: `getLedgerEntries` contesta el sello que la prueba deje armado;
 *  - Google: las llaves con las que la prueba firma a quien se anota (`/__prueba/google`);
 *  - Horizon: los pagos que la prueba registre (`/__prueba/pago`), con la nota de su evento, y un saldo de sobra;
 *  - el portero: dice que sí, no contesta o dice que hoy no cabe otro evento (`/__prueba/portero`);
 *  - cualquier otra salida a internet se rechaza y se anota, así la prueba comprueba que no sale nada.
 *
 * La prueba arma estas imitaciones con pedidos a `/__prueba/...`, que solo atienden a localhost.
 */
import { Address, xdr } from "@stellar/stellar-sdk/base";
import { notaDeLaComision } from "../../../src/campana/comision";
import { EMISOR_USDC } from "../src/activar.ts";
import deployments from "../../../src/stellar/deployments.json";
import { listHash } from "../../../src/protocol/canonical";
import real, { Cupos, Sala } from "../src/index.ts";

export { Cupos, Sala };

const HOST_POLLAR = "server.api.pollar.xyz";
const HOST_RPC = "rpc.prueba.invalid";
const HOST_HORIZON = "horizon.stellar.org";
const HOST_PORTERO = "pm.tinkazo.app";
const HOST_GOOGLE = "www.googleapis.com";

const sesiones = new Map();
const sellos = new Map();
const salidas = [];
const pagos = [];
let llavesDeGoogle = { keys: [] };
/** `ok`, `corte` (no contesta) o `sin-lugar` (hoy no cabe otro evento: a uno ya pagado le da su acceso igual). */
let portero = "ok";
let env = null;

const hexa = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const json = (cuerpo, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });

/** El proveedor de cuentas de mentira: solo las sesiones que la prueba registró. Una desconocida es un 401 de sesión. */
function pollarFalso(ruta, init) {
  if (ruta.pathname === "/v3/tokens/verify" && init?.method === "POST") {
    const token = JSON.parse(String(init.body ?? "{}")).token;
    const s = sesiones.get(token);
    if (!s) return json({ success: false, code: "SDK_AUTH_INVALID_TOKEN" }, 401);
    return json({
      success: true,
      code: "SERVER_TOKEN_VERIFIED",
      content: {
        userId: s.userId,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        applicationId: env?.POLLAR_APP_ID ?? "",
        network: "mainnet",
        wallet: [{ chain: "STELLAR", publicKey: s.cuenta }],
        authProvider: s.via,
      },
    });
  }
  return json({ success: false, code: "NO_EXISTE" }, 404);
}

/** El sello de un sorteo como lo guarda el contrato, y la instancia con el programa que la sala exige. */
function entradaDeLaRed(llave, direccion) {
  const k = xdr.LedgerKey.fromXDR(llave, "base64");
  if (k.type !== "contractData") return null;
  const clave = k.contractData.key;
  const dato = (val) =>
    xdr.LedgerEntryData.contractData(
      new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.v0(),
        contract: k.contractData.contract,
        key: clave,
        durability: xdr.ContractDataDurability.persistent,
        val,
      }),
    ).toXDR("base64");
  const red = deployments[direccion];
  if (clave.type === "scvLedgerKeyContractInstance") {
    const ejecutable = xdr.ContractExecutable.contractExecutableWasm(Buffer.from(red.wasmSha256, "hex"));
    return dato(xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: ejecutable, storage: null })));
  }
  if (clave.type !== "scvVec" || clave.vec.length !== 2) return null;
  const [nombre, id] = clave.vec;
  const sello = sellos.get(String(id.u64));
  const campo = (k2, v) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k2), val: v });
  if (String(nombre.sym) === "Draw" && sello?.ganadores) return dato(xdr.ScVal.scvMap([campo("winners", xdr.ScVal.scvVec(sello.ganadores.map((g) => xdr.ScVal.scvU32(g))))]));
  if (String(nombre.sym) !== "Raffle" || !sello) return null;
  return dato(
    xdr.ScVal.scvMap([
      campo("count", xdr.ScVal.scvU32(sello.count)),
      campo("list_hash", xdr.ScVal.scvBytes(Buffer.from(sello.listHash, "hex"))),
      campo("num_winners", xdr.ScVal.scvU32(sello.numWinners)),
      campo("organizer", new Address(sello.organizer).toScVal()),
      campo("round", xdr.ScVal.scvU64(BigInt(sello.ronda))),
      campo("status", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(sello.sorteado ? "Drawn" : "Sealed")])),
    ]),
  );
}

function rpcFalso(init) {
  const pedido = JSON.parse(String(init?.body ?? "{}"));
  if (pedido.method !== "getLedgerEntries") return json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "metodo" } });
  const entries = [];
  for (const llave of pedido.params?.keys ?? []) {
    const xdrDeLaEntrada = entradaDeLaRed(llave, "mainnet");
    if (xdrDeLaEntrada) entries.push({ key: llave, xdr: xdrDeLaEntrada });
  }
  return json({ jsonrpc: "2.0", id: 1, result: { entries, latestLedger: 1 } });
}

/** Lo que la sala le pregunta a Horizon: los pagos que salieron de una cuenta y su saldo de dólares. */
function horizonFalso(url) {
  const [, , cuenta, que] = url.pathname.split("/");
  if (!url.pathname.startsWith("/accounts/")) return json({}, 404);
  const activo = { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: EMISOR_USDC };
  if (que === undefined) return json({ id: cuenta, balances: [{ asset_type: "native", balance: "10.0000000" }, { ...activo, balance: "1000.0000000" }] });
  const records = pagos
    .filter((p) => p.cuenta === cuenta)
    .map((p, i) => ({
      id: String(i + 1),
      paging_token: String(i + 1),
      type: "payment",
      created_at: `${new Date(p.enMs).toISOString().slice(0, 19)}Z`,
      transaction_successful: true,
      transaction_hash: String(i + 1).padStart(64, "0"),
      from: cuenta,
      to: env?.COMISION_CUENTA,
      ...activo,
      amount: "20.0000000",
      transaction: { successful: true, memo_type: "id", memo: notaDeLaComision(p.evento) },
    }));
  return json({ _embedded: { records } });
}

/** El portero, solo con lo que la sala le pide: el acceso de quien organiza, la pregunta de antes de cobrar y si se devolvió. */
function porteroFalso(url, init) {
  if (portero === "corte") throw new TypeError("sin conexión");
  if (new Headers(init?.headers).get("x-sala-secreto") !== env?.SALA_SECRETO) return json({ motivo: "secreto" }, 401);
  if (url.pathname === "/v1/alta/organizadora/devuelto") return json({ devuelto: false });
  if (url.pathname !== "/v1/alta/organizadora") return json({ motivo: "no-existe" }, 404);
  if (JSON.parse(String(init?.body ?? "{}")).cuenta !== undefined) return json({ ok: true, ya: false });
  return portero === "sin-lugar" ? json({ motivo: "apagada", detalle: "sin-lugar" }, 503) : json({ motivo: "forma", lugar: true }, 400);
}

globalThis.fetch = async (entrada, init) => {
  const url = new URL(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
  salidas.push(url.host);
  if (url.host === HOST_POLLAR) return pollarFalso(url, init);
  if (url.host === HOST_GOOGLE) return json(llavesDeGoogle);
  if (url.host === HOST_HORIZON) return horizonFalso(url);
  if (url.host === HOST_PORTERO) return porteroFalso(url, init);
  if (url.host === HOST_RPC) {
    try {
      return rpcFalso(init);
    } catch (e) {
      console.log("rpc de prueba: " + String(e?.message ?? e));
      throw e;
    }
  }
  return json({ error: "sin-salida-en-la-prueba" }, 599);
};

/** Los pedidos que arman las imitaciones: solo desde esta máquina. */
async function atenderPrueba(req, url) {
  const cuerpo = req.method === "POST" ? await req.json() : null;
  if (url.pathname === "/__prueba/sesiones") {
    sesiones.clear();
    for (const [token, datos] of Object.entries(cuerpo.sesiones)) sesiones.set(token, datos);
    return json({ n: sesiones.size });
  }
  if (url.pathname === "/__prueba/sello") {
    const lista = cuerpo.cuentas;
    sellos.set(String(cuerpo.sorteo), {
      count: lista.length,
      listHash: hexa(listHash(lista)),
      numWinners: cuerpo.numWinners,
      organizer: cuerpo.organizer,
      ronda: cuerpo.ronda,
      sorteado: cuerpo.sorteado === true,
      ganadores: cuerpo.ganadores,
    });
    return json({ ok: true });
  }
  if (url.pathname === "/__prueba/pago") return json({ n: pagos.push({ cuenta: cuerpo.cuenta, evento: cuerpo.evento, enMs: Date.now() }) });
  if (url.pathname === "/__prueba/portero") return json({ modo: (portero = cuerpo.modo) });
  if (url.pathname === "/__prueba/google") return json({ n: (llavesDeGoogle = cuerpo).keys.length });
  if (url.pathname === "/__prueba/contrato") return json({ contrato: deployments.mainnet.contractId });
  if (url.pathname === "/__prueba/salidas") return json({ hosts: [...new Set(salidas)] });
  return json({ error: "no-existe" }, 404);
}

export default {
  async fetch(req, entorno, ctx) {
    env = entorno;
    const url = new URL(req.url);
    if (url.pathname.startsWith("/__prueba/") && (url.hostname === "127.0.0.1" || url.hostname === "localhost")) return atenderPrueba(req, url);
    return real.fetch(req, entorno, ctx);
  },
};
