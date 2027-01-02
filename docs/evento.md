# Enlace de evento

Un evento suele tener varios sorteos: un premio por cada cosa, o uno por cada tanda. El enlace de evento junta esos sorteos en un solo enlace, para que quien lo abre los revise todos de una vez, sin pegar un comprobante por cada uno.

Es la página [evento.html](../evento.html). Como el comprobante de un sorteo, el enlace lleva todo después del `#`: el fragmento de una dirección no se envía a ningún servidor, así que los nombres quedan en el navegador de quien lo abre.

## Cómo se arma

Desde **Mis sorteos**, la cuenta ve sus sorteos de dos maneras, y las dos conviven:

- **Eventos con nombre** (abajo). Los arma quien organiza: les pone nombre y les suma los sorteos que quiera, de cualquier fecha.
- **Grupos por fecha.** Los sorteos de la cuenta que no están en un evento con nombre, ordenados por el momento del sello, forman un grupo mientras la diferencia entre dos consecutivos sea de **doce horas o menos**. Una pausa de más de doce horas empieza otro grupo. Las cuentas no se mezclan nunca.

En los dos casos solo entran los sorteos que tienen comprobante. Un sorteo que no se hizo, o que no tiene el enlace de su comprobante, queda fuera del evento y se sigue viendo en la lista de siempre.

El botón **Compartir el evento** abre la pantalla de compartir, con la foto del evento y su mensaje. Un evento con nombre usa su nombre en lugar de la fecha:

```text
Meetup de diciembre: 4 sorteos
https://tinkazo.app/c/…
```

Cuando el enlace corto no sale y el evento se reparte en varios, el mensaje trae un enlace por parte, cada uno en su renglón.

- Un evento no tiene tope de sorteos. Se reparte en **varios enlaces** cuando uno pasaría de unos 8 mil caracteres (unos cuatro sorteos de 200 personas). Cada enlace dice cuál es (**Parte 1 de 3**, y así; en la página, en el título y en la pestaña), y ningún sorteo queda afuera.

## Eventos con nombre

Quien organiza puede agrupar sorteos bajo un nombre, para mandarlos juntos y revisarlos después. Todo se hace en **Mis eventos**, arriba de la lista:

- **Crear**: con el nombre, en el formulario de arriba. También con **Ponerle nombre** en un grupo por fecha: el grupo pasa a ser un evento con nombre, con los mismos sorteos y el nombre de la fecha, que se puede cambiar.
- **Sumar sorteos**: cada sorteo con comprobante tiene un selector, **Sumar a un evento…**. El sorteo sale de la lista suelta y se ve dentro del evento. No se hace de nuevo: el evento guarda su enlace de comprobante y sus ganadores, y un sorteo no se repite dentro del mismo evento.
- **Ver la lista**: cada evento se despliega en sus sorteos, con el premio, la fecha, quién ganó, **Ver comprobante**, **Compartir** y **Quitar del evento**. Quitar un sorteo no lo borra: vuelve a la lista de Mis sorteos.
- **Renombrar** (**Guardar el nombre**) o **borrar** el evento (**Borrar el evento**, con confirmación). Al borrarlo, sus sorteos vuelven a la lista de Mis sorteos.
- **Compartir el evento** abre la pantalla de compartir de la sección de abajo.

Los eventos viven en este equipo, igual que el historial: en el almacenamiento del navegador, por red y por cuenta (`tinkazo.eventos.<red>`). Están **fuera de la cadena**: no se sellan, el contrato no cambia y el protocolo tampoco. "Borrar de este equipo" borra también los eventos de la cuenta; los sorteos anclados siguen en la cadena, y los que no lo están se pierden como el resto del historial.

Se evaluó anotar el id del evento en el campo `meta` de cada sorteo, para que el evento se viera desde otro equipo. No se hizo: hoy `meta` guarda el premio que muestra la página de verificación, así que el id cambiaría lo que se ve como premio, y el contrato de mainnet v1 es inmutable. Queda como opción si hace falta ver los eventos desde otro equipo.

## Compartir otra vez

