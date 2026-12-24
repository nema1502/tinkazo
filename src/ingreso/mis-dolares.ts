/**
 * La cuenta de los dólares de quien está adentro con la sesión propia, abierta aparte (#725): la página sigue en su sesión y no cambia nada
 * de lo que se ve. Así, al terminar de comprar, la persona está donde estaba.
 *
 * Los dólares viven en su cuenta de Google de siempre. Si quedó abierta en este navegador se retoma sin ninguna ventana. Si no, se abre la de
 * Google, y tiene que ser la suya: una de sus cuentas de antes, o la del mismo correo con que entró. Con otra no se paga nada, y esa se
 * cierra en el acto, así la próxima vez Google vuelve a preguntar.
 *
 * Acá no se arma ni se firma nada.
 */
import { network } from "../stellar/config";
import { saveSessionKind } from "../stellar/session-store";
import type { AlAbrirLaCuenta, CuentaDeLosDolares } from "../ui/comprar";
import { hayLaQuePaga, soltarLaGuardada } from "../ui/cuenta-que-paga";
import { esDeLaPersona } from "./la-de-los-dolares";

/** Lo que hace falta de la billetera del proveedor. */
export interface BilleteraDeLosDolares {
  restore(o?: { ventanaMs?: number }): Promise<string | null>;
  connect(): Promise<string>;
  profile(): { mail: string } | null;
}

export interface QuienCompra {
  /** Las direcciones de sus cuentas de antes, según el servicio. Se leen al usarlas: pueden llegar después. */
  cuentas: () => readonly string[];
  correo: string;
  /** La cuenta que se abrió es suya: la próxima vez ya se sabe. */
  alConfirmar?: (cuenta: string) => void;
}

/** Cuánto se espera la cuenta guardada: si no contesta, se abre Google con otro toque. */
export const TOPE_DE_LA_GUARDADA_MS = 8_000;
export function misDolaresAparte(q: QuienCompra, w: BilleteraDeLosDolares, pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): CuentaDeLosDolares {
  /** La que ya se abrió en esta ventana: probar de nuevo no la vuelve a pedir. */
  let abierta: string | null = null;
  /** La guardada no sirvió: la próxima vez, la ventana de Google. */
  let sinGuardada = false;

  // Quien nunca tuvo dólares no tiene ninguna anotada: vale la del mismo correo.
  const esSuya = (cuenta: string): Promise<boolean> => esDeLaPersona({ cuenta, cuentas: q.cuentas(), correo: q.correo, suCorreo: () => w.profile()?.mail ?? "", pausa });

  const conVentana = (): boolean => abierta === null && (sinGuardada || q.cuentas().length === 0 || !hayLaQuePaga());

  return {
    conVentana,
    async abrir(): Promise<AlAbrirLaCuenta> {
      if (abierta) return { que: "cuenta", cuenta: abierta };
      if (!conVentana()) {
        const guardada = await w.restore({ ventanaMs: TOPE_DE_LA_GUARDADA_MS }).catch(() => null);
        if (guardada && q.cuentas().includes(guardada)) return { que: "cuenta", cuenta: (abierta = guardada) };
        sinGuardada = true;
        return { que: "elegir" };
      }
      // Con una guardada, el proveedor la devuelve sin preguntar: puede ser de otra persona de esta compu. Es en el acto, sin esperar nada.
      soltarLaGuardada();
      try {
        const cuenta = await w.connect();
        // Queda anotado que hay una cuenta del proveedor abierta en este navegador: Salir también la cierra.
        saveSessionKind("google", network.name);
        if (await esSuya(cuenta)) {
          q.alConfirmar?.(cuenta);
          return { que: "cuenta", cuenta: (abierta = cuenta) };
        }
        soltarLaGuardada();
        return { que: "otra" };
      } catch (e) {
        const motivo = e instanceof Error ? e.message : "";
        if (motivo === "popup-blocked") return { que: "bloqueada" };
        return { que: ["popup-closed", "login-cancelled", "account-wait-cancelled"].includes(motivo) ? "cerrada" : "sin-red" };
      }
    },
  };
}
