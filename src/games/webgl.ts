/**
 * Si este equipo tiene WebGL, que el motor nuevo necesita (`engine.ts`). Sin imports: lo leen el motor y la promesa de
 * duración (`paceSeconds` en `state.ts`), que no puede importar `engine.ts` sin armar un ciclo.
 */
let webgl: boolean | null = null;

export function hasWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    webgl = !!gl;
    // Un contexto de prueba no tiene que ocupar un lugar: los navegadores
    // aguantan pocos a la vez.
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}
