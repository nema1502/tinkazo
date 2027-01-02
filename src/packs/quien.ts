/**
 * Quién compra el pack y con qué sesión se le pregunta al servicio. Hay dos maneras de estar adentro con eventos propios: la cuenta de Tinkazo
 * y la de Google o de correo de siempre. Con una billetera propia no se usan eventos y no hay nada que vender.
 */
import { sinGrabar } from "../ensayo-modo";
import { esSesionPropia } from "../ingreso/tecla";
import { cargarLlave } from "../llave/carga";
import { network } from "../stellar/config";
import { accionesSinLista, laLlave } from "../ui/llave-sello";
import { activeWallet } from "../stellar/wallet";
import { currentSession } from "../ui/wallet-ui";

export interface QuienCompra {
  /** La clave de su sesión en la página. */
  persona: string;
  correo: string;
  propia: boolean;
  /** Sigue adentro la misma persona. */
  sigue(): boolean;
  /** La sesión para el servicio. Con `pedir`, si no hay una abre Confirmá que sos vos con Google: solo desde un toque. Nunca lanza. */
  token(pedir?: boolean): Promise<string | null>;
  /** El servicio no aceptó esa sesión: lo próximo pide entrar de nuevo. */
  olvidar(token: string): Promise<void>;
  /** Las huellas de esa persona que están en este aparato, y para qué dominio. Sin la cuenta de Tinkazo, ninguna. */
  huellas(): Promise<{ rpId: string; mias: string[] }>;
}

/** La que le dio el servicio recién, si el navegador no la dejó guardar: sirve mientras la página siga abierta. */
let enMano: { persona: string; sesion: string } | null = null;

/** Quien está adentro ahora, o null si no hay nadie que pueda tener eventos, o en la demo, el ensayo y el stand, que no los gastan. */
export function quienCompra(): QuienCompra | null {
  const s = currentSession();
  if (!s || network.name !== "mainnet" || sinGrabar()) return null;
  const persona = s.address;
  const sinHuellas = async (): Promise<{ rpId: string; mias: string[] }> => ({ rpId: location.hostname, mias: [] });
  const correo = s.mail ?? "";
  const sigue = (): boolean => currentSession()?.address === persona;
  if (esSesionPropia(s)) {
    return {
      persona,
      correo,
      propia: true,
      sigue,
      async token(pedir = false) {
        try {
          const m = await cargarLlave();
          // Con otra persona en la página, leer la sesión con este nombre la borraría.
          if (!sigue()) return null;
          const ya = m.sesionGuardada("mainnet", Date.now(), undefined, undefined, persona)?.sesion ?? (enMano?.persona === persona ? enMano.sesion : null);
          if (ya || !pedir) return ya;
          const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          const nueva = (await laLlave()?.sesionConGoogle(accionesSinLista(volverA))) ?? null;
          if (nueva && sigue() && !m.sesionGuardada("mainnet", Date.now(), undefined, undefined, persona)) enMano = { persona, sesion: nueva };
          return nueva;
        } catch {
          return null;
        }
      },
      async huellas() {
        const { cuentasDe } = await import("../llave/estado");
        await cargarLlave().catch(() => null);
        return { rpId: laLlave()?.contexto.rp.rpId ?? location.hostname, mias: cuentasDe("mainnet", persona).map((c) => c.credentialId) };
      },
      async olvidar(token) {
        if (enMano?.sesion === token) enMano = null;
        const m = await cargarLlave().catch(() => null);
        if (m && sigue() && m.sesionGuardada("mainnet", Date.now(), undefined, undefined, persona)?.sesion === token) m.olvidarSesion("mainnet");
      },
    };
  }
  const w = activeWallet() as { tokenDeSesion?: (tope?: number) => Promise<string | null> } | null;
  if (typeof w?.tokenDeSesion !== "function") return null;
  const suya = w as { tokenDeSesion: (tope?: number) => Promise<string | null> };
  return { persona, correo, propia: false, sigue, token: async () => (sigue() ? suya.tokenDeSesion(8_000).catch(() => null) : null), olvidar: async () => undefined, huellas: sinHuellas };
}
