/**
 * De una sola huella a la cuenta, sin preguntarle a Tinkazo cuál es.
 *
 * Una firma de la huella no dice con qué llave se hizo, pero de ella salen dos llaves públicas posibles, y una es la buena. Con cada una se calcula
 * la dirección que tendría su cuenta. La que existe en la red con nuestro código es la suya.
 *
 * En un aparato que se sumó después, la dirección no sale de su llave, porque la cuenta nació con la del primero. Una llave sumada la tiene que traer
 * guardada desde que nace, con la forma de `src/llave/numero-de-usuario.ts`. Ahí lo que se busca es cuál de las reglas de esa cuenta es la suya. Sumar
 * aparatos todavía no existe: hoy ninguna llave nace así.
 *
 * Un servidor que miente puede mostrar otra cuenta, u otra regla. No se pierde nada, porque lo que se firme no entra, y ahí se busca de nuevo sin lo que
 * ya no sirvió (`descartadas`): así uno solo no alcanza para dejar a alguien sin su plata.
 */
import { p256 } from "@noble/curves/nist.js";
import { hash, xdr } from "@stellar/stellar-sdk/base";
import { cuentasSegun, llamadaDeLectura, primeroElQueAnda, probarEn, SinRespuesta, type Fuentes } from "../../../src/dolares/leer";
import { derA64, firmanteExterno } from "../../../src/llave/firma";
import { direccionDeLaLlave } from "../../../src/llave/nacimiento";
import { cuentaDelUsuario } from "../../../src/llave/numero-de-usuario";
import type { Toque } from "./huella";
import type { Lugar } from "./lugar";

/** Una cuenta que esta huella abre: su dirección, su llave y con qué regla de la cuenta firma. */
export interface Abierta {
  cuenta: string;
  llave: Uint8Array;
  credencial: Uint8Array;
  regla: number;
}

export type Encontrada =
  /** `solo`: que esa cuenta existe lo dice un servidor, y el otro no. */
  | { estado: "abre"; quien: Abierta; solo?: true }
  /** La cuenta está, y esta huella no es una de las que la abren. */
  | { estado: "no-abre" }
  /** Los dos servidores dicen que no hay ninguna. */
  | { estado: "sin-cuenta" }
  | { estado: "no-se-sabe" };

/** Las llaves públicas con que se pudo hacer esta firma, en 65 bytes. Son dos, y muy rara vez más. */
export function llavesPosibles(t: Pick<Toque, "authenticatorData" | "clientDataJSON" | "der">): Uint8Array[] {
  const cliente = hash(t.clientDataJSON);
  const firmado = new Uint8Array(t.authenticatorData.length + cliente.length);
  firmado.set(t.authenticatorData, 0);
  firmado.set(cliente, t.authenticatorData.length);
  const resumen = hash(firmado);
  const compacta = p256.Signature.fromBytes(derA64(t.der));
  return [0, 1, 2, 3].flatMap((cual) => {
    try {
      return [compacta.addRecoveryBit(cual).recoverPublicKey(resumen).toBytes(false)];
    } catch {
      return [];
    }
  });
}

const campoDe = (v: xdr.ScVal, nombre: string): xdr.ScVal | undefined => (v.type === "scvMap" ? v.map?.find((e) => e.key.type === "scvSymbol" && e.key.value === nombre)?.val : undefined);
const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Si una regla deja hacer cualquier cosa con una sola llave, y cuál de estas es. Una regla con más firmantes, que vence o para otra cosa, no sirve. */
function cualAbre(regla: xdr.ScVal, firmantes: readonly Uint8Array[]): number {
  const tipo = campoDe(regla, "context_type"), vence = campoDe(regla, "valid_until"), quienes = campoDe(regla, "signers");
  if (tipo?.type !== "scvVec" || tipo.vec?.length !== 1 || tipo.vec[0]?.type !== "scvSymbol" || tipo.vec[0].value !== "Default" || vence?.type !== "scvVoid") return -1;
  const unico = quienes?.type === "scvVec" && quienes.vec?.length === 1 ? quienes.vec[0]?.toXdr() : undefined;
  return unico ? firmantes.findIndex((f) => iguales(f, unico)) : -1;
}

