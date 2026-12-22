# El video del sorteo

Un video de 15 segundos y medio que cuenta un sorteo como el tráiler de un juego: el premio que cae, la gente, el final tal como pasó y quien ganó, con el QR para comprobarlo ([#31](https://github.com/nema1502/tinkazo/issues/31), [#748](https://github.com/nema1502/tinkazo/issues/748)). Sale en vertical, para un estado, y en horizontal. El código está en `src/video/`. `VITE_VIDEO_DESCARGA` está apagada.

Se arma en el aparato de quien lo pide, después del sorteo. Ni un cuadro ni un nombre sale de ahí. Todo sale del sorteo y de la hora de cada cuadro, así que el mismo sorteo da el mismo video en el mismo aparato.

## El guion

La música va a 120 golpes por minuto, quince cuadros justos cada uno. **Todo corte y todo golpe cae en uno** (`compas.ts`), y una prueba lo mira.

| Cuándo | Qué pasa | Archivo |
|---|---|---|
| 0 a 2 s | **El gancho.** El premio cae hacia la cámara en cámara lenta y pega en el piso. Una palabra por golpe: ¿Quién se lo lleva? El primer cuadro es la miniatura en un chat y ya hace la pregunta entera | `escena-gancho.ts` |
| 2 a 4,5 s | **La gente.** Cuatro caras solas y enormes, y después todas en catarata, con cuántos son. Con mucha gente va una muestra de veinte | `escena-gente.ts` |
| 4,5 a 9 s | **El final del juego** de verdad, en 3D, con varias cámaras. Si el aparato no puede, el viaje en micro de la espera (`escena-micro.ts`). Nunca un juego en 2D | `escena-juego.ts`, `tomas.ts` |
| 9 a 10,5 s | **La foto de llegada.** El último instante, en blanco y negro y en silencio. Una raya de luz la barre | `escena-foto.ts` |
| 10,5 a 13,5 s | **Quien ganó.** La foto estalla, salta desde el fondo con su premio en alto y su nombre cae letra por letra. Con varios, un podio con todos, hasta ocho con su figura | `escena-gana.ts` |
| 13,5 a 15,5 s | **El cierre.** Quien ganó sigue bailando, y el QR ocupa un tercio de la pantalla, con tinkazo.app bien grande, Comprobalo vos y si fue Oficial o Prueba. A mitad del cierre está el remate: tinkazo.app pega otra vez, saltan todos y vuelven los papelitos | `escena-gana.ts` |

Todo lo que no es el juego se filma en el plató (`plato.ts`): un solo lienzo de WebGL con la arena, la gente y las luces. Las figuras y los premios son los de siempre, con cuerpo: `voxel.ts` hace un bloque de cada cuadrito.

### Nada delata a quien ganó

- En la muestra de la gente está siempre, y el lugar que le toca sale de la ronda: cualquiera, igual que a los demás.
- En el juego todos los nombres miden lo mismo, y en el último plano no hay ninguno. La cámara no sabe de personas (`Toma`, en `trato.ts`), así que ninguna toma puede elegir a alguien. Lo que marca a quien va adelante, como el aro de la carrera, no se dibuja.
- La foto se toma antes de que se sepa: el instante de cada juego está en `tomas.ts`.
- El amarillo aparece recién con el golpe.

Cada persona tiene la misma cara que en la herramienta: sale de la lista entera (`caras.ts`), con las figuras y los brazos de [personajes.md](personajes.md).

El texto y el QR van siempre dentro de la zona segura: en vertical, los 180 píxeles de arriba y los 220 de abajo los tapan los botones de un estado (`MEDIDAS_DEL_VIDEO`). Un destello dura un golpe corto, y nunca hay más de tres por segundo. En el micro, el logo de Stellar es su archivo oficial, sin tocarle nada ([marca.md](marca.md), Marcas de otros).

### El sonido

La banda del sorteo (la misma ronda suena igual), con el arreglo de cada juego, los efectos del show y la gente. Sube hasta el silencio de la foto y explota después. `sonoridad.ts` lo lleva a -14 LUFS, lo que usan las redes, sin saturar.

## Cómo sale el juego de verdad

No se graba la pantalla ni se dibuja una imitación. El juego se vuelve a jugar en una ventana escondida adentro de la página (`juego.ts` y `cuarto.ts`), con la misma lista, el mismo resultado y la misma ronda. Esa ventana tiene un reloj prestado (`reloj-prestado.ts`): la hora avanza un treintavo de segundo cuando el video pide el próximo cuadro. Un teléfono lento tarda más y saca los mismos cuadros. La ventana tiene también su propia memoria, no suena y no puede pedir la pantalla completa, así que no toca nada de la página.

La cámara también es prestada (`camara.ts`): el juego pone la suya como siempre y, justo antes de dibujar, el video la lleva a otro lado mirando lo mismo. Así cada juego se filma desde varios lugares sin cambiarle nada, y se puede correr más lento o saltar para adelante.

Cerca del final la cámara del show sigue a quien gana, así que muchas tomas miran al medio de todo el grupo. Con `entran` se alejan hasta que no queda nadie cortado, con `deCostado` se paran de frente a la fila que forman, y si alguien sale volando la cámara va de a poco. Las tomas de cada juego y el instante de su foto están en `RECETAS` (`tomas.ts`). Si cambia el escenario de un juego, hay que volver a mirarlas.

`cuarto.ts` se arma aparte del sitio, con todo lo suyo adentro. Compartir los trozos bajaría menos, pero los parte de otra manera y todas las páginas pesan más: con la bandera prendida, la del celular subía 788 bytes. Así ninguna cambia, y quien pide el video baja unos 690 KB una sola vez. `en-el-build.ts` frena el armado si el cuarto se mezcla con el sitio o si alguna página baja el video al abrir.

Qué tiene que dar un juego para salir está en [juegos.md](juegos.md#salir-en-el-video).

## Cómo se usa

```ts
const { armarVideo, caminoDelVideo, MEDIDAS_DEL_VIDEO } = await import("./video");
if (!(await caminoDelVideo(MEDIDAS_DEL_VIDEO.vertical))) return ofrecerLaFoto();
const { archivo } = await armarVideo(sorteo, { forma: "vertical", alAvanzar: (k) => pintar(k), senal: control.signal });
```

- Va **después** del resultado, cuando alguien lo pide. Nunca entre Sortear y el anuncio.
- `alAvanzar` va de 0 a 1 y `senal` lo deja a la mitad: la promesa falla y no queda nada abierto.
- `caminoDelVideo` dice con qué se arma, o `null` si el navegador no puede (también si no tiene WebGL). Ahí va la foto, sin mostrar ningún error.
- `armarVideo` falla de entrada si el enlace es tan largo que ningún teléfono leería su QR: un video que dice Comprobalo vos lleva cómo.
- La política de contenido del sitio deja bajar o compartir el archivo, pero no reproducirlo en la página: para eso `media-src` tendría que sumar `blob:`.

## En qué navegadores sale

| Camino | Cuándo | Qué sale |
|---|---|---|
| Codificador (`VideoEncoder` y `AudioEncoder`) | Chrome, Edge y Samsung Internet desde la 94, y Safari desde la 26 | MP4 con H.264 y AAC, con el final del juego |
| Grabador (`MediaRecorder`) | Safari de la 16.4 a la 18, que codifica la imagen y no el sonido | MP4 con H.264 y AAC. Va en vivo y tarda lo que dura el video, así que en el medio va el micro |
| Mudo | Firefox de escritorio desde la 130, que no hace AAC, y Chrome en Linux si no lo trae | MP4 con H.264, sin sonido |
| Ninguno | Firefox en Android y los navegadores viejos | La foto |

Las versiones salen de los datos de compatibilidad de MDN ([VideoEncoder](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder#browser_compatibility), [AudioEncoder](https://developer.mozilla.org/en-US/docs/Web/API/AudioEncoder#browser_compatibility)) y lo del AAC, de su [guía de códecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection), leídos el 22 de diciembre de 2026. El código no mira versiones: le pregunta a cada navegador qué sabe hacer. MP4 con H.264 y AAC es lo que WhatsApp pide para un video.

El archivo lo escribe `mp4.ts`, sin ninguna librería: el índice va adelante, la imagen y el sonido viajan en tramos de medio segundo y terminan juntos.

## Las medidas

Medido el 22 de diciembre de 2026 con `scripts/ver-video.mjs`, el video vertical de la carrera de llamas:

| Dónde | Cuánto tarda | Lo más que la página queda sin responder |
|---|---|---|
| Laptop con placa de video, 12 personas | de 18 a 22 s | 0,6 s |
| La misma, con el procesador cuatro veces más lento, 12 y 60 personas | de 29 a 30 s | de 1,5 a 2 s, al arrancar el juego |
| La misma, cuatro veces más lento y con el micro | 23 s | 0,4 s |
| Sin placa de video, con todo dibujado por el procesador | de 17 a 30 s | 0,8 s |

- **Pesa** de 4,2 a 5,2 MB, en las dos formas, con 1, 2, 3, 4, 8 y 12 ganadores y nombres de 1 a 43 letras.
- **Sale igual**: sin placa de video, los 429 cuadros son idénticos las dos veces. Con ella, en unos 20 cuadros cambian menos de diez puntos en tonos que no se ven: la placa redondea distinto cada vez.
- **Falta medirlo en un teléfono de verdad.** El procesador frenado imita a uno de gama media, pero no su placa de video ni su memoria. Por eso el video se fija antes: dibuja diez cuadros del juego y, si cada uno lleva más de 90 milisegundos, va el micro.

## Cómo se prueba

```bash
node scripts/ver-video.mjs --juego race --gente 12
```

Deja en `.video/` el MP4 vertical, el horizontal y una hoja con doce cuadros de cada uno, y sale con 1 si algo no se cumple: la duración, las medidas, las pistas, que la imagen y el sonido terminen juntos, que el golpe caiga en su cuadro, el peso y que el QR del final se lea. Lo arma con la política de contenido de producción. Las demás opciones están arriba del archivo: varios ganadores, un nombre cualquiera, el otro idioma, el micro, el procesador frenado, los caminos de respaldo y armarlo dos veces para comparar cuadro por cuadro.

`pnpm dev` y `/muestras/video.html?video=medir` lo muestran en el navegador, con su avance y el botón para dejarlo.
