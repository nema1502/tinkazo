/**
 * La configuración de pagar un pack mandando dólares digitales, aparte de la del QR (`config-qr-pack.ts`): una abre sin la otra. De la otra usa solo
 * la cuenta que cobra, su llave y el XLM que se guarda. No pide nada del proveedor.
 *
 * Pide `PACKS_DEPOSITO = "1"`, la red principal, las altas, la huella prendida, algún pack en `PACKS` y todo lo de abajo bien escrito. Si falta
 * algo queda cerrada entera. Lo que falta va en `falta`, con nombres fijos y sin valores. `mira`: si se puede terminar lo que ya se empezó.
 */
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { direccionBienEscrita, mismaCuenta } from "../../../../src/cuenta-para-pagar/direccion";
import type { Config } from "../config";
import { type EnvQrPack, leerGuardar, leerPiloto } from "./config-qr-pack";
import { cuentaDeLaLlave } from "./firma-cobro";
import { TECHO_QUE_SE_PONE } from "./lector-cobro";
import { aMillonesimas, unidades } from "./proveedor";

export interface EnvDeposito {
  /** La llave de paso: solo `1` lo abre. */
  PACKS_DEPOSITO?: string;
  /** Quiénes pueden: personas de la huella (`v1:…`) separadas por coma, o la palabra `todos`. Vacía: nadie. */
  PACKS_DEPOSITO_PILOTO?: string;
  /** Hasta cuántos dólares ponemos nosotros cuando la app de quien paga descuenta su comisión. Vacía: 0.25. Con 0 se pide lo que falta. Nunca más de 0.50. */
  PACKS_DEPOSITO_PERDONA?: string;
  /** Con cuántos dólares en la caja de Base se cierra el depósito por Base hasta vaciarla. Vacía: 200. */
  PACKS_DEPOSITO_CAJA_TOPE?: string;
}

export interface ConfigDeposito {
  activa: boolean;
  mira: boolean;
  piloto: ReadonlySet<string> | "todos";
  /** En millonésimas de dólar. */
  perdona: number;
  cajaTope: number;
  guardar: ReadonlyMap<string, number>;
  falta: string[];
}

export const PERDONA_POR_DEFECTO = "0.25";
export const CAJA_TOPE_POR_DEFECTO = "200";
const CAJA_TOPE_MAXIMO = 100_000;

export function leerConfigDeposito(env: EnvDeposito & EnvQrPack, cfg: Pick<Config, "red" | "altas" | "packs" | "llave">): ConfigDeposito {
  const de = (v: string | undefined) => (v ?? "").trim();
  const pedida = env.PACKS_DEPOSITO === "1";
  const falta: string[] = [];
  if (cfg.red !== "mainnet" || !cfg.altas) falta.push("altas");
  if (!cfg.llave.activa) falta.push("huella");
  const escrita = de(env.PACKS_QR_CUENTA_COBRO);
  if (!direccionBienEscrita(escrita) || mismaCuenta(escrita, CAJA)) falta.push("cuenta-cobro");
  else if (cuentaDeLaLlave(de(env.PACKS_QR_LLAVE_COBRO)) !== escrita.toLowerCase()) falta.push("llave-cobro");
  const texto = de(env.PACKS_DEPOSITO_PERDONA) || PERDONA_POR_DEFECTO;
  const u = unidades(texto);
  const perdona = u === null ? -1 : aMillonesimas(u);
  if (perdona < 0 || perdona > TECHO_QUE_SE_PONE) falta.push("perdona");
  const mira = falta.length === 0;
  const tope = de(env.PACKS_DEPOSITO_CAJA_TOPE) || CAJA_TOPE_POR_DEFECTO;
  const cajaTope = /^\d{1,6}$/.test(tope) ? Number(tope) : 0;
  if (cajaTope < 1 || cajaTope > CAJA_TOPE_MAXIMO) falta.push("caja-tope");
  if (!cfg.packs.length) falta.push("packs");
  const piloto = leerPiloto(de(env.PACKS_DEPOSITO_PILOTO));
  if (piloto === null) falta.push("piloto");
  const guardar = leerGuardar(de(env.PACKS_XLM_GUARDAR), cfg.packs);
  if (guardar === null) falta.push("guardar");
  return {
    activa: pedida && falta.length === 0,
    mira,
    piloto: piloto ?? new Set(),
    perdona: Math.max(0, perdona),
    cajaTope: cajaTope * 1_000_000,
    guardar: guardar ?? new Map(),
    falta: pedida ? falta : [],
  };
}
