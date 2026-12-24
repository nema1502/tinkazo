import { conSusEstilos } from "../carga-con-salida";
import type { LogoDelFormulario } from "../campana/crear/estado";
import type { Bilingue, ColorDeCampana } from "../campana/modelo";
import type { Logo } from "../logo";
import { sortearConMiMarca } from "./activa";
import { DIRECCION_DE_SORTEAR, conIdiomaYTema } from "./direcciones";
import { MAXIMO_DEL_LOGO_DE_MARCA, guardarMarca, leerMarca, marcaGuardada, type Marca } from "./marca";

/**
 * Lo que Tu marca le da a Crear campaña (docs/ux.md, "Tu marca"): con qué empieza una campaña nueva, el mismo editor del logo que la
 * herramienta, y la ventana Tu marca, con su salida para sortear ahora. En la demostración no se lee ni se guarda nada.
 */
export interface MarcaDelCreador {
  /** La marca guardada, o null. */
  leer(): Marca | null;
  /** Lo que se cambió de la marca adentro de una campaña propia. En la demostración no está. */
  guardar?: (cambio: { nombre?: string; color?: ColorDeCampana; logo?: LogoDelFormulario }) => void;
  /**
   * Abre el editor, con esta imagen o con el logo que ya tiene. El de una campaña propia queda también en Tu marca. Falla si no pudo
   * bajar: ahí el logo se achica solo, como siempre.
   */
  editar(o: { imagen?: Blob; logo: LogoDelFormulario | null; propia: boolean; listo: (logo: LogoDelFormulario | null) => void }): Promise<void>;
  /** Tu marca. Sin esta función (la demostración) no se ofrece. */
  abrir?: (alHacerCampana: () => void) => Promise<void>;
  guardarBases?: (bases: Bilingue) => boolean;
}

const deCampana = (l: LogoDelFormulario | null): Logo | null => (l && l.tipo !== "image/jpeg" ? { t: l.tipo, b: l.datos } : null);
export const paraCampana = (l: Logo | null): LogoDelFormulario | null => (l ? { tipo: l.t, datos: l.b } : null);

export function marcaDelCreador(o: { demo: boolean; ir?: (direccion: string) => void }): MarcaDelCreador {
  const ir = o.ir ?? ((d: string): void => location.assign(d));
  const guardar: NonNullable<MarcaDelCreador["guardar"]> = ({ logo, ...cambio }) => {
    const nuevo = deCampana(logo ?? null), m = marcaGuardada();
    const otroLogo = nuevo !== null && nuevo.b !== m?.logo?.b;
    // Sin una marca guardada no hay nada que poner al día: Tu marca se arma sola con lo de la última campaña.
    if (!otroLogo && (!m || Object.entries(cambio).every(([k, v]) => m[k as keyof Marca] === v))) return;
    guardarMarca({ ...cambio, ...(otroLogo ? { logo: nuevo, oscuro: null } : {}) });
  };
  return {
    leer: () => (o.demo ? null : leerMarca()),
    editar: async ({ imagen, logo, propia, listo }) => {
      const { abrirPara } = await conSusEstilos(import("../ui/logo-editor"));
      const suyo = deCampana(logo), m = o.demo ? null : leerMarca();
      await abrirPara(
        {
          tope: MAXIMO_DEL_LOGO_DE_MARCA,
          logo: suyo,
          // El que va sobre lo oscuro no se ve en una campaña, pero es del mismo logo: editarlo acá no lo borra de Tu marca.
          oscuro: suyo && suyo.b === m?.logo?.b ? m.oscuro : null,
          unaSolaPlaca: true,
          listo: (nuevo, oscuro) => {
            if (propia && !o.demo) guardarMarca({ logo: nuevo, oscuro });
            listo(paraCampana(nuevo));
          },
          quitar: () => listo(null),
        },
        imagen,
      );
    },
    ...(o.demo
      ? {}
      : {
          abrir: async (alHacerCampana: () => void) => {
            const { abrirTuMarca } = await conSusEstilos(import("./ventana"));
            abrirTuMarca({
              sortear: () => {
                // Una marca que todavía no se guardó (la de la última campaña) se guarda al usarla.
                if (sortearConMiMarca()) ir(conIdiomaYTema(DIRECCION_DE_SORTEAR, location.search));
              },
              campana: alHacerCampana,
            });
          },
          guardar,
          guardarBases: (bases: Bilingue) => guardarMarca({ bases }),
        }),
  };
}
