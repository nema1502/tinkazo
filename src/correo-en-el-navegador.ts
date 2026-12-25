/**
 * Escribirle a Tinkazo desde una compu, donde casi nunca hay un programa de correo puesto: el correo de Google en el navegador, con la
 * dirección ya escrita. Lo usan Quiero más eventos (`pedir-eventos.ts`) y Pedir un cupón, en Precios (`sitio/pedir-cupon.ts`).
 */
export const CORREO = "hola@tinkazo.app";

/** `carta`: el asunto (`su`) y el mensaje (`body`), si ya van escritos. */
export const correoEnElNavegador = (carta: { su?: string; body?: string } = {}): string =>
  `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to: CORREO, ...carta }).toString()}`;
