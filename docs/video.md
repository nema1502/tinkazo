# El video del sorteo

Un video de 15 segundos y medio que cuenta un sorteo como el tráiler de un juego: el premio que cae, la gente, el final tal como pasó y quien ganó, con el QR para comprobarlo ([#31](https://github.com/nema1502/tinkazo/issues/31), [#748](https://github.com/nema1502/tinkazo/issues/748)). Sale en vertical, para un estado, y en horizontal. El código está en `src/video/`. Se pide desde Compartir ([el botón](#el-botón)) y está prendido para todos. Con `VITE_VIDEO_DESCARGA=0` y un despliegue nuevo se apaga ([la bandera](#el-botón)).

Se arma en el aparato de quien lo pide, después del sorteo. Ni un cuadro ni un nombre sale de ahí. Todo sale del sorteo y de la hora de cada cuadro, así que el mismo sorteo da el mismo video en el mismo aparato.

## El guion

La música va a 120 golpes por minuto, quince cuadros justos cada uno. **Todo corte y todo golpe cae en uno** (`compas.ts`), y una prueba lo mira.

| Cuándo | Qué pasa | Archivo |
|---|---|---|
| 0 a 2 s | **El gancho.** El premio cae hacia la cámara en cámara lenta y pega en el piso. Arriba dice Sorteo en Tinkazo, para quien lo recibe sin contexto. Una palabra por golpe: ¿Quién se lo lleva? El primer cuadro es la miniatura en un chat y ya hace la pregunta entera. Un nombre largo se parte en renglones, hasta dos el del evento y hasta tres el del premio, en vez de achicarse | `escena-gancho.ts` |
| 2 a 4,5 s | **La gente.** Cuatro caras solas y enormes, cada una ya en su lugar cuando suena su golpe, y después todas en catarata, con cuántos son. Con mucha gente va una muestra de veinte | `escena-gente.ts` |
| 4,5 a 9 s | **El final del juego** de verdad, en 3D, con varias cámaras. Si el aparato no puede, el viaje en micro de la espera (`escena-micro.ts`), con las mismas imágenes del micro y del lugar (y su silueta, si alguna no baja), que corta entre el micro entero, la gente, las ruedas y los premios del techo. Nunca un juego en 2D | `escena-juego.ts`, `tomas.ts` |
| 9 a 10,5 s | **La foto de llegada.** El último instante, en blanco y negro y en silencio. Una raya de luz la barre y el obturador se cierra desde los bordes, sin tapar el medio | `escena-foto.ts` |
| 10,5 a 13,5 s | **Quien ganó.** La foto estalla, salta desde el medio de la pantalla hacia quien mira, con su premio en alto, y su nombre completo cae letra por letra. Con varios, un podio con todos que llena lo ancho, hasta ocho con su figura (los que siguen se cuentan), y la cámara corta a otro lado en cada golpe. Si en el cierre no entra lo que ganó cada uno a un tamaño que se lea, desde los 11,5 segundos y durante dos va una lista a pantalla llena con el nombre y el premio de cada quien | `escena-gana.ts` |
| 13,5 a 15,5 s | **El cierre.** Quien ganó sigue bailando. Con varios, una carta por persona con su cara, su nombre grande y lo que ganó, escrito o en dibujo. El QR ocupa un tercio de la pantalla, con tinkazo.app bien grande, Comprobalo vos y si fue Oficial o Prueba. A mitad del cierre está el remate: tinkazo.app pega otra vez, saltan todos y vuelven los papelitos | `escena-gana.ts` |

Todo lo que no es el juego se filma en el plató (`plato.ts`): un solo lienzo de WebGL con la arena, la gente y las luces. Las personas y los premios son los mismos de vinilo que se ven en los juegos (`cuerpos.ts`), y quien no tiene un nombre que se lea va con su figura de siempre, nunca con un muñeco inventado. En la gente no hay nadie de relleno: todos son de la lista.

### Nada delata a quien ganó

- En la muestra de la gente está siempre quien ganó, si es una sola persona. Si son varias salen hasta tres, o las que tocarían por azar si son más: con todas adentro, verse ahí ya lo diría. El lugar que le toca sale de la ronda: cualquiera, igual que a los demás.
- En el juego todos los nombres miden lo mismo, y en el último plano no hay ninguno. La cámara no sabe de personas (`Toma`, en `trato.ts`), así que ninguna toma puede elegir a alguien. Lo que marca a quien va adelante, como el aro de la carrera, no se dibuja.
- La foto se toma antes de que se sepa: el instante de cada juego está en `tomas.ts`, y `finales.test.ts` lo mira con los planes de verdad. En la carrera es a cinco segundos de la meta, cuando quien gana puede ir en cualquier puesto. En la ruleta la flecha está justo sobre una clavija, entre dos personas, y ninguna es la que gana. Con varios premios gira una sola vez, con una flecha por cada uno, y todas están entre dos.
- Con varios premios, a nadie se lo ve irse con el suyo antes de tiempo: los premios llegan juntos al final, y la foto es de justo antes. En el Guajojó tampoco se ve el susto, que es siempre de alguien que gana. Si algún juego vuelve a dar los premios antes, esos ratos no se muestran (`seLoLlevan`). Cuando ya quedan solo quienes ganan algo, no se escribe ningún nombre.
- El amarillo aparece recién con el golpe.

Cada persona tiene la misma cara que en la herramienta: sale de la lista entera (`caras.ts`), con las figuras y los brazos de [personajes.md](personajes.md).

El texto y el QR van siempre dentro de la zona segura: en vertical, los 180 píxeles de arriba y los 220 de abajo los tapan los botones de un estado (`MEDIDAS_DEL_VIDEO`). Un destello dura un golpe corto, y nunca hay más de tres por segundo. En el micro, el logo de Stellar es su archivo oficial, sin tocarle nada ([marca.md](marca.md), Marcas de otros).

Si el sorteo lleva un logo, quien ganó tiene atrás la pancarta con esa marca, la misma de la pantalla (`pancarta.ts`). Llega después del golpe, con la persona ya en su lugar: con una baja desde arriba, y con varias sale de atrás del podio, sin pasar por el título. Cuelga de dos sogas: con palos hasta el piso, le cruzaban la cara a quienes están atrás. Primero la persona: se ve igual de grande que sin marca, y la pancarta usa solo el alto que sobra. Es una sola tela en un solo lugar: en un corte de cámara no cambia de tamaño ni se va. Donde el podio va a todo el alto no hay pancarta: en el video acostado la tela va al lado del título, y en el parado sale con las cartas. Con las cartas delante del podio, y al cerrar con una sola persona, la misma tela va sola, colgada de su travesaño, hasta el último cuadro: usa el alto que las cartas dejan libre, y si a lo ancho no entra al lado del título, el que se achica es el título. El resplandor no le llega, así se ve con sus colores. No toca el nombre, el título ni el QR, y no le tapa la cara a nadie del público: quien quedaba atrás se corre en su fila lo justo para que se lo vea. Sin logo el video es el de siempre.

### El sonido

La banda del sorteo (la misma ronda suena igual), con el arreglo de cada juego, los efectos del show y la gente. Sube hasta el silencio de la foto y explota después. `sonoridad.ts` lo lleva a -14 LUFS, lo que usan las redes, sin saturar.

## Cómo sale el juego de verdad

No se graba la pantalla ni se dibuja una imitación. El juego se vuelve a jugar en una ventana escondida adentro de la página (`juego.ts` y `cuarto.ts`), con la misma lista, el mismo resultado y la misma ronda. Esa ventana tiene un reloj prestado (`reloj-prestado.ts`): la hora avanza un treintavo de segundo cuando el video pide el próximo cuadro. Un teléfono lento tarda más y saca los mismos cuadros. La ventana tiene también su propia memoria, no suena y no puede pedir la pantalla completa, así que no toca nada de la página.

La cámara también es prestada (`camara.ts`): el juego pone la suya como siempre y, justo antes de dibujar, el video la lleva a otro lado mirando lo mismo. Así cada juego se filma desde varios lugares sin cambiarle nada, y se puede correr más lento o saltar para adelante.

Cerca del final la cámara del show sigue a quien gana, así que muchas tomas miran al medio de todo el grupo. Parado, la ruleta y la piñata se miran a ellas (`cosa`): entra poco de ancho, y desde lo que mira el show la flecha quedaba afuera y la piñata cortada. Con varios premios la ruleta lleva una flecha por cada uno, alrededor, y sus dos últimos planos muestran la rueda entera (`conVarios`). Con `entran` se alejan hasta que no queda nadie cortado y si alguien sale volando la cámara va de a poco. A quien se cae, se apaga o queda tan lejos que no entra se lo deja de mirar: si no, el medio entre dos que se separaron es un pedazo de piso vacío. Todos los planos se mueven. En cada corte el juego se adelanta de a poco, sin trabar la página. La cara de cada quien es una figura pegada encima de la suya: si alguien queda contra el lente no se le pega, porque taparía la pantalla. Las tomas de cada juego y el instante de su foto están en `RECETAS` (`tomas.ts`). Si cambia el escenario de un juego, hay que volver a mirarlas.

`cuarto.ts` se arma aparte del sitio, con todo lo suyo adentro. Compartir los trozos bajaría menos, pero los parte de otra manera y todas las páginas pesan más: con la bandera prendida, la del celular subía 788 bytes. Así ninguna cambia, y quien pide el video baja unos 690 KB una sola vez. `en-el-build.ts` frena el armado si el cuarto se mezcla con el sitio o si alguna página baja el video al abrir.

Qué tiene que dar un juego para salir está en [juegos.md](juegos.md#salir-en-el-video).

## Cómo se usa

```ts
const { armarVideo, caminoDelVideo, MEDIDAS_DEL_VIDEO } = await import("./video");
if (!(await caminoDelVideo(MEDIDAS_DEL_VIDEO.vertical))) return ofrecerLaFoto();
const { archivo } = await armarVideo(sorteo, { forma: "vertical", alAvanzar: (k) => pintar(k), senal: control.signal });
```

- Va **después** del resultado, cuando alguien lo pide. Nunca entre Sortear y el anuncio.
- `alAvanzar` va de 0 a 1 y nunca para atrás, también mientras compone, repasa o prueba de otra manera, y `senal` lo deja a la mitad: la promesa falla y no queda nada abierto.
- `caminoDelVideo` dice con qué se arma, o `null` si el navegador no puede (también si no tiene WebGL). Ahí va la foto, sin mostrar ningún error.
- Un video que dice Comprobalo vos lleva cómo. Si el enlace es tan largo que ningún teléfono leería su QR, el video sale sin esa frase y sin el QR: con la marca, tinkazo.app y si fue Oficial o Prueba.
- `sonido` dice si sonó todo, si faltó algo que no bajó (`incompleto`) o si quedó `mudo`. Cada archivo se espera seis segundos y se pide hasta dos veces: con mala señal el video sale igual, y quien llama puede ofrecer armarlo de nuevo.
- Si la placa de video suelta la escena a la mitad, se arma de otra manera en vez de seguir con cuadros en blanco.
- `seJugo` dice qué pasó en el juego si no es lo mismo que se cuenta al final: con los premios de a uno, cada show corona a una persona y las de antes ya no juegan.

## El botón

Dice Ver el video y va con Compartir ([#748](https://github.com/nema1502/tinkazo/issues/748)): al lado en la escena de quien ganó y en cada sorteo y cada evento de Mis sorteos, también en los sorteos de un evento guardado. En la de comprobar va último entre los botones, y en la de un evento, adentro del veredicto. Ahí baja después que los demás, así que su lugar se guarda en el mismo paso que el veredicto (`lugar.ts`) y nada se corre. Ese lugar trae vacío el renglón que avisa si no se abrió: un lector de pantalla lee lo que cambia en una región que ya estaba. Con un toque abre la pantalla de compartir, que arriba dice Foto o Video, ya en el video. El lugar de Foto o Video se guarda desde que se abre: si llega con los botones ya prendidos, no corre nada. El código está en `src/ui/video/`, baja con `import()` y entra por `puerta.ts`. En Mis sorteos baja recién con la lista a la vista, y en las páginas que abre cualquiera, después del veredicto y solo si todo cerró. En la escena de quien ganó lo pone `en-el-show.ts`, que oye sus momentos y no baja nada. La pantalla del video baja recién con el resultado a la vista y tres segundos de calma, o al acercarse al botón. Si arranca otro sorteo no se pide, y si falló no se reintenta hasta el próximo resultado o el toque. Toda la pantalla baja con sus estilos o se vuelve a pedir (`carga-con-salida.ts`). Lo que hace falta para saber si va el botón está en `se-puede.ts` y `src/video-camino.ts`, livianos y fuera de `src/video/`. En un resultado que ya está a la vista no se agrega: correría los otros botones, y el video sigue adentro de Compartir. Acostado o con el zoom al 200 %, la fila de botones entra entera: lo que dicen pasa a dos renglones y, con menos ancho, van sin su dibujo. Por debajo de 480 píxeles acostado queda solo adentro de Compartir. Las páginas de lectura y la del celular pesan lo mismo al abrir con el video y sin él. Aparece recién cuando la sala ya vio todos los premios: antes, el enlace del video contaría quiénes faltan.

1. **Un toque y se arma** (`panel.ts`). Se ven los cuadros que van saliendo, quien ganó festejando y una tira de ocho cuadros que se va llenando. En el celular va vertical y en la compu horizontal, y se puede cambiar.
2. **Se puede cancelar o seguir en la página.** Si se cierra, sigue por atrás (`fabrica.ts`) y una burbuja avisa cuando está. Con la escena de quien ganó abierta va adentro de ella, para que también la encuentre un lector de pantalla, y en el celular muestra una marca en vez de un cartel, que taparía la escena. Se va sola medio minuto después, y el video queda guardado. Volver a la pantalla sigue en el video que se había elegido, y abrir Compartir para mandar la foto no toca el que se arma. Si antes de cerrar se pasó de Video a Foto, se deja de armar. Con el toque de Sellar, y cuando arranca cualquier juego, también con Siguiente premio o Ver de nuevo, se deja y la burbuja se va (`arranque.ts`): en ese momento no queda nada encima. Mientras se arma, la pantalla del celular no se apaga sola.
3. **Otro toque y se manda.** En el celular, por la hoja de compartir del teléfono, con el mensaje de siempre. En la compu se baja y se abre WhatsApp Web con el mensaje escrito. Los últimos cuatro quedan guardados mientras la página está abierta, y volver a pedirlos es en el acto.

**Qué videos hay** (`datos.ts`): con un premio, el de quien ganó. Con varios, el de todos y el de cada premio, hasta doce. A quien ganó dos premios se le distingue por el premio, y cada archivo baja con su número. Desde Mis sorteos, los mismos. De un evento con varios sorteos, la noche entera y el de cada premio, si todos pueden salir. Desde Mis sorteos no hay de una lista de equipos o de una campaña que entra con cuentas: ahí el comprobante trae las cuentas y no los nombres, que solo están mientras el resultado sigue a la vista. Tampoco hay de un orden de turnos, de un Amigo secreto ni de un sorteo sin sello. Ni si el enlace no entra entero en un QR: a quien ya había tocado Video se lo dice, igual que si el enlace tarda más de quince segundos.

**El juego es el que vio la sala.** El navegador anota con qué juego salió cada premio, sin nombres (`lo-jugado.ts`). Si no lo sabe (otro aparato, el movimiento reducido, donde no se ve ningún juego, o una noche con varias listas), va el viaje en micro. Ver la animación igual lo anota. Quien toca Saltar ya vio qué juego era: el video cuenta el final de ese mismo juego, que sale siempre igual. También si alguien tiene varias participaciones: en la sala corría una figura por participación, y en el video cada persona va una sola vez.

**Lo que cuenta sale del sello.** En la página de un evento y en la de comprobar, el premio y la fecha del video, de la foto y del mensaje son los que se leyeron en la cadena, y no los del enlace, que se puede cambiar a mano (`comoSeSello`, en `en-las-paginas.ts`). Desde ahí tampoco se ofrece ponerle un nombre al enlace: eso es de quien organiza.

**Donde no se puede**, el botón no aparece y queda la foto. Quien tocó Ver el video no ve la foto con Mandar prendido mientras el video se prepara, y si no hay, se le dice que va la foto. Si falla a la mitad, lo dice y la foto se manda con un toque. También si deja de avanzar un minuto con la página a la vista. Uno que se dejó no frena al que sigue más de cinco segundos.

**La bandera:** está prendida para todos. `VITE_VIDEO_DESCARGA=0` lo apaga y el armado no trae nada del video. Los términos no miran la bandera: si queda apagado, en el mismo cambio se sacan el video de `tmMore4` y de `tmQ4B` (`i18n.ts`, `i18n-modo-oficial.ts`, `alta-textos-con-cobro.ts` y `terminos.html`). Con `enlace`, el video viaja en el armado y solo lo ve quien abre el sitio con `?video=1`. Para verlo en la página, `media-src` deja reproducir lo que arma la propia página (`blob:`). Esa cabecera es la misma para todo el sitio y no depende de la bandera, a propósito: `vercel.json` no lee variables, y un `blob:` lo puede crear solo un guion del sitio, así que no abre la puerta a nada de afuera.

## En qué navegadores sale

| Camino | Cuándo | Qué sale |
|---|---|---|
| Codificador (`VideoEncoder` y `AudioEncoder`) | Chrome, Edge y Samsung Internet desde la 94, y Safari desde la 26 | MP4 con H.264 y AAC, con el final del juego |
| Grabador (`MediaRecorder`) | Safari de la 16.4 a la 18, que codifica la imagen y no el sonido | MP4 con H.264 y AAC. Va en vivo y tarda lo que dura el video, así que en el medio va el micro. Ahí el sonido prende solo adentro de un toque, así que se abre en el de Video (`sonido-del-toque.ts`). Si no prende en un segundo y medio, sale mudo, por el camino de abajo. Si la página se esconde, la grabación espera y sigue al volver. Antes de grabar arma y repasa todas las escenas (del juego, solo el primer cuadro: corre en un solo sentido): si el aparato no llega, las alivia (sin sombras y con menos puntos), y si ni así, no hay video. Al grabar manda el reloj: saltea los cuadros atrasados y cada golpe cae con su sonido |
| Mudo | Firefox de escritorio desde la 130, que no hace AAC, y Chrome en Linux si no lo trae | MP4 con H.264, sin sonido |
| Ninguno | Firefox en Android y los navegadores viejos | La foto |

Las versiones salen de los datos de compatibilidad de MDN ([VideoEncoder](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder#browser_compatibility), [AudioEncoder](https://developer.mozilla.org/en-US/docs/Web/API/AudioEncoder#browser_compatibility)) y lo del AAC, de su [guía de códecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection), leídos el 22 de diciembre de 2026. El código no mira versiones: le pregunta a cada navegador qué sabe hacer. MP4 con H.264 y AAC es lo que WhatsApp pide para un video.

El archivo lo escribe `mp4.ts`, sin ninguna librería: el índice va adelante, la imagen y el sonido viajan en tramos de medio segundo y terminan juntos.

## Las medidas

Medido el 22 de diciembre de 2026 con `scripts/ver-video.mjs`, en una laptop con el procesador ocupado por otros trabajos y antes de que las personas y los premios del plató fueran de vinilo. Las tres últimas filas son del 24, ya con todo de vinilo:

| Dónde | Cuánto tarda | Lo más que la página queda sin responder |
|---|---|---|
| Con placa de video, la carrera con 12 personas | de 15 a 22 s | 0,7 s |
| La misma, los ocho juegos y seis premios, en las dos formas | de 10 a 24 s | 0,7 s, y dos veces cerca de 3 s |
| La misma, con el micro | 17 s | 1 s |
| La misma, cuatro veces más lento y con el juego a la fuerza, 12 y 60 personas | 65 y 104 s | 4 y 7 s, al arrancar el juego |
| Sin placa de video y con el juego a la fuerza, en una máquina de cuatro procesadores | 153 s | 1,5 s |
| Sin placa, como lo elige la página (va el micro), 12 personas | 67 s | 0,9 s |
| La misma, cuatro veces más lento | 126 s | 2 s, al empezar |
| La misma, seis veces más lento | 175 s | 3 s, al empezar |

- **El sonido se compone de a partes** (`por-partes.ts`). El navegador procesa todo lo que ya está enchufado, aunque falte para que suene: con todo puesto de una vez, el sonido solo llevaba 51 segundos en esa laptop. Así suena igual y tarda unas seis veces menos.
- **Pesa** de 5,8 a 7,7 MB. El tope es 8, y la que más pesa es la ruleta.
- **Sale igual**: sin placa de video, los 465 cuadros son idénticos las dos veces. Con ella, en unos 40 cuadros cambia algún punto, porque la placa redondea distinto cada vez.
- **Falta medirlo en un teléfono de verdad.** Las filas que dicen a la fuerza dibujan el juego aunque el aparato no pueda. El video se fija antes (`aparato.ts`): donde el show abre en la calidad mínima va el micro, y en los demás dibuja diez cuadros del juego y, si cada uno lleva más de 90 milisegundos, o si con él el video entero pasaría de 40 segundos, va el micro. Esa cuenta suma lo que ya pasó desde el toque y lo que falta dibujar. Con lo demás hace algo parecido: si un cuadro del gancho lleva más de 45 milisegundos, todo va sin sombras y con menos puntos. El rato en otra aplicación no cuenta, ni mientras baja ni mientras mide: si la persona se va en medio de la medida, espera a que vuelva y mide de nuevo.
- **La memoria**: con el micro, la página llegó a 393 MB y el proceso que dibuja a 230, igual a velocidad normal que cuatro y seis veces más lento, y no se cerró nunca. Con el juego a la fuerza y 40 personas, 481 y 365. Cada escena suelta sus texturas y sus cuerpos apenas termina, y al dejarlo el sonido a medio componer no queda parado.

## Cómo se prueba

```bash
node scripts/ver-video.mjs --juego race --gente 12
```

Deja en `.video/` el MP4 vertical, el horizontal y una hoja con doce cuadros de cada uno, y sale con 1 si algo no se cumple: la duración, las medidas, las pistas, que la imagen y el sonido terminen juntos, que el golpe caiga en su cuadro, el peso y que el QR del final se lea. Lo arma con la política de contenido de producción. Las demás opciones están arriba del archivo: varios ganadores, un nombre cualquiera, el otro idioma, el micro, el procesador frenado, los caminos de respaldo y armarlo dos veces para comparar cuadro por cuadro.

`pnpm dev` y `/muestras/video.html?video=medir` lo muestran en el navegador, con su avance y el botón para dejarlo.
