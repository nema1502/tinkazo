import type { DatosDeLaFotoDeCampana } from "../campana/foto-de-campana";
import type { Lang } from "../idioma";
import type { Logo } from "../logo";
import type { SorteoDelEvento } from "../protocol/evento";
import type { DatosDeFoto, Empresa } from "../ui/foto";
import { type DatosSorteo, fotoDeEvento, fotoDeSorteo } from "../ui/compartir";
import { enteros } from "../ui/lugares-de-meta";
import { armarMeta } from "../ui/premios";

/**
 * Los casos con los que se prueban las fotos para compartir, también los que más se rompen: nombres de 45 letras, una palabra
 * larguísima, premios de 60 letras, marcas y lugares del largo que deja el formulario, y todas las cantidades de ganadores. Los
 * nombres y las empresas son inventados. Pasan por las mismas funciones que arman la foto de un sorteo de verdad.
 */

const FECHA = Date.UTC(2026, 11, 16, 16) / 1000;
export const DE_45_LETRAS = "María Fernanda de los Ángeles Justiniano Peña";
export const PREMIO_DE_60 = "Una canasta familiar con vino, quesos y un vale de la tienda";
/** Lo más largo que deja el nombre de un evento. */
export const EVENTO_DE_60 = "Feria de ciencias y robótica del colegio San Martín de Porres";
export const PALABRA_LARGA = "Supercalifragilisticoespialidosoparatodalavida";
const DIEZ = ["Gabriela Flores", "Beto Mamani", "María José Gutiérrez", "Juan Carlos Condori", "Ana Quispe", "Hugo Condori", "Olivia Suárez", "Inés Mamani", "Pablo Vargas", "Rosa Flores"];
const TRES = DIEZ.slice(0, 3);
const TRES_COMPLETOS = ["María Fernanda Gutiérrez Villarroel", "José Alejandro Mamani Condori", "Juan Carlos Rojas Antezana"];
const VEINTICUATRO = Array.from({ length: 24 }, (_, i) => `${DIEZ[i % 10]}${i < 10 ? "" : ` ${DIEZ[(i * 3) % 10]?.split(" ").slice(-1)[0]}`}`);

/** El resto de la lista: gente que no ganó, con nombres inventados. */
const PILA = "Diego Karen Hugo Lucía Mateo Olga Iván Elena Fermín Paola Néstor Carla Ramiro Julieta Tomás Noemí Edwin Sonia Boris Abril".split(" ");
const APELLIDOS = ["Rojas Cruz", "Choque", "Salazar", "Villca Soto", "Apaza", "Nina"];
export const GENTE = Array.from({ length: 48 }, (_, i) => `${PILA[i % PILA.length]} ${APELLIDOS[(i * 5 + Math.floor(i / 20)) % APELLIDOS.length]}`);
/** El nombre de un campeonato entero, de cinco palabras. */
export const DE_CINCO_PALABRAS = "María Fernanda Gutiérrez Villarroel Condori";
const VEINTICINCO = Array.from({ length: 25 }, (_, i) => `${PILA[i % PILA.length]} ${["Rojas", "Choque", "Salazar", "Villca", "Apaza", "Nina"][(i * 7 + Math.floor(i / 6)) % 6]}`);

/** Doce premios distintos de unas 60 letras: los de quien sale muchas veces con varias participaciones. */
export const DOCE_PREMIOS = Array.from({ length: 12 }, (_, i) => `Canasta número ${i + 1} con vino, quesos y un vale de la tienda`);
const lugares = (...premios: string[]): string => premios.map((p, i) => `${i + 1}.${i === 0 ? "er" : "º"} premio: ${p}`).join(", ");

/** Premios de nombre largo como los ve el aparato donde se escribieron: lo sellado va corto y los enteros quedan anotados (`enteros`). */
export const conEnteros = (...premios: string[]): string => {
  const meta = armarMeta(premios, "es");
  enteros.set(meta, premios);
  return meta;
};
const PASEOS = ["el lago Titicaca", "el salar de Uyuni", "Samaipata", "Rurrenabaque", "Torotoro", "Coroico"].map((x) => `Un fin de semana con todo pago para dos en ${x}`);

