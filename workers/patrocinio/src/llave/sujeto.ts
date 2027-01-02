/** El sujeto de cada cuenta: el código con que el navegador sabe qué es de quién. Aparte y sin importar nada: lo usa también la sala. */

/** El mismo prefijo que usa el navegador (`PREFIJO_DEL_SUJETO` de `src/llave/aparato.ts`): una prueba mira que den lo mismo. */
const PREFIJO_DEL_SUJETO = "tinkazo.llave.sujeto.v1:";
async function sujeto(de: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${PREFIJO_DEL_SUJETO}${de}`)));
  return Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
}
/** El sujeto de una cuenta de Google, de su usuario `google:<sub>`: el que ya calcula el navegador con el token. */
export const sujetoDeGoogle = (usuario: string): Promise<string> => sujeto(usuario.slice("google:".length));
export const sujetoDelCorreo = (persona: string): Promise<string> => sujeto(`correo:${persona}`);
