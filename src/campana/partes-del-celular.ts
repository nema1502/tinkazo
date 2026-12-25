/**
 * Cómo se parte la página del celular (participar.html) al construirla. La entrada trae lo de la primera pintura (la vista
 * previa, anotarse y la espera) y todo lo que decide qué pantalla se pinta. Las pantallas de después del sorteo bajan en su
 * propio trozo (`despues.ts`), que la página pide sola cuando quedó pintada, y lo que solo pinta una campaña de personas baja
 * con su conexión (`pantallas-persona.ts`). Sin imports: lo lee también el armado (`vite.config.ts`), y la prueba de las
 * partes fija que nada de lo que baja aparte vuelva a la entrada.
 */

/**
 * Lo que una página baja con `import()` y pinta con los textos de su HTML: el armado suma sus claves al HTML igual que las de lo
 * que la entrada importa sin `import()`, así el bloque de textos de la página no pierde ninguna. Las rutas van desde la raíz del
 * repositorio, con la entrada de la página como clave.
 */
export const BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA: Readonly<Record<string, readonly string[]>> = {
  // Las pantallas de después del sorteo, lo que solo pinta una campaña de personas (baja con su conexión) y Abrir en el navegador
  // (baja solo dentro de una app).
  "src/participar.ts": ["src/campana/despues.ts", "src/campana/pantallas-persona.ts", "src/campana/abrir-en-app.ts"],
  // La franja del logo de la comunidad: baja solo si el enlace corto trajo un logo.
  "src/verify.ts": ["src/ui/logo-franja.ts"],
  // En la del evento, además, la pantalla de compartir que abre Ver el video, con el nombre que se le puede poner al enlace.
  "src/evento.ts": ["src/ui/logo-franja.ts", "src/ui/compartir.ts", "src/nombre/en-compartir.ts"],
  // La pantalla de compartir, que la página para armar una campaña baja al tocar Compartir la foto.
  // Y el editor del logo, que baja al tocarlo: sus muestras dibujan la foto que se comparte.
  "src/crear-campana.ts": ["src/ui/pantalla-compartir.ts", "src/ui/logo-editor.ts"],
};
