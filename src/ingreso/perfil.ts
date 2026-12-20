/**
 * El nombre, la foto y el correo de un token de Google, para mostrar la cuenta en este aparato. Se leen sin verificar: lo que vale lo
 * decide el servicio con el mismo token. El token no se guarda: solo esto, en la sesión del navegador (`sesion-propia.ts`).
 */
import type { GoogleId } from "../campana/google";

export interface PerfilDeGoogle {
  nombre: string;
  foto: string;
  correo: string;
}

function deBase64url(texto: string): string | null {
  try {
    const b64 = texto.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

const texto = (x: unknown, tope: number): string => (typeof x === "string" ? x.trim().slice(0, tope) : "");

/** El perfil de la carga del token, o null si no tiene la forma de un token. Lo que falta queda vacío. */
export function perfilDelToken(token: unknown): PerfilDeGoogle | null {
  if (typeof token !== "string") return null;
  const partes = token.split(".");
  if (partes.length !== 3 || !partes[1]) return null;
  const crudo = deBase64url(partes[1]);
  if (crudo === null) return null;
  let carga: unknown;
  try {
    carga = JSON.parse(crudo);
  } catch {
    return null;
  }
  if (typeof carga !== "object" || carga === null) return null;
  const c = carga as Record<string, unknown>;
  const foto = texto(c.picture, 2048);
  const correo = texto(c.email, 320).toLowerCase();
  return { nombre: texto(c.name, 200), foto: /^https:\/\//.test(foto) ? foto : "", correo: /^[^\s@]+@[^\s@]+$/.test(correo) ? correo : "" };
}

/**
 * La API de Google con un oído en lo que entrega: cada token pasa primero por `alToken` y después sigue a quien lo pidió, igual que
 * sin esto. Así el ingreso lee el perfil sin tocar el botón de las campañas ni el ingreso de la llave.
 */
export function conOido(google: GoogleId, alToken: (token: unknown) => void): GoogleId {
  return {
    initialize: (configuracion) =>
      google.initialize({
        ...configuracion,
        callback: (respuesta) => {
          alToken(respuesta?.credential);
          configuracion.callback(respuesta);
        },
      }),
    renderButton: (contenedor, opciones) => google.renderButton(contenedor, opciones),
  };
}
