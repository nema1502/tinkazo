/**
 * Las reglas del armado para el video del sorteo (#31). Sin imports: lo lee `vite.config.ts`.
 *
 * - Con `VITE_VIDEO_DESCARGA` en otra cosa que `1` o `enlace` (`flags.ts`), ningún trozo trae un módulo de `src/video/`: el sitio es el de siempre.
 * - Prendida, el cuarto del juego (`cuarto.ts`) se arma aparte, con lo suyo adentro. No puede compartir trozos con el sitio: una página
 *   que viva en uno de esos trozos volvería a correr entera adentro del cuarto, y las demás pesarían distinto.
 * - Prendida, ninguna página baja el video al abrir: solo con `import()`, cuando alguien lo pide.
 */

/** Si el video está en este armado. */
export const videoEnElArmado = (env: Record<string, string | undefined>): boolean => ["1", "enlace"].includes(env["VITE_VIDEO_DESCARGA"] ?? "");

/** Lo que se mira de cada trozo. */
export interface TrozoDelArmado {
  readonly fileName: string;
  readonly isEntry: boolean;
  readonly modulos: readonly string[];
  readonly imports: readonly string[];
}

const ruta = (id: string): string => id.replace(/\\/g, "/").replace(/\?.*$/, "");
const esDelVideo = (id: string): boolean => /\/src\/video\/[^/]+$/.test(ruta(id));
const esElCuarto = (t: TrozoDelArmado): boolean => t.modulos.some((id) => /\/src\/video\/cuarto\.ts$/.test(id.replace(/\\/g, "/")));

/** Los trozos que se bajan junto con uno, con él adentro. */
function alcanza(desde: TrozoDelArmado, porNombre: ReadonlyMap<string, TrozoDelArmado>): TrozoDelArmado[] {
  const vistos = new Set<TrozoDelArmado>(), faltan = [desde];
  for (let t = faltan.pop(); t; t = faltan.pop()) {
    if (vistos.has(t)) continue;
    vistos.add(t);
    for (const f of t.imports) {
      const otro = porNombre.get(f);
      if (otro) faltan.push(otro);
    }
  }
  return [...vistos];
}

/** Lo que frena el armado, en texto. Vacío si todo está bien. */
export function problemasDelVideo(trozos: readonly TrozoDelArmado[], prendido: boolean): string[] {
  const conVideo = trozos.filter((t) => t.modulos.some(esDelVideo));
  if (!prendido) return conVideo.length ? [`el video viajó en un armado sin VITE_VIDEO_DESCARGA: ${conVideo.map((t) => t.fileName).join(", ")}`] : [];
  const porNombre = new Map(trozos.map((t) => [t.fileName, t])), problemas: string[] = [];
  const cuarto = trozos.find(esElCuarto);
  if (cuarto) problemas.push(`el cuarto del juego se mezcló con el sitio en ${cuarto.fileName}: se arma aparte, con ?worker&url`);
  for (const t of trozos) {
    if (!t.isEntry) continue;
    // Las reglas del armado y la bandera no cuentan: están afuera de la carpeta. Lo demás se baja cuando alguien lo pide.
    const trae = alcanza(t, porNombre).filter((x) => conVideo.includes(x));
    if (trae.length) problemas.push(`${t.fileName} baja el video al abrir: ${trae.map((x) => x.fileName).join(", ")}`);
  }
  return problemas;
}
