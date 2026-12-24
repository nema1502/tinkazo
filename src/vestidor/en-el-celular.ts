/**
 * El vestidor en el celular de quien se anotó y espera el sorteo: un botón, que abre el mismo de Tu cuenta. Nunca aparece solo. Lo elegido
 * queda en este celular y viaja a la sala, que lo comprueba por su cuenta (`workers/sala/src/personaje.ts`). En la sala de juegos, si empieza el
 * sorteo con el vestidor abierto, se guarda, se cierra y se ve el sorteo. En una campaña se elige con la lista abierta (`en-la-campana.ts`).
 *
 * Si la sala no lo toma, o es una de antes, no se dice nada y no se traba nada: su personaje es ese, en su celular.
 */
import "./en-el-celular.css";
import type { Cuenta, Ropero } from "./puesto";
import { elDeLaCuenta, elPuesto, SIN_GUARDAR } from "./registro";
import { dice } from "./textos";
import { getLang } from "../idioma";
import type { Llego } from "../sala/personaje";
import type { Clave } from "../personajes/clave";

export interface DelCelular {
  /** Con qué se guarda en este celular, y el nombre con que se anotó. `null` mientras no se sepa. */
  readonly quien: () => Cuenta | null;
  readonly mandar: (codigo: string) => Promise<Llego>;
  /** El personaje que está viendo, si le tocó en una lista: el vestidor abre con ese. */
  readonly aLaVista?: () => Clave | null;
  /** Eligió: quien muestra su personaje lo dibuja de nuevo. */
  readonly alCambiar: (codigo: string) => void;
}

/** Cuánto se espera antes de mandarlo otra vez, si la sala no contestó. */
export const OTRA_VEZ_MS: readonly number[] = [3_000, 10_000, 30_000, 60_000];

/** Con qué se guarda lo elegido en esta sala. Lleva una marca de la llave y no la llave: quien use después este celular tiene otra. */
export const enEstaSala = (sala: string, llave: string): string => `sala.${sala}.${([...llave].reduce((n, c) => (Math.imul(n, 31) + (c.codePointAt(0) ?? 0)) | 0, 7) >>> 0).toString(36)}`;

export function ropero(d: DelCelular, clase = ""): Ropero {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `vst-entrada vst-en-la-sala ${clase}`.trim();
  b.textContent = dice("vestir");
  let abierto: AbortController | null = null, envio = 0, idioma = getLang();

  const mandar = async (codigo: string): Promise<void> => {
    const este = ++envio;
    for (const ms of [...OTRA_VEZ_MS, 0]) {
      if ((await d.mandar(codigo)) !== "otra-vez" || !ms) return;
      await new Promise((listo) => setTimeout(listo, ms));
      // Mientras tanto eligió otro: vale el último.
      if (este !== envio) return;
    }
  };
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
      if (!(await abrirVestidor(quien, undefined, signal, d.aLaVista?.()))) return;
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
  return { boton: b, decir, cerrar: (guarda = true) => abierto?.abort(guarda ? undefined : SIN_GUARDAR), mandar: (codigo) => void mandar(codigo) };
}
