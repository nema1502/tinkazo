/**
 * Los textos propios del sitio con la cara nueva, en español y en inglés. Todo lo demás sale del diccionario de siempre
 * (`src/i18n.ts`), con las mismas palabras y los mismos números. Viven aparte porque sin `VITE_SITIO_NUEVO` no se usan: al armar se
 * suman al diccionario con que se escriben las páginas (`vite.config.ts`, `textosPorPagina`), y la portada los trae con su código.
 */
export const TEXTOS_SITIO = {
  es: {
    sSortear: "Sortear con Tinkazo",
    sComprobar: "Comprobar",
    // La portada
    sH1: "Sorteos que cualquiera puede comprobar",
    sBajada: "Traé a tu gente, elegí los premios y que empiece el juego.",
    sQrT: "Tu gente lo sigue con un QR",
    sQrB: "Lo escanean y lo ven en su celular. Y tu lista entra de Luma o de Excel.",
    sQrAlt: "Código QR que abre un sorteo de ejemplo",
    sMundoT: "Elegí el mundo donde se juega",
    sMundoB: "Hechos en Bolivia. Tocá uno y miralo sortear con una lista de ejemplo, sin cuenta. Cambia el show, no quién gana.",
    sTodosT: "Todos lo ven a la vez",
    sTodosB: "En la tele, en el proyector o en el celular de cada uno.",
    sJustoT: "No hace falta creernos",
    sJusto1T: "La lista se cierra antes",
    sJusto1B: "Nadie entra ni sale después.",
    sJusto2T: "El azar es público",
    sJusto2B: "Ni quien organiza ni Tinkazo lo pueden elegir.",
    sJusto3T: "Se rehace en tu celular",
    sJusto3B: "Y tiene que dar lo mismo.",
    sComoFunciona: "Cómo funciona, paso a paso",
    sSorteoReal: "Mirá un sorteo real",
    sParaT: "Para cuando te toca repartir",
    sSoyEmpresa: "Soy una empresa",
    sEmpresaT: "Empresas",
    sEmpresaB: "Tu marca, tu QR y premios en dólares digitales entre tu gente.",
    sFinT: "¿Quién gana hoy?",
    // Precios
    sArmarCampana: "Armá tu campaña",
    sQueQueda: "Qué queda de tu sorteo y por cuánto tiempo",
    // Sorteo para meetup
    sGuia: "La guía, en cinco pasos",
    // Sorteo para eventos: el camino al blog
    sMasGuias: "Más guías, con dibujos",
    // El kit de marca
    sMarcaB: "Todo para contar Tinkazo: el logo, stickers para la laptop, afiches y guiones para TikTok. Se baja gratis, sin pedirnos nada.",
    sMarcaSponsorB: "Lo que suelen pedir los organizadores, en un solo lugar: el logo para la pared de sponsors y la descripción en tres largos. Se copia o se baja sin pedirnos nada.",
    sMarcaEventoB: "¿Organizás un evento? Armá su sorteo acá: tu gente entra con un QR y no paga nada.",
    // Las fotos de las puertas de entrada: lo que se ve en cada una
    sAltCarrera: "Llamas lanudas con su jinete, corriendo por el altiplano",
    sPieCarrera: "La carrera de llamas, uno de los juegos que podés elegir.",
    sAltToborochi: "Un toborochi lleno de flores rosadas, con gente en la copa y gente que ya bajó al pasto",
    sAltGuajojo: "El Guajojó, un pájaro de ojos enormes, alumbra con la mirada a la gente parada en la laguna",
    // La página que no existe
    sNoEstaT: "Esta página no existe",
    sNoEstaB: "Si te pasaron un comprobante, abrí el enlace completo, tal cual te llegó: lo que va después del # es el sorteo.",
    // Armar una campaña
    sElegirPremio: "Elegir el premio",
    sCambiarPremio: "Cambiar",
    // Comprobar
    sP1: "La lista se cerró antes",
    sP2: "El azar es público",
    sP3: "Tu aparato lo rehízo y da lo mismo",
    sP1Mal: "La lista no se pudo comprobar",
    sP2Mal: "El azar no se pudo comprobar",
    sP3Mal: "El resultado no se pudo comprobar",
    // Un sorteo que quedó a medias: la cuenta cierra y esto es lo que falta
    sP1Nadie: "Nadie atestigua la lista",
    sP1Otra: "La lista se cerró más de una vez",
    sP2Falta: "El azar todavía no salió",
    sP3Falta: "Falta grabar el resultado",
    sP3Espera: "Todavía no se sorteó",
    // Un evento con varios sorteos: los otros ya salieron
    sP2FaltaUno: "Falta el azar de un sorteo",
    sP3EsperaUno: "Falta un sorteo",
    sMandar: "Mandar",
    sRehacer: "Rehacer",
    sEstabas: "¿Estabas en la lista?",
    sTecnico: "Todo lo que se comprobó",
  },
  en: {
    sSortear: "Draw with Tinkazo",
    sComprobar: "Check a draw",
    sH1: "Draws that anyone can check",
    sBajada: "Bring your people, pick the prizes and let the game begin.",
    sQrT: "Your people follow it with a QR code",
    sQrB: "They scan it and watch on their phone. And your list comes in from Luma or Excel.",
    sQrAlt: "QR code that opens a sample draw",
    sMundoT: "Pick the world where it's played",
    sMundoB: "Made in Bolivia. Tap one and watch it draw with a sample list, no account needed. The show changes, not who wins.",
    sTodosT: "Everyone sees it at once",
    sTodosB: "On the TV, on the projector or on each person's phone.",
    sJustoT: "Don't take our word for it",
    sJusto1T: "The list closes first",
    sJusto1B: "Nobody gets in or out afterwards.",
    sJusto2T: "The randomness is public",
    sJusto2B: "Neither the organizer nor Tinkazo can choose it.",
    sJusto3T: "Your phone can redo it",
    sJusto3B: "And it has to come out the same.",
    sComoFunciona: "How it works, step by step",
    sSorteoReal: "See a real draw",
    sParaT: "For when it's your turn to give",
    sSoyEmpresa: "I'm a company",
    sEmpresaT: "Companies",
    sEmpresaB: "Your brand, your QR code and digital dollar prizes for your people.",
    sFinT: "Who wins today?",
    sArmarCampana: "Build your campaign",
    sQueQueda: "What is left of your draw and for how long",
    sGuia: "The guide, in five steps",
    sMasGuias: "More guides, with drawings",
    sMarcaB: "Everything to share Tinkazo: the logo, stickers for your laptop, posters and scripts for TikTok. Free to download, no need to ask us.",
    sMarcaSponsorB: "What organizers usually ask for, in one place: the logo for the sponsor wall and the description in three lengths. Copy it or download it without asking us.",
    sMarcaEventoB: "Running an event? Set up its draw here: your people join with a QR code and pay nothing.",
    sAltCarrera: "Woolly llamas with their riders, racing across the highlands",
    sPieCarrera: "The llama race, one of the games you can choose.",
    sAltToborochi: "A toborochi tree full of pink flowers, with people up in its branches and others already down on the grass",
    sAltGuajojo: "The Guajojo, a bird with huge eyes, shines its gaze on the people standing on the lagoon",
    sNoEstaT: "This page doesn't exist",
    sNoEstaB: "If someone sent you a receipt, open the full link exactly as it arrived: everything after the # is the draw.",
    // Armar una campaña
    sElegirPremio: "Choose the prize",
    sCambiarPremio: "Change",
    sP1: "The list closed first",
    sP2: "The randomness is public",
    sP3: "Your device redid it and it matches",
    sP1Mal: "The list could not be checked",
    sP2Mal: "The randomness could not be checked",
    sP3Mal: "The result could not be checked",
    sP1Nadie: "Nobody vouches for the list",
    sP1Otra: "The list was closed more than once",
    sP2Falta: "The randomness isn't out yet",
    sP3Falta: "The result isn't recorded yet",
    sP3Espera: "Not drawn yet",
    sP2FaltaUno: "One draw is waiting for its number",
    sP3EsperaUno: "One draw is still to come",
    sMandar: "Send",
    sRehacer: "Redo it",
    sEstabas: "Were you on the list?",
    sTecnico: "Everything that was checked",
  },
} as const;

/** Un texto sin la flecha con que terminaba: en la cara nueva lo que se toca ya es un botón. */
export const sinFlecha = (texto: string): string => texto.replace(/ [\u2192\u2197](?=$|<\/)/gu, "");

/**
 * Los textos de una página, como los pinta su código. En una con la cara nueva van sin su flecha, igual que en su HTML. En las demás
 * quedan como están: su HTML la lleva, y el texto no puede cambiar al cargar.
 */
export const comoSeLeen = (conCaraNueva: boolean, textos: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(textos).map(([k, v]) => [k, conCaraNueva && typeof v === "string" ? sinFlecha(v) : v]));

export type ClaveDelSitio = keyof (typeof TEXTOS_SITIO)["es"];
