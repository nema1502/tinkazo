/**
 * Lo que se puede sortear con un toque, en cinco estantes, y cómo se escribe cada cosa. Los estantes y sus cosas van en el orden en
 * que más se regalan, así lo común queda a la vista. Lo que no está se escribe, y `cualPremio` le busca el dibujo.
 *
 * Un premio de acá es una etiqueta con un dibujo. No promete nada, no mueve plata y no entra en lo que se sella ni en el
 * comprobante: ahí va el nombre del premio, como siempre.
 */

import type { Lang } from "../idioma";
import type { Dibujo } from "./dibujos";

/**
 * Lo que se lee y lo que se escribe de una cosa, en español y en inglés. Primero va el nombre con que queda el premio, que se
 * reconoce solo, y después de la barra las otras palabras con que la gente lo pide. En español van juntas las de Bolivia, México,
 * Colombia, Argentina, Chile, Perú y España. Lo que se escribe igual en los dos idiomas va en el tercer lugar.
 *
 * Las palabras van en minúsculas, sin tildes y separadas por espacios. El plural y el diminutivo se reconocen solos. Una frase va
 * con guion bajo (`dolar_digital`), y manda sobre las palabras sueltas que tiene adentro. Con un signo de pregunta adelante, la
 * palabra vale solo si no hay ninguna otra: `?bs` es plata, pero en «Vale de Bs 100» manda el vale.
 */
export type Cosa = readonly [es: string, en: string, ambos?: string];

export interface Estante {
  readonly nombre: Readonly<Record<Lang, string>>;
  /** El dibujo de su pestaña. */
  readonly dibujo: Dibujo;
  readonly cosas: Readonly<Partial<Record<Dibujo, Cosa>>>;
}

export const ESTANTES: readonly Estante[] = [
  {
    nombre: { es: "Merch", en: "Merch" },
    dibujo: "polera",
    cosas: {
      polera: ["Polera|polo remera playera camiseta camisa franela", "T-shirt|shirt", "jersey"],
      stickers: ["Stickers|calcomania pegatina", "Stickers"],
      taza: ["Taza|tazon jarro", "Mug|cup"],
      termo: ["Termo|botella tomatodo vaso", "Water bottle|bottle tumbler", "stanley_cup"],
      gorra: ["Gorra|gorro jockey cachucha visera sombrero", "Cap|hat"],
      buzo: ["Buzo|poleron canguro sudadera chompa chamarra campera chaqueta casaca sueter", "Hoodie|sweater jacket"],
      bolsa: ["Bolsa de tela|bolsa bolso", "Tote bag|bag", "tote"],
      libreta: ["Libreta|cuaderno agenda", "Notebook"],
      lapicera: ["Lapicera|lapicero boligrafo birome esfero pluma lapiz marcador", "Pen|pencil marker"],
      medias: ["Medias|calcetin", "Socks"],
      llavero: ["Llavero", "Keychain|badge", "pin"],
      mochila: ["Mochila|maletin", "Backpack"],
      lentes: ["Lentes de sol|lentes lente gafas anteojos", "Sunglasses|glasses"],
      paraguas: ["Paraguas|sombrilla", "Umbrella"],
    },
  },
  {
    nombre: { es: "Plata", en: "Money" },
    dibujo: "usdc",
    cosas: {
      usdc: ["USDC|dolar_digital cripto", "USDC|digital_dollar crypto", "xlm"],
      vale: ["Vale|tarjeta cupon bono credito recarga saldo ?suscripcion ?licencia", "Gift card|giftcard coupon voucher credit top_up ?card ?subscription ?license ?licence", "?amazon ?spotify ?netflix ?canva ?adobe ?notion"],
      descuento: ["Descuento", "Discount", "?%"],
      efectivo: ["Efectivo|?dinero ?plata ?bs ?boliviano ?dolar ?peso ?sol ?euro", "Cash|?money ?dollar", "?usd ?$ ?€"],
    },
  },
  {
    nombre: { es: "Tecno", en: "Tech" },
    dibujo: "auris",
    cosas: {
      auris: ["Audífonos|audis auricular", "Headphones", "earbuds airpods headset"],
      parlante: ["Parlante|altavoz bocina", "Speaker", "alexa"],
      cargador: ["Cargador portátil|cargador bateria", "Power bank|charger battery", "powerbank"],
      reloj: ["Reloj", "Watch|smart_band fitness_tracker", "smartwatch"],
      celular: ["Celular|celu telefono movil", "Phone", "iphone smartphone"],
      laptop: ["Laptop|computadora compu ordenador portatil notebook", "Laptop|computer", "macbook tablet ipad"],
      tele: ["Tele|televisor pantalla proyector", "TV|screen", "monitor television"],
      consola: ["Consola|videojuego ?control", "Game console|controller video_game ?gaming", "playstation ps xbox nintendo joystick ?gamer"],
      camara: ["Cámara", "Camera", "gopro webcam"],
    },
  },
  {
    nombre: { es: "Salidas", en: "Outings" },
    dibujo: "entrada",
    cosas: {
      entrada: ["Entrada|invitacion cupo boleta boleto tiquete concierto festival teatro partido", "Show pass|ticket seat concert show festival", "stand_up"],
      pizza: ["Cena|almuerzo comida parrillada asado churrasco hamburguesa desayuno pollo", "Dinner|lunch breakfast meal burger", "pizza sushi brunch"],
      cine: ["Cine|pelicula pipoca palomita", "Movie night|movie popcorn"],
      curso: ["Curso|beca taller clase capacitacion inscripcion", "Course|class scholarship workshop training", "bootcamp platzi udemy"],
      credencial: ["Pase VIP|credencial ?pase", "VIP pass|?pass", "vip"],
      mentoria: ["Mentoría|asesoria consulta consultoria", "Mentoring|mentorship consulting", "coaching"],
      foto: ["Foto con alguien|foto fotografia", "Photo with someone|photo picture", "selfie greet"],
      gimnasio: ["Mes de gimnasio|gimnasio mancuerna", "Gym membership|?membership", "gym"],
      viaje: ["Viaje|pasaje vuelo avion fin_de_semana escapada vacacion maleta", "Trip|flight getaway vacation ride", "hotel"],
    },
  },
  {
    nombre: { es: "Casa", en: "Home" },
    dibujo: "peluche",
    cosas: {
      peluche: ["Peluche|juguete carrito oso muneco", "Plush toy|plush teddy toy", "lego"],
      chocolate: ["Chocolates|dulce bombon caramelo golosina", "Chocolates|candy sweets cookie"],
      torta: ["Torta|pastel tarta queque bizcocho paneton postre", "Cake"],
      canasta: ["Canasta|canaston cesta vivere", "Gift basket|basket"],
      libro: ["Libro|cuento novela", "Book"],
      planta: ["Planta|suculenta maceta flor ramo arreglo", "Plant|succulent flower", "cactus"],
      cafe: ["Café", "Coffee"],
      pelota: ["Pelota|balon", "Ball|football basketball"],
      colores: ["Caja de colores|lapiz_de_color color crayon acuarela plumon util", "Colored pencils|crayon supply"],
      perfume: ["Perfume|colonia", "Perfume"],
      manta: ["Manta|frazada cobija aguayo edredon", "Blanket"],
      ollas: ["Juego de ollas|olla sarten", "Cookware set|pot pan cookware"],
      licuadora: ["Licuadora|batidora", "Blender"],
      zapas: ["Zapatillas|zapato tenis", "Sneakers|shoe"],
      bici: ["Bici|bicicleta", "Bike|bicycle"],
      sorpresa: ["Sorpresa", "Surprise"],
    },
  },
];

