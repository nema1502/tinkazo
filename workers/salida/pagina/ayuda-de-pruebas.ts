/**
 * Una persona con su huella, la cuenta que nació con ella, el servicio gratis y otra billetera, todo de mentira, para las pruebas de la página. La
 * red es la de `src/dolares/ayuda-de-pruebas.ts`, y acá se le enseña a mirar la firma como la mira la cuenta de verdad. No entra en ningún armado.
 */
import { p256 } from "@noble/curves/nist.js";
import { Keypair, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk/base";
import { Mundo } from "../../../src/dolares/ayuda-de-pruebas";
import type { Fuentes } from "../../../src/dolares/leer";
import { leerAutorizacion } from "../../../src/dolares/revisar";
import { aBase64url } from "../../../src/llave/contrato-portero";
import { comprobarAsercion, credencialesDe, firmanteExterno, mapaCon, ORDEN_P256, resumenDeEntrada } from "../../../src/llave/firma";
import { direccionDeLaLlave } from "../../../src/llave/nacimiento";
import { usuarioConCuenta } from "../../../src/llave/numero-de-usuario";
import { ErrorDeHuella, type PedidoDeHuella, type RazonDeHuella, type Toque } from "./huella";
import type { Lugar } from "./lugar";
import { lugarDePrueba } from "./lugares";
import type { BilleteraDelNavegador } from "./pagar";

const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
export const concatenar = (...partes: Uint8Array[]): Uint8Array => Uint8Array.from(partes.flatMap((p) => [...p]));
const hexDe = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

export const ORIGEN = "http://localhost:5190";
export const DESPLEGADOR = Keypair.fromRawEd25519Seed(hash(texto("salida-desplegador"))).publicKey();
export const LUGAR: Lugar = lugarDePrueba(DESPLEGADOR, ORIGEN);

function enteroDer(n: bigint): Uint8Array {
  const h = n.toString(16), b = Uint8Array.from((h.length % 2 ? `0${h}` : h).match(/../g) ?? [], (x) => parseInt(x, 16));
  return (b[0] ?? 0) & 0x80 ? concatenar(Uint8Array.of(0), b) : b;
}

/** Un aparato con su huella. `sumadoA`: nació para abrir la cuenta de otro aparato, y trae guardada su dirección. */
export class Aparato {
  readonly credencial: Uint8Array;
  readonly llave: Uint8Array;
  readonly usuario: Uint8Array;
  /** Cada vez que se pidió, en orden: con qué credencial. */
  pedidos: (Uint8Array | null)[] = [];
  /** Lo próximo que contesta en vez de firmar. */
  falla: RazonDeHuella | "nunca" | null = null;
  rpId = LUGAR.rpId;
  origen = ORIGEN;
  readonly #secreta: Uint8Array;

  constructor(nombre: string, sumadoA: string | null = null) {
    this.#secreta = hash(texto(`secreta-${nombre}`));
    this.llave = p256.getPublicKey(this.#secreta, false);
    this.credencial = hash(texto(`credencial-${nombre}`)).slice(0, 20);
    const azar = hash(texto(`usuario-${nombre}`)).slice(0, 16);
    this.usuario = sumadoA ? usuarioConCuenta(sumadoA, azar) : azar;
  }

  /** La cuenta que nació con esta huella. */
  get cuenta(): string {
    return direccionDeLaLlave({ desplegador: DESPLEGADOR, credencial: this.credencial, llave: this.llave, passphrase: LUGAR.dolares.passphrase });
  }
  get firmante(): xdr.ScVal {
    return firmanteExterno(LUGAR.cuenta.verificador, this.llave, this.credencial);
  }

  /** Firma como un aparato de verdad. Con `sAlto`, la otra forma de la misma firma, que también dan. */
  firmar(desafio: Uint8Array, sAlto = false): Toque {
    const authenticatorData = concatenar(hash(texto(this.rpId)), Uint8Array.of(0x05), Uint8Array.of(0, 0, 0, 0));
    const clientDataJSON = texto(JSON.stringify({ type: "webauthn.get", challenge: aBase64url(desafio), origin: this.origen, crossOrigin: false }));
    const firma = p256.Signature.fromBytes(p256.sign(concatenar(authenticatorData, hash(clientDataJSON)), this.#secreta, { prehash: true, lowS: true }));
    const r = enteroDer(firma.r), s = enteroDer(sAlto ? ORDEN_P256 - firma.s : firma.s);
    const der = concatenar(Uint8Array.of(0x30, 4 + r.length + s.length, 0x02, r.length), r, Uint8Array.of(0x02, s.length), s);
    return { credencial: this.credencial, authenticatorData, clientDataJSON, der, usuario: this.usuario };
  }

  readonly pedir = (p: PedidoDeHuella): Promise<Toque> => {
    this.pedidos.push(p.credencial ?? null);
    const { falla } = this;
    this.falla = null;
    if (falla === "nunca") return new Promise((_, no) => p.senal.addEventListener("abort", () => no(new ErrorDeHuella("cerrada"))));
    return falla ? Promise.reject(new ErrorDeHuella(falla)) : Promise.resolve(this.firmar(p.desafio, this.pedidos.length % 2 === 0));
  };
}

/** La cuenta mira la firma: que la regla que nombra exista, que la llave sea la de esa regla, y que haya firmado justo eso. */
export function comoLaCuenta(mundo: Mundo, l: Lugar = LUGAR): (e: xdr.SorobanAuthorizationEntry) => Promise<boolean> {
  return async (e) => {
    const c = credencialesDe(e)?.credenciales, a = leerAutorizacion(l.dolares, e);
    const [reglas, firmantes] = mapaCon(c?.signature, ["context_rule_ids", "signers"]) ?? [];
    const regla = reglas?.type === "scvVec" && reglas.vec?.length === 1 && reglas.vec[0]?.type === "scvU32" ? reglas.vec[0].u32 : -1;
    const unico = firmantes?.type === "scvMap" && firmantes.map?.length === 1 ? firmantes.map[0] : undefined;
    if (!a || !unico || unico.val.type !== "scvBytes" || unico.key.type !== "scvVec" || unico.key.vec?.[2]?.type !== "scvBytes") return false;
    const suyos = mundo.cuentas.get(a.llamada.cuenta)?.reglas.get(regla) ?? [];
    if (!suyos.some((s) => hexDe(s.toXdr()) === hexDe(unico.key.toXdr()))) return false;
    const partes = mapaCon(xdr.ScVal.fromXdr(unico.val.bytes.toBytes()), ["authenticator_data", "client_data", "signature"])?.map((v) => (v.type === "scvBytes" ? Uint8Array.from(v.bytes.toBytes()) : new Uint8Array()));
    if (!partes) return false;
    const [authenticatorData, clientDataJSON, firma] = partes as [Uint8Array, Uint8Array, Uint8Array];
    const { resumen } = resumenDeEntrada(e, a.hasta, l.dolares.passphrase, [regla]);
    return (await comprobarAsercion({ authenticatorData, clientDataJSON, firma }, { desafio: resumen, rpId: l.rpId, origenes: [ORIGEN], llave: unico.key.vec[2].bytes.toBytes().slice(0, 65) })).ok;
  };
}

/** Nace la cuenta de un aparato, con estos dólares adentro. */
export function nacer(mundo: Mundo, a: Aparato, dolares: bigint): string {
  mundo.cuentas.set(a.cuenta, { codigo: LUGAR.cuenta.codigoCuenta, reglas: new Map([[0, [a.firmante]]]) });
  mundo.saldos.set(a.cuenta, dolares);
  return a.cuenta;
}

/** El servicio gratis. `llaves`: cuántos envíos le quedan a cada llave que dio. */
export class GratisDeMentira {
  estado: "anda" | "caido" | "sordo" | "lleno" | "cortado" | "miente" | "miente-el-comprobante" | "dice-que-no" = "anda";
  /** Cuántos envíos paga cada llave antes de llegar a su tope. */
  tope = Number.POSITIVE_INFINITY;
  llaves = new Map<string, number>();
  recibio: string[] = [];
  readonly #mundo: Mundo;
  readonly #direccion: string;

  constructor(mundo: Mundo, direccion = LUGAR.gratis) {
    this.#mundo = mundo;
    this.#direccion = direccion;
  }

  /** Lo que contesta, o null si esa dirección no es suya. */
  async contestar(direccion: string, cuerpo: string | null, llave: string | null): Promise<{ estado: number; dice: unknown } | "corte" | null> {
    if (direccion !== this.#direccion && direccion !== `${this.#direccion}/gen`) return null;
    if (this.estado === "caido") return "corte";
    if (direccion.endsWith("/gen")) {
      const nueva = `llave-${this.llaves.size + 1}-de-mentira`;
      this.llaves.set(nueva, this.tope);
      return { estado: 201, dice: { apiKey: nueva } };
    }
    const no = (code: string, estado = 400): { estado: number; dice: unknown } => ({ estado, dice: { success: false, data: { code }, error: code } });
    const queda = this.llaves.get(llave ?? "");
    // Sin permiso para navegadores, como el de verdad: la página lo ve como un corte.
    if (queda === undefined) return "corte";
    if (queda <= 0) return no("FEE_LIMIT_EXCEEDED", 429);
    // Da la llave, y cada envío se corta antes de llegar.
    if (this.estado === "sordo") return "corte";
    if (this.estado === "lleno") return no("POOL_CAPACITY", 503);
    if (this.estado === "dice-que-no") return no("SIMULATION_FAILED");
    const { params } = JSON.parse(cuerpo ?? "{}") as { params: { func: string; auth: string[] } };
    this.recibio.push(cuerpo ?? "");
    if (this.estado === "miente") return { estado: 200, dice: { success: true, data: { transactionId: "x", hash: "ab".repeat(32), status: "confirmed" }, error: null } };
    this.llaves.set(llave ?? "", queda - 1);
    try {
      const h = await this.#mundo.correr(xdr.HostFunction.fromXdr(params.func, "base64"), params.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, "base64")), true);
      // Lo mandó, y la conexión se cortó antes de contestar.
      if (this.estado === "cortado") return "corte";
      return { estado: 200, dice: { success: true, data: { transactionId: "x", hash: this.estado === "miente-el-comprobante" ? "ab".repeat(32) : h, status: "confirmed" }, error: null } };
    } catch {
      return no("SIMULATION_FAILED");
    }
  }
}

/** Las fuentes de la página contra el mundo y el servicio de mentira. */
export function fuentesDe(mundo: Mundo, gratis: GratisDeMentira): Fuentes {
  const juntos = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const llave = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? null;
    const r = await gratis.contestar(String(entrada), typeof init?.body === "string" ? init.body : null, llave);
    if (r === "corte") throw new TypeError("Failed to fetch");
    return r ? Response.json(r.dice, { status: r.estado }) : mundo.fetch(entrada, init);
  }) as typeof fetch;
  return { red: mundo.red, circle: mundo.circle, fetch: juntos, topeMs: 60, pausaMs: 1, pacienciaMs: 1, colgados: new Set() };
}

/** Otra billetera en el navegador, con su cuenta. `firmaCon`: la cuenta que de verdad tiene abierta. */
export function billeteraDeMentira(o: { cuenta?: Keypair; firmaCon?: Keypair; red?: string; dice?: "si" | "no" | "no-esta"; cambia?: (sobre: string) => string } = {}): BilleteraDelNavegador & { vio: string[] } {
  const cuenta = o.cuenta ?? Keypair.fromRawEd25519Seed(hash(texto("salida-varial"))), vio: string[] = [];
  return {
    vio,
    isConnected: () => Promise.resolve({ isConnected: o.dice !== "no-esta" }),
    requestAccess: () => Promise.resolve(o.dice === "no" ? { address: "", error: { code: -4 } } : { address: cuenta.publicKey() }),
    getNetwork: () => Promise.resolve({ networkPassphrase: o.red ?? LUGAR.dolares.passphrase }),
    signTransaction: (sobre) => {
      vio.push(sobre);
      const t = TransactionBuilder.fromXDR(o.cambia ? o.cambia(sobre) : sobre, LUGAR.dolares.passphrase);
      t.sign(o.firmaCon ?? cuenta);
      return Promise.resolve({ signedTxXdr: t.toXDR() });
    },
  };
}
