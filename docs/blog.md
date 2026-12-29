# El blog

`tinkazo.app/blog` es una lista de guías cortas, y cada una vive en `tinkazo.app/blog/<nombre>`. En inglés, la lista está en `tinkazo.app/en/blog` y cada guía en `tinkazo.app/en/blog/<nombre>`. Son páginas quietas, armadas con el sitio y sin ningún servicio de afuera. El código está en `src/blog/`.

## Una entrada nueva

Es un archivo nuevo en `blog/` y sus fotos en `public/blog/`. Lo más fácil es copiar `blog/luma.html`, cambiarle los datos y lo que cuenta, y sacarle sus fotos con un comando. No se toca código ni se dibuja nada: la cara del sitio, la lista, el mapa, las etiquetas para buscadores y las comprobaciones la encuentran solas. El nombre del archivo es la dirección, en minúsculas y con guiones: `blog/luma.html` se lee en `/blog/luma` y en `/en/blog/luma`.

El archivo empieza con sus datos y sigue con el contenido:

```html
<script type="application/json" id="entrada">
{
  "publicado": "2026-12-22",
  "actualizado": "2026-12-22",
  "portada": "/blog/luma-portada.jpg",
  "mundo": "bolillas",
  "es": { "titulo": "...", "descripcion": "...", "nombre": "...", "resumen": "...", "imagen": "/blog/guia-luma.jpg" },
  "en": { "titulo": "...", "descripcion": "...", "nombre": "...", "resumen": "...", "imagen": "/blog/guia-luma-en.jpg" }
}
</script>
<section class="bl-mundo" data-escena>
  <h1>Sorteá entre tus invitados</h1>
  <h1 lang="en">Pick a random winner from your guests</h1>
  <div class="bl-gente">
    <span><dibujo-persona nombre="Yola" gesto="saluda"></dibujo-persona></span>
    <span class="bl-llama"><dibujo-llama pose="anima"></dibujo-llama><dibujo-cosa cual="lista"></dibujo-cosa></span>
  </div>
  <a class="bl-tecla" data-a-la-herramienta href="/#sortear">Sortear</a>
  <a lang="en">Draw</a>
</section>
```

| Dato | Qué es |
|---|---|
| `publicado` | El día en que se publica. Con hora también vale, `2026-12-24T18:30:00-04:00`: sirve para poner en orden dos guías del mismo día |
| `actualizado` | El día del último cambio de lo que dice. Va al mapa del sitio y a los datos para buscadores, así que se cambia solo si cambió el contenido |
| `portada` | El dibujo de su tarjeta en la lista, de 1200 por 630 y sin letras |
| `mundo` | El juego de su fondo con la cara nueva: `bolillas`, `trompo`, `guajojo`, `sapo`, `toborochi` o `race`. Se elige uno distinto del de la guía anterior. Sus fotos salen con ese fondo, así que si se cambia se rehacen. Sin este dato le toca uno por su fecha, y puede cambiarle cuando entra otra guía |
| `desde` | Opcional: las páginas del sitio que la muestran en su bloque Guías, por su nombre: `index` (la portada), `ruleta-de-nombres`, `sorteo-para-eventos`, `sorteo-para-meetup`, `sorteo-en-clase`, `sorteo-verificable`, `juegos` o `como-funciona`. Entran las más nuevas: tres en la portada y cuatro en las demás |
| `ruta`, adentro de `en` | Opcional: su nombre en la dirección en inglés. `amigo-secreto` se lee en `/en/blog/secret-santa`. Se elige antes de publicar y no se cambia más |
| `titulo` | Para buscadores, de 50 a 60 caracteres |
| `descripcion` | Para buscadores, de 140 a 160 caracteres |
| `nombre` y `resumen` | Lo que dice la lista |
| `hermanas` | Opcional: una o dos guías para seguir leyendo, por el nombre de su archivo, como `["luma"]`. Con la cara nueva salen al final, en ese orden, debajo de Seguí con. Tienen que estar publicadas. Sin este dato no aparece nada |
| `imagen` | La que se ve al compartir, de 1200 por 630, con las letras en su idioma. Al lector de pantalla se le dice el `nombre` |

