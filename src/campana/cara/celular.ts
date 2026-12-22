/**
 * El celular de siempre, que además le cuenta a la cara nueva qué campaña es y cómo se llama la persona, para dibujarla. No decide
 * nada: cada pedido y cada respuesta pasan tal cual, y si la cara no baja, la página anda igual.
 */
import { montarCelular as montar, type BotonDeGoogle, type DepsDelCelular, type SesionDelCelular, type VistaDelCelular } from "../celular";
import { estado } from "./estado";

export * from "../celular";

/** Anota el nombre y devuelve la sesión sin tocarla. */
function saber<T extends SesionDelCelular | null>(sesion: T): T {
  if (sesion) estado.nombre = sesion.nombre;
  return sesion;
}

/** Anota cuánta gente hay y devuelve la respuesta de la sala sin tocarla. */
function contar<T>(dicho: T): T {
  const total = (dicho as { total?: unknown } | null)?.total;
  if (typeof total === "number") estado.total = total;
  return dicho;
}

export function montarCelular(raiz: HTMLElement, deps: DepsDelCelular): VistaDelCelular {
  estado.deps = deps;
  const { persona, nombreTardio } = deps;
  const google = persona && {
    montar: (caja, alEntrar, ...resto) => persona.google.montar(caja, (sesion) => alEntrar(saber(sesion)), ...resto),
  } satisfies BotonDeGoogle;
  return montar(raiz, {
    ...deps,
    publico: () => deps.publico().then(contar),
    yo: (...conMarca) => deps.yo(...conMarca).then(contar),
    sesion: () => deps.sesion().then(saber),
    // La ventana de Google sale en el mismo toque: acá solo se mira lo que contesta.
    entrar: () => deps.entrar().then(saber),
    ...(nombreTardio && { nombreTardio: () => nombreTardio().then((nombre) => {
      estado.nombre ??= nombre;
      return nombre;
    }) }),
    ...(persona && google && { persona: { ...persona, google } }),
    salir: () => {
      estado.nombre = null;
      return deps.salir();
    },
  });
}
