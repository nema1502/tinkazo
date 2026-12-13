/**
 * El validador que corre el firmador de campañas antes de firmar. Junta los dos lectores que van a leer el archivo después, el
 * de la sala (`leerTextoDeCampana`, con la regla estricta de lo que se firma por primera vez) y el del sitio (`leerCampana`, que
 * corre al abrir la pantalla), más el largo del premio en mano que acepta la sala desplegada hoy. Así lo que Tinkazo firma es
 * exactamente lo que se va a aceptar, y un archivo con un campo mal no llega recién el día del evento. Lo carga
 * `scripts/campana-firmar.mjs`.
 */
import { leerTextoDeCampana } from "../../workers/sala/src/campana";
import { leerCampana } from "../campana/modelo";
import { network } from "../stellar/config";

export type ValidacionDeCampana =
  | { ok: true }
  | { ok: false; quien: "sala" | "sitio" | "firmador"; campo: string; motivo: string };

/**
 * El largo del premio en mano que acepta la sala desplegada hoy, en cada idioma: 60 unidades de UTF-16 (un emoji cuenta dos). La
 * sala nueva y el lector del sitio aceptan 60 puntos de código, pero el sitio se publica al unir y la sala nueva se despliega a
 * mano, después. Hasta entonces el firmador exige también esta medida, como el armador (`MAXIMO_DEL_PREMIO_EN_MANO`), así un
 * archivo armado a mano no queda firmado para fallar recién al crear la sala el día del evento. Sube a 60 puntos de código en
 * el mismo pedido que el tope del armador, cuando la sala nueva esté desplegada (`workers/sala/README.md`, El premio en mano).
 */
export const UNIDADES_DEL_PREMIO_EN_LA_SALA_DE_HOY = 60;

/**
 * Si los dos lectores aceptan el texto de la campaña tal como se va a firmar, y si el premio en mano entra en la sala desplegada
 * hoy (`UNIDADES_DEL_PREMIO_EN_LA_SALA_DE_HOY`). `ahora` es la hora contra la que se compara el cierre. La red del archivo no se
 * compara con la del sitio que corre este código: una campaña de mainnet se firma igual desde una copia que abre en testnet, así
 * que para el lector del sitio se mira el resto del archivo con su red puesta.
 */
export function validarCampanaParaFirmar(texto: string, ahora: number): ValidacionDeCampana {
  const sala = leerTextoDeCampana(texto, ahora, true);
  if (!sala.ok) return { ok: false, quien: "sala", campo: sala.campo, motivo: sala.motivo };
  const datos = JSON.parse(texto) as Record<string, unknown>;
  // El lector de arriba ya exigió que el premio en mano, si viene, sea un objeto con sus dos textos. La sala de hoy contesta
  // 400 forma con este mismo campo a un premio más largo.
  const enMano = datos.premio_en_mano as { es?: unknown; en?: unknown } | undefined;
  if (enMano && [enMano.es, enMano.en].some((t) => typeof t === "string" && t.length > UNIDADES_DEL_PREMIO_EN_LA_SALA_DE_HOY)) {
    return { ok: false, quien: "sala", campo: "premio_en_mano", motivo: "forma" };
  }
  const sitio = leerCampana({ ...datos, red: network.name });
  if (!sitio.ok) return { ok: false, quien: "sitio", campo: sitio.campo, motivo: sitio.motivo };
  return { ok: true };
}

/**
 * Lo que valida el firmador de Tinkazo antes de firmar, y el armador antes de bajar el archivo o de mandarlo a activar: lo que
 * aceptan la sala, también la desplegada hoy (`UNIDADES_DEL_PREMIO_EN_LA_SALA_DE_HOY`), y el sitio, sin ninguna regla de más.
 * Una campaña de personas se firma en sus dos formas: con el premio en mano (`premio_en_mano` y los premios en `"0"`) y con
 * premios en dólares, donde quien organiza le manda el premio a cada persona que gana y la sala la puede activar sola al pagar.
 * Lo que ninguno de los dos lectores acepta sigue sin firmarse, como unos premios en `"0"` sin el premio escrito.
 *
 * Hoy contesta lo mismo que `validarCampanaParaFirmar`. Se conserva con su nombre porque la cargan `scripts/campana-firmar.mjs`
 * y el armador (`src/crear-campana.ts`): si el firmador vuelve a tener una regla propia, va acá.
 */
export function validarCampanaParaElFirmador(texto: string, ahora: number): ValidacionDeCampana {
  return validarCampanaParaFirmar(texto, ahora);
}
