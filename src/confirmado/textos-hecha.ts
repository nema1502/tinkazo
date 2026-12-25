/** Lo que se lee al elegir cómo se ve el nombre y al borrarlo (#849). Mismas reglas que `textos.ts`. */
import { segun } from "./textos";

export const H = {
  como: ["Cómo se ve tu nombre", "How your name looks"],
  quien: ["Quién lo organizó", "Who ran it"],
  verificada: ["Cuenta verificada: {n}", "Verified account: {n}"],
  loven: ["Lo ve cualquiera que abra tus sorteos.", "Anyone who opens your draws can see it."],
  nadap: ["Tu nombre no sale. Lo demás sigue siendo tuyo.", "Your name doesn't show. Everything else is still yours."],
  borrar: ["Borrar mi nombre", "Delete my name"],
  borrart: ["¿Borramos tu nombre?", "Delete your name?"],
  borrarp: ["Para ponerlo de nuevo hay que verificar otra vez, y hay un tope por mes. Lo demás sigue siendo tuyo.", "To add it again you verify again, and there's a limit each month. Everything else is still yours."],
  borrarsi: ["Borrarlo", "Delete it"],
  dejarlo: ["Dejarlo", "Keep it"],
  todo: ["Borrar todo, también el prendedor", "Delete everything, the pin too"],
  todot: ["¿Borramos todo?", "Delete everything?"],
  todop: ["Se va el prendedor y lo que se abrió. Para volver hay que verificar de nuevo, y hay un tope por mes.", "The pin and what it opened go away. To get them back you verify again, and there's a limit each month."],
} as const;

export const th = (clave: keyof typeof H): string => segun(H[clave]);
