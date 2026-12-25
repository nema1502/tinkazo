/**
 * El puestito con su toldo a rayas: el dibujo de Soy una empresa. Es el mismo en la cabecera de todas las páginas, en la portada, en Tu
 * cuenta y en el camino, así quien lo vio una vez lo reconoce sin leer. Lleva sus colores puestos: se ve igual de día y de noche.
 */
export const PUESTITO =
  '<svg class="puestito" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><g stroke="#191919" stroke-width="2" stroke-linejoin="round">' +
  '<path fill="#fffaf0" d="M4 12h20v13H4z"/><path fill="#17c3b2" d="M7 16h6v9H7z"/><path fill="#ffd24d" d="M16 16h5v5h-5z"/>' +
  '<path fill="#fffaf0" d="M4 3h20l2 8a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/></g>' +
  '<path fill="#ff5cb3" d="M5 4h4l-1 7a2 2 0 0 1-5 0zM14 4h4l2 7a3 3 0 0 1-6 0z"/>' +
  "</svg>";

/**
 * El mismo en la portada, como imagen (`public/emblemas/puestito.svg`). La cabecera de todas las páginas usa ese archivo desde su hoja: queda guardado
 * de una página a la otra.
 */
export const PUESTITO_DE_PAGINA = '<img class="puestito" src="/emblemas/puestito.svg" alt="" width="28" height="28">';

/** Una hoja de calendario con su hora: la parada de cuándo y dónde. */
export const CALENDARIO =
  '<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
  '<path fill="#fffaf0" stroke="#191919" stroke-width="2" stroke-linejoin="round" d="M3.5 6h21v18.5h-21z"/>' +
  '<path fill="#ff5cb3" stroke="#191919" stroke-width="2" stroke-linejoin="round" d="M3.5 6h21v5.5h-21z"/>' +
  '<path fill="none" stroke="#191919" stroke-width="2.4" stroke-linecap="round" d="M9 3.5v4M19 3.5v4"/>' +
  '<path fill="#17c3b2" d="M7 14.5h3.5V18H7zM12.3 14.5h3.5V18h-3.5z"/><path fill="#ffc629" stroke="#191919" stroke-width="1.4" d="M17 16.5h5V21h-5z"/>' +
  "</svg>";

/** Un código como el que escanea la gente: la última parada. */
export const CODIGO =
  '<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">' +
  '<path fill="#fffaf0" stroke="#191919" stroke-width="2" stroke-linejoin="round" d="M3 3h22v22H3z"/>' +
  '<path fill="#191919" fill-rule="evenodd" d="M6 6h6v6H6zm2 2v2h2V8zM16 6h6v6h-6zm2 2v2h2V8zM6 16h6v6H6zm2 2v2h2v-2zM14 14h3v3h-3zM19 14h3v3h-3zM14 19h3v3h-3zM18 18h2v2h-2zM20 20h2v2h-2z"/>' +
  "</svg>";

/** La tilde de lo que ya está hecho. */
export const TILDE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l5 5L19.5 7"/></svg>';
