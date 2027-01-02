/**
 * Un mundo de mentira para las pruebas: dos servidores de la red, Horizon y Circle, con lo que cada uno sabe. No entra en ningún armado.
 *
 * Mueve los dólares de verdad adentro suyo: una llamada con su autorización resta de un lado y suma del otro, cada firma sirve una sola vez y el
 * puente pide su permiso. Así las pruebas miran dónde quedó la plata y no qué función se llamó. Cada servidor se puede caer, colgar, atrasar,
 * mentir el saldo o no mostrar lo que duerme.
 */
import { Address, SorobanDataBuilder, StrKey, TransactionBuilder, hash, nativeToScVal, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { leerAutorizacion, leerLlamada } from "./revisar";
import type { RedDeDolares } from "./redes";

export const deHex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
export const aHex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
/** Una cuenta común inventada, siempre la misma para el mismo nombre. */
export const comunDe = (nombre: string): string => StrKey.encodeEd25519PublicKey(hash(texto(`comun-${nombre}`)));
/** Una cuenta de contrato inventada. */
export const contratoDe = (nombre: string): string => StrKey.encodeContract(hash(texto(`contrato-${nombre}`)));

export interface CuentaFalsa {
  /** El código que corre, en hex. */
  codigo: string;
  dormida?: boolean;
  /** Los firmantes de cada regla, por su número. */
  reglas: Map<number, xdr.ScVal[]>;
}
export interface ComunFalsa {
  numero: bigint;
  linea?: { saldo: bigint; limite: bigint; autorizada?: boolean; prometido?: bigint };
  avisaNota?: boolean;
}
export interface ServidorFalso {
  /** Corta al instante. */
  caido?: boolean;
  /** No contesta nunca. */
  colgado?: boolean;
  /** El saldo que dice, en lugar del de verdad. */
  miente?: (monto: bigint, cuenta: string) => bigint;
  /** El bloque que dice. */
  otroBloque?: number;
  /** Cada cuántos milisegundos dice que cierra un bloque. Con 0, no lo dice. */
  otroRitmo?: number;
  /** No muestra lo que está dormido. */
  escondeLoDormido?: boolean;
  /** No se enteró de lo último que se movió. */
  atrasado?: boolean;
  /** No contesta con qué transacción salió algo. */
  sinAvisos?: boolean;
  /** Inventa avisos: los suma a los de verdad. */
  avisosDeMas?: Movimiento[];
  /** Dice que esa firma ya se usó, sea cual sea. */
  diceQueSalio?: boolean;
  /** Lo que dice de estas cuentas, en lugar de lo que hay. Con null, que no están. */
  cuentas?: Map<string, CuentaFalsa | null>;
  /** Al probar un envío dice siempre que sale. */
  todoSale?: boolean;
}

const INSTANCIA = xdr.ScVal.scvLedgerKeyContractInstance();
const clavePublica = (g: string): xdr.PublicKey => xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(g));
const claveDelCodigo = (codigo: string): xdr.LedgerKey => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: deHex(codigo) }));
const clavePropia = (c: string): xdr.LedgerKey =>
  xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(c).toScAddress(), key: INSTANCIA, durability: xdr.ContractDataDurability.persistent }));

/** Un "no" de la red, con el texto que da ella. */
class NoDeLaRed extends Error {}

/** Un aviso de los que deja la red: un envío o un permiso. */
export interface Movimiento {
  que: "transfer" | "approve";
  hash: string;
  bloque: number;
  de: string;
  a: string;
  monto: bigint;
}

