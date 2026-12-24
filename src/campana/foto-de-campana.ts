import { type FotoDeCampana, llevaGente, planCampanaCuadrada, planCampanaVertical } from "../foto/campana";
import { abrirLogoDeEmpresa, type LogoDeEmpresa } from "../foto/logo-de-empresa";
import { colorDeLaMarca } from "../foto/marca";
import { type Figurantes, lienzoDe, pngDe } from "../foto/pintar";
import { getLang } from "../idioma";
import { cualPremio } from "../premios-vivos/cual";
import { cargarPremios, pintarPremio, PLAZO } from "../premios-vivos/lienzo";
import type { ColorDeCampana } from "./modelo";

/**
 * La foto para compartir una campaña antes del evento: la empresa la manda para que la gente vaya. Qué dice y cómo se ve lo arma
 * `src/foto/campana.ts`. Los textos llegan ya traducidos (`crear/tarjeta.ts`): este archivo no importa ningún diccionario y se
 * baja recién al pedir la foto.
 */
export interface DatosDeLaFotoDeCampana extends Omit<FotoDeCampana, "empresa"> {
  empresa: { nombre: string; color: ColorDeCampana | null; logo: LogoDeEmpresa | null };
}

/** El muñeco que levanta el premio, uno de muestra del sitio (`LEVANTA`, en `src/foto/campana.ts`), ya hecho imagen. `null` si no llegó a tiempo: la foto nunca espera de más. */
async function traerMuneco(): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return null;
  const quien = new Image();
  quien.src = "/gente/elena-condori-levanta.webp";
  return Promise.race([quien.decode().then(() => quien, () => null), new Promise<null>((r) => setTimeout(() => r(null), PLAZO))]);
}

/** Quien levanta el premio. La mano va delante, que así se ve agarrado. Son dos imágenes chicas: el motor en 3D no baja por esto. Sin el muñeco, el premio va solo. */
async function quienLevanta(premio: string): Promise<Figurantes> {
  const que = cualPremio(premio, getLang()), [quien] = await Promise.all([traerMuneco(), cargarPremios([que])]);
  return {
    premio: () => undefined,
    figura: (c, g) => {
      const k = g.celda * 1.047, pisa = g.y - 3.5 * g.celda;
      c.save();
      c.imageSmoothingQuality = "high";
      // Los demás premios tienen la cara más abajo que la moneda: van un poco más arriba, y los dedos no se la tapan.
      pintarPremio(c, que, g.x + 4 * k, pisa - (que === "usdc" ? 69 : 71.5) * k, 30 * k);
      if (quien) c.drawImage(quien, g.x - 42 * k, pisa - 85.4 * k, 85.7 * k, 85.7 * k);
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
      return await lienzoDe((medir) => plan(medir, foto), { logo: logo?.imagen ?? null, figurantes: forma === "vertical" || llevaGente(d.premio) ? await quienLevanta(d.premio) : null });
    } finally {
      logo?.imagen.close();
    }
  });
}
