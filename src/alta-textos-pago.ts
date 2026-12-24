/**
 * Los textos del pago de un paquete de sorteos oficiales (las claves `pago…`), en español y en inglés. Salen de la
 * sección 8 del diseño del cobro por uso, acortados el 11 de noviembre: quien compra algo nuevo y ve una pantalla llena
 * de texto se va. A la vista va una sola línea por estado, de 14 palabras como mucho, y lo demás va plegado en Más
 * detalles (`pagoMasDetalles`).
 *
 * Suma los que el servidor pide y el diseño no trae: el paquete que no está a la venta (`pagoNoALaVenta`, que vale para
 * el pago apagado, la venta pausada, el piso de créditos y un producto que el servidor no vende, y habla de un paquete) y
 * su par de la venta por unidad, donde no hay paquetes (`pagoNoVendemos`, que dice lo mismo sin nombrar uno), quien ya tiene acceso
 * (`pagoYaTenes`), la orden que no es de esta cuenta (`pagoErrOrden`), mientras se pide la orden (`pagoPreparando`), la
 * nota vencida (`pagoVencida` y `pagoOtraNota`), cómo pagar cuando haya más de un medio (`pagoComoPagar`, y el nombre de
 * cada medio), las piezas con las que se dice un precio y pagar con el saldo de la cuenta (`pagoMedioSaldo`, `pagoSaldo…`,
 * que dicen dólares digitales y nunca el nombre de la moneda).
 *
 * Solo medios automáticos: ningún texto manda a escribir para pagar ni promete un QR del banco, porque eso dependería de
 * que alguien confirme el pago a mano.
 * `i18n.ts` los suma al diccionario; con la compra de sorteos apagada (`altaPagoActivo()`) no se muestra ninguno, salvo los
 * de «Se te acabaron» y del aviso de premios del final, que no ofrecen comprar y se ven con la venta abierta o cerrada.
 *
 * Reglas de escritura (las comprueban `alta-textos-pago.test.ts` y `ui/pago-poco-texto.test.ts`): las mismas de
 * `alta-textos.ts`, sin comillas angulares ni punto y coma, y además: nunca «token», «hash», «transacción» ni
 * «blockchain»; y USDC, Stellar, exchange y memo solo en los renglones que dicen en qué se paga, nunca en un botón.
 *
 * Los datos que lleva cada texto van entre llaves.
 */
