/**
 * Lo que se dice de otro sorteo hecho con la misma lista (`otro-sorteo.ts`), en Comprobar y en la página del evento. Va aparte del
 * diccionario grande porque la herramienta no lo usa y abre con un tope de peso: el armado lo suma a los textos de esas páginas
 * (`textosPorPagina` en `vite.config.ts`).
 */
export const TEXTOS_DE_OTRO_SORTEO: Record<"es" | "en", Record<string, string>> = {
  es: {
    otroUno: "Con la misma lista hay otro sorteo, el #{id}.",
    otroAjeno: "Con la misma lista hay otro sorteo desde otra cuenta, el #{id}.",
    otroVarios: "Con la misma lista hay {n} sorteos más.",
    otroVer: "Ver el sorteo #{id}",
    otroVerTodos: "Ver los otros sorteos",
    otroVerDatos: "Ver los datos del sorteo #{id}",
    otroSorteoUno: "Premio: {p}, para 1 persona, el {f}.",
    otroSorteoVarios: "Premios: {p}, para {n} personas, el {f}.",
    otroSorteoSinPremio: "Sin premio escrito, para 1 persona, el {f}.",
    otroSorteoSinPremioVarios: "Sin premio escrito, para {n} personas, el {f}.",
    otroSorteoAjenoUno: "Fue para 1 persona, el {f}.",
    otroSorteoAjenoVarios: "Fue para {n} personas, el {f}.",
    otroSorteoAmigo: "Fue un Amigo secreto, el {f}.",
    otroSorteoSinSalir: "Todavía no se sorteó. Su lista se cerró el {f}.",
  },
  en: {
    otroUno: "The same list is in another draw, #{id}.",
    otroAjeno: "The same list is in another draw from another account, #{id}.",
    otroVarios: "The same list is in {n} more draws.",
    otroVer: "See draw #{id}",
    otroVerTodos: "See the other draws",
    otroVerDatos: "See the details of draw #{id}",
    otroSorteoUno: "Prize: {p}, for 1 person, on {f}.",
    otroSorteoVarios: "Prizes: {p}, for {n} people, on {f}.",
    otroSorteoSinPremio: "No prize written, for 1 person, on {f}.",
    otroSorteoSinPremioVarios: "No prize written, for {n} people, on {f}.",
    otroSorteoAjenoUno: "It was for 1 person, on {f}.",
    otroSorteoAjenoVarios: "It was for {n} people, on {f}.",
    otroSorteoAmigo: "It was a Secret Santa, on {f}.",
    otroSorteoSinSalir: "It hasn't been drawn yet. Its list was closed on {f}.",
  },
};
