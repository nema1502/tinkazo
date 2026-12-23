/**
 * Si este equipo tiene WebGL 2, que three.js necesita (`engine.ts`). Un navegador que solo tiene el primero (un iPhone con iOS 14)
 * bajaba el 3D entero para que no arrancara: va derecho al mundo sin WebGL (`mundo/`). Sin imports: lo leen el motor y la promesa de
 * duración (`paceSeconds` en `state.ts`), que no puede importar `engine.ts` sin armar un ciclo.
 *
 * Solo el sí se recuerda. Un no puede ser de un momento (la placa ocupada, un proceso de gráficos que se reinicia), y recordarlo dejaba a
 * la sala sin 3D toda la noche: se vuelve a probar, con aire entre una vez y otra y sin pasar de unas cuantas, porque se pregunta seguido.
 */
const ENTRE_PRUEBAS_MS = 1_000, PRUEBAS = 30;
let hay = false, pruebas = 0, ultima = 0;

/** Pide el contexto de verdad. */
function probar(): boolean {
  pruebas++;
  ultima = Date.now();
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    // Un contexto de prueba no tiene que ocupar un lugar: los navegadores
    // aguantan pocos a la vez.
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** `yaMismo`: justo antes del show, se prueba aunque recién se haya probado o ya se haya probado bastante. */
export function hasWebGL(yaMismo = false): boolean {
  if (!hay && (yaMismo || pruebas === 0 || (pruebas < PRUEBAS && Math.abs(Date.now() - ultima) >= ENTRE_PRUEBAS_MS))) hay = probar();
  return hay;
}