export class Mundo {
  readonly red: RedDeDolares;
  readonly circle: string;
  bloque = 5_000_000;
  /** Cada cuántos milisegundos cierra un bloque. */
  ritmoMs = 5_000;
  servidores: [ServidorFalso, ServidorFalso] = [{}, {}];
  sinHorizon = false;
  sinCircle = false;
  /** Los dólares de las cuentas de contrato. Los de las comunes van en su línea. */
  saldos = new Map<string, bigint>();
  cuentas = new Map<string, CuentaFalsa>();
  comunes = new Map<string, ComunFalsa>();
  /** Lo que contesta Horizon de los pagos de cada cuenta, de a cien, del más nuevo al más viejo. */
  pagos = new Map<string, unknown[]>();
  /** Lo que cobra Circle por entregar, en millonésimas, y las transacciones que ya entregó del otro lado. */
  costoDeCircle = 52_637;
  entregados = new Set<string>();
  /** Las que Circle dio por buenas y no pudo entregar. */
  sinEntregar = new Set<string>();
  /** Lo que llegó a cada dirección de Base, en diezmillonésimas. */
  enBase = new Map<string, bigint>();
  avisos: Movimiento[] = [];
  /** Cada pedido que salió: la dirección y, en un servidor de la red, el método. */
  pedidos: string[] = [];
  /** Lo que mira la cuenta de la huella antes de aceptar una firma. Sin esto, alcanza con que esté firmada. */
  valeLaFirma: (entrada: xdr.SorobanAuthorizationEntry) => boolean | Promise<boolean> = () => true;
  #usadas = new Map<string, { bloque: number; vence: number }>();
  #permisos = new Map<string, { monto: bigint; hasta: number }>();
  #entraron = new Map<string, boolean>();
  #vueltas = 0;

  constructor(red: RedDeDolares, circle: string) {
    this.red = red;
    this.circle = circle;
  }

  /** Los envíos que salieron, sin los permisos. */
  get movimientos(): Movimiento[] {
    return this.avisos.filter((m) => m.que === "transfer");
  }

  // ---------- mover ----------

