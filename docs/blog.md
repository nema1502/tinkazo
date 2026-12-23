# El blog

`tinkazo.app/blog` es una lista de guías cortas, y cada una vive en `tinkazo.app/blog/<nombre>`. En inglés, la lista está en `tinkazo.app/en/blog` y cada guía en `tinkazo.app/en/blog/<nombre>`. Son páginas quietas, armadas con el sitio y sin ningún servicio de afuera. El código está en `src/blog/`.

## Una entrada nueva

Es un archivo nuevo en `blog/` y sus dos imágenes en `public/blog/`. No se toca código: la lista, el mapa del sitio, las etiquetas para buscadores y las comprobaciones la encuentran solas. El nombre del archivo es la dirección, en minúsculas y con guiones: `blog/luma.html` se lee en `/blog/luma` y en `/en/blog/luma`.

El archivo empieza con sus datos y sigue con el contenido:

```html
<script type="application/json" id="entrada">
{
  "publicado": "2026-12-22",
  "actualizado": "2026-12-22",
  "portada": "/blog/luma-portada.jpg",
  "es": { "titulo": "...", "descripcion": "...", "nombre": "...", "resumen": "...", "imagen": "/blog/luma.jpg" },
  "en": { "titulo": "...", "descripcion": "...", "nombre": "...", "resumen": "...", "imagen": "/blog/luma-en.jpg" }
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
| `publicado` | El día en que se publica |
| `actualizado` | El día del último cambio de lo que dice. Va al mapa del sitio y a los datos para buscadores, así que se cambia solo si cambió el contenido |
| `portada` | El dibujo de su tarjeta en la lista, de 1200 por 630 y sin letras |
| `titulo` | Para buscadores, de 50 a 60 caracteres |
| `descripcion` | Para buscadores, de 140 a 160 caracteres |
| `nombre` y `resumen` | Lo que dice la lista |
| `imagen` | La que se ve al compartir, de 1200 por 630, con las letras en su idioma. Al lector de pantalla se le dice el `nombre` |

Si falta algo, el armado se frena y dice qué y en qué archivo.

## Los dos idiomas

Cada texto va en español y, pegado, el mismo elemento con `lang="en"` y nada más: la clase y los demás atributos los lleva el español. En un texto se puede usar `<b>`. El inglés va sin tildes ni símbolos raros. Se escribe como en todo el sitio (`docs/marca.md`).

De cada archivo salen dos páginas, y ninguna trae el texto de la otra. Es así por los buscadores: muestran una dirección por idioma, y un `?lang=en` les dice que la buena es la española (issue 780). Las dos se apuntan en su cabecera y en el mapa del sitio, y cada una es su propia dirección canónica. La cabecera y el pie salen ya traducidos con los textos de `src/i18n.ts`. Un enlace a otra guía se escribe `/blog/<nombre>`, y en la página en inglés queda `/en/blog/<nombre>`.

**Nadie cambia de página sin pedirlo.** La página se lee en el idioma de su dirección, sin importar el del navegador ni el que la persona eligió antes. Si es otro, arriba aparece un botón chico, en el idioma de esa persona, que lleva a la otra (`src/blog/blog.ts`). El botón de idioma de la cabecera hace lo mismo, con un enlace de verdad. Lo que sigue desde ahí, la herramienta o cualquier otra página, se abre en el idioma en que se estaba leyendo.

`/en` solo todavía no existe, y contesta la página de error.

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
| `celular`, `reloj`, `sorpresa` (el regalo) y todos los demás premios menos `usdc` | Los de `docs/premios-vivos.md` | Lo que haga falta |

Una guía nueva se arma con eso y con la gente y la llama, sin dibujar nada. Si de verdad falta una cosa, se suma su molde en `src/games/tres/cosas/moldes.ts`, con el mismo taller de los premios, y se corre `node scripts/cosas-a-imagen.mjs`, que deja su imagen en `public/cosas/`. Una prueba avisa si un molde cambió y su imagen no. No se dibuja nada plano ni con cuadritos.

### Las fotos de la guía

Las tres de `public/blog/` salen de la primera pantalla de la guía ya armada: `pnpm build && node scripts/fotos-del-blog.mjs <nombre>`. Se rehacen si cambia su título, su gente o la llama. La primera pantalla lleva sí o sí su `h1`, su `bl-gente` y una `bl-tecla`: el guion escribe la dirección de la guía en la tecla, y si algo de eso falta se frena y dice qué.

## Las piezas

`src/blog/blog.css` trae las de todas las entradas: `bl-mundo` (la pantalla entera con el paisaje), `bl-paso` (un paso con su texto y su `bl-escena`), `bl-tecla` (la única acción), `bl-boton` y `bl-dudas`. Una escena cambia de colores con `azul`, `selva`, `tarde` o `rosa`. Lo que sea de una sola entrada va en su `<style>`.

Un elemento con `data-escena` se mueve cuando aparece en la pantalla: tiene la clase `viva`, y la de la primera escena va escrita en el archivo. El movimiento cuelga de esa clase, dentro de `prefers-reduced-motion: no-preference`, usa solo `transform` y `opacity`, y termina en menos de cinco segundos. Sin movimiento, el dibujo tiene que contar lo mismo.

## Dónde se nombra

En Más y en el pie de la portada y de las páginas de lectura, donde lo pone el armado (`conElEnlaceAlBlog`): van los dos enlaces y se ve el del idioma en que se lee la página. Nunca en el sello, la espera, el show ni el resultado. La guía de Luma se abre además desde los pasos de Luma de la herramienta, en otra pestaña y en el mismo idioma.

El botón de una guía puede llevar a la herramienta lista para traer el archivo: `/?traer=archivo#sortear`. Si la página se recarga antes de elegirlo (al entrar con la cuenta, por ejemplo), los pasos siguen a la vista.

## Comprobar

`pnpm check:paginas` mira la lista y cada entrada como a las demás páginas de lectura, y además que la luna no pase por detrás de las letras en un celular chico, que la tecla de la primera pantalla de una guía se vea entera sin bajar y se pueda tocar en toda su cara, y que la imagen de cada tarjeta se vea con toda su gente. `pnpm check:escritura` y `pnpm check:glosario` leen sus textos, `src/blog/blog.test.ts` cuida los datos, los dos idiomas y los enlaces, y `src/blog/en-su-idioma.test.ts`, que cada página se lea en el suyo y lleve a la otra.
