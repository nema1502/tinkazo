# Qué guardamos y dónde

[In English](privacy.en.md)

Este es un resumen de lo principal. Los [términos](https://tinkazo.app/terminos.html) son la versión completa, y son los que valen.

## En Stellar, a la vista de todos

La huella de la lista, cuántas personas tiene, cuántas ganan, el título o el premio que escribiste, la hora del sello, la dirección de quien selló y los lugares que ganaron. **Nunca los nombres.**

El título es público y no se puede borrar, así que no escribas ahí el nombre de una persona.

## En el enlace que comprueba un sorteo

La lista entera. La página necesita los nombres para rehacer el sorteo. En el enlace largo viajan después del `#`, una parte que el navegador no le manda a ningún servidor.

**Quien tenga el enlace, una foto del enlace o su QR puede leer la lista.** Compartilo solo con quien puede ver esos nombres.

## En nuestros servicios

| Qué | Cómo se guarda | Hasta cuándo |
|---|---|---|
| Un enlace corto, que se arma al compartir un sorteo o al mostrar el resultado en grande | Una copia cifrada en el navegador. La clave viaja solo en el enlace, así que Tinkazo no la puede leer | No vence, para que el sorteo se pueda volver a comprobar. La borramos si lo pedís |
| Una noche en vivo | La lista y en qué va el evento, cifradas del mismo modo | Cuando quien organiza la termina, o doce horas después del último sorteo. Si para entonces su página estaba cerrada, la próxima vez que abre Tinkazo en ese navegador. Si no vuelve, hasta que alguien pida que la borremos |
| Un enlace con nombre | El servicio no sabe qué nombre es. Lo abre quien conoce el nombre o lo adivina | El nombre deja de andar a los 30 días de la última visita. Cada sorteo terminado de un evento con nombre deja además una copia cifrada con las listas del evento, y esas copias no vencen. Sacar el nombre o borrar el evento no las borra. Podemos borrar una copia si nos mandás su enlace |
| El registro de un equipo con cupón | Los nombres del equipo y de sus integrantes, cifrados. El servicio solo ve la dirección pública de la cuenta que recibe el cupón | 10 horas después de abrirse, como mucho |
| Una campaña de empresa | La cuenta y el nombre cifrado de cada persona anotada | 24 horas como mucho, o 7 días si falta que llegue un premio en dólares digitales |
| El registro técnico del servicio de esas campañas | Códigos fijos, cantidades y los errores con lo privado tapado. De cada premio en dólares digitales, su puesto y el comienzo del código del pago, sin nombres, correos ni cuentas. Ese pago es público en Stellar, así que con ese comienzo se lo puede encontrar | Hasta 7 días desde cada anotación |
| Anotarse en una campaña con Google | Cuando la pantalla lo dice: el correo, el nombre, la foto y el identificador de Google de la persona. **Tinkazo los puede leer.** Quien organiza no recibe el correo ni la foto | Hasta que la persona pide que los borremos |
| Comprar un pack de eventos, donde se ofrece | Qué pack es, cuánto cuesta, cuándo se compró y en qué paso está, junto al código de la cuenta. Con el QR del banco, también la dirección de la cuenta para pagar de esa persona, los pagos que le entran y lo que autorizó. Mandando dólares digitales, lo mismo, con cuánto hay en su cuenta en cada red. No se guarda desde qué dirección se mandaron | No tiene vencimiento: es el registro de la compra |
| El correo para avisar que falta un toque | El correo de quien compra, solo si es el de su cuenta y mientras esa compra no termina | Se borra de ahí cuando la compra termina |
| Ver los packs para pagar | Nada. El servicio mira desde qué país llega el pedido para mostrar primero cómo se paga ahí, y lo olvida. Lo último que la persona usó para pagar queda solo en su aparato | No se guarda |
| Un aparato preparado para sellar | Códigos hechos con el identificador de Google y el correo de quien organiza, no los datos en claro, y cuándo selló cada aparato | Una parte se borra a los 35 días. Lo demás no tiene vencimiento |

## Para contar visitas

El sitio cuenta visitas con la analítica de Vercel, sin cookies. Antes de contar corta cada dirección hasta la ruta, así que no sale ninguna lista ni ningún nombre ([src/analytics.ts](../src/analytics.ts)). También guarda totales por día de lo que se hace en el sitio y avisos de lo que falló, sin nombres, listas ni cuentas.

El sitio y sus servicios están en Vercel y en Cloudflare. Como cualquier alojamiento, ven la dirección IP de cada pedido.

Pollar maneja las cuentas donde van los dólares digitales. Cuando entrás en una de esas cuentas, Pollar recibe de Google tu nombre, tu correo y tu foto, y guarda la llave de la cuenta. Pasa en el modo Prueba, al organizar una campaña de empresa, para un equipo o un premio, y cuando una campaña te crea una cuenta. Si entrás con tu correo en lugar de Google, Pollar recibe ese correo y guarda la llave, también en el modo Oficial. Tinkazo nunca ve esa llave. Los [términos](https://tinkazo.app/terminos.html) traen el detalle.

## Para pedir que borremos algo

Escribí a hola@tinkazo.app. Lo que está en Stellar no lo puede borrar nadie, y por eso los nombres no van ahí.

Los riesgos de cada cosa están en las [amenazas](amenazas.md).