Si falta algo, el armado se frena y dice qué y en qué archivo.

## Los dos idiomas

Cada texto va en español y, pegado, el mismo elemento con `lang="en"` y nada más: la clase y los demás atributos los lleva el español. En un texto se puede usar `<b>`. El inglés va sin tildes ni símbolos raros. Se escribe como en todo el sitio (`docs/marca.md`).

De cada archivo salen dos páginas, y ninguna trae el texto de la otra. Es así por los buscadores: muestran una dirección por idioma, y un `?lang=en` les dice que la buena es la española (issue 780). Las dos se apuntan en su cabecera y en el mapa del sitio, y cada una es su propia dirección canónica. La cabecera y el pie salen ya traducidos con los textos de `src/i18n.ts`. Un enlace a otra guía se escribe `/blog/<nombre>`, y en la página en inglés queda `/en/blog/<nombre>`.

**Nadie cambia de página sin pedirlo.** La página se lee en el idioma de su dirección, sin importar el del navegador ni el que la persona eligió antes. Si es otro, arriba aparece un botón chico, en el idioma de esa persona, que lleva a la otra (`src/blog/blog.ts`). El botón de idioma de la cabecera hace lo mismo, con un enlace de verdad. Lo que sigue desde ahí, la herramienta o cualquier otra página, se abre en el idioma en que se estaba leyendo.

`/en` solo todavía no existe, y contesta la página de error.

## La cara nueva

Con `VITE_SITIO_NUEVO=1` el blog sale con la cara del sitio nuevo, y sin la variable, igual que siempre. La guía se escribe una sola vez para las dos: el armado le pone lo demás (`src/blog/cara-nueva.ts`, con su hoja `cara-nueva.css`).

| Qué | De dónde sale |
|---|---|
| La cabecera, el pie, las letras, las teclas y los paneles | De las piezas del sitio (`docs/sitio.md`). La hoja de siempre no se carga |
| La foto del fondo de la primera pantalla | El juego que dice la guía en `mundo`, de noche o de día |
| El fondo de cada escena | El mundo de su color: `azul`, `selva`, `tarde` o `rosa`. Donde el archivo dice `<dibujo-paisaje>` va esa foto |
| La lista | Las tarjetas salen de los datos: la foto, el `nombre`, el `resumen` y la fecha. Son tres por fila en la compu, dos en la tableta y una en el celular, y con cualquier cantidad la fila queda llena |
| Seguí con | Las guías de `hermanas`, después de la última parte, y un botón a la primera página de su `desde` que no sea la portada |

El bloque **Guías** lo pone el armado en las páginas de `desde`, antes de la última parte (`conLasGuias`, en `src/blog/en-el-build.ts`). Sus enlaces ya vienen escritos en la página, uno por idioma, así los sigue también quien no corre código. Con la cara de siempre no sale.

Lo que se ve al abrir baja enseguida. Los dibujos de más abajo se piden al acercarse (`src/blog/al-acercarse.ts`), y mientras tanto se ve su silueta en el mismo lugar, así nada se corre.

## El canal y el mapa

El armado escribe un canal para lectores de noticias en cada idioma (`/blog/feed.xml` y `/en/blog/feed.xml`), con todas las guías y su foto, y suma cada guía al mapa del sitio con su fecha. Una página que muestra guías nuevas cambia de fecha con ellas. Los dos mapas y los dos canales están en `public/robots.txt`. Para avisarles a los buscadores está `scripts/avisar-buscadores.mjs` (`docs/operacion.md`).

## Los dibujos

