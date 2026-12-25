/**
 * El vestidor en el celular de quien se anotó y espera el sorteo: un botón, que abre el mismo de Tu cuenta. Nunca aparece solo. Lo elegido
 * queda en este celular y viaja a la sala, que lo comprueba por su cuenta (`workers/sala/src/personaje.ts`). Se elige con la lista abierta, y
 * cuándo se ofrece lo sabe `en-la-campana.ts`.
 */
import "./en-el-celular.css";
import type { Cuenta, Ropero } from "./puesto";
import { elDeLaCuenta, elPuesto } from "./registro";
import { dice } from "./textos";
import { getLang } from "../idioma";
import type { Llego } from "../sala/personaje";

export interface DelCelular {
  /** Con qué se guarda en este celular, y el nombre con que se anotó. `null` mientras no se sepa. */
  readonly quien: () => Cuenta | null;
  readonly mandar: (codigo: string) => Promise<Llego>;
  /** Eligió: quien muestra su personaje lo dibuja de nuevo. */
  readonly alCambiar: (codigo: string) => void;
}

/** Cuánto se espera antes de mandarlo otra vez, si la sala no contestó. */
export const OTRA_VEZ_MS: readonly number[] = [3_000, 10_000, 30_000, 60_000];

/** Con qué se guarda lo elegido en esta sala. Lleva una marca de la llave y no la llave: quien use después este celular tiene otra. */
export const enEstaSala = (sala: string, llave: string): string => `sala.${sala}.${([...llave].reduce((n, c) => (Math.imul(n, 31) + (c.codePointAt(0) ?? 0)) | 0, 7) >>> 0).toString(36)}`;

export function ropero(d: DelCelular): Ropero {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "vst-entrada vst-en-la-sala";
  b.textContent = dice("vestir");
  let abierto: AbortController | null = null, envio = 0, idioma = getLang(), falta: string | null = null;

  const mandar = async (codigo: string): Promise<void> => {
    const este = ++envio;
    falta = codigo;
    for (const ms of [...OTRA_VEZ_MS, 0]) {
      const llego = await d.mandar(codigo);
      // Mientras tanto eligió otro, o se está mandando de nuevo: vale el último.
      if (este !== envio) return;
      if (llego !== "otra-vez") falta = null;
      if (llego !== "otra-vez" || !ms) return;
      await new Promise((listo) => setTimeout(listo, ms));
      if (este !== envio) return;
    }
  };
  /** Volvió la señal, o la persona a la página: lo que no había llegado se manda enseguida. */
  const deNuevo = (): void => void (falta !== null && !document.hidden && mandar(falta));
  addEventListener("online", deNuevo);
  document.addEventListener("visibilitychange", deNuevo);
  const abrir = async (): Promise<void> => {
    const quien = d.quien();
    if (abierto || !quien) return;
    const { signal } = (abierto = new AbortController());
    b.setAttribute("aria-busy", "true");
    // Si tarda, dice que está en camino. Con la conexión buena no llega a verse.
    const reloj = setTimeout(() => void (b.textContent = dice("abriendo")), 250);
    try {
      const { abrirVestidor } = await import("./ventana");
      clearTimeout(reloj);
      b.textContent = dice("vestir");
      if (signal.aborted || !b.isConnected) return;
      b.focus({ preventScroll: true });
      const antes = elDeLaCuenta(quien);
      if (!(await abrirVestidor(quien, undefined, signal))) return;
      const codigo = elPuesto();
      // Con lo mismo que ya tenía no se dibuja nada de nuevo: puede estar por empezar la cuenta regresiva.
      if (codigo !== antes) d.alCambiar(codigo);
      void mandar(codigo);
    } catch (e) {
      console.warn("[vestidor] no se abrió", e);
      b.textContent = dice("noAbrio");
    } finally {
      clearTimeout(reloj);
      abierto = null;
      b.removeAttribute("aria-busy");
    }
  };
  b.addEventListener("click", () => void abrir());
  const decir = (): void => {
    if (idioma === getLang()) return;
    idioma = getLang();
    b.textContent = dice("vestir");
  };
  const cerrar = (): boolean => {
    const estaba = abierto !== null && !abierto.signal.aborted;
    abierto?.abort();
    return estaba;
  };
  return { boton: b, decir, cerrar, mandar: (codigo) => void mandar(codigo) };
}
