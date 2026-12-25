/**
 * La cuenta de los dólares de quien está adentro con la sesión propia, abierta aparte (#725): la página sigue en su sesión y no cambia nada
 * de lo que se ve. Así, al terminar de comprar, la persona está donde estaba. También es el primer paso de Mis dólares (`plata.ts`), que
 * recién con la cuenta abierta y comprobada la pone en la página.
 *
 * Los dólares viven en su cuenta de siempre, de Google o de correo. Si quedó una abierta en este navegador se retoma sin ninguna ventana. Si
 * no hay, o la que hay no es suya, se abre la de Google. En los dos casos tiene que ser suya (`deQuienEs`): con otra no se paga ni se
 * muestra nada.
 *
 * Una cuenta se cierra solo si se leyó su correo y es de otra persona. Si algo no contesta (la cuenta, o su correo, que llega aparte), queda
 * como está y cada toque la vuelve a pedir, con su correo: puede ser de correo, y con Google no se vuelve a entrar en esa.
 *
 * Acá no se arma ni se firma nada.
 */
import { network } from "../stellar/config";
import { leerMarcaPollar } from "../stellar/pollar-config";
import { haySesionDelKitGuardada } from "../stellar/pollar-guardado";
import { saveSessionKind } from "../stellar/session-store";
import type { AlAbrirLaCuenta, CuentaDeLosDolares } from "../ui/comprar";
import { soltarLaGuardada, soltarLaGuardadaSiEstaLibre } from "../ui/cuenta-que-paga";
import { deQuienEs } from "./la-de-los-dolares";

/** Lo que hace falta de la billetera del proveedor. */
export interface BilleteraDeLosDolares {
  restore(o?: { ventanaMs?: number }): Promise<string | null>;
  /** El correo de la ya retomada no llegó y nada lo está trayendo: lo vuelve a pedir. Con el correo, o en camino, no hace nada. */
  pedirElCorreoOtraVez(o?: { ventanaMs?: number }): Promise<string | null>;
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

/** Cuánto se espera la cuenta guardada en cada toque. */
export const TOPE_DE_LA_GUARDADA_MS = 8_000;

/** Quedó una cuenta del proveedor abierta en este navegador, de Google o de correo. Nunca lanza. */
export function quedoUnaGuardada(): boolean {
  try {
    return haySesionDelKitGuardada() && leerMarcaPollar(localStorage, network.name) !== null;
  } catch {
    return false;
  }
}

/** `traer` baja la billetera del proveedor: quien llama la pide antes del toque, así Google se abre en el mismo toque. */
export function misDolaresAparte(q: QuienCompra, traer: () => Promise<BilleteraDeLosDolares>, pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): CuentaDeLosDolares {
  /** La que ya se abrió en esta ventana: probar de nuevo no la vuelve a pedir. */
  let abierta: string | null = null;
  /** La guardada es de otra persona: la próxima vez, la ventana de Google. */
  let esAjena = false;

  /** Si es suya, queda abierta. Quien nunca tuvo dólares no tiene ninguna anotada: vale la del mismo correo. `null` si es de otra persona. */
  async function siEsSuya(cuenta: string, w: BilleteraDeLosDolares): Promise<AlAbrirLaCuenta | null> {
    const es = await deQuienEs({ cuenta, cuentas: q.cuentas, correo: q.correo, suCorreo: () => w.profile()?.mail ?? null, pausa });
    if (es === "de-otra") return null;
    if (es === "no-se-sabe") return { que: "sin-red" };
    q.alConfirmar?.(cuenta);
    return { que: "cuenta", cuenta: (abierta = cuenta) };
  }

  const conVentana = (): boolean => abierta === null && (esAjena || !quedoUnaGuardada());

  return {
    conVentana,
    async abrir(): Promise<AlAbrirLaCuenta> {
      if (abierta) return { que: "cuenta", cuenta: abierta };
      const google = conVentana();
      // Con una guardada de otra persona, el proveedor la devolvería sin preguntar: se cierra antes, en el acto y sin esperar nada. Si la usa
      // otra pestaña no se le corta lo que hace.
      if (google && !soltarLaGuardadaSiEstaLibre()) return { que: "ocupada" };
      try {
        const w = await traer();
        if (!google) {
          const tope = { ventanaMs: TOPE_DE_LA_GUARDADA_MS };
          let guardada = await w.restore(tope).catch(() => null);
          // Si no se sabe que es suya, hace falta su correo, y esperarlo no alcanza: puede que nadie lo haya pedido.
          if (guardada && !q.cuentas().includes(guardada)) guardada = await w.pedirElCorreoOtraVez(tope).catch(() => null);
          // No contestó. Si en cambio ya no vale, el proveedor la olvidó, y sigue la ventana de Google.
          if (!guardada) return { que: quedoUnaGuardada() ? "sin-red" : "elegir" };
          const suya = await siEsSuya(guardada, w);
          esAjena = suya === null;
          return suya ?? { que: "elegir" };
        }
        const cuenta = await w.connect();
        // La que era de otra persona ya no está: si de esta no se llega a saber de quién es, se la vuelve a pedir y no se la cierra.
        esAjena = false;
        // Queda anotado que hay una cuenta del proveedor abierta en este navegador: Salir también la cierra.
        saveSessionKind("google", network.name);
        const suya = await siEsSuya(cuenta, w);
        // La de otra persona se cierra, así la próxima vez Google vuelve a preguntar.
        if (!suya) soltarLaGuardada();
        return suya ?? { que: "otra" };
      } catch (e) {
        const motivo = e instanceof Error ? e.message : "";
        if (motivo === "popup-blocked") return { que: "bloqueada" };
        // Un Salir que espera a que otra pestaña termine: hasta entonces no se entra con ninguna.
        if (motivo === "salir-pendiente") return { que: "ocupada" };
        return { que: ["popup-closed", "login-cancelled", "account-wait-cancelled"].includes(motivo) ? "cerrada" : "sin-red" };
      }
    },
  };
}
