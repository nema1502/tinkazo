/** Junta todo y abre la página. Del navegador toma la lengua y si sabe usar huellas. De la dirección, solo en qué lugar está. */
import "./para-viejos";
import freighter from "@stellar/freighter-api";
import type { Fuentes } from "../../../src/dolares/leer";
import { enNavegadorDeApp } from "../../../src/navegador";
import { Camino, type Estado } from "./camino";
import { pedirHuella } from "./huella";
import { abreAca, type Lugar } from "./lugar";
import { crearGratis } from "./pagar";
import { montar, type Pantalla } from "./pantalla";

/** Lo que hace falta saber del navegador para decidir si acá se puede poner la huella. */
export interface Navegador {
  location: Pick<Location, "hostname" | "protocol">;
  navigator: { userAgent: string; credentials?: { get?: unknown }; standalone?: boolean };
  PublicKeyCredential?: unknown;
  /** La página que la contiene: es ella misma si no está adentro de otra. */
  top: unknown;
  self: unknown;
}

/** Con qué empieza: con la huella o, si acá no se puede, diciendo dónde sí. */
export function conQueEmpieza(lugar: Lugar, v: Navegador): Estado {
  // Adentro de otra página tampoco: la de afuera podría tapar lo que se está confirmando. Las cabeceras ya no la dejan, y esto es por si faltan.
  if (!abreAca(lugar, v.location) || v.top !== v.self) return { en: "otro-lugar" };
  const hayHuella = typeof v.PublicKeyCredential === "function" && typeof v.navigator.credentials?.get === "function";
  // El navegador de adentro de una aplicación no abre la huella de otro lugar, y a veces ni avisa.
  return hayHuella && !enNavegadorDeApp(v.navigator.userAgent, v.navigator.standalone === true) ? { en: "inicio" } : { en: "otro-navegador" };
}

export function arrancar(lugar: Lugar): void {
  const raiz = document.getElementById("pagina");
  if (!raiz) return;
  const fuentes: Fuentes = { red: lugar.dolares, circle: lugar.circle, colgados: new Set() };
  let pantalla: Pantalla | null = null;
  const camino = new Camino(
    {
      lugar,
      origen: location.origin,
      fuentes,
      huella: (p) => pedirHuella(navigator.credentials, p),
      gratis: crearGratis(fuentes, lugar.gratis),
      billetera: freighter,
      empieza: conQueEmpieza(lugar, window),
    },
    (e) => pantalla?.pintar(e),
  );
  pantalla = montar({
    raiz,
    lugar,
    camino,
    idioma: navigator.language.toLowerCase().startsWith("es") ? "es" : "en",
    aparato: {
      compartir: typeof navigator.share === "function" ? (text) => navigator.share({ text }) : null,
      copiar: (s) => navigator.clipboard.writeText(s),
      loCopiado: () => navigator.clipboard.readText(),
      tieneElFoco: () => document.visibilityState === "visible" && document.hasFocus(),
    },
  });
  addEventListener("pagehide", () => pantalla?.irse());
}
