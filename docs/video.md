# El video del sorteo

Un video de unos 14 segundos que cuenta un sorteo: qué se daba, el final del juego tal como pasó y quien ganó, con el QR para comprobarlo ([#31](https://github.com/nema1502/tinkazo/issues/31)). Sale en vertical, para un estado, y en horizontal. El código está en `src/video/`. Todavía no lo usa ninguna pantalla, y `VITE_VIDEO_DESCARGA` está apagada.

Se arma en el aparato de quien lo pide, después del sorteo. Ni un cuadro ni un nombre sale de ahí. Todo sale del sorteo y de la hora de cada cuadro, así que el mismo sorteo da el mismo video en el mismo aparato.

## Las tres escenas

1. **Qué se sortea** (2,4 s, `escena-premio.ts`): el premio cae sobre su podio y, recién con el golpe, aparecen el nombre del evento y entre cuántas personas es. Con varios, caen hasta tres.
2. **El final del juego** (cerca de 7 s, `escena-juego.ts`): los últimos segundos del show en 3D, con el nombre y la cara de cada quien. Si no se puede, el viaje en micro de la espera (`escena-micro.ts`), con el mismo micro y los mismos lugares. Si la imagen del lugar no baja, va su silueta. Nunca un juego en 2D.
3. **Quien ganó** (5 s, `escena-gana.ts`): levanta su premio con los dos brazos, su nombre bien grande y, al rato, Comprobalo vos con el QR. Siempre dice si fue Oficial o Prueba. Con varios van todos juntos, hasta ocho con su figura.

Cada persona tiene la misma cara que en la herramienta: sale de la lista entera (`caras.ts`), con las figuras y los brazos de [personajes.md](personajes.md).

El texto y el QR van siempre dentro de la zona segura: en vertical, los 180 píxeles de arriba y los 220 de abajo los tapan los botones de un estado (`MEDIDAS_DEL_VIDEO`). El amarillo es solo de quien ganó. En el micro, el logo de Stellar es su archivo oficial, sin tocarle nada ([marca.md](marca.md), Marcas de otros).

## Cómo sale el juego de verdad

No se graba la pantalla ni se dibuja una imitación. El juego se vuelve a jugar en una ventana escondida adentro de la página (`juego.ts` y `cuarto.ts`), con la misma lista, el mismo resultado y la misma ronda. Esa ventana tiene un reloj prestado (`reloj-prestado.ts`): la hora avanza un treintavo de segundo cuando el video pide el próximo cuadro. Un teléfono lento tarda más y saca los mismos cuadros. La ventana tiene también su propia memoria, no suena y no puede pedir la pantalla completa, así que no toca nada de la página.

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
- `caminoDelVideo` dice con qué se arma, o `null` si el navegador no puede. Ahí va la foto, sin mostrar ningún error.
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
- **Falta medirlo en un teléfono de verdad.** El procesador frenado imita a uno de gama media, pero no su placa de video ni su memoria. Por eso el video se fija antes (`aparato.ts`): donde el show abre en la calidad mínima va el micro, y en los demás dibuja diez cuadros del juego y, si cada uno lleva más de 90 milisegundos, va el micro.

## Cómo se prueba

```bash
node scripts/ver-video.mjs --juego race --gente 12
```

Deja en `.video/` el MP4 vertical, el horizontal y una hoja con doce cuadros de cada uno, y sale con 1 si algo no se cumple: la duración, las medidas, las pistas, que la imagen y el sonido terminen juntos, que el golpe caiga en su cuadro, el peso y que el QR del final se lea. Lo arma con la política de contenido de producción. Las demás opciones están arriba del archivo: varios ganadores, un nombre cualquiera, el otro idioma, el micro, el procesador frenado, los caminos de respaldo y armarlo dos veces para comparar cuadro por cuadro.

`pnpm dev` y `/muestras/video.html?video=medir` lo muestran en el navegador, con su avance y el botón para dejarlo.
