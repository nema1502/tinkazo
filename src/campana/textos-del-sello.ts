/**
 * Por qué la lista de una campaña no se puede sellar como está, en español y en inglés. Van aparte de las del panel
 * (`textos-sala.ts`, que las suma) porque las dice la tecla: así la herramienta no baja todo el panel hasta que alguien abre una campaña.
 */
export const TEXTOS_DEL_SELLO: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    cpoEntraCon: "Entrá con la cuenta que termina en {fin}.",
    cpoListaCambio: "La lista cambió. Volvé a pasarla.",
    cpoSinSelloNo: "Una campaña no sigue sin sello. Sellá la lista de nuevo.",
    cpoSinCuenta: "Conectá una cuenta en el modo de la campaña para sellar.",
    cpoPocos: "Hacen falta al menos dos personas.",
    cpoPocosPremios: "Hacen falta al menos {n} personas.",
  },
  en: {
    cpoEntraCon: "Sign in with the account ending in {fin}.",
    cpoListaCambio: "The list changed. Put it in again.",
    cpoSinSelloNo: "A campaign can't go on without a seal. Seal the list again.",
    cpoSinCuenta: "Connect an account in the campaign's mode to seal.",
    cpoPocos: "At least two people are needed.",
    cpoPocosPremios: "At least {n} people are needed.",
  },
};
