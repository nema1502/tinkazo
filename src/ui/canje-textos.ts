import { getLang } from "../i18n";

/** Lo que dice la ventana de canjear monedas (`canje.ts`), en los dos idiomas. Baja con ella, así la portada no lo lleva. */
const TEXTOS = {
  es: {
    canjeLead: "Para quien atiende el stand: pegá o escaneá la cuenta, elegí qué se lleva y marcá el canje.",
    canjeToken: "Tu código de organización",
    canjeTokenAyuda: "Lo tiene quien atiende el stand. Se guarda solo en esta pestaña.",
    canjeCuenta: "Cuenta del equipo",
    canjeCuentaPh: "Pegá la cuenta o escaneá su código",
    canjeEscanear: "Escanear",
    canjeMirando: "Mirando la cuenta…",
    canjeSinCuenta: "Esa no parece una cuenta de Tinkazo.",
    canjeSaldo: "Tiene {n} monedas.",
    canjeElegir: "Qué se lleva",
    canjeBoton: "Canjear: {nombre}",
    canjeBotonVacio: "Canjear",
    canjeHecho: "Listo: {nombre}. Le quedan {n} monedas.",
    canjeRepetido: "Ese canje ya estaba hecho. No se descontó otra vez.",
    canjeFalta: "Le faltan {n} monedas.",
    canjeTokenMal: "Ese código no es de quien organiza.",
    canjeApagado: "Los canjes todavía no están prendidos.",
    canjeNuevo: "Otro canje",
  },
  en: {
    canjeLead: "For whoever runs the stand: paste or scan the account, pick what they take, and mark the trade.",
    canjeToken: "Your organizer code",
    canjeTokenAyuda: "Whoever runs the stand has it. It's kept only in this tab.",
    canjeCuenta: "Team account",
    canjeCuentaPh: "Paste the account or scan its code",
    canjeEscanear: "Scan",
    canjeMirando: "Checking the account…",
    canjeSinCuenta: "That doesn't look like a Tinkazo account.",
    canjeSaldo: "Has {n} coins.",
    canjeElegir: "What they take",
    canjeBoton: "Trade: {nombre}",
    canjeBotonVacio: "Trade",
    canjeHecho: "Done: {nombre}. They have {n} coins left.",
    canjeRepetido: "That trade was already done. Nothing was charged again.",
    canjeFalta: "They need {n} more coins.",
    canjeTokenMal: "That code isn't an organizer's.",
    canjeApagado: "Trades aren't turned on yet.",
    canjeNuevo: "Another trade",
  },
};

export const textoDelCanje = (clave: keyof (typeof TEXTOS)["es"]): string => TEXTOS[getLang()][clave];
