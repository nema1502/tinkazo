import { deBase64 } from "../logo";
import { logoClaro, type MarcaDeEmpresa } from "./marca";

/** El logo de una empresa como lo guarda su campaña. */
export interface LogoDeEmpresa {
  tipo: string;
  datos: string;
}

/** Cuánto mide, como mucho, el lado del lienzo donde se lee el logo: alcanza para saber si es claro y no traba nada. */
const LADO_DE_LECTURA = 128;

/** Si un logo ya abierto es claro y va sobre la placa oscura (`logoClaro`). Si no se puede leer, no lo es. */
function esClaro(logo: ImageBitmap): boolean {
  try {
    const e = Math.min(1, LADO_DE_LECTURA / Math.max(logo.width, logo.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(logo.width * e));
    lienzo.height = Math.max(1, Math.round(logo.height * e));
    const c = lienzo.getContext("2d", { willReadFrequently: true });
    if (!c) return false;
    c.drawImage(logo, 0, 0, lienzo.width, lienzo.height);
    return logoClaro(c.getImageData(0, 0, lienzo.width, lienzo.height).data);
  } catch {
    return false;
  }
}

/** Abre el logo de una empresa. Sin logo, o si el navegador no lo abre, null: van las iniciales y la foto sale igual. */
export async function abrirLogoDeEmpresa(logo: LogoDeEmpresa | null): Promise<{ imagen: ImageBitmap; medidas: NonNullable<MarcaDeEmpresa["logo"]> } | null> {
  const bytes = logo ? deBase64(logo.datos) : null;
  if (!logo || !bytes) return null;
  try {
    const imagen = await createImageBitmap(new Blob([bytes], { type: logo.tipo }));
    if (imagen.width > 0 && imagen.height > 0) return { imagen, medidas: { proporcion: imagen.width / imagen.height, claro: esClaro(imagen) } };
    imagen.close();
    return null;
  } catch {
    return null;
  }
}
