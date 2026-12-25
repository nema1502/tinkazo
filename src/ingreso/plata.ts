/**
 * Mis dólares en Tu cuenta (#854). Los dólares están en la cuenta de siempre de la persona, que se abre entrando otra vez con Google. El
 * saldo de una cuenta que ya es suya se puede leer sin entrar, así que Tu cuenta lo dice si llega. Con lo que no se sabe no dice nada.
 */
import { montoConCentavos } from "../campana/formato";
import type { NetworkName } from "../stellar/config";
import { modoDeRampa } from "../stellar/cuenta-config";
import { stroopsDe } from "../stellar/pagos";
import { mirarCuenta, usdcDeLaRed } from "../stellar/usdc-cuenta";
import { enPlenoMomento } from "./resultado-cerrado";

/** Cuánto vale haber tocado Mis dólares: si entra mucho después, entró para otra cosa. */
const VALE_MS = 10 * 60_000;

/**
 * Los dólares de su cuenta de siempre como se leen, o null si no tiene o no se sabe. Con más de una cuenta tampoco: Mis dólares abre una
 * sola, y ver ahí otro número parece plata que falta. Nunca lanza.
 */
export async function dolaresDe(red: NetworkName, cuentas: readonly string[], idioma: "es" | "en", mirar: typeof mirarCuenta = mirarCuenta): Promise<string | null> {
  const [cuenta, otra] = cuentas;
  if (!cuenta || otra) return null;
  try {
    const usdc = usdcDeLaRed(red);
    const l = await mirar(red, cuenta);
    if (l === "sin-red" || l === "no-existe") return null;
    const linea = l.saldos.find((s) => s.code === usdc.code && s.issuer === usdc.issuer);
    const tiene = linea ? stroopsDe(linea.saldo) : 0n;
    return tiene > 0n ? montoConCentavos(tiene, idioma) : null;
  } catch {
    return null;
  }
}

let dejar: (() => void) | null = null;

/**
 * Quien tocó Mis dólares quiere ver su plata, no la herramienta: cuando entra su cuenta de siempre se le abre. Si volvió a su sesión sin
 * entrar, si está sorteando o si hay otra ventana a la vista, no se abre nada. Con el resultado ya cerrado sí: es cuando más se la mira.
 */
export function abrirLaPlataAlEntrar(ahora: () => number = Date.now): void {
  dejar?.();
  const hasta = ahora() + VALE_MS;
  const alCambiar = (e: Event): void => {
    const quien: unknown = (e as CustomEvent<unknown>).detail;
    // Mientras se entra no hay nadie adentro.
    if (typeof quien !== "string") return;
    dejar?.();
    if (!/^G[A-Z2-7]{55}$/.test(quien) || ahora() > hasta || modoDeRampa() === "apagada") return;
    void import("../ui/saldo")
      .then((m) => {
        if (!enPlenoMomento() && !document.querySelector(".modal-back, .ent-velo, .cuenta-lista")) m.abrirSaldo({ address: quien });
      })
      .catch(() => undefined);
  };
  document.addEventListener("tinkazo:sesion", alCambiar);
  dejar = () => {
    document.removeEventListener("tinkazo:sesion", alCambiar);
    dejar = null;
  };
}
