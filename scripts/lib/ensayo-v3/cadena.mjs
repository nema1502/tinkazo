/**
 * Cómo le habla el ensayo a su red: simular, mandar una transacción de verdad y esperar qué dijo el bloque en que entró.
 *
 * Un pedido que tiene que salir bien va como en la aplicación: se simula, se firma lo que pidió la simulación y se manda. Uno que tiene
 * que fallar no pasa la simulación, así que la aplicación nunca lo mandaría. Acá se manda igual (`aLaFuerza`), con los recursos y las
 * entradas puestos a mano, para que el error lo dé el contrato adentro de un bloque y no solo la simulación.
 */
import { randomBytes } from "node:crypto";
import { Account, Address, Contract, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { dormir, hastaQue, primerRenglon } from "./util.mjs";

const COMISION = "1000000";
/**
 * Lo que se declara en un pedido puesto a mano. Las instrucciones, según si llega a mirar una firma de drand (evento.mjs mide lo que usan
 * los que pasan). Declarar de más no cuesta plata, pero ocupa el bloque: cada uno tiene su tope, y los demás pedidos esperan.
 */
const A_MANO = { sinFirma: 10_000_000, conFirma: 60_000_000, lectura: 5_000, escritura: 5_000, comision: 30_000_000 };

export class Cuenta {
  constructor(par, secuencia) {
    this.par = par;
    this.secuencia = secuencia;
    this.id = par.publicKey();
    this.cola = Promise.resolve();
  }
  /** Una transacción por vez y por cuenta: la red no deja dos de la misma cuenta esperando. */
  deAUna(hacer) {
    const turno = this.cola.then(hacer);
    this.cola = turno.catch(() => {});
    return turno;
  }
}

/** Los errores de un aviso de diagnóstico, escritos como los escribe la red: Error(Contract, #13), Error(Auth, ExistingValue). */
function erroresDe(diagnosticos) {
  const nombres = { sceContract: "Contract", sceWasmVm: "WasmVm", sceContext: "Context", sceStorage: "Storage", sceObject: "Object", sceCrypto: "Crypto", sceEvents: "Events", sceBudget: "Budget", sceValue: "Value", sceAuth: "Auth" };
  const errores = [];
  for (const d of diagnosticos ?? []) {
    const temas = xdr.DiagnosticEvent.fromXdr(d, "base64").event.body.v0.topics;
    if (temas[0]?.type !== "scvSymbol" || temas[0].sym.toString() !== "error") continue;
    for (const t of temas) {
      if (t.type !== "scvError") continue;
      const tipo = nombres[t.error.type] ?? t.error.type;
      const codigo = t.error.type === "sceContract" ? `#${t.error.contractCode}` : String(t.error.code?.name ?? t.error.code).replace(/^scec/, "");
      errores.push(`Error(${tipo}, ${codigo})`);
    }
  }
  return errores;
}

/** `raiz` es una red propia, que tiene todo junto. En una red pública el RPC, el historial y el grifo van cada uno en su dirección. */
export function crearCadena({ S, raiz, rpcUrl = `${raiz}/rpc`, historial = raiz, grifo = `${raiz}/friendbot`, passphrase, contrato = null, pedir = (...a) => fetch(...a) }) {
  const milis = new Map();
  const cadena = { S, raiz, rpcUrl, passphrase, contrato };

  /** Un pedido de lectura que no sale se repite unas veces. Si la red no contesta, se dice y se corta: no se espera para siempre. */
  async function rpc(metodo, params, { intentos = 6 } = {}) {
    for (let i = 1; ; i++) {
      let cuerpo;
      try {
        const r = await pedir(rpcUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, ...(params ? { params } : {}) }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        cuerpo = await r.json();
      } catch (e) {
        if (i >= intentos) throw Object.assign(new Error(`la red no contesta (${metodo}): ${primerRenglon(e)}`), { definitivo: true });
        await dormir(500 * i);
        continue;
      }
      // Con muchas simulaciones a la vez el RPC contesta que su fila está llena, y pide que se insista.
      if (/queue full/.test(cuerpo.error?.message ?? "") && i < 40) {
        await dormir(150);
        continue;
      }
      if (cuerpo.error) throw new Error(`el RPC contestó un error a ${metodo}: ${cuerpo.error.message}`);
      return cuerpo.result;
    }
  }
  cadena.rpc = rpc;

  cadena.ultimo = async () => {
    const r = await rpc("getLatestLedger");
    return { bloque: r.sequence, hora: Number(r.closeTime) };
  };

  /** La hora de cierre de un bloque en milisegundos, de su cabecera. */
  cadena.milisegundos = async (bloque) => {
    if (!milis.has(bloque)) {
      const r = await rpc("getLedgers", { startLedger: bloque, pagination: { limit: 1 } });
      const uno = r.ledgers.find((l) => l.sequence === bloque);
      if (!uno) throw new Error(`el RPC no dio el bloque ${bloque}`);
      const { scpValue } = xdr.LedgerHeaderHistoryEntry.fromXdr(uno.headerXdr, "base64").header;
      const ms = scpValue.ext.value?.closeTimeMs;
      if (typeof ms !== "bigint") throw new Error(`el bloque ${bloque} no trae su hora en milisegundos (${scpValue.ext.type})`);
      milis.set(bloque, { segundos: scpValue.closeTime, ms });
    }
    return milis.get(bloque);
  };

  /** Una transacción como la guarda el historial de la red (Horizon), que va un poco atrás del RPC. */
  cadena.delHistorial = (hash) =>
    hastaQue(`que el historial tuviera la transacción ${hash}`, async () => {
      const r = await pedir(`${historial}/transactions/${hash}`, { signal: AbortSignal.timeout(20_000) });
      return r.ok ? r.json() : null;
    });

  /* ------------------------------------------------------------- cuentas */

  const llaveDeCuenta = (id) => xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(id).xdrAccountId() }));
  cadena.secuenciaDe = async (id) => {
    const e = (await rpc("getLedgerEntries", { keys: [llaveDeCuenta(id).toXdr("base64")] })).entries?.[0];
    return e ? BigInt(xdr.LedgerEntryData.fromXdr(e.xdr, "base64").account.seqNum) : null;
  };

  /** Una cuenta nueva con lo que da el grifo. Su llave nace acá, vive en la memoria de la corrida y no se escribe en ningún lado. */
  cadena.delGrifo = async () => {
    const par = Keypair.random();
    await hastaQue("que el grifo diera una cuenta", async () => {
      const r = await pedir(`${grifo}?addr=${par.publicKey()}`, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`el grifo contestó HTTP ${r.status}`);
      return true;
    }, { tope: 90_000, pausa: 1_000 });
    return new Cuenta(par, await hastaQue("que la red tuviera la cuenta del grifo", () => cadena.secuenciaDe(par.publicKey())));
  };

  /** Cuentas nuevas pagadas por una del grifo, de a cien por transacción. */
  cadena.crearCuentas = async (caja, cuantas, saldo) => {
    const pares = Array.from({ length: cuantas }, () => Keypair.random());
    for (let i = 0; i < pares.length; i += 100) {
      const operaciones = pares.slice(i, i + 100).map((p) => Operation.createAccount({ destination: p.publicKey(), startingBalance: String(saldo) }));
      const r = await cadena.mandar(caja, operaciones, {});
      if (!r.ok) throw new Error(`no se pudieron crear las cuentas: ${r.resultado}`);
    }
    return Promise.all(pares.map(async (p) => new Cuenta(p, await hastaQue("que la red tuviera la cuenta nueva", () => cadena.secuenciaDe(p.publicKey())))));
  };

  /* ------------------------------------------------------------- mandar */

  const armar = (cuenta, operaciones, { comision = COMISION, datos = null, secuencia = cuenta.secuencia }) => {
    const t = new TransactionBuilder(new Account(cuenta.id, String(secuencia)), { fee: comision, networkPassphrase: passphrase }).setTimeout(0);
    for (const op of operaciones) t.addOperation(op);
    if (datos) t.setSorobanData(datos);
    return t.build();
  };

  /** Manda un sobre ya firmado y espera su bloque. */
  async function mandarSobre(sobre, hash) {
    const enviada = Date.now();
    await hastaQue(`que la red tomara la transacción ${hash}`, async () => {
      const r = await rpc("sendTransaction", { transaction: sobre });
      if (r.status === "PENDING" || r.status === "DUPLICATE") return true;
      if (r.status === "TRY_AGAIN_LATER") return null;
      // Con la cola llena la red pide una comisión más alta que la de los que esperan: se insiste con el mismo sobre.
      const codigo = r.errorResultXdr ? xdr.TransactionResult.fromXdr(r.errorResultXdr, "base64").result.type : r.status;
      if (codigo === "txInsufficientFee") return null;
      throw Object.assign(new Error(`la red no tomó la transacción: ${codigo} ${erroresDe(r.diagnosticEventsXdr).join(" ")}`), { definitivo: true, codigo });
    });
    return cadena.esperar(hash, enviada, sobre);
  }
  cadena.mandarSobre = mandarSobre;

  /**
   * Espera a que una transacción esté en un bloque, y dice qué dio. Con `sobre`, si a los segundos no entró, se manda otra vez la misma, como
   * hace la aplicación (docs/protocolo-v3.md §9.7): un nodo puede tomarla y perderla antes de pasársela a los demás.
   */
  cadena.esperar = async (hash, enviada = Date.now(), sobre = null) => {
    let mandada = Date.now();
    const empezo = (await cadena.ultimo()).bloque;
    const r = await hastaQue(`que la transacción ${hash} entrara en un bloque`, async () => {
      const v = await rpc("getTransaction", { hash });
      if (v.status !== "NOT_FOUND") return v;
      if (sobre && Date.now() - mandada > 6_000) {
        mandada = Date.now();
        await rpc("sendTransaction", { transaction: sobre });
        cadena.reenvios = (cadena.reenvios ?? 0) + 1;
      }
      throw new Error(`la red pasó del bloque ${empezo} al ${v.latestLedger}`);
    }, { pausa: 100 });
    const resultado = xdr.TransactionResult.fromXdr(r.resultXdr, "base64").result;
    const operacion = Array.isArray(resultado.value) ? resultado.value[0] : null;
    return {
      hash,
      ok: r.status === "SUCCESS",
      bloque: Number(r.ledger),
      hora: Number(r.createdAt),
      orden: Number(r.applicationOrder),
      tardo: Date.now() - enviada,
      errores: erroresDe(r.diagnosticEventsXdr),
      valor: r.status === "SUCCESS" ? (xdr.TransactionMeta.fromXdr(r.resultMetaXdr, "base64").value?.sorobanMeta?.returnValue ?? null) : null,
      resultado: `${resultado.type}${operacion ? ` ${operacion.value?.type ?? operacion.type} ${operacion.value?.value?.type ?? ""}` : ""}`,
      cruda: { ...r, hash },
    };
  };

  /** Una transacción firmada y sin mandar. Toma la secuencia siguiente de la cuenta: hay que mandarla antes que otra suya. */
  cadena.firmar = (cuenta, operaciones, opciones = {}) => {
    const t = armar(cuenta, operaciones, opciones);
    t.sign(cuenta.par);
    cuenta.secuencia += 1n;
    return { sobre: t.toXDR(), hash: Buffer.from(t.hash()).toString("hex") };
  };
  cadena.mandarFirmada = ({ quien, sobre, hash }) =>
    quien.deAUna(async () => {
      try {
        return { ...(await mandarSobre(sobre, hash)), sobre };
      } catch (e) {
        if (e.definitivo) quien.secuencia = (await cadena.secuenciaDe(quien.id)) ?? quien.secuencia;
        throw e;
      }
    });
  cadena.mandar = async (cuenta, operaciones, opciones = {}) => {
    // Firmar y mandar van juntos en el turno de la cuenta: dos pedidos suyos a la vez no pueden tomar la misma secuencia.
    let firmada;
    await cuenta.deAUna(async () => (firmada = { quien: cuenta, ...cadena.firmar(cuenta, operaciones, opciones) }));
    return cadena.mandarFirmada(firmada);
  };

  /* ------------------------------------------------------- el contrato */

  cadena.operacion = (llamada, auth = []) =>
    Operation.invokeContractFunction({ contract: cadena.contrato, function: llamada.metodo, args: S.argumentosDe(llamada), auth });

  /** Simula una operación del contrato. Con `ok` en falso trae el error entero. */
  cadena.simular = async (cuenta, operacion) => {
    const r = await rpc("simulateTransaction", { transaction: armar(cuenta, [operacion], { comision: "100" }).toXDR() });
    if (r.error) return { ok: false, error: r.error, bloque: r.latestLedger };
    return {
      ok: true,
      bloque: r.latestLedger,
      datos: r.transactionData,
      comision: BigInt(r.minResourceFee),
      auth: (r.results?.[0]?.auth ?? []).map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, "base64")),
      valor: r.results?.[0]?.xdr ? xdr.ScVal.fromXdr(r.results[0].xdr, "base64") : null,
      restaurar: r.restorePreamble ?? null,
    };
  };

  /** La comisión de recursos que pidió la simulación, con aire: otro bloque puede encontrar una entrada con más vida que pagar. */
  const conAire = (datos, comision) => {
    const d = xdr.SorobanTransactionData.fromXdr(datos, "base64");
    return new xdr.SorobanTransactionData({ ext: d.ext, resources: d.resources, resourceFee: (comision * 13n) / 10n + 500_000n });
  };
  cadena.conAire = conAire;

  /** Lee del contrato sin mandar nada: lo que devuelve una función, simulada. */
  cadena.leer = async (cuenta, funcion, args = []) => {
    const r = await cadena.simular(cuenta, Operation.invokeContractFunction({ contract: cadena.contrato, function: funcion, args }));
    if (!r.ok) throw new Error(`la lectura ${funcion} falló: ${primerRenglon(r.error)}`);
    return r;
  };

  /** Las llaves de lo que toca un evento, para un pedido puesto a mano. */
  function huellaDelEvento(id, tandas) {
    const contract = new Address(cadena.contrato).toScAddress();
    const { persistent: persistente, temporary: temporal } = xdr.ContractDataDurability;
    const dato = (key, durability) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key, durability }));
    const con = (nombre, ...resto) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(nombre), S.escribir("huella", id), ...resto]);
    return {
      instancia: dato(xdr.ScVal.scvLedgerKeyContractInstance(), persistente),
      codigo: xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(cadena.sha256, "hex") })),
      suyas: [
        dato(con("Event"), temporal),
        dato(con("Durable"), persistente),
        ...Array.from({ length: tandas }, (_, i) => dato(con("Batch", xdr.ScVal.scvU32(i + 1)), temporal)),
      ],
    };
  }

  /**
   * Lo que la red guarda de un evento y sus tandas, tal cual: los bytes de cada entrada, el bloque en que cambió y hasta cuándo vive.
   * Sale de un bloque que no es anterior a `desde`.
   */
  cadena.guardadoDe = (id, tandas, desde = 0) =>
    hastaQue(`que el RPC llegara al bloque ${desde}`, async () => {
      const r = await rpc("getLedgerEntries", { keys: huellaDelEvento(id, tandas).suyas.map((k) => k.toXdr("base64")) });
      if (Number(r.latestLedger) < desde) return null;
      return (r.entries ?? []).map((e) => ({ llave: e.key, valor: e.xdr, cambio: Number(e.lastModifiedLedgerSeq), viveHasta: Number(e.liveUntilLedgerSeq ?? 0) })).sort((a, b) => (a.llave < b.llave ? -1 : 1));
    });

  function restaurando(datos, archivadas) {
    const lugares = datos.resources.footprint.readWrite.flatMap((k, i) => (archivadas.includes(k.toXdr("base64")) ? [i] : []));
    if (lugares.length !== archivadas.length) throw new Error("una entrada archivada que el pedido no nombra");
    const ext = xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: lugares }));
    return new xdr.SorobanTransactionData({ ext, resources: datos.resources, resourceFee: datos.resourceFee });
  }

  /** El permiso de la misma cuenta que paga, para una llamada que lo pide. */
  const permisoDeQuienPaga = (llamada) =>
    new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({ contractAddress: new Contract(cadena.contrato).address().toScAddress(), functionName: llamada.metodo, args: S.argumentosDe(llamada) }),
        ),
        subInvocations: [],
      }),
    });

  /** El permiso de otra cuenta, sin firmar, para una llamada que la simulación ya rechaza. */
  cadena.permisoSuelto = (llamada, quien) => {
    const { rootInvocation } = permisoDeQuienPaga(llamada);
    const nonce = randomBytes(8).readBigInt64BE() >> 1n;
    const credentials = xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({ address: new Address(quien.id).toScAddress(), nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    );
    return [new xdr.SorobanAuthorizationEntry({ credentials, rootInvocation })];
  };
  /** Dónde guarda la red que un permiso ya se usó. */
  const llaveDelNonce = (permiso) => {
    const { address, nonce } = permiso.credentials.value;
    const key = xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce }));
    return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: address, key, durability: xdr.ContractDataDurability.temporary }));
  };

  /**
   * Manda una llamada que la simulación rechaza. `id` es el número del evento y `tandas`, cuántas tandas suyas se nombran. Si el permiso
   * es de otra cuenta, van los dos: `auth`, ya firmado, y `firmante`.
   */
  cadena.aLaFuerza = (cuenta, llamada, { id, tandas = 1, auth = null, firmante = null, archivadas = [] }) => {
    const h = huellaDelEvento(id, tandas);
    const abre = llamada.metodo === "open";
    const datos = new SorobanDataBuilder()
      .setFootprint([h.codigo, ...(abre ? [] : [h.instancia]), ...(firmante ? [llaveDeCuenta(firmante.id)] : [])], [...(abre ? [h.instancia] : []), ...h.suyas, ...(auth ?? []).map(llaveDelNonce)])
      .setResources(llamada.metodo === "draw" || llamada.args.prevSignature ? A_MANO.conFirma : A_MANO.sinFirma, A_MANO.lectura, A_MANO.escritura)
      .setResourceFee(A_MANO.comision)
      .build();
    // Las entradas archivadas que el pedido restaura van nombradas por su lugar entre las que escribe.
    const conRestauradas = archivadas.length ? restaurando(datos, archivadas) : datos;
    const permiso = auth ?? (llamada.metodo === "draw" ? [] : [permisoDeQuienPaga(llamada)]);
    return cadena.mandar(cuenta, [cadena.operacion(llamada, permiso)], { datos: conRestauradas });
  };

  return cadena;
}
