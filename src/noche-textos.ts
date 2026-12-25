import type { Lang, Textos } from "./idioma";

/**
 * Los textos de la noche completa a la vista (#667, `noche-bandera.ts`), aparte del diccionario grande.
 *
 * La noche baja con `import()`, y apagada (`?noche=0`) las páginas de lectura no bajan nada de ella: ni su código ni sus textos.
 * Por eso estas claves no van en el bloque de textos de cada página (`textosPorPagina` en `vite.config.ts` las saca): bajan con el
 * código de la noche (`noche-pagina.ts`), que las suma al diccionario de la página al cargarse (`sumarTextosDeLaNoche`). La
 * herramienta no usa ninguna y no las tiene en `i18n.ts`: así no bajan con ella.
 */
export const TEXTOS_DE_LA_NOCHE: Record<Lang, Record<string, string>> = {
  es: {
    verifN1Noche: "Quien organiza podría sellar la misma lista varias veces y publicar solo el resultado que le conviene. Por eso los sellos son públicos: si la misma cuenta selló otro sorteo en las 12 horas de antes o de después, la página lo muestra mientras siga guardado. Eso no lo impide del todo: se ve, pero no se evita.",
    vSealsWhyNoche: "Un organizador podría sellar la misma lista varias veces y publicar solo el resultado que le conviene. Los sellos son públicos: si la misma cuenta selló otro sorteo en las 12 horas de antes o de después, la página lo muestra. Ninguno repite la lista de este sorteo ni su cantidad de gente.",
    nocheTitulo: "Otros sorteos de la cuenta",
    nocheCompleta: "Contando 12 horas antes y después, esta cuenta hizo {n} sorteos y están todos acá.",
    nocheUno: "Esta cuenta no hizo otros sorteos en las 12 horas de antes ni en las 12 de después.",
    nocheFalta: "El sorteo #{id} no está en este evento: lo hizo la misma cuenta a las {h}. Puede ser de otro evento.",
    nocheFaltaSinNumero: "Un sorteo que hizo la misma cuenta a las {h} no está en este evento. Puede ser de otro evento.",
    nocheOtro: "La misma cuenta hizo otro sorteo, el #{id}, a las {h}.",
    nocheOtroSinNumero: "La misma cuenta hizo otro sorteo a las {h}.",
    nocheSinSortear: "La misma cuenta selló otra lista a las {h} y no la sorteó.",
    nocheSinSaber: "La misma cuenta selló otra lista a las {h}. No pudimos saber si se sorteó.",
    nocheSinMirar: "No pudimos mirar si la misma cuenta hizo otros sorteos.",
    nocheIncompleta: "No alcanzamos a mirar todo: puede haber más sorteos de esta cuenta.",
    nocheTanda: "Tanda {i} de {n} de este evento",
    nocheTandaParte: "Tanda {i} de {n} de esta parte del evento",
    nocheTandaAjenaUna: "Una de las tandas que trae el enlace puede ser de otra cuenta.",
    nocheTandaAjenas: "{n} de las tandas que trae el enlace pueden ser de otra cuenta.",
    nocheTandaSinVerUna: "No pudimos buscar una de las tandas que trae el enlace.",
    nocheTandaSinVer: "No pudimos buscar {n} de las tandas que trae el enlace.",
    nocheOtraParteUna: "Otro sorteo de esta cuenta va en otra parte de este evento. Para verlo, pedí las otras partes.",
    nocheOtrasPartes: "{n} sorteos de esta cuenta van en otras partes de este evento. Para verlos, pedí las otras partes.",
    nocheSinComprobar: "El sorteo de las {h} está en este evento, pero no pudimos comprobarlo. Al recargar la página se vuelve a intentar.",
    nocheNoCuadra: "El sorteo de las {h} está en este evento y no cuadra. Su tarjeta dice por qué.",
    nocheParteSinOtras: "Este enlace es una parte del evento y no nombra a las otras. Otro sorteo de esta cuenta puede estar en otra parte: pedí todas las partes.",
    nocheEntraron: "Desde la tanda anterior entraron {n}: {nombres}.",
    nocheSalieron: "Salieron {n}: {nombres}.",
    nocheSoloSalieron: "Desde la tanda anterior salieron {n}: {nombres}.",
    nocheSinCambios: "Misma lista que la tanda anterior.",
    nocheYMas: "y {n} más",
    nocheEntroUno: "Desde la tanda anterior entró {nombres}.",
    nocheSalioUno: "Salió {nombres}.",
    nocheSoloSalioUno: "Desde la tanda anterior salió {nombres}.",
    nocheDeUnEvento: "Contando 12 horas antes y después, esta cuenta hizo {n} sorteos y este es uno de ellos. Para ver los otros, pedí el enlace del evento.",
    nocheMirando: "Mirando los otros sorteos de esta cuenta.",
    nocheLarga: "Este evento tiene demasiados sorteos para que cada comprobante nombre a los demás.",
    nocheOjo: "Ojo:",
    nocheHoraOtroDia: "{h} del {d}",
    evTituloNoche: "Los sorteos cuadran. Esta cuenta hizo otro más",
    evDetalleNoche: "No está en este enlace, y puede ser de otro evento de la misma cuenta. Abajo dice a qué hora fue. Para verlo, pedile su enlace a quien organiza.",
    evDetalleNocheDespues: "No está en este enlace: se hizo después, y puede ser otra tanda del mismo evento. Abajo dice a qué hora fue. Pedile el enlace de nuevo a quien organiza.",
    evTituloMirandoNoche: "Los sorteos cuadran. Falta mirar si hubo otros",
    evTituloParteSola: "Los sorteos cuadran. Faltan las otras partes del evento",
    evDetalleParteSola: "Este enlace es una parte del evento y no nombra a las otras. La misma cuenta hizo otro sorteo, y puede estar en otra parte. Pedí todas las partes para verlo.",
    evDetalleOtrasPartes: "Este enlace es una parte del evento y dice que otro sorteo de la misma cuenta va en otra parte. Desde acá no se puede ver si está. Pedí todas las partes para verlo.",
    evTituloNocheSinMirar: "Los sorteos cuadran. No pudimos mirar si hubo otros",
    evDetalleNocheSinMirar: "No pudimos ver si la misma cuenta hizo otros sorteos. Probá de nuevo en un rato. Si necesitás estar seguro, pedí los comprobantes de todos.",
  },
  en: {
    verifN1Noche: "Whoever runs a draw could seal the same list several times and publish only the result that suits them. That's why seals are public: if the same account sealed another draw in the 12 hours before or after, the page shows it while it is still stored. It doesn't fully prevent it: it makes it visible, but doesn't stop it.",
    vSealsWhyNoche: "An organizer could seal the same list several times and publish only the result that suits them. Seals are public: if the same account sealed another draw in the 12 hours before or after, the page shows it. None of them repeats this draw's list or its head count.",
    nocheTitulo: "Other draws by this account",
    nocheCompleta: "Counting 12 hours before and after, this account ran {n} draws and they are all here.",
    nocheUno: "This account ran no other draws in the 12 hours before or the 12 after.",
    nocheFalta: "Draw #{id} isn't in this event: the same account ran it at {h}. It may belong to another event.",
    nocheFaltaSinNumero: "A draw the same account ran at {h} isn't in this event. It may belong to another event.",
    nocheOtro: "The same account ran another draw, #{id}, at {h}.",
    nocheOtroSinNumero: "The same account ran another draw at {h}.",
    nocheSinSortear: "The same account sealed another list at {h} and didn't draw it.",
    nocheSinSaber: "The same account sealed another list at {h}. We couldn't tell whether it was drawn.",
    nocheSinMirar: "We couldn't check whether the same account ran other draws.",
    nocheIncompleta: "We couldn't look at everything: this account may have more draws.",
    nocheTanda: "Draw {i} of {n} of this event",
    nocheTandaParte: "Draw {i} of {n} in this part of the event",
    nocheTandaAjenaUna: "One of the draws in the link may be from another account.",
    nocheTandaAjenas: "{n} of the draws in the link may be from another account.",
    nocheTandaSinVerUna: "We couldn't look up one of the draws in the link.",
    nocheTandaSinVer: "We couldn't look up {n} of the draws in the link.",
    nocheOtraParteUna: "Another draw by this account is in another part of this event. To see it, ask for the other parts.",
    nocheOtrasPartes: "{n} draws by this account are in other parts of this event. To see them, ask for the other parts.",
    nocheSinComprobar: "The draw at {h} is in this event, but we couldn't check it. Reloading the page tries again.",
    nocheNoCuadra: "The {h} draw is in this event and does not add up. Its card says why.",
    nocheParteSinOtras: "This link is one part of the event and doesn't name the others. Another draw by this account may be in another part: ask for all the parts.",
    nocheEntraron: "Since the previous draw, {n} joined: {nombres}.",
    nocheSalieron: "{n} left: {nombres}.",
    nocheSoloSalieron: "Since the previous draw, {n} left: {nombres}.",
    nocheSinCambios: "Same list as the previous draw.",
    nocheYMas: "and {n} more",
    nocheEntroUno: "Since the previous draw, {nombres} joined.",
    nocheSalioUno: "{nombres} left.",
    nocheSoloSalioUno: "Since the previous draw, {nombres} left.",
    nocheDeUnEvento: "Counting 12 hours before and after, this account ran {n} draws and this is one of them. To see the others, ask for the event link.",
    nocheMirando: "Looking at the other draws by this account.",
    nocheLarga: "This event has too many draws for each receipt to name the others.",
    nocheOjo: "Heads up:",
    nocheHoraOtroDia: "{h} on {d}",
    evTituloNoche: "The draws add up. This account ran another one",
    evDetalleNoche: "It isn't in this link, and it may belong to another event of the same account. Its time is below. To see it, ask whoever runs the event for its link.",
    evDetalleNocheDespues: "It isn't in this link: it was run later, and it may be another draw of the same event. Its time is below. Ask whoever runs the event for the link again.",
    evTituloMirandoNoche: "The draws add up. Still checking for others",
    evTituloParteSola: "The draws add up. The other parts of the event are missing",
    evDetalleParteSola: "This link is one part of the event and doesn't name the others. The same account ran another draw, and it may be in another part. Ask for all the parts to see it.",
    evDetalleOtrasPartes: "This link is one part of the event and says that another draw by the same account is in another part. It can't be seen from here. Ask for all the parts to see it.",
    evTituloNocheSinMirar: "The draws add up. We couldn't check for others",
    evDetalleNocheSinMirar: "We couldn't tell whether the same account ran other draws. Try again in a while. If you need to be sure, ask for the receipts of all of them.",
  },
};

