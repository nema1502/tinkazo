import { Container } from "pixi.js";
import { repartirEtiquetas, type CaraSuelta, type LugarDeAntes, type PedidoEtiqueta, type Zona } from "./etiquetas";
import type { Pantalla3D } from "./tipos";

/**
 * Las fichas de nombre de un juego en 3D, con PixiJS (`S.chip`: la letra y los colores de la casa, al tamaño legible de
 * siempre, y con la guardia de bordes del estadio). Cómo se reparten (que no se pisen ni tapen una cara) está en
 * `etiquetas.ts`; acá solo se crean, se llevan a su lugar y se esconden.
 */

/** Lo mínimo del estadio (`PixiStage`) que usan las fichas. */
export interface EstadioEtiquetas {
  hud: Container;
  app: { stage: Container };
  chip(name: string, scale?: number, faceOf?: string, textura?: null, conCara?: boolean): Container;
  sw(): number;
  sh(): number;
  u(): number;
  top(): number;
  bottom(): number;
}

export interface QuienEtiqueta {
  id: number;
  /** Como va escrito en el juego, y el nombre entero, del que sale la cara. */
  nombre: string;
  entero: string;
  /** Más alto, más manda. `PRIORIDAD_SIEMPRE` o más: se ve siempre (quien nombra el relator, quien gana). */
  prioridad?: number;
  /** De qué lado de su figura va primero, sin alejarse nunca de ella (`PedidoEtiqueta.pegada`). */
  pegada?: PedidoEtiqueta["pegada"];
  /** Solo el nombre, sin la cara al lado: es más angosta. Para cuando la persona se ve grande justo debajo. */
  sinCara?: boolean;
  /** De qué color se tiñe la ficha: para que de lejos se separe quien ya no juega de quien sí. Sin esto va como siempre. */
  tinte?: number;
}

/**
 * Se crea una vez al armar el juego y, en cada cuadro (después de `vista.frame`), se llama `poner` con quién se nombra
 * y la `pantallaDe` de la vista. `caras` son los `id` de las figuras que no llevan ficha en este cuadro pero cuya
 * cara tampoco hay que tapar, y `deQuien` dice de quién es cada una si la figura entera va con otro número. `hora` es la del juego.
 * `prohibidas` son las cajas donde no va ninguna ficha: la de la viñeta.
 */
export class Etiquetas3D {
  /** Por persona y por cómo va escrita: al final de un juego puede ir más corta. */
  private readonly fichas = new Map<string, Container>();
  private readonly capa = new Container();
  /** Dónde quedó cada ficha que se ve siempre, para que no salte de un cuadro al otro. */
  private readonly antes = new Map<number, LugarDeAntes>();

  constructor(private readonly S: EstadioEtiquetas) {
    // Arriba de la escena y del hud, debajo del cartel del ganador.
    // Con su nombre, así los auditores que cuentan las capas del estadio la reconocen.
    this.capa.label = "etiquetas";
    const i = S.app.stage.children.indexOf(S.hud);
    S.app.stage.addChildAt(this.capa, i >= 0 ? i + 1 : S.app.stage.children.length);
  }

  private fichaDe(q: QuienEtiqueta): Container {
    const cual = `${q.id}|${q.sinCara ? "" : "cara"}|${q.nombre}`;
    let f = this.fichas.get(cual);
    if (!f) {
      f = this.S.chip(q.nombre, 1, q.entero, null, !q.sinCara);
      f.visible = false;
      this.fichas.set(cual, f);
      this.capa.addChild(f);
    }
    return f;
  }

  /** Cuánto mide a lo ancho la ficha de alguien. La deja hecha. */
  ancho(q: QuienEtiqueta): number {
    return this.fichaDe(q).width;
  }

  poner(quienes: readonly QuienEtiqueta[], pantallaDe: (id: number) => Pantalla3D | null, caras: readonly number[] = [], hora = 0, deQuien?: (id: number) => number | undefined, prohibidas: readonly Zona[] = []): void {
    const S = this.S;
    const k = S.u();
    for (const f of this.fichas.values()) f.visible = false;
    const pedidos: PedidoEtiqueta[] = [];
    const W = S.sw(), H = S.sh();
    const con = new Map<number, Container>();
    for (const q of quienes) {
      const p = pantallaDe(q.id);
      if (!p || p.x < -20 || p.x > W + 20 || p.y < S.top() - 20 || p.y > H) continue;
      const f = this.fichaDe(q);
      f.tint = q.tinte ?? 0xffffff;
      con.set(q.id, f);
      pedidos.push({ id: q.id, x: p.x, y: p.y, alto: p.alto, w: f.width, h: f.height, prioridad: q.prioridad ?? 0, ...(q.pegada ? { pegada: q.pegada } : {}) });
    }
    const otras: CaraSuelta[] = [];
    for (const id of caras) {
      if (con.has(id)) continue;
      const p = pantallaDe(id);
      if (p && p.x > 0 && p.x < W) otras.push({ id, x: p.x, y: p.y, alto: p.alto, de: deQuien?.(id) });
    }
    const zona: Zona = { x0: 8 * k, y0: S.top() + 2 * k, x1: W - 8 * k, y1: H - S.bottom() };
    // Quien no se nombró en este cuadro la próxima vez busca su lugar de nuevo.
    for (const id of this.antes.keys()) if (!con.has(id)) this.antes.delete(id);
    const lugares = repartirEtiquetas(pedidos, zona, 2 * k, otras, this.antes, hora, prohibidas);
    pedidos.forEach((p, i) => {
      const f = con.get(p.id) as Container;
      const l = lugares[i];
      if (!l) return;
      f.visible = l.visible;
      // La ficha de PixiJS está anclada por la izquierda al medio.
      if (l.visible) f.position.set(l.x - p.w / 2, l.y);
    });
  }

  /** La hora saltó (se tocó Saltar, o es una foto): dónde estaba cada ficha ya no dice nada. */
  olvidar(): void {
    this.antes.clear();
  }

  destruir(): void {
    if (!this.capa.destroyed) this.capa.destroy({ children: true });
    this.fichas.clear();
  }
}
