/**
 * Qué forma de pagar se ve primero. Ordena, nunca cierra: las otras quedan a un toque. No pide la ubicación, no pregunta nada y no anota de
 * dónde es nadie. La misma regla vale para los packs de la gente, los de empresa y la página de Precios.
 *
 * Gana el primer renglón que diga algo:
 * 1. Lo último con que pagó esa persona en este aparato, o lo que tocó recién en esta ventana.
 * 2. El idioma, solo si es el de Bolivia o el portugués de Brasil. Si la forma de ese país está cerrada, y la hora y la conexión dicen las dos que
 *    está en otro, va la de ese otro: es quien vive en Santa Cruz con el celular en portugués.
 * 3. El país de la conexión o la hora del aparato, en el orden de la tabla del servicio: con uno de los dos alcanza, y Bolivia va primera.
 *    Mostrarle bolivianos a quien no es de acá cuesta un toque. Esconderle el QR a quien sí lo es cuesta la compra.
 * 4. Si nadie dice nada, o la forma de ese país está cerrada, los dólares.
 *
 * Además dice qué nombra el botón de la otra forma, y las dos veces en que la pantalla tiene que avisar algo: la suya está cerrada por un rato, o
 * lo único que hay es de un país donde nada dice que esté.
 */
import { type Moneda, ZONAS } from "./en-tu-moneda";

/** Una forma de pagar, como la manda el servicio. */
export interface FormaDePagar {
  id: string;
  /** El país donde sirve, o null si sirve en todos lados. */
  pais: string | null;
  moneda: Moneda | "USD";
  /** Si hoy atiende a esta persona. Las cerradas vienen igual: con ellas se sabe que un idioma es de otro país. */
  abierta: boolean;
  /** Está cerrada por un rato y vuelve sola: el proveedor no anda, o se llegó a un tope. Una que nunca abrió no lleva esto. */
  vuelve?: boolean;
}

export interface Senales {
  /** Lo último con que pagó esa persona en este aparato, o lo que tocó recién. */
  usada: string | null;
  idiomas: readonly string[];
  /** La hora del aparato, por su nombre (`America/La_Paz`). */
  zona: string | null;
  /** Desde qué país se conecta, según nuestro servicio. */
  desde: string | null;
}

/**
 * Los otros idiomas traen un país y no lo dicen. Windows tiene dos español, el de España y el de México, y Edge dice el mismo: una compu de
 * Oruro dice es-MX. Un celular traído de Chile puede quedar en es-CL. Con esos contando, prender México sacaba el QR en Bolivia.
 */
const IDIOMA_QUE_DICE_PAIS: ReadonlySet<string> = new Set(["BO", "BR"]);
/**
 * Dónde Windows dice America/La_Paz sin que la persona esté en Bolivia: comparten la misma opción del reloj (`windowsZones.xml` de Unicode).
 * Venezuela va por su hora igual. Brasil no está: en la frontera la hora de La Paz dice más que la antena.
 */
const MISMA_HORA: ReadonlySet<string> = new Set("AG AI AW BB BL BQ CW DM DO GD GP GY KN LC MF MQ MS PR SX TT VC VE VG VI".split(" "));

const region = (idioma: string): string | undefined => /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?-([A-Z]{2})$/.exec(idioma.trim())?.[1];

/** Lo que necesita la pantalla. Los `id` son de formas abiertas, menos `frenada`. */
export interface QueSeVe {
  /** La que se ve primero. Null si no hay ninguna abierta. */
  primera: string | null;
  /** La que nombra el botón de la otra forma. Null si no hay otra. */
  otra: string | null;
  /** Hay más de una que le puede servir: el botón la nombra y dice que hay otras, y al tocarlo se muestran como botones. */
  mas: boolean;
  /** La que vería si no estuviera cerrada por un rato. La línea de abajo lo dice. */
  frenada: string | null;
  /** La que ve es de un país y nada dice que esté ahí: pasa si es la única abierta. La línea de abajo dice de qué país es el banco. */
  deOtroPais: boolean;
}

/** Lo que las señales dicen de una forma con país. La hora de La Paz no cuenta donde Windows la pone sola. */
function lector(formas: readonly FormaDePagar[], s: Senales) {
  const conPais = formas.filter((f) => f.pais !== null);
  const habla = s.idiomas.map(region).find((r) => r !== undefined && IDIOMA_QUE_DICE_PAIS.has(r) && conPais.some((f) => f.pais === r));
  const hora = s.zona === "America/La_Paz" && s.desde !== null && MISMA_HORA.has(s.desde) ? null : s.zona;
  const laHoraDice = (f: FormaDePagar): boolean => hora !== null && f.moneda !== "USD" && ZONAS[f.moneda].includes(hora);
  return { conPais, habla, laHoraDice, algoDice: (f: FormaDePagar): boolean => f.pais !== null && (f.pais === s.desde || f.pais === habla || laHoraDice(f)) };
}

/** El `id` de la que se ve primero, siempre una abierta. Null si no hay ninguna. */
export function primeraForma(formas: readonly FormaDePagar[], s: Senales): string | null {
  const abiertas = formas.filter((f) => f.abierta);
  if (abiertas.length < 2) return abiertas[0]?.id ?? null;
  const usada = abiertas.find((f) => f.id === s.usada);
  if (usada) return usada.id;
  const { conPais, habla, laHoraDice } = lector(formas, s);
  const delIdioma = habla === undefined ? undefined : conPais.find((f) => f.pais === habla);
  const delLugar = conPais.find((f) => f.pais === s.desde || laHoraDice(f));
  const viveAca = delIdioma?.abierta === false && delLugar !== undefined && delLugar.pais === s.desde && laHoraDice(delLugar);
  const suya = viveAca ? delLugar : (delIdioma ?? delLugar);
  return (suya?.abierta ? suya : (abiertas.find((f) => f.pais === null) ?? (abiertas[0] as FormaDePagar))).id;
}

/** Todo lo que la pantalla necesita saber para mostrar cómo se paga. */
export function queSeVe(formas: readonly FormaDePagar[], s: Senales): QueSeVe {
  const primera = primeraForma(formas, s);
  const { conPais, algoDice } = lector(formas, s);
  const casa = conPais[0];
  const demas = formas.filter((f) => f.abierta && f.id !== primera);
  // Bolivia y los dólares cuentan siempre. La de otro país, solo si algo dice que es de ahí: en Lima, que exista Pix no cambia el botón.
  const sirven = demas.filter((f) => f === casa || f.pais === null || algoDice(f));
  const otras = sirven.length ? sirven : demas;
  const otra = otras.find((f) => f === casa) ?? otras.find((f) => f.pais === null) ?? otras[0];
  const siVolviera = primeraForma(formas.map((f) => ({ ...f, abierta: f.abierta || f.vuelve === true })), s);
  const vista = formas.find((f) => f.id === primera);
  return {
    primera,
    otra: otra?.id ?? null,
    mas: otras.length > 1,
    frenada: siVolviera !== primera && formas.some((f) => f.id === siVolviera && !f.abierta) ? siVolviera : null,
    deOtroPais: vista !== undefined && vista.pais !== null && vista.id !== s.usada && !algoDice(vista),
  };
}
