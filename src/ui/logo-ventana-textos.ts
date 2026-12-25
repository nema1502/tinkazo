import { getLang } from "../idioma";

/**
 * Los textos de la ventana Tu logo y de sus escenas, en los dos idiomas, y sus íconos. Bajan con la ventana: no están en el
 * diccionario de la página, que se carga siempre. A la vista va una palabra por herramienta, el botón que la deja perfecta y las dos
 * palabras de un aviso cuando lo hay: el resto es el nombre que lee el lector de pantalla. Se leen en el momento, así que la ventana
 * cambia de idioma sin recargar. `logo-ventana-textos.test.ts` mira que los dos idiomas tengan las mismas claves, que el
 * inglés vaya sin tildes y que ninguno lleve punto y coma, comillas angulares, punto medio, rayas largas ni flechas.
 */

export const ES = {
  titulo: "Tu logo", cerrar: "Cerrar", listo: "Listo", quitar: "Quitar", elegir: "Elegir imagen", otra: "Elegir otra", pegar: "Pegar", reintentar: "Reintentar",
  borroso: "Sale borroso", corta: "Se corta", letra: "Letra chica", contraste: "Poco contraste", noabre: "No abre", pesada: "Muy pesada", sinimg: "Sin imagen", esFoto: "Es una foto",
  mas: "Acercar", menos: "Alejar", girar: "Girar un cuarto", volver: "Empezar de nuevo",
  formas: "Forma", fondos: "Fondo", libre: "Como es", cuadrado: "Cuadrado", circulo: "Círculo", simbolo: "Símbolo",
  sin: "Sin fondo", blanco: "Blanco", oscuro: "Oscuro", gris: "Gris", color: "Color del logo", vino: "Como vino",
  vistas: "Dónde sale", pantalla: "Pantalla grande", gana: "Quien gana", foto: "La foto", celular: "El celular", ampliar: "Ver en grande",
  ultimos: "Tus logos", logo: "Logo", enUso: "en uso", todos: "Ver todos", menosLogos: "Ver menos", soloVez: "solo hasta cerrar el navegador",
  marco: "Tu logo. Las flechas lo mueven, más y menos lo acercan, cero empieza de nuevo.",
  // Las herramientas del editor, con su palabra a la vista.
  herramientas: "Qué cambiar", colores: "Color", bordes: "Bordes", recortar: "Recortar", recortarImagen: "Recortar la imagen", aire: "Aire alrededor", esquinas: "Esquinas", enderezar: "Enderezar",
  donde: "Para qué fondo", enClaro: "En lo claro", enOscuro: "En lo oscuro", otroColor: "Otro color", sinMarca: "Sin mi marca",
  rehacer: "Rehacer", deshecho: "Deshecho", rehecho: "Rehecho", hecho: "Hecho", perfecto: "Dejarlo perfecto", yaPerfecto: "Quedó perfecto", masChico: "Más chico",
  haceEntrar: "Que entre entero", haceDerecho: "Enderezarlo", haceChico: "Que se vea nítido", haceSimbolo: "Dejar solo el dibujo", haceEntero: "Verlo como es", haceFondo: "Cambiar el fondo",
  torcido: "Está torcido", pdf: "Es un PDF",
  ayudaNoabre: "Sacale una captura de pantalla a tu logo y elegila acá.", ayudaPdf: "Abrí el PDF, sacale una captura a tu logo y elegila acá.", ayudaSinimg: "Esa imagen está vacía. Probá con otra.",
  entera: "Toda la imagen", puntaAi: "Punta de arriba a la izquierda", puntaAd: "Punta de arriba a la derecha", puntaBi: "Punta de abajo a la izquierda", puntaBd: "Punta de abajo a la derecha", ladoA: "Lado de arriba", ladoB: "Lado de abajo", ladoI: "Lado izquierdo", ladoD: "Lado derecho", quedaCorte: "Queda el {ancho} % del ancho y el {alto} % del alto",
  trab: "Acomodando", centrado: "Centrado", tam: "Tamaño", der: "a la derecha", izq: "a la izquierda", arr: "arriba", aba: "abajo", girado: "Girado", grados: "grados",
  noSale: "no salió en el último show de este aparato",
  puesto: "Logo listo", sacado: "Logo quitado", borrar: "Borrar", borrado: "Borrado", deshacer: "Deshacer", perdido: "Tu logo, el navegador lo borró",
  // Las escenas: datos de ejemplo, con nombres inventados.
  eHecho: "Hecho con", eSe: "Se sortea", ePremio: "Una bicicleta", eSaltar: "Saltar", eRelator: "¡Nora Quispe pasa al frente!",
  eGano: "Ganó", eJuego: "Carrera de llamas", ePie: "Lista cerrada: {n}",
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
  herramientas: "What to change", colores: "Color", bordes: "Edges", recortar: "Crop", recortarImagen: "Crop the image", aire: "Space around", esquinas: "Corners", enderezar: "Straighten",
  donde: "For which background", enClaro: "On light", enOscuro: "On dark", otroColor: "Another color", sinMarca: "Without my brand",
  rehacer: "Redo", deshecho: "Undone", rehecho: "Redone", hecho: "Done", perfecto: "Make it perfect", yaPerfecto: "It is perfect", masChico: "Smaller",
  haceEntrar: "Fit it all in", haceDerecho: "Straighten it", haceChico: "Make it sharp", haceSimbolo: "Keep only the symbol", haceEntero: "See it as it is", haceFondo: "Change the background",
  torcido: "It is tilted", pdf: "It is a PDF",
  ayudaNoabre: "Take a screenshot of your logo and choose it here.", ayudaPdf: "Open the PDF, take a screenshot of your logo and choose it here.", ayudaSinimg: "That image is empty. Try another one.",
  entera: "Whole image", puntaAi: "Top left corner", puntaAd: "Top right corner", puntaBi: "Bottom left corner", puntaBd: "Bottom right corner", ladoA: "Top side", ladoB: "Bottom side", ladoI: "Left side", ladoD: "Right side", quedaCorte: "{ancho}% of the width and {alto}% of the height stay",
  trab: "Working", centrado: "Centered", tam: "Size", der: "right", izq: "left", arr: "up", aba: "down", girado: "Turned", grados: "degrees",
  noSale: "did not show in the last show on this device",
  puesto: "Logo ready", sacado: "Logo removed", borrar: "Delete", borrado: "Deleted", deshacer: "Undo", perdido: "Your logo, the browser cleared it",
  eHecho: "Made with", eSe: "Up for grabs", ePremio: "A bicycle", eSaltar: "Skip", eRelator: "Nora Quispe takes the lead!",
  eGano: "Winner", eJuego: "Llama race", ePie: "List closed: {n}",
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
  // Empezar de nuevo: la vuelta entera.
  volver: I('<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4.2 3.8v4.4h4.4"/>'),
  // Deshacer y rehacer: las flechas de siempre.
  atras: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  adelante: I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  varita: I('<path d="M4.5 19.5L14 10M12.2 8.2l3.6 3.6"/><path d="M17.5 3v4M15.5 5h4M20 11.5v3M18.5 13h3M9 3.5v3M7.5 5h3"/>'),
  gotero: I('<path d="M12 5.5v13M5.5 12h13"/>'),
  sol: I('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'),
  luna: I('<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>'),
  panel: {
    forma: I('<rect x="3.5" y="3.5" width="10" height="10" rx="2"/><circle cx="15.5" cy="15.5" r="5"/>'),
    color: I('<path d="M12 3.5s6 6.3 6 10.7a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5z"/>'),
    bordes: I('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M9 9h6v6H9z"/>'),
    recortar: I('<path d="M7 2.5V17h14.5M2.5 7H17v14.5"/>'),
    logos: I('<path d="M4 8h16v11.5H4zM6.5 5h11M8.5 2.5h7"/>'),
  },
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
  torcido: TRIANGULO,
  esFoto: TRIANGULO,
  pdf: PARTIDA,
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
