import { getLang } from "../../idioma";

/** Lo que dice la página cuando a una billetera le falta un toque para abrirse. Baja con las billeteras. `{b}` es su nombre. */
const ES = {
  falta: "Falta tu aprobación",
  abri: "Abrí {b} y aprobá ahí.",
  bloqueada: "Tu navegador no la dejó abrir. Permití las ventanas de Tinkazo y tocá otra vez.",
  abrir: "Abrir {b}",
  cancelar: "Cancelar",
  momento: "Un momento…",
  noCierres: "No cierres esta ventana.",
} as const;
type Clave = keyof typeof ES;
const EN: Readonly<Record<Clave, string>> = {
  falta: "We need your approval",
  abri: "Open {b} and approve there.",
  bloqueada: "Your browser did not let it open. Allow windows from Tinkazo and tap again.",
  abrir: "Open {b}",
  cancelar: "Cancel",
  momento: "One moment...",
  noCierres: "Do not close this window.",
};
export const TEXTOS_DE_BILLETERAS = { es: ES as Readonly<Record<Clave, string>>, en: EN };
export const tb = (k: Clave, b = ""): string => TEXTOS_DE_BILLETERAS[getLang() === "en" ? "en" : "es"][k].replace("{b}", b);