Un comprobante se puede compartir cuantas veces haga falta, desde Mis sorteos (**Compartir**, en cada sorteo) y desde la página de verificación (**Compartir este sorteo**). No cambia el comprobante ni el enlace: sale del enlace y de los ganadores, así que quien vuelve días después con solo el enlace tiene lo mismo.

Lo que se comparte es lo mismo que sale en la pantalla del sorteo:

- **El mensaje**, en el idioma de quien comparte: una invitación a verlo, sin decir quién ganó, y el enlace en el renglón de abajo ([ux.md](ux.md), "Los mensajes").
- **La foto**, cuadrada para el chat y vertical para historias, con quién ganó en grande ([ux.md](ux.md), "Las fotos para compartir" y "La pantalla de compartir"). Se dibuja en el navegador, como el QR, sin servicios de afuera. No va con el mensaje: queda para bajarla o para mandársela a quien ganó, y no lleva QR.
- **El logo de la comunidad**, si quien organiza puso uno: va en la foto, abajo, y dentro del enlace corto, cifrado. En un evento, la página y la foto llevan el logo solo si todos sus sorteos se sellaron con el mismo; si difieren, ninguno. Un enlace largo no lo lleva.

La de un orden de turnos sí viaja con su mensaje, y con el QR del enlace, porque ahí el resultado es para usarlo. También la que manda quien ganó desde su celular, que es la suya y va sin enlace ni QR. Un QR con un enlace demasiado largo no se leería desde una foto: ahí sale sin QR, y el mensaje trae el enlace igual.

Un evento de varias partes tiene una sola foto.

## Qué se comprueba sin la cadena

La página rehace en el navegador de quien la abre, sorteo por sorteo, lo que no necesita la cadena:

1. **La prueba de la ronda (firma BLS).** La firma BLS de la ronda pública de drand quicknet se verifica con la clave pública del faro. Si no verifica, el sorteo no cuadra.
2. **El ganador.** La firma da la semilla (el SHA-256 de la firma). Con esa semilla y la huella de la lista se rehace la selección del protocolo, y tiene que dar los mismos ganadores que dice el enlace.
3. **La huella de la lista.** Se recalcula desde los nombres del enlace, con la lista canónica del protocolo, y se muestra para poder compararla con la que quedó en la cadena.

Si los tres cuadran, el sorteo cuadra. El veredicto de arriba dice si cuadran todos: «Los sorteos cuadran», «Cuadran, pero no todos están anclados», «Hay sorteos que no cuadran» o «Falta comprobar algún sorteo».

**Quién ganó se dice recién con el sorteo rehecho.** Los ganadores los trae el enlace, y el enlace lo escribe quien quiera. Mientras se mira, la tarjeta dice "Mirando el resultado". Si el sorteo no cuadra, dice que no se muestra el resultado, y no escribe ni dibuja a nadie. Si la cadena no tiene ese sorteo, tampoco, y lo dice: los datos del enlace cierran solos, y con un número inventado harían ganar a cualquiera. Si faltó el número público o no se pudo leer la cadena, dice que todavía no se pudo comprobar. De un sorteo que no quedó guardado tampoco se dice: su tarjeta lo cuenta (abajo). Con un premio distinto por persona, cada una va en su renglón con lo suyo, en el orden en que salieron.

