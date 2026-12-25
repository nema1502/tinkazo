import { getLang } from "../idioma";

/** Lo que se dice de quien ganó y no está (`quien-no-esta.ts`), en los dos idiomas. Vive aparte y sin la página: Mis sorteos lo lee también. */
const TEXTOS = {
  es: {
    volvio: "Volvió",
    noEstaOVolvio: "No está o volvió",
    volvioQuien: "Volvió {nombre}",
    volvioPregunta: "¿Volvió {nombre}? {otro} se queda sin el premio.",
    volvioPierde: "¿Volvió {nombre}? Vuelve el sorteo de antes y se pierde lo que cambiaste.",
    volvioSi: "Sí, volvió",
    volvioAlguien: "Volvió alguien",
    siVolvio: "Tocá si volvió",
    alFinal: "Al final se sortea de nuevo",
    alFinalVarios: "Al final se sortean {n} de nuevo",
    nadieMas: "Ya no queda nadie para otro reemplazo.",
    yaPagado: "Su premio ya se pagó o se está pagando.",
    falta: "Falta sortear de nuevo",
    otra: "Sortear de nuevo",
    otras: "Sortear de nuevo {n} premios",
    noEstaba: "no estaba",
    enLaMesa: "Quien ganó no estaba. Se sortea de nuevo.",
    enLaMesaVarios: "No estaban. Se sortea de nuevo.",
    varios: "{a} y {b}",
    nota: "{quienes} no están: sus {n} premios se sortean de nuevo entre {quedan} que quedan.",
    personas: "las {n} personas",
    equipos: "los {n} equipos",
  },
  en: {
    volvio: "Back again",
    noEstaOVolvio: "Not here or back",
    volvioQuien: "{nombre} is back",
    volvioPregunta: "Is {nombre} back? {otro} will not get the prize.",
    volvioPierde: "Is {nombre} back? The earlier draw returns and your changes are lost.",
    volvioSi: "Yes, back",
    volvioAlguien: "Someone is back",
    siVolvio: "Tap if they are back",
    alFinal: "Drawn again at the end",
    alFinalVarios: "{n} prizes drawn again at the end",
    nadieMas: "No one is left for another replacement.",
    yaPagado: "This prize is already paid or being paid.",
    falta: "Still to draw again",
    otra: "Draw again",
    otras: "Draw {n} prizes again",
    noEstaba: "was not here",
    enLaMesa: "The winner was not here. Their prize is drawn again.",
    enLaMesaVarios: "They were not here. We draw again.",
    varios: "{a} and {b}",
    nota: "{quienes} are not here: their {n} prizes are drawn again among the {quedan} left.",
    personas: "{n} people",
    equipos: "{n} teams",
  },
} as const;

/** El último dato puede ser un nombre: va al final, y lo que tenga adentro no se lee como otro dato. */
export const di = (clave: keyof (typeof TEXTOS)["es"], datos: Record<string, string | number> = {}): string =>
  Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), TEXTOS[getLang()][clave] as string);