/**
 * Lo que dice el veredicto de la página del evento cuando la noche no se miró, porque la dirección la apaga (`?noche=0`) o porque su
 * código no bajó. Estos sí van en el bloque de textos de esa página (`vite.config.ts` los suma al diccionario de las páginas): hacen
 * falta justo cuando los de arriba no llegaron.
 */
export const TEXTOS_SIN_LA_NOCHE: Record<Lang, Record<string, string>> = {
  es: {
    evTituloSinNoche: "Los sorteos cuadran. Falta mirar si hubo otros",
    evDetalleSinNoche: "Esta vez no miramos si la misma cuenta hizo otros sorteos. Recargá la página y, si sigue igual, pedí el enlace del evento de nuevo.",
  },
  en: {
    evTituloSinNoche: "The draws add up. We still need to check for others",
    evDetalleSinNoche: "This time we didn't check whether the same account ran other draws. Reload the page and, if it stays the same, ask for the event link again.",
  },
};

/**
 * Suma los textos de la noche al diccionario con que pinta la página (`textos` de `idioma.ts`), en los dos idiomas. Lo que
 * ya tiene no se toca. Recibe el diccionario como argumento: este archivo lo lee también el armado, fuera del navegador.
 */
export function sumarTextosDeLaNoche(textos: (l: Lang) => Textos): void {
  for (const l of ["es", "en"] as const) {
    const d = textos(l);
    for (const [k, v] of Object.entries(TEXTOS_DE_LA_NOCHE[l])) if (typeof d[k] !== "string") d[k] = v;
  }
}
