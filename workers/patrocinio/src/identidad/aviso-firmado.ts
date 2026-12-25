/**
 * La firma de un aviso de Didit: HMAC-SHA256 del cuerpo tal como llegó (`X-Signature`), con el secreto del destino.
 *
 * - Se verifica con `crypto.subtle.verify`, que compara en tiempo constante, antes de interpretar el cuerpo.
 * - Al cambiar el secreto en su consola, Didit manda por 24 horas también la firma con el de antes (`X-Signature-Previous`): se acepta
 *   cualquiera de las dos, así el cambio no pierde avisos.
 * - La hora: la cabecera `X-Timestamp` no va firmada, así que sola no frena un aviso viejo repetido con la hora cambiada. Vale la que viaja
 *   adentro del cuerpo firmado (`timestamp`), y las dos tienen que ser de hace menos de cinco minutos.
 *
 * De un aviso bueno se toma solo el número de la revisión. Cómo salió se le pregunta a Didit con nuestra clave.
 */
export const MARGEN_DEL_AVISO_S = 300;
const FIRMA = /^[0-9a-f]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AvisoLeido = { ok: true; sesion: string | null } | { ok: false; razon: "firma" | "hora" | "forma" };

export async function firmaBuena(llave: CryptoKey, bytes: Uint8Array<ArrayBuffer>, firma: string | null): Promise<boolean> {
  if (firma === null || !FIRMA.test(firma)) return false;
  const crudo = new Uint8Array(32);
  for (let i = 0; i < 32; i++) crudo[i] = Number.parseInt(firma.slice(i * 2, i * 2 + 2), 16);
  return crypto.subtle.verify("HMAC", llave, crudo, bytes);
}

const reciente = (segundos: number, ahora: number): boolean => Number.isFinite(segundos) && Math.abs(ahora / 1000 - segundos) <= MARGEN_DEL_AVISO_S;

export async function leerAviso(texto: string, cabeceras: Headers, secreto: string, ahora: number): Promise<AvisoLeido> {
  const bytes = new TextEncoder().encode(texto);
  const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  // Las dos se miran siempre.
  const [una, otra] = await Promise.all([firmaBuena(llave, bytes, cabeceras.get("X-Signature")), firmaBuena(llave, bytes, cabeceras.get("X-Signature-Previous"))]);
  if (!una && !otra) return { ok: false, razon: "firma" };
  const hora = cabeceras.get("X-Timestamp") ?? "";
  if (!/^\d{1,12}$/.test(hora) || !reciente(Number(hora), ahora)) return { ok: false, razon: "hora" };
  let cuerpo: { timestamp?: unknown; webhook_type?: unknown; session_id?: unknown };
  try {
    const j: unknown = JSON.parse(texto);
    if (!j || typeof j !== "object") return { ok: false, razon: "forma" };
    cuerpo = j;
  } catch {
    return { ok: false, razon: "forma" };
  }
  if (typeof cuerpo.timestamp !== "number" || !reciente(cuerpo.timestamp, ahora)) return { ok: false, razon: "hora" };
  const sesion = cuerpo.webhook_type === "status.updated" && typeof cuerpo.session_id === "string" && UUID.test(cuerpo.session_id) ? cuerpo.session_id.toLowerCase() : null;
  return { ok: true, sesion };
}
