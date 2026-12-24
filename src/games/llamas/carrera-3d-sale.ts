import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, type Scene } from "three";

/**
 * El aro de quien se queda en el camino: rosado, en el piso y bajo su llama, mientras se la señala (`carrera-salida.ts`). Es el mismo rosado de
 * su medallón y de la fila del picnic. Dos mallas que se arman una vez, y sin nadie a quien señalar no se dibujan.
 */
export interface Sale3D {
  /** `raiz`: la llama de quien se queda, si está en la escena. `k`: cuánto se ve el aro, de 0 a 1. */
  cuadro(t: number, raiz: { position: { x: number; z: number }; scale: { x: number } } | undefined, k: number): void;
  destruir(): void;
}

export function crearSale(escena: Scene, basura: { add<T extends { dispose(): void }>(x: T): T }, color: number): Sale3D {
  const raiz = new Group();
  raiz.visible = false;
  // El video del sorteo no lo dibuja, igual que el de quien va adelante.
  raiz.userData.fueraDelVideo = true;
  const aros = ([[0.62, 1.04, 0xf6efe2, 0], [0.68, 0.98, color, 0.004]] as const).map(([a, b, tono, y]) => {
    const m = new Mesh(basura.add(new RingGeometry(a, b, 48, 1).rotateX(-Math.PI / 2)), basura.add(new MeshBasicMaterial({ color: tono, transparent: true, opacity: 0, depthWrite: false, fog: false, side: DoubleSide })));
    m.position.y = y;
    m.renderOrder = y ? 5 : 4;
    raiz.add(m);
    return m;
  });
  escena.add(raiz);
  return {
    cuadro(t, llama, k) {
      raiz.visible = !!llama && k > 0.01;
      if (!llama || !raiz.visible) return;
      const esc = llama.scale.x, late = (1 + 0.06 * Math.sin(t * 9)) * (1.7 - 0.7 * k);
      raiz.position.set(llama.position.x + esc, Math.max(0.15, 0.08 * (esc / 0.015) + 0.07), llama.position.z);
      raiz.scale.set(62 * esc * late, 1, 30 * esc * late);
      for (const m of aros) m.material.opacity = 0.95 * k;
    },
    destruir: () => void escena.remove(raiz),
  };
}