export const TEXTOS_ALTA_PAGO: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    pagoNoALaVenta: "Este paquete no se vende ahora. Lo que ya compraste sigue siendo tuyo.",
    pagoNoVendemos: "Ahora no vendemos sorteos oficiales. Lo que ya compraste sigue siendo tuyo.",
    pagoYaTenes: "Tu cuenta ya tiene acceso al modo Oficial: no hace falta este paquete.",
    pagoErrOrden: "No encontramos esa compra en esta cuenta. Si ya pagaste, escribinos a hola@tinkazo.app.",
    pagoErrRed: "No pudimos buscar tu pago ahora. Probá de nuevo en un momento.",

    // Las piezas del precio de un producto, para `{sorteos}` y `{precio}` (`alta-oferta.ts`, `varsDelProducto`).
    pagoSorteosN: "{n} sorteos oficiales",
    pagoSorteo1: "1 sorteo oficial",
    pagoDolares: "{usdc} dólares",
    pagoUnDolar: "1 dólar",

    // Por unidad (`ui/pago-paquete.ts`): la línea del precio por sorteo, el contador y el botón que pasa a pagar, que no
    // cobra. `pagoUnidadDias` solo si el servidor dice otros días que un año. Las tres del contador no se ven: se oyen.
    pagoUnidad: "Cada sorteo que organizás, {precio} en USDC. Valen un año.",
    pagoUnidadDias: "Cada sorteo que organizás, {precio} en USDC. Valen {n} días.",
    pagoSeguirTotal: "Seguir con {total}",
    pagoCuantos: "Cuántos sorteos oficiales",
    pagoMenos: "Menos sorteos",
    pagoMas: "Más sorteos",
    // Por unidad, pagando desde afuera: la línea de arriba dice cuánto tiene que llegar (el total de la orden) y que desde un
    // exchange se suma su comisión. Plegado, la billetera para compras chicas y que el saldo todavía no sirve para comprar.
    pagoLlegar: "Tiene que llegar {total} con esta nota. Desde un exchange, sumá su comisión.",
    pagoChicas: "Para compras chicas conviene una billetera sin comisión fija.",
    pagoSaldoTodaviaNo: "Si tenés saldo en tu cuenta de Tinkazo, todavía no sirve para comprar sorteos.",

    // Antes de la orden: cómo pagar, solo si hay más de un medio (hoy hay uno y no se pregunta).
    pagoComoPagar: "¿Cómo querés pagar?",
    pagoMedioApp: "Desde una app de pagos",
    pagoPreparando: "Preparando tu pago…",

    // Pagando: el título, la única línea de ayuda (la única vez que se dice en qué se paga) y los datos de la orden.
    pagoTitulo: "Tu primer paquete",
    pagoComo: "Mandá el monto en USDC por Stellar, con esta nota.",
    pagoCuenta: "Cuenta",
    pagoMonto: "Monto",
    pagoNota: "Nota (memo), obligatoria",
    pagoCopiar: "Copiar",
    pagoCopiado: "Copiado",
    pagoQrAlt: "Código QR para pagar desde tu app",
    // El código del enlace lo lee la app de pagos: la cámara del sistema no lo abre.
    pagoQrAyuda: "Escaneá con tu app de pagos",
    pagoAbrirApp: "Abrir en mi app de pagos",
    // El pliegue de los datos con su Copiar, de respaldo: en el celular si la app no se abrió, en la compu sin escanear.
    pagoDatosSinApp: "¿No se abrió tu app? Pagá copiando los datos",
    pagoDatosSinQr: "¿No podés escanear? Pagá copiando los datos",
    // Sin el QR (no se pudo dibujar), el resumen del pliegue, y los avisos para el lector de pantalla.
    pagoDatosCopiar: "Pagá copiando los datos",
    pagoSinQrAviso: "No se pudo mostrar el código. Pagá copiando los datos.",
    pagoSinAppAviso: "Si tu app no se abrió, pagá copiando los datos.",
    // Plegado en Más detalles.
    pagoMasDetalles: "Más detalles",
    pagoParaCuenta: "Este pago es para la cuenta {correo}.",
    pagoSirve: "Sirve cualquier app o exchange que tenga USDC en Stellar.",
    pagoNotaImporta: "Sin la nota no sabemos que el pago es tuyo.",
    pagoVence: "Esta nota vale hasta el {fecha}.",
    pagoDeMas: "Si mandaste de más, escribinos y te lo devolvemos.",
    // Lo que pasó con el pago: una sola línea a la vez.
    pagoYaPague: "Ya pagué",
    pagoBuscando: "Buscando tu pago…",
    pagoNoLlego: "Todavía no vemos tu pago. Suele tardar menos de un minuto.",
    pagoTarda: "Algunas apps tardan más. Podés cerrar y volver a entrar más tarde.",
    // Por unidad, el pago se mira solo (`ui/pago-paquete.ts`): pasados 30 minutos, que se puede cerrar, y el título de
    // cuando llegó, con cuántos sorteos oficiales quedan debajo.
    pagoTardaSolo: "Podés cerrar. Cuando llegue, se suma solo.",
    pagoListoTitulo: "Recibimos tu pago",
    pagoNoLlegoBoton: "No llegó",
    pagoRedEquivocada: "Si no lo mandaste por Stellar, no va a llegar. Escribinos a hola@tinkazo.app.",
    pagoOtraMoneda: "¿Mandaste otra moneda? No se pierde: escribinos a hola@tinkazo.app y te la devolvemos.",
    pagoOtraNotaEnviada: "¿Mandaste sin la nota, o con otra? No se pierde: escribinos a hola@tinkazo.app y lo buscamos para asignarlo o devolverlo.",
    pagoFalta: "Llegaron {recibido} de {total} USDC. Mandá lo que falta con la misma nota.",
    // Por unidad, lo que llegó ya dio sorteos aunque falte una parte: se dice cuántos y cuánto falta para el resto.
    pagoFaltaDados: "Sumaste {dados} de {n} sorteos. Mandá {falta} más con la misma nota.",
    // Por unidad, la orden que volvió es de otra cantidad que la elegida (una anterior a medias): se dice de cuántos sorteos es y cuánto falta.
    pagoFaltaOtraCantidad: "Compra anterior de {n} sorteos. Mandá {falta} más con la misma nota.",
    pagoFaltaOtraCantidad1: "Compra anterior de 1 sorteo. Mandá {falta} más con la misma nota.",
    // Lo mismo, mientras todavía no se sabe cuánto llegó: solo se avisa que hay una compra anterior sin terminar.
    pagoOtraCantidad: "Tenés una compra anterior de {n} sorteos sin terminar.",
    pagoOtraCantidad1: "Tenés una compra anterior de 1 sorteo sin terminar.",
    pagoListo: "Recibimos tu pago.",
    pagoListoQuedan: "Recibimos tu pago. Te quedan {n} sorteos oficiales.",
    pagoListoQueda1: "Recibimos tu pago. Te queda 1 sorteo oficial.",
    pagoVencida: "Esta nota venció el {fecha}. Pedí una nueva antes de pagar.",
    pagoOtraNota: "Pedir una nota nueva",

    // Pagar con el saldo de la cuenta (`ui/pago-saldo.ts`): el medio, cómo se pregunta, la confirmación y cada falla.
    pagoMedioSaldo: "Pagar con mi saldo",
    pagoSaldoTenes: "Tenés {saldo} dólares digitales en tu cuenta.",
    pagoSaldoTenesUno: "Tenés 1 dólar digital en tu cuenta.",
    pagoSaldoConfirmar: "Vas a pagar {precio} a Tinkazo por {sorteos}.",
    pagoSaldoPagar: "Pagar {precio}",
    pagoSaldoPagando: "Pagando…",
    pagoSaldoOtroMedio: "Pagar desde una app de pagos",
    pagoSaldoSalio: "Tu pago salió. Estamos viendo que llegue.",
    pagoSaldoIncierto: "No sabemos si salió tu pago. Lo estamos buscando.",
    pagoSaldoBuscar: "Buscar mi pago",
    pagoSaldoNoAlcanza: "Tu saldo no alcanza. Tenés {tiene} y faltan {falta}.",
    pagoSaldoCancelado: "No se hizo el pago. Tus dólares digitales siguen en tu cuenta.",
    pagoSaldoNoSalio: "No se pudo pagar. Tus dólares digitales siguen en tu cuenta.",
    pagoSaldoSinLinea: "Tu cuenta todavía no tiene activados los dólares digitales.",
    pagoSaldoRaro: "No coincidía con tu orden y no se hizo. Tu saldo sigue igual.",
    pagoSaldoSinPatrocinio: "Ahora no podemos pagar desde tu saldo. Probá desde una app de pagos.",
    pagoSaldoDestino: "Ahora no podemos recibir pagos. Tus dólares digitales siguen en tu cuenta.",
    // El renglón de datos del panel cuando hay saldo y no alcanza.
    pagoSaldoEt: "Con tu saldo",
    pagoSaldoCorto: "Tenés {tiene} dólares digitales, faltan {falta}",
    pagoSaldoCortoUno: "Tenés 1 dólar digital, faltan {falta}",

    // «Se te acabaron» (`ui/sin-sorteos.ts`): el título de quien nunca tuvo sorteos oficiales y el botón que pasa a
    // Prueba y entra solo con la cuenta de prueba. Llevan `pago` adelante porque viven en este archivo.
    pagoNuncaTuvoTitulo: "Todavía no tenés sorteos oficiales",
    pagoSortearEnPrueba: "Sortear en Prueba",
    // Junto a Sellar, cuando los premios de a uno piden más sorteos oficiales de los que quedan (`cupo-oficial.ts`).
    pagoFaltanPremios: "Tu sorteo tiene {p} premios y te quedan {n}.",
    pagoFaltanPremios1: "Tu sorteo tiene {p} premios y te queda 1.",
  },
  en: {
    pagoNoALaVenta: "This pack isn't on sale right now. What you already bought is still yours.",
    pagoNoVendemos: "We aren't selling Live draws right now. What you already bought is still yours.",
    pagoYaTenes: "Your account already has access to Live mode, so you don't need this pack.",
    pagoErrOrden: "That purchase isn't on this account. If you already paid, email hola@tinkazo.app.",
    pagoErrRed: "We couldn't look for your payment right now. Try again in a moment.",

    pagoSorteosN: "{n} Live draws",
    pagoSorteo1: "1 Live draw",
    pagoDolares: "US${usdc}",
    pagoUnDolar: "US$1",

    pagoUnidad: "Each draw you run, {precio} in USDC. Valid for a year.",
    pagoUnidadDias: "Each draw you run, {precio} in USDC. Valid for {n} days.",
    pagoSeguirTotal: "Continue with {total}",
    pagoCuantos: "How many Live draws",
    pagoMenos: "Fewer draws",
    pagoMas: "More draws",
    pagoLlegar: "{total} has to arrive with this memo. From an exchange, add its fee.",
    pagoChicas: "For small purchases, a wallet with no fixed fee works best.",
    pagoSaldoTodaviaNo: "If you have a balance in your Tinkazo account, it can't buy draws yet.",

    pagoComoPagar: "How do you want to pay?",
    pagoMedioApp: "From a payments app",
    pagoPreparando: "Getting your payment ready…",

    pagoTitulo: "Your first pack",
    pagoComo: "Send the amount in USDC on Stellar, with this memo.",
    pagoCuenta: "Account",
    pagoMonto: "Amount",
    pagoNota: "Memo (required)",
    pagoCopiar: "Copy",
    pagoCopiado: "Copied",
    pagoQrAlt: "QR code to pay from your app",
    pagoQrAyuda: "Scan it with your payments app",
    pagoAbrirApp: "Open in my payments app",
    pagoDatosSinApp: "App didn't open? Pay by copying the details",
    pagoDatosSinQr: "Can't scan it? Pay by copying the details",
    pagoDatosCopiar: "Pay by copying the details",
    pagoSinQrAviso: "The code could not be shown. Pay by copying the details.",
    pagoSinAppAviso: "If your app did not open, pay by copying the details.",
    pagoMasDetalles: "More details",
    pagoParaCuenta: "This payment is for the account {correo}.",
    pagoSirve: "Any app or exchange that holds USDC on Stellar works.",
    pagoNotaImporta: "Without the memo we can't tell the payment is yours.",
    pagoVence: "This memo is valid until {fecha}.",
    pagoDeMas: "If you sent too much, write to us and we'll send it back.",
    pagoYaPague: "I've paid",
    pagoBuscando: "Looking for your payment…",
    pagoNoLlego: "We don't see your payment yet. It usually takes under a minute.",
    pagoTarda: "Some apps take longer. You can close this and come back later.",
    pagoTardaSolo: "You can close this. When it arrives, it's added automatically.",
    pagoListoTitulo: "We got your payment",
    pagoNoLlegoBoton: "It didn't arrive",
    pagoRedEquivocada: "If you didn't send it on Stellar, it won't arrive. Email us at hola@tinkazo.app.",
    pagoOtraMoneda: "Sent another currency? It's not lost: email us at hola@tinkazo.app and we'll send it back.",
    pagoOtraNotaEnviada: "Sent it without the memo, or with a different one? It's not lost: email us at hola@tinkazo.app and we'll trace it to assign it or send it back.",
    pagoFalta: "{recibido} of {total} USDC arrived. Send the rest with the same memo.",
    pagoFaltaDados: "You've added {dados} of {n} Live draws. Send {falta} more with the same memo.",
    pagoFaltaOtraCantidad: "Earlier purchase of {n} Live draws. Send {falta} more with the same memo.",
    pagoFaltaOtraCantidad1: "Earlier purchase of 1 Live draw. Send {falta} more with the same memo.",
    pagoOtraCantidad: "You have an earlier purchase of {n} Live draws to finish.",
    pagoOtraCantidad1: "You have an earlier purchase of 1 Live draw to finish.",
    pagoListo: "We got your payment.",
    pagoListoQuedan: "We got your payment. You have {n} Live draws left.",
    pagoListoQueda1: "We got your payment. You have 1 Live draw left.",
    pagoVencida: "This memo expired on {fecha}. Get a new one before you pay.",
    pagoOtraNota: "Get a new one",

    pagoMedioSaldo: "Pay with my balance",
    pagoSaldoTenes: "You have {saldo} digital dollars in your account.",
    pagoSaldoTenesUno: "You have 1 digital dollar in your account.",
    pagoSaldoConfirmar: "You're paying {precio} to Tinkazo for {sorteos}.",
    pagoSaldoPagar: "Pay {precio}",
    pagoSaldoPagando: "Paying…",
    pagoSaldoOtroMedio: "Pay from a payments app",
    pagoSaldoSalio: "Your payment went out. We're checking that it arrives.",
    pagoSaldoIncierto: "We don't know if your payment went out. We're looking for it.",
    pagoSaldoBuscar: "Look for my payment",
    pagoSaldoNoAlcanza: "Your balance isn't enough. You have {tiene} and need {falta} more.",
    pagoSaldoCancelado: "The payment wasn't made. Your digital dollars are still in your account.",
    pagoSaldoNoSalio: "The payment didn't go through. Your digital dollars are still in your account.",
    pagoSaldoSinLinea: "Your account doesn't have digital dollars turned on yet.",
    pagoSaldoRaro: "It didn't match your order, so it wasn't made. Your balance is unchanged.",
    pagoSaldoSinPatrocinio: "We can't pay from your balance right now. Try a payments app.",
    pagoSaldoDestino: "We can't receive payments right now. Your digital dollars are still in your account.",
    pagoSaldoEt: "With your balance",
    pagoSaldoCorto: "You have {tiene} digital dollars, {falta} short",
    pagoSaldoCortoUno: "You have 1 digital dollar, {falta} short",

    pagoNuncaTuvoTitulo: "You don't have Live draws yet",
    pagoSortearEnPrueba: "Run it in Test",
    pagoFaltanPremios: "Your draw has {p} prizes and you have {n} left.",
    pagoFaltanPremios1: "Your draw has {p} prizes and you have 1 left.",
  },
};

