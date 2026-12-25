import { getLang } from "../idioma";
import type { Campo } from "./codigo";

/** Lo que dice el vestidor, en los dos idiomas. Ningún nombre dice de quién es cada cosa: todas son para todas las personas. */
const DICE = {
  es: {
    entrada: "Cambiar mi personaje", vestir: "Vestí a tu personaje", abriendo: "Abriendo",
    noAbrio: "No se pudo abrir. Probá de nuevo.",
    titulo: "Tu personaje", cerrar: "Cerrar", girar: "Girar a tu personaje", izquierda: "Girar a la izquierda", derecha: "Girar a la derecha", frente: "De frente", costado: "De costado", espalda: "De espaldas",
    partes: "Qué cambiar", sorprendeme: "Sorprendeme", listo: "Listo", mio: "El de mi nombre", volvio: "Volvió el de tu nombre", atras: "Volver atrás", deAntes: "Volvió lo que tenías", cambio: "Ahora: {cosas}", taparia: "Con esta ropa no se vería.", otraRopa: "Elegir otra ropa", coleccion: "Colección de Stellar", hecho: "Hecho con", faltaGuardar: "Falta guardar. Tocá Listo, o la equis otra vez para salir.", noQueda: "Este aparato no deja guardar. Dura hasta que cierres la página.",
    yaCerro: "La lista ya cerró. Seguís con el personaje de antes.",
  },
  en: {
    entrada: "Change my character", vestir: "Dress your character", abriendo: "Opening",
    noAbrio: "It did not open. Try again.",
    titulo: "Your character", cerrar: "Close", girar: "Turn your character", izquierda: "Turn left", derecha: "Turn right", frente: "Front", costado: "Side", espalda: "Back",
    partes: "What to change", sorprendeme: "Surprise me", listo: "Done", mio: "From my name", volvio: "Back to your name", atras: "Undo", deAntes: "Back to what you had", cambio: "Now: {cosas}", taparia: "It would not show with these clothes.", otraRopa: "Pick other clothes", coleccion: "Stellar collection", hecho: "Built on", faltaGuardar: "Not saved yet. Tap Done, or the X again to leave.", noQueda: "Not saved on this device. It lasts until you close the page.",
    yaCerro: "The list is closed. You keep the character you had.",
  },
} as const;
export type Texto = keyof (typeof DICE)["es"];
const idioma = (): 0 | 1 => (getLang() === "en" ? 1 : 0);
export const dice = (cual: Texto): string => DICE[idioma() ? "en" : "es"][cual];

/** Las partes del personaje, que son las pestañas del vestidor. */
export const PARTES = { piel: ["Piel", "Skin"], cara: ["Cara", "Face"], pelo: ["Pelo", "Hair"], barba: ["Barba", "Beard"], lentes: ["Lentes", "Glasses"], gorro: ["Gorro", "Hat"], ropa: ["Ropa", "Clothes"], pies: ["Pies", "Feet"], lleva: ["Cosas", "Things"], stellar: ["Stellar", "Stellar"], festejo: ["Festejo", "Cheer"] } as const;
export type Parte = keyof typeof PARTES;
export const nombreDeLaParte = (p: Parte): string => PARTES[p][idioma()];

export const GRUPOS: Readonly<Record<Campo, readonly [es: string, en: string]>> = {
  piel: ["Color de piel", "Skin color"], cabeza: ["Forma de la cara", "Face shape"], gesto: ["Gesto", "Expression"], pestanas: ["Pestañas", "Eyelashes"], lentes: ["Lentes", "Glasses"], peinado: ["Peinado", "Hairstyle"], colorPelo: ["Color de pelo", "Hair color"],
  barba: ["Barba", "Beard"], bigote: ["Bigote", "Mustache"], colorBarba: ["Color de barba", "Beard color"], gorro: ["Gorro", "Hat"], colorGorro: ["Color del gorro", "Hat color"], ropa: ["Ropa", "Clothes"], colorRopa: ["Color de la ropa", "Clothes color"],
  colorDetalle: ["El otro color", "The other color"], lleva: ["Lo que llevo", "What I carry"], festejo: ["Si gano", "If I win"], calzado: ["Calzado", "Shoes"], medias: ["Medias", "Socks"], colorStellar: ["Color de la colección", "Collection color"], parche: ["Parche de un evento", "Event patch"],
};
export const nombreDelGrupo = (c: Campo): string => GRUPOS[c][idioma()];

