# Volver a mostrar el nombre de quien ganó y poder retirarlo

**Decisión de Dirección para #752: la versión completa.** El nombre que se muestra se separa del comprobante que se verifica. **Todavía no está construida, así que hoy no hay un botón para sacar un nombre.** Esta decisión no habilita almacenamiento ni cambia la [política de privacidad](privacidad.md).

## Cómo es hoy

En Stellar quedan la huella y los puestos, no los nombres de la lista. El [enlace largo](privacidad.md#en-el-enlace-que-comprueba-un-sorteo) contiene la lista entera. Un [enlace corto](../workers/enlaces/README.md) guarda una copia cifrada que no vence. Borrar esa copia afecta a todos los que usan el enlace y no borra el enlace largo, una foto ni una descarga. Tampoco se puede editar una fila de la lista original y seguir comprobando la misma huella.

La página de un evento muestra los nombres que vienen en su enlace. La imagen que sale al pegar un enlace en un chat lleva solo la marca, sin ningún nombre. Para las redes hay un [enlace sin nombres](evento.md#un-sorteo-para-redes-sin-los-nombres), que se manda desde Comprobar y muestra solo qué lugares salieron.

## Qué se va a poder retirar

El nombre de quien ganó se publicará aparte, sin vencimiento, para poder volver a mostrarlo desde otro equipo. Al retirarlo, Tinkazo dejará de mostrarlo en los dos lugares que lo tomen de esa publicación: **la tarjeta del chat y la página del evento**. El enlace para redes no lo toma: sigue mostrando solo los lugares. Quedan la huella y el puesto. No cambia el resultado del sorteo.

**En otros tres lugares nuestros se sigue viendo**, porque no lo toman de ahí sino de la lista del sorteo:

- La página que comprueba el sorteo (`verificar.html`) lo saca de la lista que viaja en el enlace largo, o de la copia cifrada del enlace corto. Sin la lista entera no hay cómo rehacer la huella.
- La página que se sigue en vivo (`vivo.html`) lo saca de la copia cifrada de esa noche, mientras exista, también para quien abre tarde.
- Ver el show y Ver el video, cuando se ofrecen en la página que comprueba el sorteo y en la del evento, se arman con la lista que trae el enlace. En la del evento, el puesto retirado queda sin nombre en la página y con nombre ahí adentro.

**La página del evento escribe nombres de la lista en dos renglones más, y ahí también hay que sacarlo:** debajo de cada tanda, donde dice quién entró y quién salió desde la anterior (lo habitual es sacar de la lista a quien ya ganó, así que justo su nombre aparece ahí), y en el detalle técnico, cuando el enlace nombra a otra persona que la que da al rehacer el sorteo. Un nombre retirado no se escribe en ninguno de los dos: queda el lugar, o la cantidad de gente que salió.

Los tres se abren solo con su enlace. El nombre deja de verse ahí cuando se borra la copia, y eso alcanza a todos los que usan ese enlace. En el enlace largo no se puede sacar.

## Quién puede sacar el nombre

- Si quien ganó se anotó con su cuenta, lo confirma entrando con esa misma cuenta.
- Si se anotó sin cuenta, lo saca quien organiza, o la persona escribe a hola@tinkazo.app.

Antes de confirmar, se avisa de qué lugares se saca, que quedan la huella y el puesto, que **quien tenga el enlace del sorteo, el del evento o el de la noche en vivo lo sigue viendo**, y que **las copias que ya se mandaron no se borran**.

## Qué hay que cambiar antes de prenderlo

Hoy los [Términos](../terminos.html) dicen que los nombres nunca se publican, y la [política de privacidad](privacidad.md) no cuenta ningún nombre publicado aparte. Con esto deja de ser cierto para quien gana. En el mismo cambio que lo prenda, y nunca después:

- Los Términos, en español y en inglés, dicen qué nombre se publica, dónde se ve, que no vence y cómo se saca.
- `docs/privacidad.md` suma qué se guarda, quién lo puede leer y hasta cuándo.
- Los demás textos que hacen la misma promesa, en los dos idiomas: las preguntas frecuentes de la portada (`faq5a`), la descripción de los Términos para buscadores (`descTerminos` y la cabecera de `terminos.html`), las guías para un meetup y para una clase (`meetNamesB` y `clasePrivB`), Mis sorteos (`histWhy`, `histRebuildNote` y la línea que pide traer la lista, en `src/ui/llave-historia.ts`) y el aviso del primer sorteo Oficial (`firstOfficialBody`).

Esa lista es de hoy y puede quedar corta. Antes de prenderlo se busca en todo el sitio "se publican", "never published" y "not published", también en las guías que se hayan sumado.

Queda por definir si alcanza a los sorteos de antes de ese cambio, cuando los Términos decían lo contrario.

## Las dos alternativas que se compararon

| | Simple: ocultar en este aparato | Completa: retirar de las vistas compartidas |
|---|---|---|
| Qué se conserva | El comprobante local actual y una preferencia del navegador. | El comprobante separado y una publicación opcional del nombre por sorteo y puesto, fuera de Stellar. |
| Al volver desde otro equipo | La preferencia no viaja. Si se borran los datos locales, se pierde. | La vista consulta la publicación. Si se retiró o no se puede consultar, muestra solo el puesto. |
| Quién puede actuar | Quien usa ese aparato, no necesariamente quien ganó. | Quien se anotó con su cuenta confirma con ella. Sin cuenta, interviene quien organiza o el equipo de Tinkazo por correo. |
| Costo | Sin servicio nuevo, pero no cumple el retiro compartido. | Requiere mantener la publicación y atender pedidos de retiro. |

## Cómo comprobarlo cuando se construya

La opción simple se descartó porque solo oculta el nombre en un aparato. El retiro debe valer en los dos lugares y solo para el puesto solicitado. Conocer el nombre o abrir el enlace no autoriza a retirarlo.

1. Mostrar dos puestos con el mismo nombre ficticio. Reabrirlos desde otro navegador.
2. Probar la confirmación con la cuenta de inscripción y, para quien no usó cuenta, las vías de organización y correo. Comprobar que se avise qué copias quedan.
3. Retirar un solo nombre. Reintentar tras un corte de conexión sin restaurarlo. No confirmar el retiro hasta que se haya guardado.
4. Generar otra tarjeta de chat y volver a abrir la página del evento. El puesto retirado sigue sin nombre y el otro no cambia. Con dos tandas, y quien ganó la primera fuera de la lista de la segunda, su nombre tampoco sale en el renglón de quién salió. El enlace para redes no muestra ninguno de los dos. La huella y el resultado del comprobante original siguen iguales.
5. Leer los Términos en los dos idiomas y `docs/privacidad.md` con esto prendido: ninguna frase dice que los nombres nunca se publican, y las dos cuentan cómo se saca uno. Repetir la búsqueda de textos de la sección anterior en todo el sitio: lo que quede con esa promesa vale también para quien gana.
6. Después de un retiro, abrir con su enlace la página que comprueba el sorteo y la de la noche en vivo, y tocar Ver el show y Ver el video en la del evento. El nombre sigue ahí, y el aviso previo a confirmar lo había dicho.
