import { achicarLogo, blobDeLogo, depsDelNavegador, type DepsDelLogo } from "../campana/crear/logo";
import type { Campana } from "../campana/modelo";
import { cargaOpcional } from "../carga-opcional";
import { LOGO_LADO, LOGO_PROPORCION, validarLogo } from "../logo";
import { guardarParaUnSorteo } from "../logo-guardado";

/**
 * Deja listo el logo de la empresa para el sorteo de su campaña y devuelve su huella, o nada si no tiene o no se puede abrir: el sorteo
 * sigue igual, sin logo. Se hace al pasar la lista, con tiempo, y no al sellar.
 *
 * Uno claro viaja en la campaña sobre su placa de noche, que lo hace más grande que lo que entra en el sorteo: ese se achica. Uno muy estirado, como
 * un nombre largo en un renglón, lleva aire arriba y abajo hasta la forma más estirada que entra: si no, el juego y el video salían sin su marca.
 */
export async function logoParaElSorteo(c: Campana): Promise<string | undefined> {
  try {
    const suyo = c.empresa.logo;
    if (!suyo) return undefined;
    let leido = validarLogo({ t: suyo.tipo, b: suyo.datos });
    if (!leido) {
      const archivo = blobDeLogo(suyo as Parameters<typeof blobDeLogo>[0]), chico = archivo && (await achicarLogo(archivo, conSuAire(depsDelNavegador())));
      leido = chico && validarLogo({ t: chico.tipo, b: chico.datos });
    }
    if (!leido) return undefined;
    const huella = guardarParaUnSorteo(leido), { logo } = leido;
    // Su pancarta también queda lista acá, antes del toque. Si no baja, el sorteo lleva el logo en su lugar de siempre.
    void cargaOpcional(import("./show/pancarta").then((m) => m.prepararLaMarca(logo)));
    return huella;
  } catch {
    return undefined;
  }
}

/** Lo mismo que `deps`, con una imagen muy estirada en el medio de un lienzo de la forma que entra. El aire es siempre transparente: con el color
 * de su borde, unas letras del color de su marco quedaban tapadas. De qué color va la tela lo ve la pancarta, que mira si se lee. */
export function conSuAire(deps: DepsDelLogo<CanvasImageSource>): DepsDelLogo<CanvasImageSource> {
  return {
    ...deps,
    async abrir(archivo) {
      const suya = await deps.abrir(archivo);
      if (!suya) return null;
      if (Math.max(suya.ancho / suya.alto, suya.alto / suya.ancho) <= LOGO_PROPORCION) return suya;
      // Ya al tamaño más grande que entra: una tira larguísima con su aire sería un lienzo enorme.
      const k = Math.min(1, LOGO_LADO / Math.max(suya.ancho, suya.alto)), w = Math.max(1, Math.round(suya.ancho * k)), h = Math.max(1, Math.round(suya.alto * k)), { imagen } = suya;
      const ancho = Math.max(w, Math.ceil(h / LOGO_PROPORCION)), alto = Math.max(h, Math.ceil(w / LOGO_PROPORCION));
      const lienzo = document.createElement("canvas");
      lienzo.width = ancho;
      lienzo.height = alto;
      const c = lienzo.getContext("2d"), x = Math.floor((ancho - w) / 2), y = Math.floor((alto - h) / 2);
      if (!c) return suya;
      c.drawImage(imagen, x, y, w, h);
      return { imagen: lienzo, ancho, alto };
    },
  };
}