| Se escribe | Sale |
|---|---|
| `<dibujo-persona nombre="Ana" gesto="saluda"></dibujo-persona>` | El retrato de su muñeco, de los que hay hechos en `src/sitio/muestras.ts`. El gesto es `saluda` o `gana`, o ninguno, y para uno nuevo se suma ahí y se corre `node scripts/retratos-del-sitio.mjs`. Quien gana lleva además su `premio`, como `premio="sorpresa"`, porque las manos arriba sin nada parecen de alguien que se rinde |
| `<dibujo-llama pose="anima"></dibujo-llama>` | La llama, en `saluda`, `anima`, `espera`, `festeja` o `preocupa`. En una `bl-llama` puede llevar una cosa en el lomo, y solo con `anima`: con otra pose el armado se frena |
| `<dibujo-cosa cual="lista"></dibujo-cosa>` | Una cosa de vinilo, de las de abajo |
| `<dibujo-paisaje></dibujo-paisaje>` | Los cerros del fondo de una pantalla o de una escena, con los colores de esa escena |

Se ponen como SVG al armar, así que no suman código a la página. Un nombre es solo la manera de elegir una cara: no se muestra. Los atributos `class`, `x`, `y`, `width` y `height` pasan al dibujo, así entra suelto o adentro de otro. Mientras la imagen de una cosa o de la llama no llegó, se ve su silueta en el mismo lugar. Cada uno se cierra con su etiqueta y no lleva nada adentro: si no, el armado se frena.

Todos los dibujos de una página se piden al abrirla, así que juntos pesan menos de 240 KB. Una prueba lo mide.

### Las cosas que hay

| `cual` | Qué es | Para contar |
|---|---|---|
| `lista` | Una hoja con su carita y un renglón por persona | El archivo de invitados, una lista que se trae |
| `planilla` | Una hoja de cálculo | Una lista que viene de Excel |
| `boton` | Una tecla magenta | Algo que se aprieta |
| `flecha` | La flecha del mouse | Dónde se toca, en la compu |
| `mano` | Una mano con un dedo en alto | Dónde se toca, en el celular |
| `lupa` | Una lupa | Algo que no aparece |
| `silla` | Una silla vacía | Alguien que no vino |
| `aplauso` | Dos manos que aplauden | Que salió bien |
| `papelito` | Un papelito con su renglón | Un nombre que se saca de una bolsa |
| `tijera` | Una tijera | Lo que se recorta |
| `candado` | Un candado cerrado | Algo que ya no se cambia, una cuenta privada |
| `canica` | Una bolita de vidrio con su remolino | La carrera de canicas, una bolita que se saca |
| `celular`, `reloj`, `sorpresa` (el regalo) y todos los demás premios menos `usdc` | Los de `docs/premios-vivos.md` | Lo que haga falta |

Una guía nueva se arma con eso y con la gente y la llama, sin dibujar nada. Si de verdad falta una cosa, se suma su molde en `src/games/tres/cosas/moldes.ts`, con el mismo taller de los premios, y se corre `node scripts/cosas-a-imagen.mjs`, que deja su imagen en `public/cosas/`. Una prueba avisa si un molde cambió y su imagen no. No se dibuja nada plano ni con cuadritos.

### Las fotos de la guía

Las cinco de `public/blog/` salen de la primera pantalla de la guía ya armada: `VITE_SITIO_NUEVO=1 pnpm build && node scripts/fotos-del-blog.mjs <nombre>`. Son la de compartir en cada idioma (`<nombre>.jpg` y `<nombre>-en.jpg`), la de su tarjeta sin letras (`<nombre>-portada.jpg` y `.webp`) y la misma en chico (`<nombre>-chica.webp`, de menos de 25 KB), que es la que baja un celular. Se rehacen si cambia su título, su gente o la llama. La primera pantalla lleva sí o sí su `h1`, su `bl-gente` y una `bl-tecla`: el guion escribe la dirección de la guía en la tecla, y si algo de eso falta se frena y dice qué.

Una primera pantalla con mucha gente se acomoda a la foto con dos medidas en su `bl-gente`, `--en-la-foto` y `--en-la-portada` (el ancho de cada persona), y quien lleva la clase `sin-foto` no sale en la de la tarjeta. Las de la lista del blog (`blog.jpg` y `blog-en.jpg`) salen con `node scripts/fotos-del-blog.mjs index`.

