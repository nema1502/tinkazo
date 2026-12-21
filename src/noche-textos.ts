import type { Lang, Textos } from "./idioma";

/**
 * Los textos de la noche completa a la vista (#667, `noche-bandera.ts`), aparte del diccionario grande.
 *
 * Hasta que se prenda para todos, la noche va detrás de `?noche=1`, y sin la bandera las páginas de lectura no tienen que
 * bajar nada de ella: ni su código ni sus textos. Por eso estas claves no van en el bloque de textos de cada página
 * (`textosPorPagina` en `vite.config.ts` las saca): bajan con el código de la noche (`noche-pagina.ts`), que las suma al
 * diccionario de la página al cargarse (`sumarTextosDeLaNoche`). La herramienta no usa ninguna y no las tiene en `i18n.ts`:
 * así no bajan con ella, con la bandera o sin ella.
 */
export const TEXTOS_DE_LA_NOCHE: Record<Lang, Record<string, string>> = {
  es: {
    verifN1Noche: "Quien organiza podría sellar la misma lista varias veces y publicar solo el resultado que le conviene. Por eso los sellos son públicos: si la misma cuenta selló otro sorteo esa noche, la página lo muestra mientras siga guardado. Eso no lo impide del todo: se ve, pero no se evita.",
    vSealsWhyNoche: "Un organizador podría sellar la misma lista varias veces y publicar solo el resultado que le conviene. Los sellos son públicos: si la misma cuenta selló otro sorteo esa noche, la página lo muestra. Ninguno repite la lista de este sorteo ni su cantidad de gente.",
    nocheTitulo: "Esa noche",
    nocheCompleta: "Esta cuenta hizo {n} sorteos esa noche y están todos acá.",
    nocheUno: "Esta cuenta hizo un solo sorteo esa noche.",
    nocheFalta: "Falta el sorteo #{id}: lo hizo la misma cuenta a las {h} y no está en este evento.",
    nocheFaltaSinNumero: "Falta un sorteo: lo hizo la misma cuenta a las {h} y no está en este evento.",
    nocheOtro: "La misma cuenta hizo otro sorteo esa noche, el #{id}, a las {h}.",
    nocheOtroSinNumero: "La misma cuenta hizo otro sorteo esa noche, a las {h}.",
    nocheSinSortear: "La misma cuenta selló otra lista a las {h} y no la sorteó.",
    nocheSinSaber: "La misma cuenta selló otra lista a las {h}. No pudimos saber si se sorteó.",
    nocheSinMirar: "No pudimos mirar si la misma cuenta hizo otros sorteos esa noche.",
    nocheIncompleta: "No alcanzamos a mirar toda la noche: puede haber más sorteos de esta cuenta.",
    nocheTanda: "Tanda {i} de {n} de este evento",
    nocheTandaAjenaUna: "Una de las tandas que trae el enlace no aparece entre los sorteos de esta cuenta.",
    nocheTandaAjenas: "{n} de las tandas que trae el enlace no aparecen entre los sorteos de esta cuenta.",
    nocheTandaSinVerUna: "No pudimos buscar una de las tandas que trae el enlace.",
    nocheTandaSinVer: "No pudimos buscar {n} de las tandas que trae el enlace.",
    nocheOtraParteUna: "Otro sorteo de esa noche va en otra parte de este evento. Para verlo, pedí las otras partes.",
    nocheOtrasPartes: "{n} sorteos de esa noche van en otras partes de este evento. Para verlos, pedí las otras partes.",
    nocheSinComprobar: "El sorteo de las {h} está en este evento, pero no pudimos comprobarlo. Al recargar la página se vuelve a intentar.",
    nocheParteSinOtras: "Este enlace es una parte del evento y no nombra a las otras. Un sorteo de esa noche puede estar en otra parte: pedí todas las partes.",
    nocheEntraron: "Desde la tanda anterior entraron {n}: {nombres}.",
    nocheSalieron: "Salieron {n}: {nombres}.",
    nocheSoloSalieron: "Desde la tanda anterior salieron {n}: {nombres}.",
    nocheSinCambios: "Misma lista que la tanda anterior.",
    nocheYMas: "y {n} más",
    nocheEntroUno: "Desde la tanda anterior entró {nombres}.",
    nocheSalioUno: "Salió {nombres}.",
    nocheSoloSalioUno: "Desde la tanda anterior salió {nombres}.",
    nocheDeUnEvento: "Esta cuenta hizo {n} sorteos esa noche y este es uno de ellos. Para ver los otros, pedí el enlace del evento.",
    nocheMirando: "Mirando los otros sorteos de esa noche.",
    nocheLarga: "Este evento tiene demasiados sorteos para que cada comprobante nombre a los demás.",
    nocheOjo: "Ojo:",
    nocheHoraOtroDia: "{h} del {d}",
    evTituloNoche: "Cuadran, pero falta un sorteo de esa noche",
    evDetalleNoche: "La misma cuenta hizo otro sorteo esa noche y no está en este evento. Puede tener una explicación, pero también es la forma de probar varias veces y mostrar solo el resultado que conviene. Pedí los comprobantes de todos.",
    evTituloMirandoNoche: "Los sorteos cuadran. Falta mirar esa noche",
  },
  en: {
    verifN1Noche: "Whoever runs a draw could seal the same list several times and publish only the result that suits them. That's why seals are public: if the same account sealed another draw that night, the page shows it while it is still stored. It doesn't fully prevent it: it makes it visible, but doesn't stop it.",
    vSealsWhyNoche: "An organizer could seal the same list several times and publish only the result that suits them. Seals are public: if the same account sealed another draw that night, the page shows it. None of them repeats this draw's list or its head count.",
    nocheTitulo: "That night",
    nocheCompleta: "This account ran {n} draws that night and they are all here.",
    nocheUno: "This account ran a single draw that night.",
    nocheFalta: "Draw #{id} is missing: the same account ran it at {h} and it isn't in this event.",
    nocheFaltaSinNumero: "A draw is missing: the same account ran it at {h} and it isn't in this event.",
    nocheOtro: "The same account ran another draw that night, #{id}, at {h}.",
    nocheOtroSinNumero: "The same account ran another draw that night, at {h}.",
    nocheSinSortear: "The same account sealed another list at {h} and didn't draw it.",
    nocheSinSaber: "The same account sealed another list at {h}. We couldn't tell whether it was drawn.",
    nocheSinMirar: "We couldn't check whether the same account ran other draws that night.",
    nocheIncompleta: "We couldn't look at the whole night: this account may have more draws.",
    nocheTanda: "Draw {i} of {n} of this event",
    nocheTandaAjenaUna: "One of the draws in the link doesn't show up among this account's draws.",
    nocheTandaAjenas: "{n} of the draws in the link don't show up among this account's draws.",
    nocheTandaSinVerUna: "We couldn't look up one of the draws in the link.",
    nocheTandaSinVer: "We couldn't look up {n} of the draws in the link.",
    nocheOtraParteUna: "Another draw from that night is in another part of this event. To see it, ask for the other parts.",
    nocheOtrasPartes: "{n} draws from that night are in other parts of this event. To see them, ask for the other parts.",
    nocheSinComprobar: "The draw at {h} is in this event, but we couldn't check it. Reloading the page tries again.",
    nocheParteSinOtras: "This link is one part of the event and doesn't name the others. A draw from that night may be in another part: ask for all the parts.",
    nocheEntraron: "Since the previous draw, {n} joined: {nombres}.",
    nocheSalieron: "{n} left: {nombres}.",
    nocheSoloSalieron: "Since the previous draw, {n} left: {nombres}.",
    nocheSinCambios: "Same list as the previous draw.",
    nocheYMas: "and {n} more",
    nocheEntroUno: "Since the previous draw, {nombres} joined.",
    nocheSalioUno: "{nombres} left.",
    nocheSoloSalioUno: "Since the previous draw, {nombres} left.",
    nocheDeUnEvento: "This account ran {n} draws that night and this is one of them. To see the others, ask for the event link.",
    nocheMirando: "Looking at the other draws from that night.",
    nocheLarga: "This event has too many draws for each receipt to name the others.",
    nocheOjo: "Heads up:",
    nocheHoraOtroDia: "{h} on {d}",
    evTituloNoche: "They add up, but a draw from that night is missing",
    evDetalleNoche: "The same account ran another draw that night and it isn't in this event. There may be a reason, but it is also how someone tries several times and shows only the result that suits them. Ask for the receipts of all of them.",
    evTituloMirandoNoche: "The draws add up. Still checking that night",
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
