/**
 * Las variantes sin pago de los textos de la sección 8 del diseño del cobro por uso que nombran un paquete, un pago o
 * «sumar sorteos». Mientras la compra de sorteos esté apagada (`altaPagoActivo()`, `alta-config.ts`), no hay dónde
 * comprar: `i18n.ts` pone estas encima de las de `alta-textos.ts`. Con el pago prendido, las de la sección 8 tal cual.
 *
 * Las mismas reglas de escritura que `alta-textos.ts`, y además ninguna ofrece comprar (las comprueba
 * `alta-textos-sin-pago.test.ts`). Cada una lleva los mismos datos entre llaves que su versión con pago.
 */
export const TEXTOS_ALTA_SIN_PAGO: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    altaTexto: "Usá el cupón de tu evento.",
    altaYaActivada: "Usá el cupón de tu evento.",
    altaErrServicio: "Ahora no podemos revisar cupones, probá de nuevo en un momento.",
    // La línea de «Se te acabaron» sin venta: al lado va Sortear en Prueba, y el cupón queda como enlace chico.
    cupoOfCeroTexto: "En Prueba funciona igual, pero no cuenta y Stellar borra esa red cada tanto.",
    cupoOfVencidoTexto: "Tus sorteos oficiales vencieron el {fecha}. Usá otro cupón o seguí gratis en Prueba.",
  },
  en: {
    altaTexto: "Use your event's coupon.",
    altaYaActivada: "Use your event's coupon.",
    altaErrServicio: "We can't check coupons right now, try again in a moment.",
    cupoOfCeroTexto: "In Test it works the same, but it doesn't count and Stellar wipes that network from time to time.",
    cupoOfVencidoTexto: "Your Live draws expired on {fecha}. Use another coupon or keep going for free in Test mode.",
  },
};

/**
 * Las de la caja del acceso y la de «Se te acabaron», con nombre propio y siempre en el diccionario: con la compra en el
 * build, la pantalla las pide cuando el servidor no vende el primer paquete (la venta por unidad no lo vende, o no se
 * vende nada ahora) o con un cupón en mano, en la caja, para no nombrar un paquete sin su botón (`cuenta-lista-estado.ts`,
 * `ui/sin-sorteos.ts`). Las de la caja no nombran el cupón de tu evento: con la compra abierta, Oficial no se pide con el
 * cupón de un evento, y la caja ofrece solo el campo del cupón. La de «Se te acabaron» es la de arriba.
 */
export const TEXTOS_ALTA_SIN_VENTA: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    altaTextoSinVenta: "Si tenés un cupón, usalo acá.",
    altaYaActivadaSinVenta: "Si tenés un cupón, usalo acá.",
    cupoOfCeroTextoSinVenta: TEXTOS_ALTA_SIN_PAGO.es.cupoOfCeroTexto as string,
  },
  en: {
    altaTextoSinVenta: "If you have a coupon, use it here.",
    altaYaActivadaSinVenta: "If you have a coupon, use it here.",
    cupoOfCeroTextoSinVenta: TEXTOS_ALTA_SIN_PAGO.en.cupoOfCeroTexto as string,
  },
};