  #sumar(a: string, monto: bigint): void {
    if (StrKey.isValidContract(a)) return void this.saldos.set(a, (this.saldos.get(a) ?? 0n) + monto);
    const linea = this.comunes.get(a)?.linea;
    if (!linea) throw new NoDeLaRed("HostError: Error(Contract, #13)");
    if (linea.autorizada === false) throw new NoDeLaRed("HostError: Error(Contract, #11)");
    if (linea.saldo + monto > linea.limite) throw new NoDeLaRed("HostError: Error(Contract, #10)");
    linea.saldo += monto;
  }

  /** Corre una llamada con su autorización. Con `deVerdad` en falso solo dice si saldría. Devuelve su transacción. */
  async correr(func: xdr.HostFunction, auth: readonly xdr.SorobanAuthorizationEntry[], deVerdad: boolean): Promise<string> {
    const l = leerLlamada(this.red, func);
    if (!l) throw new NoDeLaRed("HostError: Error(Contract, #999)");
    const [entrada] = auth;
    const a = entrada && leerAutorizacion(this.red, entrada);
    if (!entrada || !a || aHex(entrada.rootInvocation.toXdr()) !== aHex(new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(func.type === "hostFunctionTypeInvokeContract" ? func.invokeContract : (null as never)), subInvocations: [] }).toXdr())) throw new NoDeLaRed("HostError: Error(Auth, InvalidAction)");
    const usada = `${a.llamada.cuenta}|${a.numero}`;
    if (!a.firmada || a.hasta < this.bloque || this.#usadas.has(usada) || !this.cuentas.has(a.llamada.cuenta) || !(await this.valeLaFirma(entrada))) throw new NoDeLaRed("HostError: Error(Auth, InvalidAction)");
    const hay = this.saldos.get(l.cuenta) ?? 0n;
    if (l.que === "mandar" && l.monto > hay) throw new NoDeLaRed("HostError: Error(Contract, #10)");
    const permiso = this.#permisos.get(l.cuenta);
    if (l.que === "cruzar" && (!permiso || permiso.hasta < this.bloque || permiso.monto < l.monto)) throw new NoDeLaRed("HostError: Error(Contract, #9)");
    if (l.que === "cruzar" && l.monto > hay) throw new NoDeLaRed("HostError: Error(Contract, #10)");
    const suHash = aHex(hash(texto(`transaccion-${++this.#vueltas}`)));
    if (!deVerdad) {
      if (l.que === "mandar" && !StrKey.isValidContract(l.a)) {
        // Lo mismo que al sumar, sin sumar.
        const linea = this.comunes.get(l.a)?.linea;
        if (!linea) throw new NoDeLaRed("HostError: Error(Contract, #13)");
        if (linea.autorizada === false) throw new NoDeLaRed("HostError: Error(Contract, #11)");
        if (linea.saldo + l.monto > linea.limite) throw new NoDeLaRed("HostError: Error(Contract, #10)");
      }
      return suHash;
    }
    if (l.que === "mandar") {
      this.#sumar(l.a, l.monto);
      this.saldos.set(l.cuenta, hay - l.monto);
      this.avisos.push({ que: "transfer", hash: suHash, bloque: this.bloque, de: l.cuenta, a: l.a, monto: l.monto });
    } else if (l.que === "permitir") {
      this.#permisos.set(l.cuenta, { monto: l.monto, hasta: l.hasta });
      this.avisos.push({ que: "approve", hash: suHash, bloque: this.bloque, de: l.cuenta, a: this.red.puente, monto: l.monto });
    } else if (l.que === "cruzar" && permiso) {
      this.#permisos.set(l.cuenta, { monto: permiso.monto - l.monto, hasta: permiso.hasta });
      this.saldos.set(l.cuenta, hay - l.monto);
      this.enBase.set(l.a, (this.enBase.get(l.a) ?? 0n) + l.monto - l.costo);
      this.avisos.push({ que: "transfer", hash: suHash, bloque: this.bloque, de: l.cuenta, a: this.red.puente, monto: l.monto });
    }
    this.#usadas.set(usada, { bloque: this.bloque, vence: a.hasta });
    this.#entraron.set(suHash, true);
    this.bloque += 1;
    const dueno = this.cuentas.get(l.cuenta);
    if (dueno) dueno.dormida = false;
    return suHash;
  }

  // ---------- contestar ----------

  #comun(accountId: xdr.PublicKey): ComunFalsa | undefined {
    return this.comunes.get(StrKey.encodeEd25519PublicKey(accountId.ed25519.value));
  }

  #cuentaSegun(s: ServidorFalso, c: string): CuentaFalsa | null | undefined {
    return s.cuentas?.has(c) ? s.cuentas.get(c) : this.cuentas.get(c);
  }

  #guardado(s: ServidorFalso, clave: xdr.LedgerKey): xdr.LedgerEntryData | null {
    if (clave.type === "account") {
      const { accountId } = clave.account, c = this.#comun(accountId);
      if (!c) return null;
      return xdr.LedgerEntryData.account(
        new xdr.AccountEntry({ accountId, balance: 50_000_000n, seqNum: c.numero, numSubEntries: 0, inflationDest: null, flags: 0, homeDomain: "", thresholds: Uint8Array.of(1, 0, 0, 0), signers: [], ext: xdr.AccountEntryExt.v0() }),
      );
    }
    if (clave.type === "data") {
      const { accountId, dataName } = clave.data;
      return this.#comun(accountId)?.avisaNota ? xdr.LedgerEntryData.data(new xdr.DataEntry({ accountId, dataName, dataValue: texto("1"), ext: xdr.DataEntryExt.v0() })) : null;
    }
    if (clave.type === "trustline") {
      const { accountId, asset } = clave.trustLine, linea = this.#comun(accountId)?.linea;
      if (!linea) return null;
      const { saldo, limite, autorizada = true, prometido } = linea;
      const ext = prometido === undefined ? xdr.TrustLineEntryExt.v0() : xdr.TrustLineEntryExt.v1(new xdr.TrustLineEntryV1({ liabilities: new xdr.Liabilities({ buying: prometido, selling: 0n }), ext: xdr.TrustLineEntryV1Ext.v0() }));
      return xdr.LedgerEntryData.trustline(new xdr.TrustLineEntry({ accountId, asset, balance: saldo, limit: limite, flags: autorizada ? 1 : 0, ext }));
    }
    if (clave.type === "configSetting") {
      const ms = s.otroRitmo ?? this.ritmoMs, resto = { nominationTimeoutInitialMilliseconds: 1, nominationTimeoutIncrementMilliseconds: 1, ballotTimeoutInitialMilliseconds: 1, ballotTimeoutIncrementMilliseconds: 1 };
      if (clave.configSetting.configSettingId.name !== "configSettingScpTiming" || ms === 0) return null;
      return xdr.LedgerEntryData.configSetting(xdr.ConfigSettingEntry.configSettingScpTiming(new xdr.ConfigSettingScpTiming({ ledgerTargetCloseTimeMilliseconds: ms, ...resto })));
    }
    if (clave.type !== "contractData") return null;
    const { contract, key, durability } = clave.contractData;
    const c = Address.fromScAddress(contract).toString();
    const entrada = (val: xdr.ScVal): xdr.LedgerEntryData => xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract, key, durability, val }));
    if (key.type === "scvLedgerKeyNonce") {
      if (s.diceQueSalio) return entrada(xdr.ScVal.scvVoid());
      const u = this.#usadas.get(`${c}|${BigInt(key.nonceKey.nonce)}`);
      // La red se olvida de una firma usada apenas vence.
      return u && this.bloque <= u.vence && !(s.atrasado && u.bloque >= this.bloque - 1) ? entrada(xdr.ScVal.scvVoid()) : null;
    }
    const cuenta = this.#cuentaSegun(s, c);
    if (!cuenta || (cuenta.dormida && s.escondeLoDormido)) return null;
    return entrada(xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(deHex(cuenta.codigo)), storage: null })));
  }

  async #probar(s: ServidorFalso, sobre: string): Promise<Record<string, unknown>> {
    const t = TransactionBuilder.fromXDR(sobre, this.red.passphrase) as Transaction;
    const op = t.operations[0];
    if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") return { error: "HostError: Error(Value, InvalidInput)" };
    const { contractAddress, functionName, args } = op.func.invokeContract;
    const contrato = Address.fromScAddress(contractAddress).toString(), funcion = String(functionName);
    const sale = (retorno: xdr.ScVal, lee: xdr.LedgerKey[] = [], costo = 47_000n): Record<string, unknown> => ({
      results: [{ auth: [], xdr: retorno.toXdr("base64") }],
      transactionData: new SorobanDataBuilder().setReadOnly(lee).setResourceFee(costo).build().toXdr("base64"),
      minResourceFee: String(costo),
      latestLedger: s.otroBloque ?? this.bloque,
    });
    if (contrato === this.red.dolar && funcion === "balance") {
      const c = args[0]?.type === "scvAddress" ? Address.fromScAddress(args[0].address).toString() : "";
      const hay = this.saldos.get(c) ?? 0n;
      return sale(nativeToScVal(s.miente ? s.miente(hay, c) : hay, { type: "i128" }));
    }
    if (funcion === "get_context_rules_count" || funcion === "get_context_rule") {
      const c = this.#cuentaSegun(s, contrato);
      if (!c) return { error: "HostError: Error(Storage, MissingValue)", latestLedger: s.otroBloque ?? this.bloque };
      const lee = [clavePropia(contrato), claveDelCodigo(c.codigo)];
      if (funcion === "get_context_rules_count") return sale(xdr.ScVal.scvU32(c.reglas.size), lee);
      const cual = args[0]?.type === "scvU32" ? args[0].u32 : -1;
      const firmantes = c.reglas.get(cual);
      if (!firmantes) return { error: "HostError: Error(Contract, #3000)", latestLedger: s.otroBloque ?? this.bloque };
      const campo = (k: string, val: xdr.ScVal): xdr.ScMapEntry => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val });
      const tipo = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")]);
      return sale(xdr.ScVal.scvMap([campo("context_type", tipo), campo("id", xdr.ScVal.scvU32(cual)), campo("signers", xdr.ScVal.scvVec(firmantes)), campo("valid_until", xdr.ScVal.scvVoid())]), lee);
    }
    if (s.todoSale) return sale(xdr.ScVal.scvVoid());
    try {
      await this.correr(op.func, op.auth ?? [], false);
      return sale(xdr.ScVal.scvVoid());
    } catch (e) {
      if (e instanceof NoDeLaRed) return { error: e.message, latestLedger: s.otroBloque ?? this.bloque };
      throw e;
    }
  }

  /** Manda un sobre entero, como lo manda quien paga con su cuenta. */
  async mandar(sobre: string): Promise<{ status: string; hash: string }> {
    const t = TransactionBuilder.fromXDR(sobre, this.red.passphrase) as Transaction;
    const h = aHex(t.hash()), c = this.comunes.get(t.source), op = t.operations[0];
    if (!this.#entraron.has(h)) {
      if (!c || BigInt(t.sequence) !== c.numero + 1n || t.signatures.length === 0 || op?.type !== "invokeHostFunction") return { status: "ERROR", hash: h };
      c.numero += 1n;
      try {
        await this.correr(op.func, op.auth ?? [], true);
        this.#entraron.set(h, true);
      } catch (e) {
        if (!(e instanceof NoDeLaRed)) throw e;
        this.#entraron.set(h, false);
      }
    }
    return { status: "PENDING", hash: h };
  }

  async #contestar(s: ServidorFalso, metodo: string, params: Record<string, unknown>): Promise<unknown> {
    const bloque = s.otroBloque ?? this.bloque;
    switch (metodo) {
      case "getLatestLedger":
        return { sequence: bloque, protocolVersion: 30, closeTime: String(Math.floor(Date.now() / 1000)) };
      case "getLedgerEntries": {
        const entries = (params.keys as string[]).flatMap((k) => {
          const e = this.#guardado(s, xdr.LedgerKey.fromXdr(k, "base64"));
          return e ? [{ key: k, xdr: e.toXdr("base64"), lastModifiedLedgerSeq: bloque - 10, liveUntilLedgerSeq: bloque + 1000 }] : [];
        });
        return { entries, latestLedger: bloque };
      }
      case "simulateTransaction":
        return this.#probar(s, String(params.transaction));
      case "sendTransaction":
        return this.mandar(String(params.transaction));
      case "getTransaction": {
        const entro = this.#entraron.get(String(params.hash));
        return { status: entro === undefined ? "NOT_FOUND" : entro ? "SUCCESS" : "FAILED", latestLedger: bloque };
      }
      case "getEvents": {
        if (s.sinAvisos) return undefined;
        const [filtro] = params.filters as Array<{ topics: string[][] }>, temas = filtro?.topics[0] ?? [];
        const { limit, cursor } = params.pagination as { limit: number; cursor?: string };
        const desde = cursor ? Number(BigInt(cursor.split("-")[0] ?? "0") >> 32n) + 1 : Number(params.startLedger), hasta = Math.min(desde + 9_999, bloque);
        const direccion = (a: string): string => Address.fromString(a).toScVal().toXdr("base64"), entero = (n: bigint): xdr.ScVal => nativeToScVal(n, { type: "i128" });
        const events = [...this.avisos, ...(s.avisosDeMas ?? [])]
          .filter((m) => m.bloque >= desde && m.bloque <= hasta && xdr.ScVal.scvSymbol(m.que).toXdr("base64") === temas[0] && direccion(m.de) === temas[1] && direccion(m.a) === temas[2])
          .slice(0, limit)
          .map((m) => ({ type: "contract", ledger: m.bloque, txHash: m.hash, value: (m.que === "approve" ? xdr.ScVal.scvVec([entero(m.monto), xdr.ScVal.scvU32(1)]) : entero(m.monto)).toXdr("base64") }));
        return { events, latestLedger: bloque, cursor: `${String(BigInt(hasta) << 32n).padStart(19, "0")}-4294967295` };
      }
      default:
        return undefined;
    }
  }

  /** Lo que contesta cada dirección. Una que no es de este mundo lanza: ninguna prueba sale a la red. */
  async contestar(direccion: string, cuerpo: string | null): Promise<{ estado: number; dice: unknown } | "corte" | "nada"> {
    const { circle, red: { horizon, servidores } } = this;
    const cual = servidores.indexOf(direccion);
    if (cual >= 0) {
      const s = this.servidores[cual as 0 | 1];
      const { method, params } = JSON.parse(cuerpo ?? "{}") as { method: string; params: Record<string, unknown> };
      this.pedidos.push(`${direccion}#${method}`);
      if (s.caido) return "corte";
      if (s.colgado) return "nada";
      const result = await this.#contestar(s, method, params ?? {});
      return { estado: 200, dice: result === undefined ? { jsonrpc: "2.0", id: 1, error: { code: -32601, message: "método" } } : { jsonrpc: "2.0", id: 1, result } };
    }
    this.pedidos.push(direccion);
    if (direccion.startsWith(`${horizon}/`)) {
      if (this.sinHorizon) return "corte";
      const g = /^\/accounts\/(G[A-Z2-7]{55})\/payments\?/.exec(direccion.slice(horizon.length))?.[1], desde = Number(new URL(direccion).searchParams.get("cursor") ?? 0);
      if (!g) return { estado: 200, dice: { history_latest_ledger: this.bloque } };
      return this.comunes.has(g) ? { estado: 200, dice: { _embedded: { records: (this.pagos.get(g) ?? []).map((p, i) => ({ ...(p as object), paging_token: String(i + 1) })).slice(desde, desde + 100) } } } : { estado: 404, dice: { status: 404 } };
    }
    if (direccion.startsWith(`${circle}/`)) {
      if (this.sinCircle) return "corte";
      const camino = new URL(direccion);
      if (/\/fees\/27\/6$/.test(camino.pathname)) {
        const forwardFee = { low: this.costoDeCircle - 200, med: this.costoDeCircle - 100, high: this.costoDeCircle };
        return { estado: 200, dice: [{ finalityThreshold: 1000, minimumFee: 1, forwardFee }, { finalityThreshold: 2000, minimumFee: 0, forwardFee }] };
      }
      const h = camino.searchParams.get("transactionHash") ?? "";
      if (this.entregados.has(h)) return { estado: 200, dice: { messages: [{ status: "complete", forwardState: "COMPLETE", forwardTxHash: `0x${h}` }] } };
      if (this.sinEntregar.has(h)) return { estado: 200, dice: { messages: [{ status: "complete", forwardState: "FAILED", message: "0x0a0b", attestation: "0x0c0d" }] } };
      return this.movimientos.some((m) => m.hash === h) ? { estado: 200, dice: { messages: [{ status: "pending_confirmations" }] } } : { estado: 404, dice: { error: "Message not found" } };
    }
    throw new Error(`una prueba quiso salir a ${direccion}`);
  }

  /** El `fetch` de este mundo. */
  readonly fetch = (async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const r = await this.contestar(String(entrada instanceof Request ? entrada.url : entrada), typeof init?.body === "string" ? init.body : null);
    if (r === "corte") throw new TypeError("Failed to fetch");
    if (r === "nada") return new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("abortado", "AbortError"))));
    return new Response(JSON.stringify(r.dice), { status: r.estado, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}