/**
 * Las del pago que cuentan sorteos oficiales, dichas en eventos: van encima del diccionario mientras el servicio cuente el evento
 * entero como uno (`evento-textos.ts`), que es cuando lo que se compra son eventos.
 */
export const PAGO_CON_EVENTOS: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    pagoNoVendemos: "Ahora no vendemos eventos. Lo que ya compraste sigue siendo tuyo.",
    pagoSorteosN: "{n} eventos",
    pagoSorteo1: "1 evento",
    pagoUnidad: "Cada evento, con todos sus premios, {precio} en USDC. Valen un año.",
    pagoUnidadDias: "Cada evento, con todos sus premios, {precio} en USDC. Valen {n} días.",
    pagoCuantos: "Cuántos eventos",
    pagoMenos: "Menos eventos",
    pagoMas: "Más eventos",
    pagoSaldoTodaviaNo: "Si tenés saldo en tu cuenta de Tinkazo, todavía no sirve para comprar eventos.",
    pagoFaltaDados: "Sumaste {dados} de {n} eventos. Mandá {falta} más con la misma nota.",
    pagoFaltaOtraCantidad: "Compra anterior de {n} eventos. Mandá {falta} más con la misma nota.",
    pagoFaltaOtraCantidad1: "Compra anterior de 1 evento. Mandá {falta} más con la misma nota.",
    pagoOtraCantidad: "Tenés una compra anterior de {n} eventos sin terminar.",
    pagoOtraCantidad1: "Tenés una compra anterior de 1 evento sin terminar.",
    pagoListoQuedan: "Recibimos tu pago. Te quedan {n} eventos.",
    pagoListoQueda1: "Recibimos tu pago. Te queda 1 evento.",
    pagoNuncaTuvoTitulo: "Todavía no tenés eventos",
  },
  en: {
    pagoNoVendemos: "We aren't selling events right now. What you already bought is still yours.",
    pagoSorteosN: "{n} events",
    pagoSorteo1: "1 event",
    pagoUnidad: "Each event, with all its prizes, {precio} in USDC. Valid for a year.",
    pagoUnidadDias: "Each event, with all its prizes, {precio} in USDC. Valid for {n} days.",
    pagoCuantos: "How many events",
    pagoMenos: "Fewer events",
    pagoMas: "More events",
    pagoSaldoTodaviaNo: "If you have a balance in your Tinkazo account, it can't buy events yet.",
    pagoFaltaDados: "You've added {dados} of {n} events. Send {falta} more with the same memo.",
    pagoFaltaOtraCantidad: "Earlier purchase of {n} events. Send {falta} more with the same memo.",
    pagoFaltaOtraCantidad1: "Earlier purchase of 1 event. Send {falta} more with the same memo.",
    pagoOtraCantidad: "You have an earlier purchase of {n} events to finish.",
    pagoOtraCantidad1: "You have an earlier purchase of 1 event to finish.",
    pagoListoQuedan: "We got your payment. You have {n} events left.",
    pagoListoQueda1: "We got your payment. You have 1 event left.",
    pagoNuncaTuvoTitulo: "You don't have events yet",
  },
};
