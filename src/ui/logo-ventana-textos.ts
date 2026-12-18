import { getLang } from "../idioma";

/**
 * Los textos de la ventana Tu logo y de sus escenas, en los dos idiomas, y sus íconos. Bajan con la ventana: no están en el
 * diccionario de la página, que se carga siempre. A la vista hay tres palabras (Tu logo, Quitar y Listo), más las dos de
 * un aviso cuando lo hay: el resto es el nombre que lee el lector de pantalla. Se leen en el momento, así que la ventana
 * cambia de idioma sin recargar. `logo-ventana-textos.test.ts` mira que los dos idiomas tengan las mismas claves, que el
 * inglés vaya sin tildes y que ninguno lleve punto y coma, comillas angulares, punto medio, rayas largas ni flechas.
 */

export const ES = {
  titulo: "Tu logo", cerrar: "Cerrar", listo: "Listo", quitar: "Quitar", elegir: "Elegir imagen", otra: "Elegir otra", pegar: "Pegar", reintentar: "Reintentar",
  borroso: "Sale borroso", corta: "Se corta", letra: "Letra chica", contraste: "Poco contraste", noabre: "No abre", pesada: "Muy pesada", sinimg: "Sin imagen", esFoto: "Es una foto",
  mas: "Acercar", menos: "Alejar", girar: "Girar un cuarto", volver: "Como estaba",
  formas: "Forma", fondos: "Fondo", libre: "Como es", cuadrado: "Cuadrado", circulo: "Círculo", simbolo: "Símbolo",
  sin: "Sin fondo", blanco: "Blanco", oscuro: "Oscuro", gris: "Gris", color: "Color del logo", vino: "Como vino",
  vistas: "Dónde sale", pantalla: "Pantalla grande", gana: "Quien gana", foto: "La foto", celular: "El celular", ampliar: "Ver en grande",
  ultimos: "Tus logos", logo: "Logo", enUso: "en uso", todos: "Ver todos", menosLogos: "Ver menos", soloVez: "solo hasta cerrar el navegador",
  marco: "Tu logo. Las flechas lo mueven, más y menos lo acercan, cero lo deja como estaba.",
  trab: "Acomodando", centrado: "Centrado", tam: "Tamaño", der: "a la derecha", izq: "a la izquierda", arr: "arriba", aba: "abajo", girado: "Girado", grados: "grados",
  noSale: "no salió en el último show de este aparato",
  puesto: "Logo listo", sacado: "Logo quitado", borrar: "Borrar", borrado: "Borrado", deshacer: "Deshacer", perdido: "Tu logo, el navegador lo borró",
  // Las escenas: datos de ejemplo, con nombres inventados.
  eHecho: "Hecho con", eSe: "Se sortea", ePremio: "Una bicicleta", eSaltar: "Saltar", eRelator: "¡Nora Quispe pasa al frente!",
  eGano: "Ganó", eJuego: "Carrera de llamas",
};

export const EN: Record<keyof typeof ES, string> = {
  titulo: "Your logo", cerrar: "Close", listo: "Done", quitar: "Remove", elegir: "Choose image", otra: "Choose another", pegar: "Paste", reintentar: "Try again",
  borroso: "Looks blurry", corta: "Cut off", letra: "Small text", contraste: "Low contrast", noabre: "Won't open", pesada: "Too heavy", sinimg: "No image", esFoto: "It is a photo",
  mas: "Zoom in", menos: "Zoom out", girar: "Turn a quarter", volver: "Start over",
  formas: "Shape", fondos: "Background", libre: "As it is", cuadrado: "Square", circulo: "Circle", simbolo: "Symbol",
  sin: "No background", blanco: "White", oscuro: "Dark", gris: "Gray", color: "Logo color", vino: "As it came",
  vistas: "Where it goes", pantalla: "Big screen", gana: "The winner", foto: "The photo", celular: "The phone", ampliar: "See it big",
  ultimos: "Your logos", logo: "Logo", enUso: "in use", todos: "See all", menosLogos: "See fewer", soloVez: "only until the browser closes",
  marco: "Your logo. Arrows move it, plus and minus zoom, zero starts over.",
  trab: "Working", centrado: "Centered", tam: "Size", der: "right", izq: "left", arr: "up", aba: "down", girado: "Turned", grados: "degrees",
  noSale: "did not show in the last show on this device",
  puesto: "Logo ready", sacado: "Logo removed", borrar: "Delete", borrado: "Deleted", deshacer: "Undo", perdido: "Your logo, the browser cleared it",
  eHecho: "Made with", eSe: "Up for grabs", ePremio: "A bicycle", eSaltar: "Skip", eRelator: "Nora Quispe takes the lead!",
  eGano: "Winner", eJuego: "Llama race",
};