## Las piezas

Las de todas las entradas viven en `src/blog/cara-nueva.css`, que es la hoja de la cara nueva. `src/blog/blog.css` es solo la de la cara anterior y con `VITE_SITIO_NUEVO=1` no se carga: lo que se sume o se ajuste ahí no se ve en el sitio nuevo. Son `bl-mundo` (la pantalla entera con el paisaje), `bl-paso` (un paso con su texto y su `bl-escena`), `bl-tecla` (la única acción), `bl-boton` y `bl-dudas`. Una escena cambia de colores con `azul`, `selva`, `tarde` o `rosa`. Lo que sea de una sola entrada va en su `<style>`.

### Las que comparten varias guías

Están en `src/blog/piezas.css`, que traen las dos hojas. Se escriben igual en todas las guías, y cada texto con su par en inglés.

| Se escribe | Qué es |
|---|---|
| `<section class="bl-sec">` | Una parte con su título, su texto y sus botones, fuera de los pasos. La respuesta corta (`id="en-corto"`) de una guía que ya estaba va en un `div`: los dibujos de los pasos cambian de lado contando las `section` |
| `<section class="bl-franja">` | Un renglón con su botón debajo de la primera pantalla, para quien venía por otra cosa |
| `<ul class="bl-fichas">` | Una lista de fichas con su fondo y su canto. Cómo se acomodan lo dice la guía en su `<style>` |
| `<ol class="bl-numeros"><li><span>...</span></li></ol>` | Pasos cortos con su número. El `<span>` lleva el texto y, pegado, su par en inglés |
| `<span class="bl-oro">` adentro de `bl-gente` | Quien gana, más grande que los demás de su fila |
| `<img class="jug" src="/premios/planta-120.webp" alt="" width="74" height="74" loading="lazy">` | La foto de un premio. Se ve el cuadro de arriba, porque abajo están los ojos cerrados. En `bl-dudas` va antes del título, con el texto en un `<div>` y el botón después |
| `<table class="bl-tabla">` | Una tabla. Con `bl-tabla tarjetas`, en el celular cada renglón es una tarjeta, y cada celda dice el nombre de su columna en un `<small class="bl-col">` |
| `<figure class="bl-foto"><img ...></figure>` | Una foto de verdad, suelta o en el lugar de la escena de un paso. Si cambia con el idioma, va un `<figure>` por idioma |
| `<video class="bl-video" ...>` | Un video corto, sin sonido y con su `poster` |
| `<button type="button" class="bl-boton" data-imprimir>` | Abre la ventana de imprimir. La guía dice en su `<style>` qué sale, con `@media print` |
| `<div class="bl-baja"><a ...></a></div>` | Un archivo para bajar que cambia con el idioma. El inglés va en su propio `<div lang="en">`, porque dos enlaces pegados bajarían el mismo |

Las cuatro fotos de los juegos con toda su gente están en `public/blog/juegos/` (`wheel`, `sapo`, `bolillas` y `trompo`), en 1280 por 720 y, con `-640`, en la mitad.

**Los archivos para bajar** viven en `public/descargas/`, nunca adentro de `/blog/`. No salen en los buscadores (`vercel.json`): el que tiene que salir es la guía. Una prueba mira que cada uno exista y que ninguno quede sin su guía. Uno de varias hojas pide a la impresora una sola cara (`/Duplex /Simplex` en su `/ViewerPreferences`), y su guía lo dice.

### Los textos para copiar y mandar

Una caja lleva sus renglones comunes, con los huecos entre corchetes. Sin código se lee y se copia a mano. Con `src/blog/copiar.ts`, que baja solo si la guía tiene una caja, cada hueco es un campo que se llena ahí mismo.

