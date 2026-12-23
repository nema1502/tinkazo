import { t } from "../i18n";
import { esDeRed } from "../stellar/errores";
import { avisarError } from "../errores/aviso";

/**
 * Los nombres con que el proveedor de cuentas (`@pollar/core`) dice «ese código no es» y «ese código venció» al verificar el
 * código de entrada. Existen los dos órdenes:
 * - `EMAIL_CODE_INVALID` y `EMAIL_CODE_EXPIRED` son los de su estado de error (`AUTH_ERROR_CODES`); `wallet-pollar.ts` los
 *   lanza como el mensaje del error.
 * - `INVALID_EMAIL_CODE` y `SDK_EMAIL_CODE_INVALID` (equivocado) y `SDK_EMAIL_CODE_EXPIRED` (vencido) son los que contesta
 *   su servicio, y el SDK los traduce a los anteriores.
 * El proveedor no define ningún `EXPIRED_EMAIL_CODE`: lo que no define no se acepta.
 */
const CODIGO_EQUIVOCADO: ReadonlySet<string> = new Set(["EMAIL_CODE_INVALID", "INVALID_EMAIL_CODE", "SDK_EMAIL_CODE_INVALID"]);
const CODIGO_VENCIDO: ReadonlySet<string> = new Set(["EMAIL_CODE_EXPIRED", "SDK_EMAIL_CODE_EXPIRED"]);

/** Los nombres con que un error dice qué le pasó: su mensaje y, si lo tiene, su `code`. */
export function nombresDe(e: unknown): string[] {
  if (!(e instanceof Error)) return [];
  const code = (e as { code?: unknown }).code;
  return typeof code === "string" ? [e.message, code] : [e.message];
}

/** Si el error dice, con un nombre confirmado del proveedor, que el código estaba mal o venció. Con otro nombre, `null`. */
export function codigoDeLaPersona(e: unknown): "equivocado" | "vencido" | null {
  const nombres = nombresDe(e);
  if (nombres.some((n) => CODIGO_EQUIVOCADO.has(n))) return "equivocado";
  if (nombres.some((n) => CODIGO_VENCIDO.has(n))) return "vencido";
  return null;
}

/** Solo los códigos confirmados atribuyen el fallo al código o a la conexión. `donde` es el renglón que va a mostrar la frase. */
export function errorDeCodigo(e: unknown, paso: "enviar" | "verificar", donde: Element | null = null): string {
  const delCodigo = paso === "verificar" ? codigoDeLaPersona(e) : null;
  if (delCodigo === "equivocado") return t("loginBadCode");
  if (delCodigo === "vencido") return t("loginExpired");
  // Un Salir de este navegador espera a otra pestaña: el proveedor no falló, y se dice qué esperar, como al entrar con Google (#718).
  if (nombresDe(e).includes("salir-pendiente")) return t("entrarEsperaUnSalir");
  const clave = esDeRed(e) ? "loginConexion" : paso === "enviar" ? "loginSendFailed" : "loginFailed";
  avisarError(clave, "entrar", e, donde);
  return t(clave);
}
