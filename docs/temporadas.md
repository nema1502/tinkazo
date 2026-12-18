# Temporadas de la carrera y la ruleta

La carrera y la ruleta se visten de Navidad **del 1 de diciembre al 6 de enero, los dos días incluidos**, todos los años. Cuenta el día en Bolivia (UTC-4) de la ronda sellada, no la fecha del aparato: dos personas que miran el mismo sorteo ven lo mismo en cualquier país, y al repetirlo en otra época se conserva la decoración de ese día. Fuera de la ventana se ve la escena de siempre. Los demás juegos no cambian.

Qué se agrega:

- **La carrera.** Las llamas llevan un gorro tejido con pompón, en los colores del aguayo. Una guirnalda con luces cruza el borde de arriba y, en 3D, otra adorna el frente de la tribuna de la meta.
- **La carrera, en la llegada.** Un árbol con su estrella pasando la meta, donde no corre nadie: en 2D detrás de la pista y en 3D entre la pista y la tribuna. Luces cálidas (ámbar, oro y blanco tibio, nunca una tira de colores) cuelgan de los postes de la recta en 2D y del frente de la tribuna en 3D, y titilan lento, sin apagarse nunca. Nieve suave cae en el cielo, detrás de todo, sin pasar nunca delante de una llama ni de un nombre. Con movimiento reducido la nieve no cae y las luces quedan quietas. Está en `src/games/llamas/carrera-navidad.ts`, con el dibujo en `carrera-navidad-2d.ts` y `carrera-navidad-3d.ts`.
- **La ruleta.** El aro se cubre con una corona de ramas y estrellas, con los foquitos en colores encima. Con quien gana se prenden en amarillo, de a uno sí y uno no, como siempre. La llama del centro lleva su gorro.

Es solo dibujo: no cambia la lista, la ronda, el resultado, los tiempos ni la cámara. El motor clásico, que es el respaldo de los equipos sin WebGL, no lleva decoración.

Para comparar la misma escena en cualquier fecha:

- `?temporada=navidad&pose=race` muestra la carrera decorada.
- `?temporada=navidad&pose=wheel&n=10` muestra la ruleta decorada. Con `&nw=3` se ve con tres premios y sus medallas.
- `?temporada=ninguna` apaga la decoración incluso en diciembre. Sin `temporada` manda el calendario.

`&motor=pixi` y `&motor=3d` eligen cómo se dibuja, y `&theme=light` o `&theme=dark`, el tema. Los auditores con navegador suman parámetros a cada página con una variable de entorno, por ejemplo `TINKAZO_EXTRA=temporada=ninguna node scripts/audit-rigor.mjs race`.

El calendario está en `src/games/temporada.ts`. Cada juego consulta `temporadaDe(beacon.round)` una vez al arrancar y comparte esa decisión entre las vistas, incluso si cambia el tamaño de la pantalla.
