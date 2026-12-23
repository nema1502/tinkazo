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
| `<dibujo-llama pose="anima"></dibujo-llama>` | La llama, en `saluda`, `anima`, `espera`, `festeja` o `preocupa` |
| `<dibujo-pixeles>` con una grilla de letras | Una cosa hecha de cuadritos. Las letras son los colores de `src/blog/pixeles.ts` |

Los tres se ponen como SVG al armar, así que no suman código a la página. Un nombre es solo la manera de elegir una cara: no se muestra.

## Las piezas

`src/blog/blog.css` trae las de todas las entradas: `bl-mundo` (la pantalla entera con el paisaje), `bl-paso` (un paso con su texto y su `bl-escena`), `bl-tecla` (la única acción), `bl-boton` y `bl-dudas`. Una escena cambia de colores con `azul`, `selva`, `tarde` o `rosa`. Lo que sea de una sola entrada va en su `<style>`.

Un elemento con `data-escena` se mueve cuando aparece en la pantalla: tiene la clase `viva`, y la de la primera escena va escrita en el archivo. El movimiento cuelga de esa clase, dentro de `prefers-reduced-motion: no-preference`, usa solo `transform` y `opacity`, y termina en menos de cinco segundos. Sin movimiento, el dibujo tiene que contar lo mismo.

## Dónde se nombra

En Más y en el pie de la portada y de las páginas de lectura, donde lo pone el armado (`conElEnlaceAlBlog`): van los dos enlaces y se ve el del idioma en que se lee la página. Nunca en el sello, la espera, el show ni el resultado. La guía de Luma se abre además desde los pasos de Luma de la herramienta, en otra pestaña y en el mismo idioma.

El botón de una guía puede llevar a la herramienta lista para traer el archivo: `/?traer=archivo#sortear`. Si la página se recarga antes de elegirlo (al entrar con la cuenta, por ejemplo), los pasos siguen a la vista.

## Comprobar

`pnpm check:paginas` mira la lista y cada entrada como a las demás páginas de lectura, y además que la luna no pase por detrás de las letras en un celular chico y que la imagen de cada tarjeta se vea con toda su gente. `pnpm check:escritura` y `pnpm check:glosario` leen sus textos, `src/blog/blog.test.ts` cuida los datos, los dos idiomas y los enlaces, y `src/blog/en-su-idioma.test.ts`, que cada página se lea en el suyo y lleve a la otra.