/**
 * Lo que va con la caja sorpresa aunque se reconozca. No tiene nombre, y por eso empieza con la barra:
 *
 * - `accesorio` no tiene dibujo propio, y vale solo en su idioma: un «stand» sostiene un celular en inglés, y en español es un
 *   puesto de feria. A una funda también se le dice «case de celular», y esa frase va en la lista de español.
 * - `pieza` hace que una tarjeta no sea un vale: una tarjeta SIM o una de video.
 * - `vetado` es el alcohol, el tabaco y el juego por plata. Le gana también a lo que lo trae: una botella de vino no es un termo,
 *   y un boleto de rifa no es una entrada (`ADENTRO`, en `cual.ts`).
 */
export const SIN_DIBUJO = {
  accesorio: ["|casco funda case_de carcasa forro vidrio soporte porta chip palo raqueta control_remoto de_plata", "|helmet case cover laptop_sleeve stand holder racket selfie_stick", "cable protector"],
  pieza: ["|?memoria ?grafica", "|?memory ?graphics", "?sim ?sd ?video"],
  vetado: ["|vino cerveza singani licor cigarro tabaco loteria rifa apuesta botella_de_ron", "|wine beer liquor cigar tobacco lottery raffle betting rum", "whisky vodka tequila pisco champagne champan vape casino bingo"],
} as const satisfies Readonly<Record<string, Cosa>>;

/** Todas las cosas juntas, por su dibujo. */
export const COSAS = /* @__PURE__ */ Object.assign({}, ...ESTANTES.map((e) => e.cosas)) as Readonly<Record<Dibujo, Cosa>>;

/** El nombre con que queda un premio al tocarlo. Los que llevan un monto lo suman con `conMonto`. */
export const nombreDe = (cual: Dibujo, idioma: Lang): string => COSAS[cual][idioma === "es" ? 0 : 1].split("|")[0] ?? "";