const PELO = {
  negro: ["Negro", "Black"], cafeOscuro: ["Café oscuro", "Dark brown"], cafe: ["Café", "Brown"], castano: ["Castaño", "Chestnut"], rubio: ["Rubio", "Blond"], colorado: ["Colorado", "Red"], canoso: ["Canas", "Gray"], azul: ["Azul", "Blue"],
  turquesa: ["Turquesa", "Turquoise"], violeta: ["Violeta", "Violet"], rosa: ["Rosa", "Pink"],
} as const;
const TELA = {
  rosa: ["Magenta", "Magenta"], rosita: ["Rosa", "Pink"], rojo: ["Rojo", "Red"], naranja: ["Naranja", "Orange"], durazno: ["Durazno", "Peach"], verde: ["Verde", "Green"], agua: ["Turquesa", "Turquoise"], menta: ["Menta", "Mint"],
  celeste: ["Celeste", "Light blue"], azul: ["Azul", "Blue"], morado: ["Morado", "Purple"], lila: ["Lila", "Lilac"], blanco: ["Blanco", "White"], grafito: ["Gris oscuro", "Dark gray"],
} as const;
type Nombres = Readonly<Record<string, readonly [es: string, en: string]>>;
/** Cómo se llama cada opción del catálogo (`codigo.ts`), por su campo. */
export const OPCIONES: Readonly<Record<Campo, Nombres>> = {
  piel: { porcelana: ["Muy clara", "Very light"], clara: ["Clara", "Light"], dorada: ["Dorada", "Golden"], triguena: ["Trigueña", "Tan"], canela: ["Canela", "Cinnamon"], marron: ["Marrón", "Brown"], oscura: ["Oscura", "Dark"], ebano: ["Muy oscura", "Very dark"] },
  cabeza: { recta: ["Recta", "Straight"], suave: ["Suave", "Soft"], redonda: ["Redonda", "Round"], larga: ["Larga", "Long"] },
  gesto: { alegre: ["Alegre", "Cheerful"], risa: ["Risa", "Laughing"], radiante: ["Radiante", "Beaming"], firme: ["Firme", "Firm"], curiosa: ["Con curiosidad", "Curious"], serena: ["Con calma", "Calm"], maravilla: ["Con asombro", "Amazed"], carcajada: ["Carcajada", "Big laugh"] },
  pestanas: { cortas: ["Cortas", "Short"], largas: ["Largas", "Long"] },
  lentes: { nada: ["Sin lentes", "No glasses"], redondos: ["Redondos", "Round"], cuadrados: ["Cuadrados", "Square"], sol: ["De sol", "Shades"], aviador: ["Aviador", "Aviators"], lectura: ["De lectura", "Readers"] },
  peinado: {
    raya: ["Con raya", "Side part"], jopo: ["Jopo", "Quiff"], puntas: ["En puntas", "Spiky"], mechon: ["Con mechón", "Tuft"], alto: ["Alto", "High top"], revuelto: ["Revuelto", "Messy"], flequillo: ["Flequillo", "Bangs"], rulos: ["Rulos", "Curly"],
    hastaLaCara: ["Lacio", "Straight"], melena: ["Melena", "Bob"], ondas: ["Ondas", "Wavy"], largo: ["Largo", "Long"], largoFlequillo: ["Largo con flequillo", "Long with bangs"], trenzas: ["Trenzas", "Braids"], rulosCortos: ["Rulos cortos", "Short curls"], rapado: ["Rapado al costado", "Undercut"], atado: ["Atado", "Ponytail"],
  },
  colorPelo: PELO,
  barba: { nada: ["Sin barba", "No beard"], corta: ["Corta", "Short"], completa: ["Completa", "Full"] }, bigote: { nada: ["Sin bigote", "No mustache"], clasico: ["Con bigote", "Mustache"] }, colorBarba: PELO,
  gorro: { nada: ["Sin gorro", "No hat"], gorra: ["Gorra", "Cap"], reves: ["Gorra al revés", "Backwards cap"], lana: ["De lana", "Beanie"], boina: ["Boina", "Beret"], sombrero: ["Sombrero", "Brim hat"], chulo: ["Chulo", "Chullo"], vincha: ["Vincha", "Headband"], auriculares: ["Audífonos", "Headphones"], "gorra visera": ["Gorra lisa", "Plain cap"], "gorra stellar": ["Gorra de Stellar", "Stellar cap"] },
  colorGorro: TELA,
  ropa: { remera: ["Polera", "T-shirt"], campera: ["Chamarra", "Puffer jacket"], buzo: ["Buzo", "Hoodie"], camisa: ["Camisa", "Plaid shirt"], saco: ["Saco", "Blazer"], poncho: ["Poncho", "Poncho"], tejido: ["Chompa", "Sweater"], chalina: ["Abrigo y chalina", "Coat and scarf"],
    "buzo cierre": ["Con capucha", "Zip hoodie"], "campera deportiva": ["Deportiva", "Track jacket"], "remera estampa": ["Estampada", "Graphic tee"], "buzo stellar": ["Buzo de Stellar", "Stellar hoodie"], "remera stellar": ["Polera de Stellar", "Stellar T-shirt"], "campera stellar": ["Chamarra de Stellar", "Stellar jacket"],
  },
  colorRopa: TELA, colorDetalle: TELA,
  lleva: { nada: ["Nada", "Nothing"], mochila: ["Mochila", "Backpack"], credencial: ["Credencial", "Badge"], camara: ["Cámara", "Camera"], "mochila urbana": ["Mochila lisa", "Plain backpack"], "mochila stellar": ["Mochila de Stellar", "Stellar backpack"] },
  festejo: { trofeo: ["Premio en alto", "Prize up high"], saltos: ["A los saltos", "Jumping"], baile: ["Baile", "Dance"], zapateo: ["Zapateo", "Stomp dance"] },
  calzado: { zapatos: ["Zapatos", "Shoes"], zapatillas: ["Zapatillas", "Sneakers"] },
  medias: { cortas: ["Cortas", "Low"], altas: ["Altas, con short", "High, with shorts"], "altas stellar": ["De Stellar", "Stellar socks"] },
  colorStellar: { negro: ["Negro", "Black"], blanco: ["Blanco", "White"] },
  // Uno por cada parche de `PARCHES`, en `codigo.ts`.
  parche: {},
};
export const nombreDeLaOpcion = (c: Campo, id: string): string => OPCIONES[c][id]?.[idioma()] ?? id;