/** Los que se distinguen en el medio, los que solo cambian el monto y los que no se parecen en nada. */
export const EN_EL_MEDIO = ["el lago", "el salar", "Samaipata", "Rurrenabaque", "Torotoro", "Coroico", "Tarija", "Sucre", "Potosí", "Oruro"].map((x) => `Un fin de semana en ${x} con todo pago para dos personas`);
export const VALES = [500, 200, 100, 50, 20, 10].map((n) => `Vale de compra por ${n} Bs en el supermercado de la esquina`);
export const COMUNES = ["Televisor de 55 pulgadas", "Licuadora de vidrio Oster", "Audífonos inalámbricos Sony", "Cafetera italiana grande", "Mochila para laptop", "Termo de acero un litro", "Polera oficial del evento", "Canasta de productos naturales", "Entrada doble al concierto", "Juego de herramientas"];

export const CAFE: Empresa = { nombre: "Café del Centro", color: "verde", logo: null };
export const PANADERIA: Empresa = { nombre: "Panadería y Pastelería Santa Rosa Centro", color: "naranja", logo: null };

export interface Extras {
  /** El logo de una comunidad. */
  logo: Logo;
  /** El de una empresa, de otra forma. */
  deEmpresa: NonNullable<Empresa["logo"]>;
}

type Sorteo = Partial<DatosSorteo> & { ganadores: readonly string[] };
const sorteo = (lang: Lang, d: Sorteo): DatosDeFoto => fotoDeSorteo(lang, { enlace: "", total: 60, premio: "", fecha: FECHA, numero: "278", red: "mainnet", gente: [...new Set([...d.ganadores, ...GENTE])], ...d });

/** Cada caso con los nombres que tiene que decir enteros, o en su forma breve. */
export interface Caso {
  foto: DatosDeFoto;
  /** Los que se tienen que leer, tal como se anotaron. */
  nombres: readonly string[];
  sinQr?: true;
}

