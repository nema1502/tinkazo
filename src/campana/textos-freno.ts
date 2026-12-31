/**
 * Por qué una lista de campaña de empresa no se puede sellar como está, en español y en inglés. Aparte de `textos-sala.ts`, que las suma a
 * las suyas: el sello (`src/ui/freeze.ts`) dice solo estas, y el panel entero baja recién cuando se abre una campaña.
 */
export const TEXTOS_FRENO = {
  es: {
    cpoEntraCon: "Entrá con la cuenta que termina en {fin}.",
    cpoPocos: "Hacen falta al menos dos personas.",
    cpoPocosPremios: "Hacen falta al menos {n} personas.",
    cpoListaCambio: "La lista cambió. Volvé a pasarla.",
    cpoSinSelloNo: "Una campaña no sigue sin sello. Sellá la lista de nuevo.",
    cpoSinCuenta: "Conectá una cuenta en el modo de la campaña para sellar.",
  },
  en: {
    cpoEntraCon: "Sign in with the account ending in {fin}.",
    cpoPocos: "At least two people are needed.",
    cpoPocosPremios: "At least {n} people are needed.",
    cpoListaCambio: "The list changed. Put it in again.",
    cpoSinSelloNo: "A campaign can't go on without a seal. Seal the list again.",
    cpoSinCuenta: "Connect an account in the campaign's mode to seal.",
  },
};

export type ClaveDelFreno = keyof (typeof TEXTOS_FRENO)["es"];
