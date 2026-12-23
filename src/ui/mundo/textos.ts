import { getLang, t } from "../../i18n";

/**
 * Los textos propios de la pantalla del mundo (#773), en los dos idiomas. Viven acá y no en el diccionario de la página para que
 * bajen solo con su bandera. Lo que la página ya dice (Premios, Listo, Ganan 3, Deshacer) se sigue leyendo de su
 * diccionario.
 */
export const TEXTOS = {
  es: {
    traer: "Traé a tu gente",
    otroMas: "Sumá a alguien más",
    sortear: "Sortear",
    sortearEntre: "Sortear entre {n}",
    sortearTurnos: "Sortear {n} turnos",
    gente: "Tu gente",
    unNombre: "Un nombre",
    sumar: "Sumar",
    flechas: "Usá las flechas de arriba y abajo",
    comoTexto: "Editar todo como texto",
    comoLista: "Volver a los renglones",
    sacarA: "Sacar a {nombre}",
    yaEsta: "{nombre} ya está",
    veces: "{n} veces",
    suelta: "Soltala acá",
    todosLosJuegos: "{juego}. Ver todos los juegos",
    eligiendo: "Eligiendo un juego",
    enOtroAparato: "No en este aparato",
    premioDe: "{premio}, {cuantos}. Abrir los premios",
    seSortea: "Lo que se sortea",
    busca: "Buscá o escribí",
    buscaAria: "Buscá un premio o escribí el tuyo",
    sumarEste: "Sumar este premio",
    estantes: "Estantes",
    unToque: "Sumar con un toque",
    noEsta: "No está en los estantes. Tocá el más y queda con ese nombre.",
    mover: "Mover {premio}. Usá las flechas de arriba y abajo",
    nombre: "Nombre del premio",
    cuanto: "Cuánto",
    detalles: "Detalles",
    varias: "Jugar varias veces",
    comoSalen: "Cómo salen los premios",
    todosJuntos: "Todos en un juego",
    todosJuntosDice: "Un solo juego y salen los {n}",
    unoParaCada: "Un juego para cada uno",
    unoParaCadaDice: "{n} juegos. En el medio podés cambiarlos o juntar los que faltan",
    sinSumar: "{premio} no se sumó. Si es tu premio, tocá el más.",
    recorte: "Entran {n} premios, uno por persona.",
    esperan: "Esperan gente: {cuales}.",
    volvieron: "De vuelta: {cuales}.",
    yMas: "y {n} más",
    noVan: "Sacarlos",
    corto: "Un nombre lleva al menos 2 letras.",
    largo: "Eso es muy largo para un nombre.",
    otraVez: "{entro} Tocá otra vez para sortear.",
  },
  en: {
    traer: "Bring your people",
    otroMas: "Add one more person",
    sortear: "Draw",
    sortearEntre: "Draw among {n}",
    sortearTurnos: "Draw {n} turns",
    gente: "Your people",
    unNombre: "A name",
    sumar: "Add",
    flechas: "Use the up and down arrows",
    comoTexto: "Edit everything as text",
    comoLista: "Back to the rows",
    sacarA: "Remove {nombre}",
    yaEsta: "{nombre} is already in",
    veces: "{n} times",
    suelta: "Drop it here",
    todosLosJuegos: "{juego}. See all the games",
    eligiendo: "Choosing a game",
    enOtroAparato: "Not on this device",
    premioDe: "{premio}, {cuantos}. Open the prizes",
    seSortea: "What you are giving away",
    busca: "Search or type",
    buscaAria: "Search for a prize or type your own",
    sumarEste: "Add this prize",
    estantes: "Shelves",
    unToque: "Add with one tap",
    noEsta: "It is not on the shelves. Tap plus and it keeps that name.",
    mover: "Move {premio}. Use the up and down arrows",
    nombre: "Prize name",
    cuanto: "How much",
    detalles: "Details",
    varias: "Play several times",
    comoSalen: "How the prizes come out",
    todosJuntos: "All in one game",
    todosJuntosDice: "One game and all {n} come out",
    unoParaCada: "One game for each",
    unoParaCadaDice: "{n} games. In between you can change them or finish in one game",
    sinSumar: "{premio} was not added. If it is your prize, tap plus.",
    recorte: "{n} prizes fit, one per person.",
    esperan: "Waiting for more people: {cuales}.",
    volvieron: "Back in: {cuales}.",
    yMas: "and {n} more",
    noVan: "Remove them",
    corto: "A name needs at least 2 letters.",
    largo: "That is too long for a name.",
    otraVez: "{entro} Tap again to draw.",
  },
} as const;

export type ClaveDelMundo = keyof (typeof TEXTOS)["es"];

/** Pone los datos en su lugar: `{n}`, `{nombre}`. */
export const llenar = (texto: string, datos: Record<string, string | number>): string => Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), texto);

/** El texto en el idioma de la página. Lo que no es de acá sale del diccionario de siempre. */
export function tx(clave: ClaveDelMundo | (string & {}), datos: Record<string, string | number> = {}): string {
  const suyos: Readonly<Record<string, string>> = TEXTOS[getLang()];
  return llenar(suyos[clave] ?? t(clave), datos);
}