/** Cuántos números de regla se miran de más: uno que se sacó deja su hueco, y los números no se repiten. */
const HUECOS = 24;
const REGLA_QUE_NO_ESTA = /Error\(Contract, #3000\)/;

async function reglaEn(f: Fuentes, servidor: string, cuenta: string, firmantes: readonly Uint8Array[]): Promise<{ regla: number; cual: number } | "ninguna"> {
  const leer = async (regla: number): Promise<number | "no-esta"> => {
    const p = await probarEn(f, servidor, llamadaDeLectura(cuenta, "get_context_rule", [xdr.ScVal.scvU32(regla)]));
    if (p.salio) return cualAbre(p.retorno, firmantes);
    if (REGLA_QUE_NO_ESTA.test(p.error)) return "no-esta";
    throw new SinRespuesta("regla");
  };
  // Casi siempre es la primera, la de la huella con que nació la cuenta.
  const primera = await leer(0);
  if (primera !== "no-esta" && primera >= 0) return { regla: 0, cual: primera };
  const total = await probarEn(f, servidor, llamadaDeLectura(cuenta, "get_context_rules_count"));
  if (!total.salio || total.retorno.type !== "scvU32") throw new SinRespuesta("reglas");
  let faltan = total.retorno.u32 - (primera === "no-esta" ? 0 : 1);
  for (let regla = 1; faltan > 0 && regla <= total.retorno.u32 + HUECOS; regla++) {
    const cual = await leer(regla);
    if (cual === "no-esta") continue;
    faltan--;
    if (cual >= 0) return { regla, cual };
  }
  return "ninguna";
}

/** Lo que ya se probó y la cuenta no aceptó. */
export type Descartada = Pick<Abierta, "cuenta" | "regla">;
const yaSeProbo = (d: readonly Descartada[], cuenta: string, regla: number): boolean => d.some((x) => x.cuenta === cuenta && x.regla === regla);

/** Con qué regla abre la cuenta alguna de estas llaves, según el primer servidor que diga una que no se probó. */
async function quienAbre(f: Fuentes, l: Lugar, cuenta: string, credencial: Uint8Array, llaves: readonly Uint8Array[], descartadas: readonly Descartada[]): Promise<Encontrada> {
  const firmantes = llaves.map((llave) => firmanteExterno(l.cuenta.verificador, llave, credencial).toXdr());
  let dijeronQueNo = 0;
  for (const servidor of primeroElQueAnda(f)) {
    try {
      const r = await reglaEn(f, servidor, cuenta, firmantes);
      if (r !== "ninguna" && !yaSeProbo(descartadas, cuenta, r.regla)) return { estado: "abre", quien: { cuenta, credencial, llave: llaves[r.cual] as Uint8Array, regla: r.regla } };
      dijeronQueNo++;
    } catch (e) {
      if (!(e instanceof SinRespuesta)) throw e;
    }
  }
  return { estado: dijeronQueNo === l.dolares.servidores.length ? "no-abre" : "no-se-sabe" };
}

/**
 * La cuenta que abre esta huella. `dada` es la dirección que escribió la persona, para cuando la suya no sale de la llave: se comprueba igual que
 * las demás, así que escribir la de otro no abre nada. Entre varias va primero la que confirman los dos servidores.
 */
export async function encontrarCuenta(f: Fuentes, l: Lugar, t: Toque, dada: string | null = null, descartadas: readonly Descartada[] = []): Promise<Encontrada> {
  const llaves = llavesPosibles(t);
  const deLaLlave = llaves.map((llave) => direccionDeLaLlave({ desplegador: l.desplegador, credencial: t.credencial, llave, passphrase: l.dolares.passphrase }));
  const guardada = cuentaDelUsuario(t.usuario);
  const posibles = dada ? [dada] : [...(guardada ? [guardada] : []), ...deLaLlave];
  const dicen = await cuentasSegun(f, posibles, l.cuenta.codigoCuenta);
  const votos = (i: number): number => (dicen[i] ?? []).filter((d) => d === "esta").length;
  const suyas = posibles.map((_, i) => i).filter((i) => votos(i) > 0).sort((a, b) => votos(b) - votos(a));
  let falta = false;
  for (const i of suyas) {
    const cuenta = posibles[i] as string, solo = votos(i) === 1 ? { solo: true as const } : {};
    const abre = await quienAbre(f, l, cuenta, t.credencial, llaves, descartadas);
    if (abre.estado === "abre") return { ...abre, ...solo };
    if (abre.estado !== "no-se-sabe") continue;
    // La dirección salió de esta llave, y por eso la cuenta es suya aunque nadie haya contestado sus reglas: se sigue con la de nacimiento.
    const cual = deLaLlave.indexOf(cuenta);
    if (cual >= 0 && !yaSeProbo(descartadas, cuenta, 0)) return { estado: "abre", quien: { cuenta, credencial: t.credencial, llave: llaves[cual] as Uint8Array, regla: 0 }, ...solo };
    falta = true;
  }
  if (suyas.length > 0) return { estado: falta ? "no-se-sabe" : "no-abre" };
  if (dicen.every((d) => d.every((x) => x === "no-esta"))) return { estado: "sin-cuenta" };
  // Donde alguno vio otra cosa no está la suya. Donde falta una respuesta, puede estar.
  return { estado: dicen.some((d) => !d.includes("otra") && d.includes("no-se-sabe")) ? "no-se-sabe" : "no-abre" };
}
