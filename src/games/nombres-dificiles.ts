/**
 * Cuarenta nombres difíciles y la forma que tiene que dar cada uno con la lista entera cargada junta (por eso las tres María
 * Gutiérrez no salen iguales). Son inventados. Los usan la prueba de `formas-de-nombre.ts` y la escena fija con
 * `?nombres=dificiles`, para mirarlos en cada juego sin escribirlos. Se carga aparte: quien entra a sortear no lo baja.
 *
 * Cada renglón: el nombre, la forma de siempre y la que va si no entra (`null`: la misma).
 */
export const NOMBRES_DIFICILES: readonly (readonly [nombre: string, enElJuego: string, siNoEntra: string | null])[] = [
  ["María Fernanda Gutiérrez Villarroel", "María Gutiérrez Villarroel", null],
  ["María Patricia Gutiérrez Vargas", "María Gutiérrez Vargas", null],
  ["María Elena Gutiérrez Peredo", "María Gutiérrez Peredo", null],
  ["José Luis Mamani Quispe", "José Luis Mamani", null],
  ["José Miguel Mamani Quispe", "José Miguel Mamani", null],
  ["Juan Quispe Mamani", "Juan Quispe", "Juan Q."],
  ["Ana María Pérez", "Ana Pérez", "Ana P."],
  ["Juan Carlos Condori Choque", "Juan Condori", "Juan C."],
  ["Maximiliano Sebastián Santisteban Arancibia", "Maximiliano Santisteban", "Maximiliano S."],
  ["Juan Pérez (1)", "Juan Pérez (1)", "Juan P. (1)"],
  ["Juan Pérez (2)", "Juan Pérez (2)", "Juan P. (2)"],
  ["Ana Lucia Rojas Soliz", "Ana Rojas", "Ana R."],
  ["Luis Alberto Chávez Ñuflo", "Luis Chávez", "Luis C."],
  ["Rosa Quispe de Mamani", "Rosa Quispe", "Rosa Q."],
  ["María Eugenia Flores Vda. de Salinas", "María Flores", null],
  ["Juan Carlos de la Vega Rojas", "Juan de la Vega", "Juan V."],
  ["Lucía del Carmen Rojas Paz", "Lucía Rojas", "Lucía R."],
  ["María de los Ángeles Fernández de Córdova y Villarroel", "María Fernández de Córdova", null],
  ["Marcelo da Silva Santos", "Marcelo da Silva", "Marcelo S."],
  ["Carlos van der Berg Suárez", "Carlos van der Berg", "Carlos B."],
  ["Ana-Lucía Pérez-Castro Rojas", "Ana-Lucía Pérez-Castro", "Ana-Lucía P."],
  ["Brian D’Angelo Vega", "Brian D’Angelo", "Brian D."],
  ["Ma. Fernanda Rojas Nava", "Ma. Fernanda Rojas", "Ma. Fernanda R."],
  ["Dr. Mario Soliz Arce", "Mario Soliz", "Mario S."],
  ["Doña Zoila", "Doña Zoila", null],
  ["Mamá de Mateo", "Mamá de Mateo", null],
  ["Wara", "Wara", null],
  ["Li", "Li", null],
  ["Ñusta Huanca Ñancucheo", "Ñusta Huanca", "Ñusta H."],
  ["Johann Wiebe Friesen", "Johann Wiebe", "Johann W."],
  ["Wang Wei", "Wang Wei", "Wang W."],
  ["田中太郎", "田中太郎", null],
  ["محمد علي", "محمد علي", null],
  ["Иван Петров", "Иван Петров", null],
  ["Camila 🌸 Rojas", "Camila Rojas", "Camila R."],
  ["🔥🔥🔥", "🔥🔥🔥", null],
  ["@lucho_mamani", "@lucho_mamani", null],
  ["Ricardo Paja Cono", "Ricardo Paja", "Ricardo P."],
  ["Familia Quispe Mamani", "Familia Quispe Mamani", null],
  ["Compañía Distribuidora Pérez y Asociados del Oriente S.R.L.", "Compañía Distribuidora Pérez", null],
];
