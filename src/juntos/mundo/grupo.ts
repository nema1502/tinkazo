import "./grupo.css";
import type { Clave } from "../../personajes/clave";
import { acomodar, ALTO, ANCHO, multitud } from "../../ui/mundo/acomodar";
import { animar, nodo } from "../../ui/mundo/piezas";
import { aireDeLaFila } from "../../ui/mundo/publico";
import { ponerPersona } from "../../ui/mundo/retratos";

/**
 * La gente que llega y se acomoda (#775): cada persona cae en su lugar, y las que estaban se corren. Lo usan la pantalla que se
 * proyecta antes de empezar y el celular de quien solo mira. Es un dibujo: no dice el nombre de nadie, tampoco al tocarlo.
 *
 * Con mucha gente se ven las que entran con la cara reconocible, como en la herramienta (`ui/mundo/acomodar.ts`).
 */
export interface Persona {
  readonly nombre: string;
  readonly clave: Clave | null;
}

export interface Grupo {
  poner: (gente: readonly Persona[]) => void;
  /** Cambió el tamaño de la caja. */
  medir: () => void;
}

const LADO = 20;
/** Lo que tarda en llenarse la primera vez, como mucho. */
const LLENAR_MS = 1_400;

export function crearGrupo(caja: HTMLElement, op: { noche: () => boolean; abrir?: number }): Grupo {
  const figuras = new Map<string, HTMLElement>();
  let gente: readonly Persona[] = [];
  const acomodarlos = (llegan: ReadonlySet<string>): void => {
    const ancho = caja.clientWidth, alto = caja.clientHeight;
    if (ancho < 40 || alto < 20) return;
    const muchas = multitud(ancho, alto), son = gente.length >= muchas.lugares.length;
    const quienes = gente.slice(-muchas.lugares.length), { celda, lugares } = son ? muchas : acomodar(quienes.length, ancho, alto, op.abrir ?? 1.25, true);
    const quedan = new Set(quienes.map((p) => p.nombre));
    for (const [n, f] of figuras) {
      if (quedan.has(n)) continue;
      f.remove();
      figuras.delete(n);
    }
    const paso = Math.min(110, LLENAR_MS / Math.max(1, llegan.size));
    let orden = 0;
    quienes.forEach((p, i) => {
      const l = lugares[i];
      if (!l) return;
      let f = figuras.get(p.nombre);
      const nueva = !f;
      if (!f) {
        f = nodo("div", "vg-f");
        f.append(nodo("div", "vg-cuerpo"));
        f.style.setProperty("--pes", `${-((i * 7) % 20) / 10}s`);
        figuras.set(p.nombre, f);
        caja.append(f);
      }
      const cuerpo = f.firstElementChild as HTMLElement;
      if (f.dataset.clave !== String(p.clave)) {
        f.dataset.clave = String(p.clave);
        ponerPersona(cuerpo, p.clave, { lado: celda * LADO });
      }
      f.style.width = f.style.height = `${celda * LADO}px`;
      f.style.transform = `translate(${l.x - ((LADO - ANCHO) / 2) * celda}px, ${l.y - (LADO - ALTO) * celda}px)`;
      f.style.zIndex = String(60 - l.fila);
      for (const [v, valor] of aireDeLaFila(l.fila, op.noche())) f.style.setProperty(v, valor);
      if (!nueva || !llegan.has(p.nombre)) return;
      const cae = `translateY(-${Math.round(innerHeight * 0.7)}px)`;
      void animar(cuerpo, [{ transform: `${cae} scale(.9, 1.2)` }, { transform: "scale(1.2, .74)", offset: 0.62 }, { transform: "translateY(-14%) scale(.96, 1.06)", offset: 0.8 }, { transform: "none" }], 620, { delay: orden++ * paso, easing: "cubic-bezier(.5, 0, .7, 1)" });
    });
  };
  return {
    poner(nueva) {
      const antes = new Set(gente.map((p) => p.nombre));
      gente = nueva;
      acomodarlos(new Set(nueva.filter((p) => !antes.has(p.nombre)).map((p) => p.nombre)));
    },
    medir: () => acomodarlos(new Set()),
  };
}