export type ClaveVentana = keyof typeof ES;
/** El texto en el idioma de ahora. */
export const tx = (k: ClaveVentana): string => (getLang() === "en" ? EN : ES)[k];

const I = (d: string): string => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const CH = {
  izq: I('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  der: I('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'),
  arr: I('<path d="M5.5 14.5L12 8l6.5 6.5"/>'),
  aba: I('<path d="M5.5 9.5L12 16l6.5-6.5"/>'),
};
const TRIANGULO = I('<path d="M12 4L21 19.5H3zM12 10v4.2M12 16.8v.2"/>'), PARTIDA = I('<path d="M4 5h7l-1.5 4 3 2.5-2 3.5 1.5 4H4zM15 5h5v14h-4l-1.5-4 2-3.5-3-2.5z"/>');

/** Los íconos: trazos de 24 x 24 que toman el color de la letra. Son marcado fijo, nunca algo que venga de afuera. */
export const ICO = {
  x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  mas: I('<path d="M12 5.5v13M5.5 12h13"/>'),
  menos: I('<path d="M5.5 12h13"/>'),
  // Girar: un cuadro con la flecha de un cuarto de vuelta arriba. No se confunde con recargar.
  girar: I('<rect x="3.5" y="9.5" width="11" height="11" rx="2"/><path d="M8 5.5h6.5a4.5 4.5 0 0 1 4.5 4.5v4"/><path d="M16.5 11.8L19 14.5l2.5-2.7"/>'),
  // Como estaba: la flecha de deshacer de siempre.
  volver: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  imagenMas: I('<path d="M20 12.5V19H4V5h9.5M4 16.2l4.5-4.5 3.6 3.6 3-3 4.9 4.9"/><path d="M18 2.8v6.4M14.8 6h6.4"/>'),
  imagen: I('<path d="M4 5h16v14H4zM4 16.2l4.5-4.5 3.6 3.6 3-3 4.9 4.9"/><circle cx="15.3" cy="9.2" r="1.5"/>'),
  pegar: I('<path d="M8.5 5H6a1 1 0 0 0-1 1v13.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5M8.5 3.5h7v3.2h-7z"/><path d="M12 10.5v6M9 13.5h6"/>'),
  tacho: I('<path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v5.5M13.7 10.5v5.5"/>'),
  noabre: PARTIDA,
  sinimg: PARTIDA,
  pesada: I('<path d="M6.5 9.5h11L20 20H4z"/><path d="M9 9.5a3 3 0 1 1 6 0"/>'),
  // No salió en el show: un ojo tachado.
  noSale: I('<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/><path d="M4.5 19.5l15-15"/>'),
  borroso: TRIANGULO,
  corta: TRIANGULO,
  letra: TRIANGULO,
  contraste: TRIANGULO,
  esFoto: TRIANGULO,
  bien: I('<path d="M5 12.5l4.7 4.7L19 7.5"/>'),
  arriba: I('<path d="M6 15l6-6 6 6"/>'),
  // Ver en grande: las cuatro esquinas que se abren.
  ampliar: I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  // Solo hasta cerrar el navegador: un reloj chico.
  reloj: I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  ch: CH,
  // La mano de la primera vez: un dedo que arrastra.
  mano: I('<path d="M9.5 12.5V5a1.7 1.7 0 0 1 3.4 0v5.5M12.9 9.8a1.7 1.7 0 0 1 3.4 0v1.6M16.3 10.6a1.7 1.7 0 0 1 3.2.8v3.6a6.5 6.5 0 0 1-6.5 6.5h-1.3a5.6 5.6 0 0 1-4.6-2.4l-2.6-3.8a1.6 1.6 0 0 1 2.5-2l2.1 2.4"/>'),
};
