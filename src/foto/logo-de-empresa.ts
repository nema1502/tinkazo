import { deBase64 } from "../logo";
import { LADO_DE_LECTURA, logoClaro, necesitaLaOscura, type MarcaDeEmpresa } from "./marca";

/** El logo de una empresa como lo guarda su campaña. */
export interface LogoDeEmpresa {
  tipo: string;
  datos: string;
}

/**
 * Si un logo ya abierto va sobre la placa oscura, con la misma decisión de su campaña (`necesitaLaOscura`). Si no se puede leer, no va. Si no
 * bajó lo que mira su forma, alcanza con que sea claro: la foto sale igual y el logo se ve.
 */
async function vaSobreLaOscura(logo: ImageBitmap): Promise<boolean> {
  try {
    const e = Math.min(1, LADO_DE_LECTURA / Math.max(logo.width, logo.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(logo.width * e));
    lienzo.height = Math.max(1, Math.round(logo.height * e));
    const c = lienzo.getContext("2d", { willReadFrequently: true });
    if (!c) return false;
    c.drawImage(logo, 0, 0, lienzo.width, lienzo.height);
    const leido = c.getImageData(0, 0, lienzo.width, lienzo.height);
    return await necesitaLaOscura(leido).catch(() => logoClaro(leido.data));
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
    if (imagen.width > 0 && imagen.height > 0) return { imagen, medidas: { proporcion: imagen.width / imagen.height, claro: await vaSobreLaOscura(imagen) } };
    imagen.close();
    return null;
  } catch {
    return null;
  }
}
