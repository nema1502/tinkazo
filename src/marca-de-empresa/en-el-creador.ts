import { conSusEstilos } from "../carga-con-salida";
import type { LogoDelFormulario } from "../campana/crear/estado";
import type { ColorDeCampana } from "../campana/modelo";
import { huellaLogo, type Logo } from "../logo";
import { guardarElDeAntes, sortearConMiMarca } from "./activa";
import { DIRECCION_DE_SORTEAR, conIdiomaYTema } from "./direcciones";
import { MAXIMO_DEL_LOGO_DE_MARCA, guardarMarca, leerMarca, marcaGuardada, type BasesDeMarca, type Marca } from "./marca";
import { irAPagina } from "../se-va";

/**
 * Lo que Tu marca le da a Crear campaña (docs/ux.md, "Tu marca"): con qué empieza una campaña nueva, el mismo editor del logo que la
 * herramienta, y la ventana Tu marca, con su salida para sortear ahora. En la demostración no se lee ni se guarda nada.
 */
export interface MarcaDelCreador {
  /** La marca guardada, o null. */
  leer(): Marca | null;
  /**
   * Lo que se cambió adentro de una campaña propia. El nombre y el color ponen al día la marca guardada. El logo no la toca: solo el primero
   * de quien todavía no tiene marca la deja armada. En la demostración no está.
   */
  guardar?: (cambio: { nombre?: string; color?: ColorDeCampana; logo?: LogoDelFormulario }, campana?: string) => void;
  /**
   * Abre el editor, con esta imagen o con el logo que ya tiene. Falla si no pudo bajar: ahí el logo se achica solo, como siempre.
   * `propia`: la campaña es de quien la arma, y su primer logo deja armada Tu marca. Lo que se le corrige a ese mismo logo en esa misma
   * campaña (`campana`, su código) también va. `alAbrir` corre cuando ya bajó, justo antes de abrirse, y
   * si contesta que no, no se abre. `cerrado`, al cerrarse, con Listo o sin él.
   */
  editar(o: { imagen?: Blob; logo: LogoDelFormulario | null; propia: boolean; campana?: string; listo: (logo: LogoDelFormulario | null) => void; alAbrir?: () => boolean; cerrado?: () => void }): Promise<void>;
  /**
   * Tu marca. Sin esta función (la demostración) no se ofrece. Sin `alHacerCampana` se abrió desde la campaña que se arma, y Listo vuelve a
   * ella. `alCerrar` corre siempre que se cierra, antes que lo demás.
   */
  abrir?: (alHacerCampana: (() => void) | null, alCerrar?: () => void) => Promise<void>;
  /** Guarda la marca de la última campaña, si todavía no hay una guardada: se va a borrar el formulario del que salía. */
  conservar?: () => void;
  guardarBases?: (bases: BasesDeMarca) => boolean;
}

const deCampana = (l: LogoDelFormulario | null): Logo | null => (l && l.tipo !== "image/jpeg" ? { t: l.tipo, b: l.datos } : null);
export const paraCampana = (l: Logo | null): LogoDelFormulario | null => (l ? { tipo: l.t, datos: l.b } : null);

/** La campaña de la que Tu marca tomó su primer logo, y la huella de ese logo: la foto que salió mal se puede corregir otro día. */
const CLAVE_DEL_PRIMERO = "tinkazo.marca.primero";
const delPrimero = (campana: string, l: Logo): string => `${campana} ${huellaLogo(l)}`;
/**
 * Si Tu marca toma lo que sale del editor: cuando todavía no hay una, o si se abrió sobre el que ella tomó de esta misma campaña. Una foto
 * que salió mal y se cambia ahí es el mismo logo corregido. Uno puesto después de quitarlo, probado en el mapa o de otra campaña puede ser
 * el de un cliente: ese no va.
 */
function loToma(campana: string | undefined, abierto: Logo | null): boolean {
  const m = marcaGuardada();
  if (!m || !m.logo || !campana) return !m;
  if (abierto?.b !== m.logo.b) return false;
  try {
    return localStorage.getItem(CLAVE_DEL_PRIMERO) === delPrimero(campana, m.logo);
  } catch {
    return false;
  }
}
function anotarElPrimero(campana: string | undefined, l: Logo): void {
  if (!campana) return;
  try {
    localStorage.setItem(CLAVE_DEL_PRIMERO, delPrimero(campana, l));
  } catch {
    /* sin almacenamiento, lo que se corrija queda solo en la campaña */
  }
}

export function marcaDelCreador(o: { demo: boolean; ir?: (direccion: string) => void }): MarcaDelCreador {
  const ir = o.ir ?? irAPagina;
  // Un logo puesto de cuando era para cualquier sorteo se ve también acá, sin pasar antes por la herramienta.
  if (!o.demo) guardarElDeAntes();
  const guardar: NonNullable<MarcaDelCreador["guardar"]> = ({ logo, ...cambio }, campana) => {
    const m = marcaGuardada(), suyo = deCampana(logo ?? null), primero = m ? null : suyo;
    // Sin una marca guardada, un nombre o un color solos no hacen una: Tu marca se arma sola con lo de la última campaña.
    if (!primero && (!m || Object.entries(cambio).every(([k, v]) => m[k as keyof Marca] === v))) return;
    guardarMarca({ ...cambio, ...(primero ? { logo: primero, oscuro: null } : {}) });
    if (primero) anotarElPrimero(campana, primero);
  };
  return {
    leer: () => (o.demo ? null : leerMarca()),
    editar: async ({ imagen, logo, propia, campana, listo, alAbrir, cerrado }) => {
      const { abrirPara } = await conSusEstilos(import("../ui/logo-editor"));
      if (alAbrir?.() === false) return;
      const suyo = deCampana(logo), m = o.demo ? null : leerMarca();
      await abrirPara(
        {
          tope: MAXIMO_DEL_LOGO_DE_MARCA,
          logo: suyo,
          // El que va sobre lo oscuro no se ve en una campaña, pero es del mismo logo: el editor lo abre con él.
          oscuro: suyo && suyo.b === m?.logo?.b ? m.oscuro : null,
          unaSolaPlaca: true,
          listo: (nuevo, oscuro) => {
            if (propia && !o.demo && loToma(campana, suyo)) {
              guardarMarca({ logo: nuevo, oscuro });
              anotarElPrimero(campana, nuevo);
            }
            listo(paraCampana(nuevo));
          },
          quitar: () => listo(null),
          ...(cerrado ? { cerrado } : {}),
        },
        imagen,
      );
    },
    ...(o.demo
      ? {}
      : {
          abrir: async (alHacerCampana: (() => void) | null, alCerrar?: () => void) => {
            const { abrirTuMarca } = await conSusEstilos(import("./ventana"));
            abrirTuMarca({
              sortear: () => {
                // Una marca que todavía no se guardó (la de la última campaña) se guarda al usarla.
                if (sortearConMiMarca()) ir(conIdiomaYTema(DIRECCION_DE_SORTEAR, location.search));
              },
              ...(alHacerCampana ? { campana: alHacerCampana } : {}),
              ...(alCerrar ? { cerrada: alCerrar } : {}),
            });
          },
          guardar,
          conservar: () => {
            if (!marcaGuardada() && leerMarca()) guardarMarca({});
          },
          guardarBases: (bases: BasesDeMarca) => guardarMarca({ bases }),
        }),
  };
}
