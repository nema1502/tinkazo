# El sitio con la cara nueva

El aspecto de las páginas públicas, detrás de `VITE_SITIO_NUEVO=1`. Sin la variable, el sitio se arma igual que antes, archivo por archivo. Con ella, cada página de `PAGINAS` (`src/sitio/en-el-build.ts`) sale con su cuerpo nuevo en su dirección de siempre.

**La cabeza no se escribe dos veces.** El título, la descripción, la canónica, los idiomas y los datos para los buscadores salen del archivo HTML de cada página. El cuerpo se escribe al armar, con todo su texto y sus precios adentro: la página se lee entera sin JavaScript.

## Las piezas

Todas están en `src/sitio/piezas.ts` y devuelven texto. Ninguna página copia una: la importa.

| Pieza | Para qué |
|---|---|
| `cabecera` y `pie` | Los mismos en todas las páginas. El pie lleva a todas las públicas, y al blog en el idioma de la página |
| `tx` y `txHtml` | Un texto del diccionario en su etiqueta, que cambia de idioma solo |
| `mundo`, `mundoAtras` y `fotoDelMundo` | La foto de un juego en 3D: a pantalla completa, un paso atrás o en una tarjeta. De noche y de día |
| `gente` | Un grupo en filas, con los muñecos de muestra (`muestras.ts`). Son una sola imagen, `public/gente/grupo.webp`. La página del celular usa la misma al doble, `grupo-fino.webp`, en una pantalla de tres puntos por píxel |
| `conPremio` | Alguien con lo suyo en alto. `oro` es de quien ganó y de nadie más. Con `muestra` va el muñeco, en una imagen: `"más abajo"` baja al acercarse, y `"a la vista"`, con la página. Una persona de un sorteo, en la página de comprobar, en la del evento y en la del Amigo secreto, aparece con su muñeco (`munecos.ts`): con `solo` se ve su premio mientras llega, y su figura va solo donde no hay 3D. Las imágenes las hace `node scripts/retratos-del-sitio.mjs` |
| `ganan` | Cuántas personas se llevan el premio, de una a diez, cada una con lo suyo |
| `premio`, `deVinilo`, `icono` | Los dibujos sueltos: un premio, un icono de vinilo ([premios-vivos.md](premios-vivos.md), Los iconos) y una línea de la interfaz |
| `rayos`, `papelitos`, `estrellas` | La fiesta, solo con algo comprobado |

Los colores, la tecla, los botones y los paneles son clases de `piezas.css` (`s-tecla`, `s-boton`, `s-panel`, `s-titulo`). La tecla magenta va una sola vez a la vista. `marco.css` es la cabecera y el pie, y `base.css`, los cimientos de una página que no comparte hoja con la herramienta.

## Las reglas

- Un dibujo va escondido para el lector de pantalla y lo que dice está escrito al lado.
- Solo se mueven `transform` y `opacity`. Con movimiento reducido todo queda quieto y completo.
- Nada nace invisible. Lo que entra al bajar lo esconde el código, y solo si todavía está abajo.
- Comprobar y el evento (`comprobar.ts` y `evento.ts`) no comprueban nada: dibujan lo que escribe la comprobación de siempre. El oro y los papelitos salen solo con el veredicto en verde.
- El idioma es el botón de siempre (`src/ui/idiomas.ts`). La portada se lee también en portugués: lo nuevo va en `textos-pt.ts` y baja con el resto del portugués.
- La fiesta espera un momento a los otros sellos de la misma lista, que la pueden desmentir. Un sorteo a medias dice qué le falta y no se confunde con uno que no se pudo mirar.
- Con algo que no cuadra se ve cuál es, y no se ofrece mandarlo.
- Los textos nuevos van en `textos.ts`, en los dos idiomas. Los demás son los del diccionario, con las mismas palabras.

## Las páginas que abre cada uno

