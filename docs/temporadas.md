# Temporadas de la carrera y la ruleta

La ventana propuesta para Navidad es **del 1 de diciembre al 6 de enero, ambos inclusive**, todos los años. Falta la confirmación de dirección. Cuenta el día de la ronda sellada en Bolivia (UTC−4), no la fecha del dispositivo. Al repetir el sorteo se conserva ese día. Fuera de la ventana, sin opción explícita, se ve la escena habitual.

Para comparar la misma escena en cualquier fecha:

- `?temporada=navidad&pose=race&n=3` muestra los gorros con pompón y las guirnaldas.
- `?temporada=navidad&pose=wheel&n=10` muestra la corona de ramas y estrellas.
- Cambiá `navidad` por `ninguna` para apagar la decoración incluso en diciembre. Quitá `temporada` para volver al calendario.

Podés añadir `&motor=pixi` o `&motor=3d` para probar cada vista en equipos compatibles y `&theme=light` o `&theme=dark` para comparar temas. El respaldo clásico sin WebGL no lleva decoración. Las opciones solo cambian la presentación, no la lista, la ronda ni el resultado.

El registro anual está en `src/games/temporada.ts`. Cada juego consulta `temporadaDe(beacon.round)` una vez al arrancar y comparte esa decisión entre las vistas, incluso al cambiar el tamaño de pantalla.