```html
<div class="bl-copiar" data-copiar>
  <h3>Para tu grupo</h3>
  <h3 lang="en">For your group</h3>
  <p>Sorteamos [premio]. Hay [24] horas para anotarse.</p>
  <p lang="en">We are giving away [prize]. You have [24] hours to join.</p>
  <button type="button" class="bl-boton">Copiar</button>
  <button type="button" lang="en">Copy</button>
  <p class="bl-copiado" hidden>Copiado.</p>
  <p lang="en">Copied.</p>
</div>
```

| Se escribe | Qué hace |
|---|---|
| `[premio]` | Un campo. El mismo hueco en otra caja se llena solo. Uno que quedó vacío se copia con sus corchetes |
| `[24]` | Un número que ya viene propuesto. Cada uno se cambia por separado |
| `<p data-lista>[los nombres]</p>` | Un cuadro de varios renglones, que se numera al salir de él |
| `data-mandar` en un botón | Manda el texto en vez de copiarlo (`src/ui/mandar.ts`): el menú de compartir en el celular y WhatsApp en la compu |
| `<code>` | Se copia solo eso: una fórmula, sin su explicación |
| `data-con-titulos` en la caja | Los `<h3>` también se copian, con un renglón vacío antes |

Si el navegador no deja copiar, el texto queda en un cuadro y ya elegido. Lo que se escribe no sale del aparato ni se guarda.

### Los papelitos con nombres

Una parte con `data-papelitos` toma los nombres que se pegan y arma una hoja en PDF para recortar, ahí mismo y sin mandar nada (`src/blog/papelitos.ts`). Lleva un `<textarea>` con su `<label>`, un `<canvas role="img">` con la vista de la primera hoja, un `<a data-bajar href="/descargas/...">` y un `<p data-estado role="status">`. Sin código la tecla baja la hoja en blanco. Lee la lista como la herramienta: uno por renglón o con comas, y saca los números si vino numerada. Quien después toca un botón que abre la herramienta (`data-a-la-herramienta`) la encuentra con esos nombres ya puestos, sin salir de su aparato, salvo que ahí ya estuviera armando otra lista.

Un elemento con `data-escena` se mueve cuando aparece en la pantalla: tiene la clase `viva`, y la de la primera escena va escrita en el archivo. El movimiento cuelga de esa clase, dentro de `prefers-reduced-motion: no-preference`, usa solo `transform` y `opacity`, y termina en menos de cinco segundos. Sin movimiento, el dibujo tiene que contar lo mismo.

## Dónde se nombra

Con la cara nueva, a la vista en el pie de todas las páginas (`pie`, en `src/sitio/piezas.ts`) menos las que se abren desde un enlace para anotarse o comprobar, y en la de los eventos con un botón al lado de su guía. En la de siempre, en Más y en el pie de la portada y de las páginas de lectura, donde lo pone el armado (`conElEnlaceAlBlog`). Van los dos enlaces y se ve el del idioma en que se lee la página. Nunca en el sello, la espera, el show ni el resultado. La guía de Luma se abre además desde los pasos de Luma de la herramienta, en otra pestaña y en el mismo idioma.

El botón de una guía puede llevar a la herramienta lista para traer el archivo: `/?traer=archivo#sortear`. Si la página se recarga antes de elegirlo (al entrar con la cuenta, por ejemplo), los pasos siguen a la vista.

## Comprobar

`pnpm check:paginas` mira la lista y cada entrada como a las demás páginas de lectura, y además que la luna no pase por detrás de las letras en un celular chico, que la tecla de la primera pantalla de una guía se vea entera sin bajar y se pueda tocar en toda su cara, y que la imagen de cada tarjeta se vea con toda su gente. `pnpm check:escritura` y `pnpm check:glosario` leen sus textos, `src/blog/blog.test.ts` cuida los datos, los dos idiomas, los enlaces y los archivos para bajar, `src/blog/copiar.test.ts` y `src/blog/papelitos.test.ts`, las piezas, `src/blog/cara-nueva.test.ts`, la cara nueva, y `src/blog/en-su-idioma.test.ts`, que cada página se lea en el suyo y lleve a la otra.
