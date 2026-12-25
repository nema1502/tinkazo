/**
 * Qué imágenes de `public/juegos/**` y `src/sitio/mundos/` quedaron más viejas que el código de su
 * juego. Es la parte pura de `scripts/check-imagenes.mjs`: recibe las fechas
 * (la del último commit que tocó cada archivo) y devuelve qué avisar.
 */

/** Lo que comparten todos en 3D, que es de donde salen las fotos: la gente, las luces y el escenario. */
const EN_3D = ["src/games/tres/gente/*", "src/games/tres/escena.ts", "src/games/tres/figuras.ts", "src/games/tres/fiesta*", "src/games/tres/camara.ts", "src/games/tres/calidad.ts"];
/**
 * Los juegos que tienen sus fotos en `fotos-del-sitio.mjs` y los archivos de código de cada uno (rutas desde la raíz, con `*` para lo que
 * siga). Los que salieron del selector no están: sus fotos no se muestran.
 */
export const JUEGOS = {
  race: ["src/games/race.ts", "src/games/llamas/*", ...EN_3D],
  sapo: ["src/games/pixi/sapo*", "src/games/tres/sapo*", ...EN_3D],
  trompo: ["src/games/pixi/trompo*", "src/games/tres/trompo*", ...EN_3D],
  pinata: ["src/games/pixi/pinata*", "src/games/tres/pinata*", ...EN_3D],
  wheel: ["src/games/wheel*", "src/games/pixi/wheel*", "src/games/tres/wheel*", ...EN_3D],
  // Estos tres se arman sobre el kit: lo que cambia ahí cambia lo que se ve.
  guajojo: ["src/games/pixi/guajojo*", "src/games/pixi/kit/*", "src/games/tres/guajojo*", ...EN_3D],
  toborochi: ["src/games/pixi/toborochi*", "src/games/pixi/kit/*", "src/games/tres/toborochi*", ...EN_3D],
  bolillas: ["src/games/pixi/bolillas*", "src/games/pixi/kit/*", "src/games/tres/bolillas*", ...EN_3D],
};

/** Las que esperan al 3D en el celular (`-largada`) salen de otro lado: cómo empieza cada juego y dónde van sus figuras. */
const SU_LARGADA = { race: "carrera", wheel: "ruleta" };
const DE_LARGADA = ["src/games/largadas/encuadre.ts", "src/games/largadas/tipos.ts", "src/games/largadas/topes.ts", "src/ui/vitrina/cuadro.ts"];
export const esDeLargada = (ruta) => ruta.includes("-largada");
/** De dónde sale el código que se mira: para pedirle el historial a git. */
export const CARPETAS = ["src/games", "src/ui/vitrina/cuadro.ts"];

const esPrueba = (ruta) => /\.test\.[mc]?[jt]s$/.test(ruta);

/** ¿La ruta cae en alguno de los patrones? `*` final vale por cualquier cosa. */
export function coincide(ruta, patrones) {
  return patrones.some((p) => (p.endsWith("*") ? ruta.startsWith(p.slice(0, -1)) : ruta === p));
}

/** El juego al que pertenece una imagen (`public/juegos/portada/race-360-light.webp` y `src/sitio/mundos/race-chica.webp` son `race`), o null. */
export function juegoDeImagen(ruta) {
  const m = /^(?:public\/juegos\/(?:(?:portada|selector|carta|mundo)\/)?|src\/sitio\/mundos\/)([a-z]+)(?:-\d+|-chica|-ancho|-alto|-nitida|-largada(?:-baja|-corta)?(?:-navidad)?|-grande)?(?:-light)?\.webp$/.exec(ruta);
  return m && m[1] in JUEGOS ? m[1] : null;
}

/**
 * `imagenes`: `{ ruta, t }` con `t` en segundos (fecha del último commit que la tocó).
 * `codigos`: `{ ruta, t }` de los archivos de código, ídem. Las pruebas no cuentan.
 * Devuelve, por juego con imágenes viejas, el código más nuevo y las imágenes que lo preceden. Las de su largada van aparte.
 */
export function imagenesViejas(imagenes, codigos) {
  const viejas = [];
  for (const [juego, largada] of Object.keys(JUEGOS).flatMap((j) => [[j, false], [j, true]])) {
    const suyo = largada ? [...JUEGOS[juego], `src/games/largadas/${SU_LARGADA[juego] ?? juego}.ts`, ...DE_LARGADA] : JUEGOS[juego];
    const nuevo = codigos
      .filter((c) => !esPrueba(c.ruta) && coincide(c.ruta, suyo))
      .reduce((a, c) => (!a || c.t > a.t ? c : a), null);
    if (!nuevo) continue;
    const atrasadas = imagenes.filter((i) => juegoDeImagen(i.ruta) === juego && esDeLargada(i.ruta) === largada && i.t < nuevo.t).map((i) => i.ruta);
    if (atrasadas.length) viejas.push({ juego, codigo: nuevo.ruta, imagenes: atrasadas });
  }
  return viejas;
}

/** Con qué órdenes se vuelven a sacar. Las `-largada` salen de otro armado, con lo que está prendido en producción. */
export function comoRehacerlas(viejas) {
  const de = (largada) => viejas.filter((v) => esDeLargada(v.imagenes[0]) === largada).map((v) => v.juego), sitio = de(false), largadas = de(true);
  return [
    ...sitio.map((j) => `pnpm build && pnpm fotos ${j}`),
    ...(largadas.length ? [`VITE_SITIO_NUEVO=1 VITE_MUNDO=1 VITE_ANOTARSE_NUEVO=1 VITE_NOMBRES=1 pnpm build && node scripts/capturas-largada.mjs ${largadas.join()}`] : []),
  ];
}
