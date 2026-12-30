import { getLang, pick } from "../i18n";

/** Lo que dice solo el aguayo, en los dos idiomas: baja con el juego, así la herramienta no lo lleva. Lo que marca un momento sigue en `i18n.ts`. */
const TEXTOS: Record<"es" | "en", { dice: Record<string, string | string[]>; cPasTwo: (n: string) => string }> = {
  es: {
    cPasTwo: (n) => pick([`¡Sale ${n}! ¡Quedan dos!`, `¡Afuera ${n}! ¡Mano a mano!`, `¡Se cae ${n}! ¡Quedan dos!`]),
    dice: {
      cPasSpread: ["¡Se tiende el aguayo!", "¡Aguayo al piso!", "¡A ver ese aguayo!"],
      cPasDrop: ["¡Cada uno pone su bulto!", "¡Todos al aguayo!", "¡Adentro los bultos!"],
      cPasWeave: ["¡Hilo con hilo!", "¡Todos con todos!", "¡Se teje la trama!"],
      cPasCinch: ["¡Se aprieta el nudo!", "¡Primer apretón!", "¡Ahí va apretando!"],
      cPasCinch2: ["¡Segundo apretón!", "¡Quedan menos!", "¡Se cierra más!"],
      cPasCinch3: ["¡Último apretón!", "¡Ya quedan poquitos!", "¡No entra nadie más!"],
      cPasKnot: ["¡SE ATA EL NUDO!", "¡A AMARRAR EL AGUAYO!", "¡ACÁ QUEDA!"],
      cPasPot: "EN EL AGUAYO",
      cPasCinchLbl: "APRETÓN",
    },
  },
  en: {
    cPasTwo: (n) => pick([`${n} is out! Two left!`, `Out goes ${n}! Head to head!`, `${n} drops! Two left!`]),
    dice: {
      cPasSpread: ["The cloth goes down!", "Aguayo on the floor!", "Look at that aguayo!"],
      cPasDrop: ["Everyone puts their bundle in!", "All onto the aguayo!", "In go the bundles!"],
      cPasWeave: ["Thread by thread!", "Everyone with everyone!", "The weave comes together!"],
      cPasCinch: ["The knot tightens!", "First pull!", "There it goes, pulling!"],
      cPasCinch2: ["Second pull!", "Fewer left!", "It's closing in!"],
      cPasCinch3: ["Last pull!", "Only a few left!", "Nobody else gets in!"],
      cPasKnot: ["THE KNOT IS TIED!", "TIE UP THE AGUAYO!", "IT STOPS HERE!"],
      cPasPot: "ON THE AGUAYO",
      cPasCinchLbl: "PULL",
    },
  },
};

/** Como `t`: de varias maneras de decirlo elige una, con el mismo azar del relator. */
export const textoDeAguayo = (clave: string): string => {
  const v = TEXTOS[getLang()].dice[clave] ?? clave;
  return typeof v === "string" ? v : pick(v);
};
export const quedanDos = (n: string): string => TEXTOS[getLang()].cPasTwo(n);
