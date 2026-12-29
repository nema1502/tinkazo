# La música de los juegos

Un Worker de Cloudflare en `m.tinkazo.app` que entrega las pistas de música por secciones de los juegos **solo al sitio**. Los bytes pueden salir de dos lugares, con el mismo código y la misma puerta:

- **Camino B, el de hoy: archivos propios del Worker** (Workers Static Assets, gratis). Las pistas están en `workers/musica/camas/`, una carpeta que **nunca se versiona** (`.gitignore`), y se despliegan junto con el Worker. Config: `wrangler.toml`. No necesita R2. La carpeta se llama así por las camas de 24 segundos que entregaba antes (ver [Las camas de antes](#las-camas-de-antes)).
- **Camino A, cuando R2 esté habilitado en la cuenta: un bucket** (`tinkazo-musica`). Config: `wrangler.r2.toml`.

Los dos despliegan el mismo Worker (`tinkazo-musica`): el último que se despliega manda. Con `run_worker_first = true` el código corre antes que los archivos, así la puerta por `Origin` se aplica siempre; sin eso, Cloudflare entregaría los mp3 a quien sepa la dirección. Eso cuenta cada pedido contra los 100.000 diarios del plan gratis de Workers, que para música de un sitio sobra.

Es un script aparte (`tinkazo-musica`) de los enlaces, la sala y el portero, en la misma cuenta: un error de despliegue acá no tumba nada de eso.

## Por qué no está en el repositorio

La música se generó con una herramienta de música de pago, a nombre de una persona. Sus términos prohíben armar una colección de salidas puesta a disposición de terceros, y una carpeta de mp3 en un repositorio público con licencia MIT se parece mucho a eso. Por eso **la música no se versiona**: en el repositorio solo están este Worker (que no tiene ningún archivo), el guion de subida, el módulo del sitio que dice de dónde baja (`src/sonidos/pistas-enganche.ts`) y el JSON de cada pista, que tiene los números y ningún audio. Los efectos de sonido son otra cosa y sí viajan con el repositorio.

Si el servicio no contesta, el sitio sigue con la música de siempre, sin error ni hueco.

## Qué hace

| Pedido | Respuesta |
| --- | --- |
| `GET /<pista>.mp3` con `Origin: https://tinkazo.app` (o `https://www.tinkazo.app`) | `200` con el archivo. También acepta `Range` (`206`) |
| `HEAD /<pista>.mp3` con ese origen | Las mismas cabeceras, sin cuerpo |
| Lo mismo sin `Origin`, o con otro | `403` con una línea en español que dice que la música es del sitio |
| Un archivo que no está en el bucket | `404` |
| Cualquier otra ruta | `404` |
| Cualquier otro método | `405` |

Cabeceras de una respuesta buena: `Content-Type: audio/mpeg`, `Cache-Control: public, max-age=31536000, immutable`, `Accept-Ranges: bytes`, `Access-Control-Allow-Origin` con el origen que pidió, y `Vary: Origin` para que ningún caché mezcle respuestas de orígenes distintos. Un `403` lleva `Cache-Control: no-store`.

La ruta acepta cualquier nombre de letras minúsculas, números y guiones, de hasta 32 caracteres, más `.mp3` (`RUTA` en `src/logica.ts`). El sitio pide solo las pistas de la sección que sigue. No hay listado ni subida por HTTP. Los archivos se suben con `wrangler r2 object put` o se copian a `camas/` (ver `subir.mjs`).

**Qué es y qué no es esta puerta.** La cabecera `Origin` la mandan los navegadores y la puede escribir cualquiera con `curl`: esto impide que otra página enlace nuestra música o que el sitio de alguien la sirva, y que un buscador la indexe como colección, pero no es un secreto. Lo que cuida el espíritu de los términos es que no hay lista, que el servicio no es una descarga y que el sitio la usa como parte de un juego.

## Cabeceras de seguridad

Toda respuesta que arma el servicio, buena o de error, sale con las mismas cabeceras que cuenta, enlaces, sala, patrocinio y vigilante
(`workers/cabeceras.ts`, las pone el `fetch` del Worker). Si algo falla sin que el servicio lo espere, contesta un `500` con
`{"error":"interno"}` y las cabeceras de seguridad, pero sin las de CORS. Las cabeceras son estas:

| Cabecera | Valor |
| --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (dos años, con los subdominios, sin la lista de precarga) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'`, solo en las respuestas JSON: el `lista.json` del kit y el `500` de una excepción sin atrapar |

## Las pistas

Cada juego con pista tiene cinco archivos, uno por sección, que el sitio encadena durante el show:

```
<juego>-<versión>-<sección>.mp3      por ejemplo race-d2-entrada.mp3
```

- **Las secciones** son `entrada`, `cuerpo`, `subida`, `golpe` y `festejo` (`SECCIONES` en `src/sonidos/pistas.ts`).
- **El juego y la versión** los dice el JSON de cada pista, en `src/sonidos/pistas/<juego>.json`: el pulso, los bordes de cada sección, los bucles, las ganancias y el nombre de cada archivo. El JSON sí va en el repositorio.
- **Qué juegos suenan con pista:** los que importa `src/sonidos/pistas-lista.ts`, hoy **la carrera y la piñata**. Solo entran las pistas que ya se escucharon dentro del juego (`APROBADAS` en `pistas-lista.test.ts`). Las de los demás juegos están armadas en la misma carpeta y no se importan: esos juegos suenan con la música de siempre. La chovena no tiene pista.
- **Cómo se apaga:** en una pestaña, con `?musica=sintetizada` (y se vuelve a prender con `?musica=pistas`); para todos, con la bandera de construcción `VITE_MUSICA=sintetizada`. Así suena la música de osciladores, la de siempre. También suena esa si el navegador pide ahorrar datos o si un archivo no llega o no decodifica.
- **Una pista que cambia lleva otra versión, y con ella otros nombres** (`race-d2` pasa a `race-d3`, en el JSON y en los archivos). Los archivos se sirven con `Cache-Control: public, max-age=31536000, immutable`: un navegador que ya tiene `race-d2-cuerpo.mp3` no lo vuelve a pedir en un año, así que reemplazar el archivo con el mismo nombre no le llega a nadie.

Los límites de los dos caminos quedan lejos: R2 gratis da 10 GB y 10 millones de lecturas por mes, sin costo de salida, y los archivos propios del Worker son hasta 20.000, de hasta 25 MiB cada uno.

### Subirlas

`subir.mjs` toma una carpeta con las pistas y acepta solo nombres `<juego>-<versión>-<sección>.mp3`, con las cinco secciones de cada juego y versión. Cualquier otro archivo en la carpeta (por ejemplo una cama vieja, `race.mp3`), una pista a la que le falta una sección o un archivo que no parece mp3 frenan todo antes de copiar o subir nada. Las reglas de los nombres están en `nombres-de-pistas.mjs`, y las prueba `src/nombres-de-pistas.test.ts`, que además comprueba que acepta todos los archivos que nombran los JSON de las pistas.

**Camino B (hoy).** Copiar las pistas a `camas/` y desplegar; el despliegue las lleva con el Worker:

```bash
node subir.mjs --desde <carpeta con los mp3> --copiar --seco   # revisa y muestra, no copia nada
node subir.mjs --desde <carpeta con los mp3> --copiar          # copia a camas/
```

**Camino A (con R2).** Subir (o reemplazar) todas, desde esta carpeta y con la sesión de `wrangler login` de la cuenta de Tinkazo:

```bash
node subir.mjs --desde <carpeta con los mp3> --seco   # revisa y muestra, no toca la nube
node subir.mjs --desde <carpeta con los mp3>          # sube de verdad
```

La carpeta también puede venir en la variable `MUSICA_DIR`. Para un solo archivo en R2:

```bash
npx wrangler@4 r2 object put tinkazo-musica/race-d2-cuerpo.mp3 --file <ruta>/race-d2-cuerpo.mp3 --content-type audio/mpeg --remote
```

## Desplegar

Lo despliega quien mantiene el proyecto. Las comprobaciones del final valen para los dos caminos.

**Camino B, archivos propios (no pide R2):**

El despliegue reemplaza todo lo publicado por lo que hay en `camas/`. Antes de desplegar, `camas/` tiene que tener todas las pistas que hoy suenan, no solo la nueva: las que nombran los JSON de `src/sonidos/pistas/` (hoy `race-d2` y `pinata-v1`, con sus cinco secciones). Una que falte deja de servirse y ese juego vuelve a los osciladores. `--copiar` solo suma archivos: si en `camas/` quedó una cama vieja (`<juego>.mp3`), se borra a mano antes de desplegar.

```bash
# 1. Copiar las pistas a camas/ (fuera del repositorio).
node subir.mjs --desde <carpeta con los mp3> --copiar
# 2. El Worker, con las pistas adentro. m.tinkazo.app es un dominio propio del Worker:
#    el despliegue crea el registro DNS y el certificado.
npx wrangler@4 deploy
```

**Camino A, R2 (cuando esté habilitado en el panel de Cloudflare):**

```bash
# 1. El bucket (una vez).
npx wrangler@4 r2 bucket create tinkazo-musica
# 2. Los archivos.
node subir.mjs --desde <carpeta con los mp3>
# 3. El Worker con el config de R2.
npx wrangler@4 deploy -c wrangler.r2.toml
```

**Revisar contra producción:** con origen del sitio, sin origen y con otro.

```bash
curl -sI -H "Origin: https://tinkazo.app" https://m.tinkazo.app/race-d2-cuerpo.mp3   # 200, audio/mpeg
curl -sI https://m.tinkazo.app/race-d2-cuerpo.mp3                                     # 403
curl -sI -H "Origin: https://otra.com" https://m.tinkazo.app/race-d2-cuerpo.mp3       # 403
```

Corre en el plan gratis de Workers. Para pasar del B al A, no hace falta tocar el sitio: se sube a R2 y se despliega con `-c wrangler.r2.toml`.

## Probar

```bash
# Las pruebas de unidad (una R2 de mentira), desde la raíz del repositorio:
pnpm exec vitest run --maxWorkers=3 workers/musica src/sonidos

# El Worker de verdad, en local (workerd, sin tocar la nube). Camino B, con camas/ ya copiada:
npx wrangler@4 dev --port 8794
curl -si -H "Origin: https://tinkazo.app" http://127.0.0.1:8794/race-d2-cuerpo.mp3 | head
curl -s -D - -o /dev/null -H "Origin: https://tinkazo.app" -H "Range: bytes=0-99" http://127.0.0.1:8794/race-d2-cuerpo.mp3   # 206

# Camino A, con una R2 local:
npx wrangler@4 r2 object put tinkazo-musica/race-d2-cuerpo.mp3 --file <ruta>/race-d2-cuerpo.mp3 --content-type audio/mpeg --local --persist-to .wrangler/estado -c wrangler.r2.toml
npx wrangler@4 dev -c wrangler.r2.toml --port 8794 --persist-to .wrangler/estado
```

La lógica está en `src/logica.ts` y no importa nada de Cloudflare: recibe una fuente de bytes (`get`/`head`), que es un bucket de R2 o, con `fuenteDeAssets`, el binding `ASSETS`. Las pruebas corren el mismo contrato con las dos. `src/index.ts` elige la fuente. Con archivos propios, los tramos (`Range`) y el tamaño los calcula el Worker, porque `ASSETS` no los entrega bien en local.

## Del lado del sitio

`src/sonidos/pistas-enganche.ts` (`baseDePistas`) pide las pistas a `https://m.tinkazo.app/` solo cuando el sitio corre en `tinkazo.app` o `www.tinkazo.app`. En `localhost` no pide nada, salvo que la dirección traiga `?pistasdesde=<dirección>`, que es como se escucha una pista nueva servida desde otra carpeta antes de sumarla a la lista. En cualquier otro lado (las vistas de Vercel, una copia del sitio) no pide nada y suena la música de osciladores.

### Las camas de antes

Hasta el issue 268, el servicio entregaba diez camas de 24 segundos, una por juego, con nombres fijos (`<juego>.mp3`), y el sitio las pedía desde `src/sonidos/musica-remota.ts`. Esos archivos ya no están en el servicio, y el código del sitio que los pedía se quitó: hoy la música de archivo llega solo por pistas. `subir.mjs` rechaza esos nombres.

## El kit para creadores (`/kit/`)

El mismo Worker entrega, **sin puerta por `Origin`**, el kit para quien quiera hacer videos de Tinkazo (TikTok, Reels, Shorts): los clips verticales de cada juego (cada uno con su versión `-bucle`), el logo animado de entrada y de salida, las placas, los guiones y los subtítulos. Es público a propósito: hecho para bajarlo.

| Pedido | Respuesta |
| --- | --- |
| `GET /kit/<archivo>` (nombre simple: minúsculas, números, guiones y puntos; `mp4`, `webm`, `mov`, `png`, `jpg`, `webp`, `svg`, `srt`, `txt`, `zip` o `json`) | `200` (o `206` con `Range`), con `Content-Disposition: attachment`, `Access-Control-Allow-Origin: *` y `Cache-Control: public, max-age=3600` |
| `HEAD /kit/<archivo>` | Las mismas cabeceras, sin cuerpo |
| `GET /kit/lista.json` | Lo que hay: nombre, tamaño y tipo de cada archivo (lo arma `subir-kit.mjs`) |
| Un archivo que no está, o una ruta que no es de un archivo del kit | `404` |
| Cualquier otro método | `405` |

La lógica está en `src/kit.ts` (se prueba en `src/kit.test.ts`). Los videos **no se versionan**: se graban con `scripts/marca/videos/` en una carpeta privada y se suben con `subir-kit.mjs`. Hasta que quien mantiene el proyecto los apruebe no se sube nada, y la página `marca.html` no muestra los enlaces (`KIT_PUBLICADO` en `src/marca-creadores.ts` está en `false`).

**Camino B (hoy, sin R2):** los archivos van a `camas/kit/` (ignorada por git, cada uno hasta 25 MiB) y se despliegan con el Worker.

```bash
node subir-kit.mjs --desde <carpeta con el kit> --copiar --seco   # revisa y muestra, no copia nada
node subir-kit.mjs --desde <carpeta con el kit> --copiar          # copia a camas/kit/ y arma lista.json
npx wrangler@4 deploy
```

**Camino A (con R2):** un bucket aparte, `tinkazo-kit`, con los archivos en la raíz.

```bash
npx wrangler@4 r2 bucket create tinkazo-kit
node subir-kit.mjs --desde <carpeta con el kit>                   # sube de verdad (--seco para revisar)
npx wrangler@4 deploy -c wrangler.r2.toml
```

**Revisar contra producción:**

```bash
curl -sI https://m.tinkazo.app/kit/tinkazo-ruleta-9x16.mp4          # 200, video/mp4, attachment, sin Origin
curl -s  https://m.tinkazo.app/kit/lista.json
curl -s -o /dev/null -w "%{http_code}\n" https://m.tinkazo.app/kit/  # 404: no hay listado
```

Un archivo del kit que cambia conviene que cambie de nombre (`-v2`): el caché de una hora basta para correcciones, no para reemplazos grandes.
