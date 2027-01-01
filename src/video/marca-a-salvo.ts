import type { MarcaPlantada } from "./pancarta";

/** La plantada, de modo que nada suyo corte el video: es un adorno. Al primer error se va ella sola, y la cámara y el público son los de sin marca. */
export function marcaASalvo(hace: () => MarcaPlantada | null): MarcaPlantada | null {
  let suya: MarcaPlantada | null = null;
  const con = <T>(hacer: (x: MarcaPlantada) => T, sin: T): T => {
    if (!suya) return sin;
    try {
      return hacer(suya);
    } catch (err) {
      suya.grupo.visible = false;
      suya = null;
      console.warn("[video] sigue sin la pancarta", err);
      return sin;
    }
  };
  try {
    suya = hace();
  } catch (err) {
    console.warn("[video] sigue sin la pancarta", err);
  }
  return suya && {
    grupo: suya.grupo,
    mover: (t) => con((x) => x.mover(t), undefined),
    con: (toma, e) => con((x) => x.con(toma, e), e),
    tapa: (l) => con((x) => x.tapa(l), false),
    puntas: (camara) => con((x) => x.puntas(camara), null),
  };
}
