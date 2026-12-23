import { type FotoDeCampana, planCampanaCuadrada, planCampanaVertical } from "../foto/campana";
import { abrirLogoDeEmpresa, type LogoDeEmpresa } from "../foto/logo-de-empresa";
import { colorDeLaMarca } from "../foto/marca";
import { lienzoDe, pngDe } from "../foto/pintar";
import type { ColorDeCampana } from "./modelo";

/**
 * La foto para compartir una campaña antes del evento: la empresa la manda para que la gente vaya. Qué dice y cómo se ve lo arma
 * `src/foto/campana.ts`. Los textos llegan ya traducidos (`crear/tarjeta.ts`): este archivo no importa ningún diccionario y se
 * baja recién al pedir la foto.
 */
export interface DatosDeLaFotoDeCampana extends Omit<FotoDeCampana, "empresa"> {
  empresa: { nombre: string; color: ColorDeCampana | null; logo: LogoDeEmpresa | null };
}

/** La foto como PNG: la cuadrada para el chat o la vertical para historias. Null si el navegador no puede dibujarla. */
export function fotoDeCampanaPng(d: DatosDeLaFotoDeCampana, forma: "cuadrada" | "vertical"): Promise<Blob | null> {
  return pngDe(async () => {
    const logo = await abrirLogoDeEmpresa(d.empresa.logo);
    const foto: FotoDeCampana = { ...d, empresa: { nombre: d.empresa.nombre, color: colorDeLaMarca(d.empresa.color), ...(logo ? { logo: logo.medidas } : {}) } };
    const plan = forma === "cuadrada" ? planCampanaCuadrada : planCampanaVertical;
    try {
      // Se espera acá: el logo se cierra recién con la foto pintada.
      return await lienzoDe((medir) => plan(medir, foto), { logo: logo?.imagen ?? null });
    } finally {
      logo?.imagen.close();
    }
  });
}
