/**
 * De una clave a las piezas que le tocan: las mismas que elige la lista (`elegir`), una por una. Las piezas se arman una vez y se
 * guardan, y dos personas con el mismo gorro usan el mismo.
 */
import { SEPARADOR, type Clave } from "../../../personajes/clave";
import { elegir, type Eleccion } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import { cabeza, lentes } from "./cabeza";
import { cuerpo, lleva, piernas } from "./cuerpo";
import { BULTOS, REPOSO } from "./huesos";
import { Molde, type Pieza } from "./molde";
import { pelo } from "./pelos";
import { rasgos, Telar } from "./telar";

/** Quien no tiene un nombre que mostrar: una figura lisa y gris, la misma para todos, que no se confunde con la de nadie. */
const HUECO: Eleccion = { cabeza: "suave", pelo: "", tonoPelo: "oscuro", suelto: "nada", cara: "", cuerpo: "", tonoCuerpo: "oscuro", detalle: "nada", pose: "quieta", lado: "izquierda" };
export const quienEs = (clave: Clave | null): Eleccion => (clave === null ? HUECO : elegir(clave));

export class Taller {
  readonly telar = new Telar();
  private readonly piezas = new Map<string, Pieza>();

  private pieza(nombre: string, fino: boolean, hacer: (m: Molde, t: Telar) => void): Pieza {
    const llave = (fino ? "+" : "-") + nombre;
    let p = this.piezas.get(llave);
    if (!p) {
      const m = new Molde(fino);
      hacer(m, this.telar);
      p = m.cerrar(REPOSO, BULTOS, llave.length);
      this.piezas.set(llave, p);
    }
    return p;
  }

  /** Las piezas de alguien. `fino` es la persona de cerca. */
  piezasDe(clave: Clave | null, e: Eleccion, fino: boolean): Pieza[] {
    const cara = this.telar.cara(e.cara, "quieta"), conLentes = rasgos(e.cara, "quieta").lentes, pantalon = semilla(`ruedo ${(clave ?? "").split(SEPARADOR)[0]}`) % 3;
    const orejas = e.suelto === "nada" && !/cortina|melena|ondas|trenzas|auri|chulo/.test(e.pelo);
    return [
      this.pieza(`cabeza ${e.cabeza} ${orejas}`, fino, (m) => cabeza(m, e.cabeza, cara, orejas)),
      this.pieza(`pelo ${e.pelo} ${e.suelto}`, fino, (m, t) => pelo(m, t, e.pelo, e.suelto)),
      this.pieza(`cuerpo ${e.cuerpo}`, fino, (m, t) => cuerpo(m, t, e.cuerpo)),
      this.pieza(`piernas ${pantalon}`, fino, (m, t) => piernas(m, t, pantalon)),
      ...(conLentes ? [this.pieza(`lentes ${conLentes}`, fino, (m, t) => lentes(m, t, conLentes))] : []),
      ...(e.detalle === "nada" ? [] : [this.pieza(`lleva ${e.detalle}`, fino, (m, t) => lleva(m, t, e.detalle))]),
    ];
  }
}
