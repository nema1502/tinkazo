/**
 * Con qué cuenta manda quien organiza el premio en dólares de una campaña de personas (issues 584 y 159), cuando la sesión de la página no
 * puede. El premio sale siempre de su cuenta de Google del proveedor. Quien entró con el Google de Tinkazo (#557), con el correo o con otra
 * billetera, y a quien se le venció la sesión, no la tiene puesta: acá se dice cómo sigue, y la fila de cada persona que ganó lo ofrece.
 *
 * - `guardada`: en este navegador quedó esa cuenta. El toque de Mandar la retoma sin ninguna ventana (`cuenta-que-paga.ts`), solo si es
 *   una de las cuentas de quien está adentro, y al cerrar Mandar la página vuelve sola a la sesión propia. Las mismas reglas que Pagar
 *   premio (`pagos-resultado.ts`).
 * - `elegir`: no quedó. Un botón abre Google, que siempre pregunta: una cuenta guardada que no sirvió se cierra antes.
 * - `ninguna`: desde este sitio no se manda con ninguna cuenta (la red de prueba, o Mandar apagado). La fila no ofrece nada.
 *
 * Acá no se arma, no se firma ni se manda ningún pago: solo cambia con qué cuenta está la página.
 */
import { app } from "../state";
import { network } from "../stellar/config";
import { votoPorContenido } from "../stellar/cuenta-config";
import { hayLaQuePaga, retomarLaQuePaga, soltarLaGuardada, volverALaPropia } from "./cuenta-que-paga";
import { currentSession } from "./wallet-ui";

/** Con qué se manda: con la sesión de la página (`si`), o cómo se sigue si con ella no se puede. */
export type ConQueSeManda = "si" | "guardada" | "elegir" | "ninguna";

/** Quien pide la cuenta guardada: qué cuenta le sirve y si todavía la espera. */
export interface QuienLaEspera {
  sirve: (cuenta: string) => boolean;
  sigue: () => boolean;
}

/**
 * Cómo salió la retoma: `lista` es la cuenta en la página, `no-sirve` que la guardada no es la que paga o ya no está, y `no-llego` que
 * no contestó (sin conexión, o tarda): esa se puede volver a probar.
 */
export type RetomaDelPremio = "lista" | "no-sirve" | "no-llego";

export interface CuentaDelPremio {
  /** Cómo se sigue cuando la sesión de la página no puede mandar. */
  mirar: () => Promise<Exclude<ConQueSeManda, "si">>;
  /** Pone en la página la cuenta guardada, sin ninguna ventana. Si no se pudo, no sirve o tarda, nada cambia. */
  retomar: (quien: QuienLaEspera) => Promise<RetomaDelPremio>;
  /** La persona va a elegir su cuenta en Google: la guardada se cierra antes, o entrar la devolvería sin preguntar. */
  alElegir: () => void;
  /** Ya no se manda nada con ella: la página vuelve a la sesión propia. Con una cuenta que la persona eligió no hace nada. */
  volver: () => void;
}

/** Lo más que la fila espera a la cuenta guardada. Pasado esto se prueba de nuevo o se la elige, y la que llegue tarde no se pone. */
export const TOPE_DE_LA_GUARDADA_MS = 8_000;

/** Las cuentas de antes de quien está adentro con la sesión propia, o ninguna. Lo del ingreso propio viaja solo con su bandera. */
async function lasSuyas(): Promise<readonly string[]> {
  if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return [];
  const [{ esSesionPropia }, { loDeAntes }] = await Promise.all([import("../ingreso/tecla"), import("../ingreso/las-de-antes")]);
  const s = currentSession();
  return s && esSesionPropia(s) ? loDeAntes(s.address).cuentas : [];
}

export function cuentaDelPremioReal(): CuentaDelPremio {
  return {
    mirar: async () => {
      const { mandarPermitido } = await import("./mandar-usdc");
      if (network.name !== "mainnet" || !mandarPermitido() || !votoPorContenido()) return "ninguna";
      if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return "elegir";
      const suyas = await lasSuyas();
      return suyas.length > 0 && hayLaQuePaga() ? "guardada" : "elegir";
    },
    retomar: async ({ sirve, sigue }) => {
      if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return "no-sirve";
      const suyas = await lasSuyas();
      const { frozen, drawn } = app;
      let tarde = false;
      let laRechazo = false;
      const esLaSuya = (g: string): boolean => {
        const si = suyas.includes(g) && sirve(g);
        laRechazo = !si;
        return si;
      };
      const retoma = retomarLaQuePaga(esLaSuya, {
        sigue: () => !tarde && sigue(),
        // El resultado de este mismo sorteo. Recién recargada la página no hay ninguno: ahí alcanza con que esté quieta.
        esElResultado: () => drawn !== null && app.frozen === frozen && app.drawn === drawn,
      });
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<null>((listo) => {
        reloj = setTimeout(() => {
          tarde = true;
          listo(null);
        }, TOPE_DE_LA_GUARDADA_MS);
      });
      const cuenta = await Promise.race([retoma, tope]);
      clearTimeout(reloj);
      // Si justo se puso cuando ya no se la esperaba, la página vuelve a la sesión propia.
      if (tarde) void retoma.then((c) => c !== null && volverALaPropia());
      if (cuenta !== null) return "lista";
      // Sin una respuesta de que no es la suya, y con ella todavía guardada, no se la descarta: fue la red, o alguien salió de la vista.
      return laRechazo || !hayLaQuePaga() ? "no-sirve" : "no-llego";
    },
    alElegir: () => {
      if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") soltarLaGuardada();
    },
    volver: () => {
      if (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") volverALaPropia();
    },
  };
}