export function casosDeResultado(lang: Lang, x: Extras): Record<string, Caso> {
  const es = lang === "es";
  const uno = (d: Partial<DatosSorteo> = {}, nombre = "Gabriela Flores"): Caso => ({ foto: sorteo(lang, { ganadores: [nombre], premio: es ? "Una mochila" : "A backpack", ...d }), nombres: [nombre] });
  const varios = (ganadores: readonly string[], d: Partial<DatosSorteo> = {}): Caso => ({ foto: sorteo(lang, { ganadores, ...d }), nombres: ganadores });
  const para = (n: number): string => lugares(...Array.from({ length: n }, () => "Una mochila"));
  const evento = (n: number, cambios: (i: number) => Partial<SorteoDelEvento> = () => ({})): SorteoDelEvento[] =>
    Array.from({ length: n }, (_, i) => ({ v: 2, names: DIEZ, round: 1000 + i, signature: "", prize: ["Polera", "Libro", "Mochila", "Taza", PREMIO_DE_60][i % 5] ?? "", sealedAt: FECHA + i, net: "mainnet", contract: "C", id: String(i + 1), ganadores: [DIEZ[i % 10] ?? ""], ...cambios(i) }) as SorteoDelEvento);
  // Un sorteo que no quedó guardado no tiene red, contrato ni número (`noDiceEstarGuardado`). De esos no se nombra a nadie.
  const SIN_GUARDAR = { sinSello: true, net: undefined, contract: undefined, id: undefined } as unknown as Partial<SorteoDelEvento>;
  const deEvento = (titulo: string, s: SorteoDelEvento[], nombres: string[], prueba = false): Caso => ({ foto: fotoDeEvento(lang, titulo, s, null, prueba), nombres });
  const deEmpresa = { total: 148, fecha: FECHA + 3 * 86_400, premio: es ? "40 dólares digitales" : "40 digital dollars" };
  return {
    uno: uno(),
    "nombre-de-45": uno({}, DE_45_LETRAS),
    "palabra-larga": uno({}, PALABRA_LARGA),
    "una-palabra": uno({}, "Ana"),
    "premio-de-60": uno({ premio: PREMIO_DE_60 }),
    "premio-de-60-y-nombre-de-45": uno({ premio: PREMIO_DE_60 }, DE_45_LETRAS),
    "premio-larguisimo": uno({ premio: `${PREMIO_DE_60}, y además una cena para dos personas en el mejor lugar de toda la ciudad con postre` }, DE_45_LETRAS),
    "premio-sin-articulo": uno({ premio: "iPhone 17 de 256 GB" }),
    "sin-premio": uno({ premio: "" }),
    "sin-premio-en-dos-renglones": uno({ premio: "" }, "Sofía Aguilar"),
    "sin-premio-ancho": uno({ premio: "" }, "Beto Mamani"),
    "gano-dos-veces": { foto: sorteo(lang, { ganadores: ["Ana Quispe", "Ana Quispe"], total: 90, personas: 60, premio: lugares("Televisor", "Termo") }), nombres: ["Ana Quispe"] },
    "gano-doce-veces": { foto: sorteo(lang, { ganadores: Array.from({ length: 12 }, () => "Ana Quispe"), total: 90, personas: 60, premio: lugares(...DOCE_PREMIOS) }), nombres: ["Ana Quispe"] },
    "de-cinco-palabras": uno({}, DE_CINCO_PALABRAS),
    "en-usdc": uno({ premio: "50 USDC" }, "Karen Salazar"),
    "sin-la-lista": uno({ gente: undefined } as Partial<DatosSorteo>),
    dos: varios(["Gabriela Flores", "Beto Mamani"], { premio: para(2) }),
    tres: varios(TRES, { premio: para(3) }),
    "tres-completos": varios(TRES_COMPLETOS, { premio: para(3) }),
    "tres-sin-saber-de-quien": varios(TRES, { premio: "Dos entradas al cine y una cena" }),
    "por-lugar": varios(TRES, { premio: lugares("Televisor", "Termo", "Libro") }),
    "por-lugar-largos": varios([DE_45_LETRAS, "Beto Mamani", TRES_COMPLETOS[0] ?? ""], { premio: lugares("Televisor de 55 pulgadas con soporte de pared", "Termo", "Libro") }),
    "seis-con-premio-propio": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 6), premio: lugares(...DOCE_PREMIOS.slice(0, 6)) }), nombres: DIEZ.slice(0, 3) },
    "tres-con-enteros": varios(TRES, { premio: conEnteros(...PASEOS.slice(0, 3)) }),
    "seis-con-enteros": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 6), premio: conEnteros(...PASEOS) }), nombres: DIEZ.slice(0, 3) },
    "seis-en-el-medio": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 6), premio: conEnteros(...EN_EL_MEDIO.slice(0, 6)) }), nombres: DIEZ.slice(0, 3) },
    "seis-vales": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 6), premio: conEnteros(...VALES) }), nombres: DIEZ.slice(0, 3) },
    "siete-comunes": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 7), premio: conEnteros(...COMUNES.slice(0, 7)) }), nombres: DIEZ.slice(0, 3) },
    "diez-en-prueba": { foto: sorteo(lang, { ganadores: DIEZ, premio: conEnteros(...EN_EL_MEDIO), red: "testnet" }), nombres: DIEZ.slice(0, 3) },
    cinco: varios([DE_45_LETRAS, "Beto Mamani", "María José Gutiérrez", "Juan Carlos Condori Choque", "Ana Quispe"], { premio: para(5) }),
    ocho: varios(DIEZ.slice(0, 8), { premio: "Dos entradas al cine" }),
    "diez-sin-saber-de-quien": { foto: sorteo(lang, { ganadores: DIEZ, premio: "Dos entradas al cine" }), nombres: DIEZ.slice(0, 6) },
    "ocho-con-palabra-larga": { foto: sorteo(lang, { ganadores: [PALABRA_LARGA, ...DIEZ.slice(1, 8)], premio: PREMIO_DE_60 }), nombres: [PALABRA_LARGA, ...DIEZ.slice(1, 4)] },
    muchos: { foto: sorteo(lang, { ganadores: VEINTICUATRO, total: 600, premio: "Dos entradas al cine" }), nombres: VEINTICUATRO.slice(0, 4) },
    "ocho-con-el-suyo": varios(DIEZ.slice(0, 8), { premio: lugares("Televisor", "Termo", "Libro", "Mochila", "Taza", "Polera", "Audífonos", "Una cena para dos") }),
    "diez-con-el-mismo": varios(DIEZ, { premio: para(10) }),
    veinticinco: { foto: sorteo(lang, { ganadores: VEINTICINCO, total: 600, premio: para(25) }), nombres: VEINTICINCO.slice(0, 9) },
    "un-equipo": varios(["Los Pumas"], { total: 12, equipos: true, premio: "Una mochila" }),
    equipos: varios(["Las Wawas del Barrio Norte", "Los Pumas"], { total: 12, equipos: true, premio: para(2) }),
    turnos: { foto: sorteo(lang, { ganadores: [...DIEZ, "Nora Paz", "Beto Rojas"], total: 12, premio: es ? "Turnos" : "Turns" }), nombres: DIEZ.slice(0, 8) },
    "turnos-con-nombre": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 5), total: 5, premio: "Turnos de limpieza de la sede del barrio", red: "testnet" }), nombres: DIEZ.slice(0, 5) },
    "turnos-largos": { foto: sorteo(lang, { ganadores: [...TRES_COMPLETOS, DE_45_LETRAS, ...DIEZ], total: 14, premio: "Turnos" }), nombres: [TRES_COMPLETOS[1] ?? ""] },
    "amigo-secreto": { foto: sorteo(lang, { ganadores: DIEZ.slice(0, 6), total: 6, premio: es ? "Amigo secreto" : "Secret Santa" }), nombres: DIEZ.slice(0, 6).sort((a, b) => a.localeCompare(b, "es")) },
    "amigo-secreto-de-muchos": { foto: sorteo(lang, { ganadores: VEINTICINCO, total: 25, premio: es ? "Amigo secreto del curso" : "Secret Santa at work" }), nombres: [...VEINTICINCO].sort((a, b) => a.localeCompare(b, "es")).slice(0, 9) },
    evento: deEvento("Meetup de diciembre", evento(3), TRES),
    "evento-de-uno": deEvento("Meetup de diciembre", evento(1), ["Gabriela Flores"]),
    "evento-con-uno-de-mas": deEvento("Meetup de diciembre", evento(7, (i) => (i === 0 ? { ganadores: TRES } : {})), TRES.slice(1)),
    "evento-largo": deEvento("Encuentro anual de comunidades tecnológicas de Bolivia", evento(9, (i) => (i === 1 ? { ganadores: DIEZ } : i === 2 ? SIN_GUARDAR : {})), ["Gabriela Flores"], true),
    // Un solo sorteo con un premio por lugar: con tres se ve a cada quien con lo suyo, y con ocho no entran todos.
    "evento-de-tres-premios": deEvento("Meetup de diciembre", evento(1, () => ({ ganadores: TRES, prize: lugares("Bici", "Termo", "Libro") })), [...TRES].reverse()),
    "evento-de-ocho-premios": deEvento("Meetup de diciembre", evento(1, () => ({ ganadores: DIEZ.slice(0, 8), prize: lugares("Bici", "Termo", "Libro", "Polera", "Taza", "Gorra", "Mochila", "Cuaderno") })), []),
    "evento-de-diez-premios-largos": deEvento("Meetup de diciembre", evento(1, () => ({ ganadores: DIEZ, prize: `10 en orden: ${DOCE_PREMIOS.slice(0, 10).map((p) => p.split(",").join("")).join(", ")}.` })), []),
    "evento-sin-guardar": { ...deEvento("Encuentro anual de comunidades tecnológicas de Bolivia", evento(3, () => SIN_GUARDAR), []), sinQr: true },
    "evento-de-los-dos-modos": deEvento("Meetup de diciembre", evento(3, (i) => (i === 1 ? { net: "testnet" } : {})), TRES, true),
    prueba: uno({ red: "testnet" }),
    "prueba-de-tres": varios(TRES, { premio: lugares("Televisor", "Termo", "Libro"), red: "testnet" }),
    "sin-sello": { ...uno({ sinSello: true, red: undefined, numero: undefined }), sinQr: true },
    logo: uno({ logo: x.logo }),
    "logo-de-tres": varios(TRES, { premio: para(3), logo: x.logo }),
    "logo-y-un-solo-premio": uno({ logo: x.logo, total: 2000 }, DE_45_LETRAS),
    "logo-y-muchos": { foto: sorteo(lang, { ganadores: DIEZ, total: 2000, logo: x.logo }), nombres: TRES },
    "con-evento": uno({ evento: "Feria de ciencias" }),
    "con-evento-largo": uno({ evento: EVENTO_DE_60, red: "testnet" }, DE_45_LETRAS),
    "con-evento-de-una-palabra": uno({ evento: PALABRA_LARGA }),
    "con-evento-y-por-lugar": varios(TRES, { premio: lugares("Televisor", "Termo", "Libro"), evento: EVENTO_DE_60 }),
    "con-evento-y-diez": varios(DIEZ, { premio: para(10), evento: "Sorteo del 24 de diciembre" }),
    "con-evento-y-turnos": { foto: sorteo(lang, { ganadores: DIEZ, total: 10, premio: es ? "Turnos" : "Turns", evento: EVENTO_DE_60 }), nombres: DIEZ.slice(0, 4) },
    "con-evento-y-logo": uno({ evento: "Sorteo del 24 de diciembre", logo: x.logo }),
    "con-evento-largo-y-logo": uno({ evento: EVENTO_DE_60, logo: x.logo, total: 2000 }, DE_45_LETRAS),
    empresa: uno({ ...deEmpresa, empresa: CAFE }),
    "empresa-tres": varios(TRES_COMPLETOS, { ...deEmpresa, empresa: CAFE }),
    "empresa-marca-larga": uno({ ...deEmpresa, empresa: PANADERIA, premio: PREMIO_DE_60 }, DE_45_LETRAS),
    "empresa-con-logo": uno({ ...deEmpresa, empresa: { ...PANADERIA, color: "morado", logo: x.deEmpresa }, red: "testnet" }),
  };
}