**Y se descubre en su show.** El primer sorteo que esa persona no vio en ese aparato arranca solo, y los demás ofrecen Ver el show. Hasta que se ve, la página no dice quién ganó en ningún lado: ni en su tarjeta, ni en quién salió de la lista en la tanda siguiente, ni en a quién se le pagó. Los detalles, en [ux.md](ux.md#un-enlace-para-todo-el-evento-22-de-diciembre-de-2026). Con `?instant=1` se ve todo de una, solo para los controles automáticos y el sitio armado en la propia compu: a cualquier otra persona se le saca de la dirección y ve el show.

**Un enlace que llegó cortado no es una trampa.** La página dice en amarillo que está incompleto y ofrece pegar otro. La dirección sola, sin ningún enlace, dice que falta el enlace. Si el que no sabe abrirlo es un navegador viejo, dice eso, no ofrece pegarlo de nuevo y deja copiarlo para otro. Compartir manda el enlace corto del evento cuando este navegador ya lo tiene. A quien abrió el enlace largo, el primer toque le manda el largo, que abre lo mismo, y ahí recién se arma el corto, que sale desde el segundo. Abrir la página o pasar por el botón no manda nada a ningún servicio.

**Cada veredicto que se puede arreglar dice cómo.** Si faltó leer algo de la red, el cartel trae Comprobar de nuevo, y Mandar deja de ser la tecla de la página. En rojo dice qué hacer, como en la verificación de un sorteo: pedir el enlace de nuevo si llegó cambiado, o preguntar qué pasó si falla lo que quedó sellado.

**Otro sorteo con la misma lista** que no está en el enlace deja el veredicto en amarillo si lo selló la misma cuenta, antes o después, o si lo selló otra cuenta antes. La tarjeta dice qué se sorteó ahí y cuándo, y trae un botón para verlo. Si otra cuenta la selló después, el veredicto no cambia y la tarjeta lo dice en una línea sin color, sin número ni botón, porque eso lo puede hacer cualquiera ([amenazas.md](amenazas.md), #846). De un Amigo secreto no hay botón, porque su comprobante es el reparto entero, y de uno de otra cuenta tampoco, ni se copia el premio que escribió. De uno que se cerró y no se sorteó dice eso, sin premio ni ganadores. Se busca en lo que el contrato todavía guarda, también para un sorteo que atestigua el historial, y solo en sus últimos dos mil sorteos. Si el contrato tiene más y en lo que se leyó nada se repite, una línea sin color debajo de los sorteos dice hasta dónde se miró, una sola vez, y el verde queda. Con un sello posterior de otra cuenta dice entre cuántos se buscó, sin decir que no se repite. Si no se pudo leer el contrato, esa línea dice que no se pudo mirar. El amarillo pasa también cuando la misma cuenta vuelve a sortear la lista después de mandar el evento, y el texto lo dice.

## Qué no se comprueba sin la cadena

- **Que la lista sea la que se selló.** Sin la cadena no hay con qué compararla: quien armó el enlace pudo poner otra lista y la página la rehace igual, porque todo cierra consigo mismo. Lo que prueba que la lista no cambió es la huella que el contrato guardó al sellar. Para eso está el enlace de cada sorteo, **Ver su comprobante**, que abre [verificar.html](../verificar.html) con su comprobante y lo compara con el contrato.
- **Los otros sellos de quien organiza, de otras noches.** La página del evento mira solo la noche de cada cuenta (abajo, La noche). Los demás sellos de la cuenta los muestra la página de verificación de cada sorteo.
- **Los sorteos sin guardar.** Un sorteo que no quedó guardado en Stellar no tiene testigo: su lista es la que trae el enlace, y nada más. Mientras haya alguno, el veredicto es amarillo y el titular lo dice: Hay sorteos que no quedaron guardados.
- **La misma lista en la otra red** (2 de enero de 2027, `src/otra-red.ts`). De un sorteo de Prueba se mira si con esa lista ya se había cerrado uno en Oficial que no está en el enlace: se dice antes de su show y deja el veredicto en amarillo, con cuándo fue y para cuántos. De uno de Oficial, si antes se probó en Prueba: una línea sin color, porque practicar es normal.
- **Una firma que no llega.** Solo pasa si el enlace no trae la firma de una ronda y la red de drand no responde: el sorteo queda «sin conexión», y Comprobar de nuevo lo vuelve a intentar.

## La noche

**Está a la vista para todos** desde el 23 de diciembre de 2026. Si falla en pleno evento, `?noche=0` en la dirección la apaga (`src/noche-bandera.ts`): la página del evento es la de antes, no busca la noche, no muestra Otros sorteos de la cuenta ni la tanda de cada sorteo, el nombre va tal como lo escribieron y los enlaces de Ver su comprobante son los de siempre, con el parámetro también, así la página de verificación sigue con la noche apagada. La herramienta abierta así no pone `otras` en las partes de un evento, y un enlace que ya trae `noche` u `otras` se ignora: se saca al leerlo. Como la dirección la puede escribir quien arma el enlace, apagada no hay verde: el veredicto queda en amarillo suave, "Los sorteos cuadran. Falta mirar si hubo otros", y pide el enlace de nuevo. Lo mismo si su código no bajó. El enlace que la página manda o copia sale siempre sin el parámetro.

Con el contrato de hoy, cada tanda de un evento es un sello aparte de la misma cuenta. La página del evento mira la noche entera de cada cuenta (protocolo §7.4, `src/noche.ts`):

- **Busca los sellos de esa cuenta** de 12 horas antes de su primer sello en el evento a 12 horas después del último (un evento puede durar más de 12 horas): en el contrato mientras los guarda, y en el historial de la red cuando ya vencieron, por la propia cuenta si es común, las selladoras de la llave, las sorteadoras y la cuenta que paga, de a tres a la vez.
- **Otros sorteos de la cuenta**, debajo de los sorteos, dice lo que encontró, y lo dice con lo que miró: las 12 horas de antes y las de después, no el día. Si están todos: "Contando 12 horas antes y después, esta cuenta hizo 6 sorteos y están todos acá." Si falta uno que se sorteó en el tramo del evento (de 12 horas antes de la primera tanda a 12 horas después de ella, o a media hora después de la última), en amarillo, con su número y su hora, y el veredicto de arriba pasa a "Los sorteos cuadran. Esta cuenta hizo otro más", y el detalle aclara que puede ser otro evento de la misma cuenta. Uno que se sorteó después de ese tramo se dice sin color. En un evento que arrancó antes del 23 de diciembre de 2026 a las 20:30 de Bolivia, el tramo empieza media hora antes, como cuando se compartió. Un sello que nunca se sorteó se dice sin acusar ("selló otra lista a las 20:10 y no la sorteó"), y uno del que no se pudo saber, como eso. Si no se pudo leer, lo dice, y el veredicto no sale verde: queda en amarillo suave, "Los sorteos cuadran. No pudimos mirar si hubo otros", sin acusar a nadie.
- **Cada tanda** dice cuál es ("Tanda 2 de 6 de este evento"; en una parte de un evento largo, "Tanda 2 de 3 de esta parte del evento", porque las otras partes no se ven desde ahí) y quién entró y quién salió desde la anterior de la misma cuenta, con hasta seis nombres y el resto contado.
- **Cada comprobante** que se abre desde la página lleva sus tandas hermanas, fuera de lo que se comprueba: la página de verificación dice qué tanda es y qué otros sorteos hizo la cuenta esa noche, sin color y sin cambiar su veredicto, porque esas tandas las escribe quien arma el enlace. Si el título indica una parte y el enlace no nombra las otras, `?parte=1` aclara que la numeración solo cuenta esa parte. El enlace corto guarda esa marca y quien lo abre lee lo mismo. Si viajan las otras tandas, Comprobar cuenta el evento entero.
- **El nombre** que escribió quien armó el enlace se muestra sin signos de visto o de cruz y sin las palabras del veredicto. Lo demás queda tal cual.
- **Un evento en varias partes** (cuando el enlace corto no sale) no se acusa a sí mismo: cada parte nombra los sorteos de las otras, fuera de lo que se comprueba, y Otros sorteos de la cuenta dice sin color cuántos van en otras partes del evento y pide las otras partes para verlos: esa lista la escribe quien arma el enlace. Un sorteo que ninguna parte nombra sigue en amarillo. Una parte con sorteos de esa noche nombrados en otras partes tampoco sale verde: queda en amarillo suave ("Los sorteos cuadran. Faltan las otras partes del evento"), porque la lista la escribe quien arma el enlace y desde esa parte no se ve si existen. Esa lista entra al partir, y cada parte se mide como viaja, con su nombre de parte, así ninguna pasa el tamaño de un enlace. Si no entra (también cuando una parte de un solo sorteo no entra nombrando a las otras), las partes van sin nombrarse y el aviso de Compartir pide mandarlas todas juntas.
- **Los enlaces en partes de antes** (los que se armaron antes del 23 de diciembre de 2026) no nombran a las otras partes. Su nombre termina en "Parte 2 de 3" (o "Part 2 of 3"): con esa marca y sin la lista, la página no acusa. Lo que faltaría se dice sin color, con una línea que pide todas las partes, pero el veredicto tampoco sale verde mientras haya otro sorteo de esa cuenta esa noche: queda en amarillo suave, "Los sorteos cuadran. Faltan las otras partes del evento". Sin eso, escribir "Parte 1 de 2" en el nombre bastaría para apagar el amarillo. Si no hay otro sorteo esa noche, no hay nada que ocultar y sale verde.
- **Un sorteo del enlace que no se pudo comprobar** (la cadena no contestó por él) no falta: Otros sorteos de la cuenta dice que está y que no se pudo comprobar, y que al recargar se vuelve a intentar.
- **El veredicto no se queda esperando.** Apenas se comprueban los sorteos dice "Los sorteos cuadran. Falta mirar si hubo otros" y espera a la noche hasta 3 segundos. Del contrato llega antes. Si tarda más (el historial puede tardar hasta 15 segundos), sale con lo comprobado, Otros sorteos de la cuenta sigue diciendo que mira, y el veredicto baja a amarillo si después aparece un sorteo que falta. Ese bloque se anuncia al lector de pantalla cuando aparece o cambia. Si la hora de un sello cae otro día que el primero del evento, lleva el día.

No junta cuentas: lo que otra cuenta selló esa noche no entra, y para eso siguen los avisos de otra cuenta con la misma lista o la misma cantidad de gente.

## Privacidad

- El enlace lleva **los nombres de todas las personas** de cada sorteo que trae, y los ganadores. Quien lo recibe ve las listas completas. Compartilo solo con quien tenga que revisar esos sorteos, igual que un comprobante.
- La pantalla de compartir dice, arriba del botón, cuántos nombres muestra el enlace. La foto del evento no lleva QR y no va con el mensaje: quien la reciba no abre ninguna lista. Es una sola, también cuando el mensaje lleva varios enlaces.
- Compartir intenta primero el enlace corto (`tinkazo.app/c/…`, [workers/enlaces](../workers/enlaces/README.md)): el evento entero va en un solo enlace, y en Cloudflare queda una copia cifrada en el navegador, con la clave solo en el enlace, que Tinkazo no puede leer. No vence, para que el evento se pueda volver a revisar, y Mis sorteos no lo borra: si alguien necesita que se borre, lo pide a hola@tinkazo.app. Si el servicio no contesta, el evento va en las partes de siempre.
- La página del evento recuerda en ese navegador qué shows ya se vieron: la ronda, la huella de la lista y cuántos salieron, sin ningún nombre (`src/shows-vistos.ts`). Mientras la pestaña está abierta anota además cuántas veces un show se fue con ella sin terminar, con esos mismos tres datos (`src/shows-sin-final.ts`). También lee Mis sorteos de ese navegador, para no esconderle nada a quien los hizo (`src/visto-al-sortear.ts`). Y lee qué lugares vio ganar quien siguió el sorteo en vivo con ese navegador, si esa página lo anotó. No envía nada de eso, y tampoco envía ningún nombre. Sí lee la red: el registro de cada sorteo en el contrato, la transacción de su sello en el historial cuando el contrato ya no lo guarda, los sorteos del contrato y, si hace falta, las transacciones de las cuentas que pagan y sellan (La noche). Esas lecturas piden números de sorteo, hashes de transacción y direcciones públicas, nunca una lista.
- Revisar un evento es gratis y no hace falta cuenta.

## Un sorteo para redes sin los nombres

Abrí el comprobante de un sorteo en Comprobar y tocá **Enlace sin nombres**, debajo de quien ganó. En el celular abre el menú de compartir. En la compu abre WhatsApp con el mensaje escrito, que además queda copiado. El mensaje invita y no adelanta qué lugar salió: lo dice la página, después de abrirla. Aparece con el verde ya dicho, si se pudo comprobar con el sello y el resultado que todavía guarda el contrato. Si con esa lista hay otro sorteo, no se ofrece. No se ofrece en Amigo secreto porque el orden revela el reparto, ni en un orden de turnos, donde salen todos los lugares y sin los nombres no se entiende. No es el botón de compartir el evento: ese sí incluye las listas.

El enlace lleva solo la red, el contrato y el número. Al abrirlo, Tinkazo consulta el registro público y contrasta los puestos con la huella sellada y la ronda firmada. Los puestos empiezan en 1. Si lo sellado dice que hay suplentes, van aparte. La página dice arriba qué lugar salió (Salió el lugar 7 de 18) o todos, en su orden, y lo técnico queda plegado en Todo lo que se comprobó. El texto del premio no aparece, porque puede nombrar a alguien: solo su dibujo. No comprueba los nombres y no da el verde de un comprobante completo. Mira los otros sellos del contrato, como Comprobar: si hay otro con la misma lista, lo dice y no festeja. Si no los pudo mirar, tampoco festeja, lo dice arriba y ofrece Probar de nuevo, igual que sin internet o con un sorteo que todavía no salió. Uno con la misma cantidad de personas queda dicho en Todo lo que se comprobó. Si el contrato no es de Tinkazo o ese número nunca se dio, dice eso. Si el registro dejó de estar disponible, pedí el comprobante completo. Pegado en Comprobar también abre.

## Límites

- El enlace crece con los nombres, porque cada sorteo lleva su lista entera. Medido con listas de 200 personas con nombres distintos, 4 sorteos pesan unos 8 KB y 30 sorteos unos 50 KB. Algunos chats cortan los enlaces muy largos al pegarlos: por eso se comparte con el enlace corto, y sin él, en partes; si igual pasa, cada sorteo sigue teniendo su propio comprobante, que se abre desde Mis sorteos con «Ver comprobante».
- Un sorteo que pesa más que ese tamaño, por ejemplo uno con miles de personas, va en un enlace propio: queda entero, aunque ese enlace sea largo.
- El QR tiene un tope de unos 2.900 caracteres: un enlace más largo no tiene imagen, pero se sigue pudiendo copiar y mandar.
- El título y el mensaje se escriben en el idioma de quien comparte. La página los muestra tal cual.
- Los eventos con nombre viven en el navegador de quien los armó: en otro equipo no aparecen. Su enlace de evento sí se puede abrir desde cualquier lado.

## Decisiones abiertas

- **QR por parte.** El presupuesto de 8 mil caracteres por enlace deja casi todas las partes de un evento grande sin QR, porque el QR tope está en unos 2.900. Bajar el presupuesto a ese tamaño daría un QR a cada parte, a cambio de más enlaces. Es presentación: el protocolo no cambia. Lo decide quien organiza el producto.
- **El id del evento en `meta`.** No se hizo, por lo que se dice arriba. Si más adelante hace falta ver un evento desde otro equipo, es la opción.

## Formato

El texto después del `#` es igual al de un comprobante (`src/protocol/proof.ts`): `z` seguido de la compresión deflate en base64url, o `r` seguido del JSON en base64url si comprimir no ayuda. El JSON es:

```json
{
  "v": 1,
  "kind": "evento",
  "titulo": "Sorteos del 20 de octubre de 2026",
  "sorteos": [
    { "v": 2, "names": ["…"], "round": 32254977, "signature": "…", "prize": "Libro", "sealedAt": 1792500000, "ganadores": ["…"] }
  ],
  "mas": 3
}
```

- Cada sorteo es su comprobante completo más `ganadores`: los nombres que salieron, en orden. `net`, `contract` e `id` aparecen solo si el sorteo está anclado.
- `otras` aparece solo en un evento que va en varias partes: los sorteos anclados de las otras partes, cada uno como `{ "contract": "C…", "id": "12" }`, con `"stx"` si se conoce el hash de su sello (La noche).
- `show`, en un sorteo del evento o en un comprobante suelto, dice con qué juegos se vio, para Ver el show. Es opcional y solo presentación: se separa antes de comprobar (`src/ui/separar-show.ts`), y quién ganó sale siempre de lo que se rehace. Es un texto como `1:race.2:wheel.1.0`: la versión, y por cada juego su identificador y los premios que salieron en él, contando desde cero y en el orden en que se vieron. `sin.0` al final es el último premio cuando ya no quedaba con quién competir. Si no se entiende, o si el enlace no entra con él, no va, y todo lo demás sigue igual. Los identificadores quedan escritos en enlaces ya compartidos: no se renombran ni se reutilizan (`src/ui/repeticion-enlace.ts`, con una prueba que exige que esté todo el selector). Un comprobante que se manda antes de que salga el número, sin su firma, puede decir solo el juego en la dirección (`?juego=wheel`): espera y lo muestra ([ux.md](ux.md)).
- Una versión que la página no conoce se rechaza entera: no muestra nada a medias.

## Implementación

- `src/protocol/evento.ts` (formato, partes y las tandas hermanas de cada comprobante), `src/protocol/noche.ts` (las tandas hermanas en el comprobante), `src/noche.ts`, `src/noche-buscar.ts` y `src/noche-vista.ts` (la noche), `src/noche-pagina.ts` y `src/noche-textos.ts` (lo que baja con `import()` y no baja con la noche apagada: el código, la hoja de estilos y los textos), `src/noche-bandera.ts` (`?noche=0`, que la apaga), `src/evento-shows.ts` (el show de cada sorteo en la página), `src/shows-vistos.ts` (los que ya se vieron), `src/shows-sin-final.ts` (los que se fueron con la pestaña), `src/visto-al-sortear.ts` (los que vio quien organiza), `src/evento-verificar.ts` (los enlaces de Verificarlo, con la noche o sin ella), `src/stellar/historial-noche.ts` y `src/stellar/cuentas-que-sellan.ts` (la noche en el historial), `src/ui/agrupar.ts` (los grupos por fecha), `src/ui/eventos.ts` (los eventos con nombre, en este equipo), `src/ui/history.ts` (Mis sorteos y Mis eventos), `src/modos/mensajes.ts` (los mensajes), `src/ui/compartir.ts` (qué se comparte), `src/ui/pantalla-compartir.ts` (la pantalla), `src/ui/foto.ts` (las fotos para compartir), `src/enlace-corto.ts` y `c.html` (el enlace corto), `src/ui/qr.ts` (el QR), `src/evento.ts` (la página).
- Pruebas: `src/protocol/evento.test.ts`, `src/protocol/noche.test.ts`, `src/noche.test.ts`, `src/noche-bandera.test.ts`, `src/noche-sin-peso.test.ts`, `src/evento-noche-pagina.test.ts`, `src/evento-siempre-el-show.test.ts`, `src/shows-vistos.test.ts`, `src/shows-sin-final.test.ts`, `src/verify-noche-pagina.test.ts`, `src/c-noche.test.ts`, `src/evento-verificar.test.ts`, `src/noche-buscar.test.ts`, `src/noche-vista.test.ts`, `src/stellar/historial-noche.test.ts`, `src/stellar/cuentas-que-sellan.test.ts`, `src/ui/agrupar.test.ts`, `src/ui/eventos.test.ts`, `src/ui/compartir.test.ts` (el enlace, las partes y la foto), `src/mensaje.test.ts` (los mensajes, en es y en) y `src/evento-textos.test.ts`.

## Sorteos que no quedaron guardados

Un sorteo que se puede comprobar guarda la lista antes de sortear. Un enlace de evento puede traer alguno que no: su comprobante no nombra red, contrato ni número, lleve o no la marca `sinSello: true` (protocolo §8). De ese sorteo:

- La tarjeta dice No quedó guardado. No se puede comprobar. No nombra a nadie, no ofrece su show y no muestra ni una fecha de sello ni el premio que dice el enlace. El título de la pestaña tampoco lleva el nombre del evento. Queda Ver su comprobante, donde se lo puede ver igual con el aviso puesto ([ux.md](ux.md), principio 12).
- El mensaje dice cuántos son («Meetup: 3 sorteos, 1 sin guardar»), también el que se manda desde la página del evento.
- La foto no nombra a quien ganó: dice entre cuántas personas fue, con la etiqueta Sin guardar adelante de su premio. Si ninguno quedó guardado, arriba de todo dice No se puede comprobar, y saluda gente de la lista sin ningún premio en la mano.
- No hay video de ese evento.

La lista de ejemplo del sitio no es un sorteo: corre su show y dice que es un ejemplo.

La foto dice Ganaron debajo del nombre del evento (Ganó si ganó una sola persona), y un sorteo con tres ganadores o más dice cuántos fueron (10 personas) en lugar de una lista con comas, y los sorteos que no entran se cuentan al pie como sorteos (y 6 sorteos más).
