import { type Internet, comoEstaInternet, sinSalida } from "../stellar/como-esta-internet";

/**
 * El número del sorteo tarda: por qué, contado mientras no llega.
 *
 * Lo usan la espera en la página (`freeze.ts`) y el sorteo ya lanzado, con la espera en grande o con la tarjeta del juego (`draw.ts`). Que
 * tarda se dice enseguida. Si lo que falta es internet se dice eso, que es lo que se puede ir a mirar, y se vuelve a preguntar mientras no
 * llegue. Pasado demasiado se ofrece volver a probar, pero recién con internet: sin él ese toque no adelanta nada, y la página sigue sola.
 */

/** Cada cuánto se vuelve a mirar si es internet. */
export const OTRA_MIRADA_MS = 3_000;
/** Cuántas miradas seguidas con internet hacen falta para ofrecer volver a probar: recién vuelto, el número suele llegar solo en segundos. */
const MIRADAS_CON_INTERNET = 5;

/** `mudo`: nadie contestó a tiempo. Puede ser una conexión muy lenta, así que no se dice que no hay internet. */
export type QueTarda = "tarda" | "sin" | "mudo";
const queTarda = (como: Internet): QueTarda => (como === "sin" || como === "mudo" ? como : "tarda");

export interface QueSeCuenta {
  /** Si todavía hace falta: el sorteo sigue ahí y el número no llegó. */
  sigue(): boolean;
  /** Lo que hay que decir, solo cuando cambia: un lector de pantalla no lo lee otra vez en cada vuelta. */
  decir(que: QueTarda): void;
  /**
   * Volvió internet, y lo que se decía ya no es verdad. Con esto, que tarda no se dice en ese momento: el número suele llegar en segundos, y
   * era un aviso que nadie alcanzaba a leer. Se dice si después de `MIRADAS_CON_INTERNET` sigue sin llegar. Sin esto se dice enseguida.
   */
  volvio?(): void;
  /** Pasó demasiado y hay internet: el motivo, con volver a probar. Después no se cuenta más nada. */
  ofrecer(): void;
}

export interface Cuenta {
  /** Ya pasó demasiado. Se mira en el momento. */
  demasiado(): void;
  soltar(): void;
}

/** `visto`: cómo estaba internet recién, si quien llama ya lo miró. */
export function contarPorQueTarda(o: QueSeCuenta, visto: Internet = "bien"): Cuenta {
  let dicho: QueTarda | null = queTarda(visto), largo = false, vuelta = 0, seguidas = MIRADAS_CON_INTERNET;
  const mirar = async (): Promise<void> => {
    const esta = ++vuelta, vale = (): boolean => esta === vuelta && o.sigue();
    while (vale()) {
      const como = await comoEstaInternet(), que = queTarda(como);
      if (!vale()) return;
      seguidas = sinSalida(como) ? 0 : seguidas + 1;
      if (largo && seguidas >= MIRADAS_CON_INTERNET) {
        vuelta++;
        return o.ofrecer();
      }
      if (que === "tarda" && o.volvio && seguidas < MIRADAS_CON_INTERNET) {
        if (dicho) o.volvio();
        dicho = null;
      } else if (que !== dicho) o.decir((dicho = que));
      await new Promise((r) => setTimeout(r, OTRA_MIRADA_MS));
    }
  };
  o.decir(queTarda(visto));
  void mirar();
  return {
    demasiado() {
      largo = true;
      void mirar();
    },
    soltar: () => void vuelta++,
  };
}