export function casosDeCampana(lang: Lang, x: Extras): Record<string, DatosDeLaFotoDeCampana> {
  const es = lang === "es";
  const base: DatosDeLaFotoDeCampana = {
    empresa: CAFE,
    rotulo: es ? "Sorteo" : "Draw",
    premio: es ? "3 premios de 40 dólares digitales" : "3 prizes of 40 digital dollars",
    cuando: es ? ["Sábado 19 de diciembre", "Anotate gratis de 17:00 a 19:30", "Sorteo a las 20:00"] : ["Saturday, December 19", "Sign up free from 17:00 to 19:30", "Draw at 20:00"],
    lugar: "Plaza 24 de Septiembre",
  };
  return {
    campana: base,
    "campana-larga": { ...base, empresa: PANADERIA, lugar: "Salón Municipal de Convenciones de la Avenida San Martín 150" },
    "campana-con-logo": {
      ...base,
      empresa: { ...CAFE, color: null, logo: x.deEmpresa },
      premio: es ? `${PREMIO_DE_60}, para 10 personas` : `${PREMIO_DE_60}, for 10 people`,
      cuando: es ? ["Miércoles 30 de septiembre", "Anotate gratis de 17:00 a 01:30 del jueves", "Sorteo el jueves a las 02:00"] : ["Wednesday, September 30", "Sign up free from 17:00 to 01:30 on Thursday", "Draw on Thursday at 02:00"],
    },
  };
}
