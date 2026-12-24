import { type FotoDeCampana, planCampanaCuadrada, planCampanaVertical } from "../foto/campana";
import { abrirLogoDeEmpresa, type LogoDeEmpresa } from "../foto/logo-de-empresa";
import { colorDeLaMarca } from "../foto/marca";
import { type Figurantes, lienzoDe, pngDe } from "../foto/pintar";
import { getLang } from "../idioma";
import { cualPremio } from "../premios-vivos/cual";
import { cargarPremios, pintarPremio } from "../premios-vivos/lienzo";
import type { ColorDeCampana } from "./modelo";

/**
 * La foto para compartir una campaña antes del evento: la empresa la manda para que la gente vaya. Qué dice y cómo se ve lo arma
 * `src/foto/campana.ts`. Los textos llegan ya traducidos (`crear/tarjeta.ts`): este archivo no importa ningún diccionario y se
 * baja recién al pedir la foto.
 */
export interface DatosDeLaFotoDeCampana extends Omit<FotoDeCampana, "empresa"> {
  empresa: { nombre: string; color: ColorDeCampana | null; logo: LogoDeEmpresa | null };
}

/**
 * Quien levanta el premio: un muñeco de muestra del sitio (`LEVANTA`, en `src/foto/campana.ts`), ya hecho imagen. La mano va delante del
 * premio, que así se ve agarrado. Son dos imágenes chicas: el motor en 3D no baja por esto. Sin la imagen, el premio va solo.
 */
async function quienLevanta(premio: string): Promise<Figurantes> {
  const quien = new Image(), que = cualPremio(premio, getLang());
  quien.src = "/gente/elena-condori-levanta.webp";
  const [listo] = await Promise.all([quien.decode().then(() => true, () => false), cargarPremios([que])]);
  return {
    premio: () => undefined,
    figura: (c, g) => {
      const k = g.celda * 1.047, pisa = g.y - 3.5 * g.celda;
      c.save();
      c.imageSmoothingQuality = "high";
      pintarPremio(c, que, g.x + 4 * k, pisa - 69 * k, 30 * k);
      if (listo) c.drawImage(quien, g.x - 42 * k, pisa - 85.4 * k, 85.7 * k, 85.7 * k);
      c.restore();
    },
  };
}

/** La foto como PNG: la cuadrada para el chat o la vertical para historias. Null si el navegador no puede dibujarla. */
export function fotoDeCampanaPng(d: DatosDeLaFotoDeCampana, forma: "cuadrada" | "vertical"): Promise<Blob | null> {
  return pngDe(async () => {
    const logo = await abrirLogoDeEmpresa(d.empresa.logo);
    const foto: FotoDeCampana = { ...d, empresa: { nombre: d.empresa.nombre, color: colorDeLaMarca(d.empresa.color), ...(logo ? { logo: logo.medidas } : {}) } };
    const plan = forma === "cuadrada" ? planCampanaCuadrada : planCampanaVertical;
    try {
      // Se espera acá: el logo se cierra recién con la foto pintada.
      return await lienzoDe((medir) => plan(medir, foto), { logo: logo?.imagen ?? null, figurantes: await quienLevanta(d.premio) });
    } finally {
      logo?.imagen.close();
    }
  });
}
