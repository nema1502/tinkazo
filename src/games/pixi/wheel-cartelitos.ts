import { Container, Graphics } from "pixi.js";
import { conMundo } from "../cara";
import type { EstadioEtiquetas } from "../tres/etiquetas-pixi";
import { CREAM, INK } from "./stage";
import { caraDe, colitaDe, lugarDelCartelito, siluetaDe, type Cabeza, type Caja } from "./wheel-nombres";

/**
 * Los cartelitos de la ruleta en 3D: el nombre de quien tiene la luz, al lado de su muñeco y con una colita que lo señala. Dónde va cada
 * uno lo decide `lugarDelCartelito`: nunca tapa la cara de nadie ni queda donde se leería como de otra, y si no hay lugar cerca no sale.
 * Primero busca donde tampoco pise el cuerpo de nadie, casi siempre arriba de su cabeza. Con la gente muy junta alcanza con no tapar caras.
 */

/** Sin lugar, cuántos cuadros se espera para volver a buscar si nadie se movió, y cuánto es moverse, contra el alto de la persona. */
const VUELVE_A_BUSCAR = 12;
const SE_MOVIO = 0.05;

export class CartelitosDeLaRuleta {
  private readonly capa = new Container();
  private readonly colitas = new Graphics();
  private readonly fichas = new Map<number, { ficha: Container; antes: { dx: number; dy: number; suelto: boolean } | null; sinLugar: { x: number; y: number; faltan: number } | null }>();

  constructor(private readonly S: EstadioEtiquetas) {
    // Con su nombre, así los auditores que cuentan las capas del estadio la reconocen. Arriba de la escena, debajo del cartel de quien gana.
    this.capa.label = "etiquetas";
    this.capa.addChild(this.colitas);
    const i = S.app.stage.children.indexOf(S.hud);
    S.app.stage.addChildAt(this.capa, i >= 0 ? i + 1 : S.app.stage.children.length);
  }

  /** `quienes`: a quién se nombra. `gente`: la cabeza de cada una que se ve. `ocupado`: lo demás que no se tapa. */
  poner(quienes: readonly { id: number; nombre: string; entero: string }[], gente: ReadonlyMap<number, Cabeza>, ocupado: readonly Caja[]): void {
    const { S } = this, k = S.u();
    this.colitas.clear();
    for (const f of this.fichas.values()) f.ficha.visible = false;
    if (!quienes.length) {
      for (const f of this.fichas.values()) f.antes = f.sinLugar = null;
      return;
    }
    const zona: Caja = { x0: 8 * k, y0: S.top() + 2 * k, x1: S.sw() - 8 * k, y1: S.sh() - S.bottom() - 4 * k };
    const puestos: Caja[] = [];
    for (const q of quienes) {
      const de = gente.get(q.id);
      if (!de) continue;
      let f = this.fichas.get(q.id);
      if (!f) {
        f = { ficha: S.chip(q.nombre, 1, q.entero, null, false), antes: null, sinLugar: null };
        this.fichas.set(q.id, f);
        this.capa.addChild(f.ficha);
      }
      // Buscar lugar cuesta: si recién no había y sigue en el mismo sitio, no se busca en cada cuadro.
      if (f.sinLugar && f.sinLugar.faltan-- > 0 && Math.hypot(de.x - f.sinLugar.x, de.y - f.sinLugar.y) < SE_MOVIO * de.alto) continue;
      const w = f.ficha.width, h = f.ficha.height, demas = [...gente].flatMap(([id, c]) => (id === q.id ? [] : [c])), caras = demas.map(caraDe);
      const buscar = (suelto: boolean): { x: number; y: number } | null => lugarDelCartelito({ de, w, h, zona, caras, ocupado: [...ocupado, ...puestos, ...(suelto ? [] : demas.map(siluetaDe))], antes: f?.antes ?? null });
      // El que salió sin lugar libre de cuerpos se queda así mientras se lo vea: si no, saltaba de un lado al otro.
      const limpio = f.antes?.suelto ? null : buscar(false), l = limpio ?? buscar(true);
      f.antes = l && { dx: l.x - de.x, dy: l.y - de.y, suelto: !limpio };
      f.sinLugar = l ? null : { x: de.x, y: de.y, faltan: VUELVE_A_BUSCAR };
      if (!l) continue;
      const caja: Caja = { x0: l.x - w / 2, x1: l.x + w / 2, y0: l.y - h / 2, y1: l.y + h / 2 };
      puestos.push(caja);
      f.ficha.visible = true;
      // La ficha está anclada por la izquierda al medio.
      f.ficha.position.set(caja.x0, l.y);
      const c = colitaDe(de, caja);
      if (c) this.colitas.poly([c.base[0], c.base[1], c.base[2], c.base[3], ...c.punta]).fill(conMundo() ? 0x171126 : CREAM).stroke({ width: 1.5 * k, color: conMundo() ? 0x5a4c74 : INK, join: "round" });
    }
  }

  destruir(): void {
    if (!this.capa.destroyed) this.capa.destroy({ children: true });
    this.fichas.clear();
  }
}
