/**
 * Guardar el QR del banco en el celular. Nadie escanea su propia pantalla: las apps de los bancos leen el QR de una foto.
 * En el iPhone un archivo bajado no llega a las fotos, y ahí Guardar abre la hoja de compartir del teléfono, que trae Guardar imagen.
 */
import { descargar, porLaHoja, sePuedeCompartir } from "../ui/pantalla-compartir";

const EXTENSION: Readonly<Record<string, string>> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg" };

/** La imagen como archivo, o null si no se entiende. Se arma a mano: la política del sitio no deja pedir una dirección `data:`. */
export function archivoDelQr(datos: string): File | null {
  const [cabeza = "", base64 = ""] = datos.split(",", 2);
  const tipo = cabeza.slice("data:".length).replace(/;base64$/, "");
  const extension = EXTENSION[tipo];
  if (!extension) return null;
  try {
    return new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], `qr-tinkazo.${extension}`, { type: tipo });
  } catch {
    return null;
  }
}

const sePuedeCompartirElQr = (f: File): boolean => sePuedeCompartir({ files: [f] });

/** Un iPhone o un iPad, que se presenta como una Mac con pantalla para tocar. */
const esDeApple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Si se guardó. `null`: la persona cerró la hoja del teléfono, y no hay nada que decirle. */
export async function guardarElQr(f: File): Promise<boolean | null> {
  if (esDeApple() && sePuedeCompartirElQr(f)) {
    const como = await porLaHoja({ files: [f] });
    if (como !== "no-dejo") return como === "salio" ? true : null;
  }
  try {
    descargar(f);
    return true;
  } catch {
    return false;
  }
}
