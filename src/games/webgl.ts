/**
 * Si este equipo tiene WebGL 2, que three.js necesita (`engine.ts`). Un navegador que solo tiene el primero (un iPhone con iOS 14)
 * bajaba el 3D entero para que no arrancara: va derecho al mundo sin WebGL (`mundo/`). Sin imports: lo leen el motor y la promesa de
 * duración (`paceSeconds` en `state.ts`), que no puede importar `engine.ts` sin armar un ciclo.
 */
let webgl: boolean | null = null;

export function hasWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    webgl = !!gl;
    // Un contexto de prueba no tiene que ocupar un lugar: los navegadores
    // aguantan pocos a la vez.
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}