- **Las puertas de entrada** (`paginas/puertas.ts`): eventos, clase, meetup, ruleta y sorteo verificable, para quien llega de un buscador. Arriba, lo que vino a buscar, su botón y el juego que mejor lo cuenta. Su foto dice en `textos.ts` lo que se ve en ella: si cambia la foto, se cambia el texto. Lo demás es el contenido de su archivo, en su orden.
- **Su botón puede llevar un juego elegido:** `/?juego=wheel#sortear` abre la herramienta con la ruleta puesta (`juego-pedido.ts`). Es lo mismo que tocarla en el selector y se cambia igual. Vale una vez: sale de la dirección al abrir, así recargar no vuelve a cambiar el juego. Con una lista ya cerrada, con un juego que la persona ya eligió, con `?demo=` o con uno que no se ofrece, no pasa nada.
- **Lo que se abre con un enlace** (`paginas/desde-un-enlace.ts`): el registro de un equipo, el Amigo secreto y la página que no existe. Esta última vive en `public/404.html` y con la variable se arma como las demás. No cuenta la visita ni lee la cuenta: una dirección mal escrita puede decir cualquier cosa.
- **Las demás** (`paginas/otras.ts`): los costos, el kit de marca y la mesa donde se elige la música, que va suelta, sin menú ni pie.
- La guía para un evento y sus tarjetas se imprimen igual que con la cara de antes: las medidas del papel están al final de `puertas.css`.

## Una campaña de empresa

Armarla y llevarla son dos lugares distintos, y ninguno cambia lo que se manda, lo que se firma ni lo que se cobra.

- **Armarla** es `crear-campana.html`. El motor de siempre (`src/campana/crear/`) dibuja los pasos y la cara nueva se los viste por una sola puerta, `src/campana/crear/cara.ts`. `src/sitio/crear.ts` pone el premio en su ventana, dibuja a cuántos les toca y deja un paso por vez. Sin la variable nadie abre esa puerta y la página sale igual. Por la misma puerta entra el mapa de cuatro paradas (`src/marca-de-empresa/recorrido.ts`), que es lo primero que ve una empresa: ver Soy una empresa en [ux.md](ux.md#soy-una-empresa-24-de-diciembre-de-2026).
- **Llevarla** es el panel de la herramienta. Viste el mismo panel `src/ui/campana-vestida.ts`, por la puerta `src/campana/cara-del-panel.ts`, y la pantalla grande con el QR también. Pide `VITE_SITIO_NUEVO` y el mundo prendido, porque usa las piezas de acá. El panel no la espera más de un segundo y medio: si tarda, sale como siempre y se viste al llegar.
- En la pantalla grande la gente dibujada cuenta cuántos hay y nada más: no sale de ningún nombre. En el panel, que ve solo quien organiza, el dibujo de cada persona sale del nombre que ya está en su lista, se arma en esa compu y no viaja a ningún lado.
- Sin el mundo, o si no llega a tiempo, el panel y la pantalla grande salen como siempre, sin dibujos. En el panel y en la pantalla grande no aparece nada nuevo entre Sellar y el resultado.
- Lo que se imprime para la mesa y la puerta está en [kit-organizador.md](kit-organizador.md).

## Sumar una página

1. Escribila en `src/sitio/paginas/` y agregala a `PAGINAS`. Si solo se lee, alcanza con un renglón en `lectura.ts`.
2. Corré `src/sitio/sitio.test.ts`: mira que no se pierda nada de la página de hoy.
3. Miralas con `node scripts/probar-sitio.mjs`, que busca textos cortados, botones tapados y cosas encimadas en diez tamaños. `pnpm check:paginas` también sirve con este armado.

## El día que se prenda para todos

- Van juntas `VITE_SITIO_NUEVO`, `VITE_MUNDO` y `VITE_ANOTARSE_NUEVO`: una publicación de producción con una o dos de las tres no sale. La CI arma el sitio con las tres y le mide el peso, la política de contenido y lo que lee un buscador.
- La portada nueva baja menos que la de hoy al abrirse, contando las fotos. Pero `scripts/peso-paginas.mjs` no cuenta fotos: suma código, estilos y HTML, y ahí pesa unos 12 KB más, porque comparte página con la herramienta y lleva las dos hojas. La herramienta baja aparte y tiene su propio tope en el mismo archivo. Por eso tiene su propia medida, en `MEDIDAS_CARA_NUEVA`. El día que se retire la portada anterior, se saca de `src/styles.css` lo que era solo de ella y se vuelve a medir.
- Las demás páginas bajan bastante menos que hoy, y también tienen su medida ahí.
- Las fotos y las figuras no llevan código en el nombre y el navegador las guarda un día. El armado les pone al final una marca de lo que traen (`conVersion`), así un dibujo que cambia se pide de nuevo ese mismo día.
