/**
 * Qué quiere decir la respuesta de Didit para Tinkazo: salió bien, no salió y por qué, o todavía no terminó.
 *
 * Los motivos salen de los códigos `risk` de su documentación. Uno que no está en la tabla cae en `no-se-leyo`, y se anota solo su código
 * para sumarlo. Acá entra apenas lo que hace falta para decidir (`Decision`, que arma `didit.ts`): ni un dato del documento ni una foto.
 */
// Los tres últimos no los dice Didit. Salió bien, y en un día la persona no volvió al sitio (`no-volviste`), volvió desde otra conexión
// (`otra-conexion`), o volvió y no se pudo saber si era de ahí (`sin-comparar`).
export const MOTIVOS = ["menor", "vencido", "otro-nombre", "cara", "movida", "otro-documento", "no-se-leyo", "abandono", "no-volviste", "otra-conexion", "sin-comparar"] as const;
export type Motivo = (typeof MOTIVOS)[number];

/** De un código de Didit al motivo que se le dice a la persona. */
export const MOTIVO_DE_RIESGO: Readonly<Record<string, Motivo>> = Object.freeze({
  // La edad.
  MINIMUM_AGE_NOT_MET: "menor",
  MIN_AGE_NOT_REACHED: "menor",
  AGE_BELOW_MINIMUM: "menor",
  // El documento vencido.
  DOCUMENT_EXPIRED: "vencido",
  // El nombre escrito no es el del documento.
  FULL_NAME_MISMATCH_WITH_PROVIDED: "otro-nombre",
  // La cara: no es la misma, no se vio bien o no era una persona ahí.
  LOW_FACE_MATCH_SIMILARITY: "cara",
  FACE_MATCH_MAX_ATTEMPTS_EXCEEDED: "cara",
  LIVENESS_FACE_ATTACK: "cara",
  LOW_LIVENESS_SCORE: "cara",
  NO_FACE_DETECTED: "cara",
  MULTIPLE_FACES_DETECTED: "cara",
  LOW_FACE_QUALITY: "cara",
  LOW_FACE_LUMINANCE: "cara",
  HIGH_FACE_LUMINANCE: "cara",
  HIGH_FACE_OCCLUSION: "cara",
  // La foto salió movida: es el único código que lo dice, así que es el único del que se puede decir.
  IMAGE_TOO_BLURRY: "movida",
  // Ese documento no se acepta, con la mejor foto tampoco.
  DOCUMENT_NOT_SUPPORTED_FOR_APPLICATION: "otro-documento",
  DOCUMENT_TYPE_NOT_ALLOWED: "otro-documento",
  COUNTRY_NOT_ALLOWED: "otro-documento",
  // El documento no se leyó o no parece uno en la mano.
  COULD_NOT_RECOGNIZE_DOCUMENT: "no-se-leyo",
  COULD_NOT_DETECT_DOCUMENT_TYPE: "no-se-leyo",
  NAME_NOT_DETECTED: "no-se-leyo",
  DATE_OF_BIRTH_NOT_DETECTED: "no-se-leyo",
  EXPIRATION_DATE_NOT_DETECTED: "no-se-leyo",
  DOCUMENT_NUMBER_NOT_DETECTED: "no-se-leyo",
  DOCUMENT_NUMBER_FORMAT_MISMATCH: "no-se-leyo",
  PERSONAL_NUMBER_FORMAT_MISMATCH: "no-se-leyo",
  PORTRAIT_IMAGE_NOT_DETECTED: "no-se-leyo",
  NO_REFERENCE_IMAGE: "no-se-leyo",
  SELFIE_MATCH_NOT_COMPUTED: "no-se-leyo",
  MRZ_NOT_DETECTED: "no-se-leyo",
  MRZ_VALIDATION_FAILED: "no-se-leyo",
  MRZ_AND_DATA_EXTRACTED_FROM_OCR_NOT_SAME: "no-se-leyo",
  INVALID_MRZ: "no-se-leyo",
  BARCODE_NOT_DETECTED: "no-se-leyo",
  BARCODE_VALIDATION_FAILED: "no-se-leyo",
  QR_NOT_DETECTED: "no-se-leyo",
  QR_VALIDATION_FAILED: "no-se-leyo",
  DATA_INCONSISTENT: "no-se-leyo",
  INCONSISTENT_DATA: "no-se-leyo",
  DOCUMENT_SIDES_MISMATCH: "no-se-leyo",
  INVALID_DATE: "no-se-leyo",
  CRITICAL_FIELD_OCCLUSION_DETECTED: "no-se-leyo",
  UNPARSED_ADDRESS: "no-se-leyo",
  PRINTED_COPY_DETECTED: "no-se-leyo",
  SCREEN_CAPTURE_DETECTED: "no-se-leyo",
  DOCUMENT_LIVENESS_FAILED: "no-se-leyo",
  DOCUMENT_LIVENESS_NOT_COMPUTED: "no-se-leyo",
  PORTRAIT_MANIPULATION_DETECTED: "no-se-leyo",
  SPECIMEN_DOCUMENT_DETECTED: "no-se-leyo",
  PUBLIC_DOCUMENT_IMAGE_DETECTED: "no-se-leyo",
  FRAUD_RISK_FROM_OCR: "no-se-leyo",
  // Dijo que no al permiso para las fotos.
  BIOMETRIC_CONSENT_DECLINED: "abandono",
  MAXIMUM_AGE_EXCEEDED: "no-se-leyo",
  MAX_AGE_EXCEEDED: "no-se-leyo",
});

/**
 * Los códigos que no dejan pasar aunque Didit diga `Approved`: con un ajuste suelto en su consola, la edad, el nombre, el documento vencido
 * o la cara quedarían en un simple comentario, y un nombre confirmado que nadie comparó no es un nombre confirmado. Tampoco si alguno de
 * los cuatro no se pudo leer: sin leer no hay con qué comparar.
 */
export const NUNCA_PASAN: ReadonlySet<string> = new Set([
  "MINIMUM_AGE_NOT_MET",
  "MIN_AGE_NOT_REACHED",
  "AGE_BELOW_MINIMUM",
  "DOCUMENT_EXPIRED",
  "FULL_NAME_MISMATCH_WITH_PROVIDED",
  "LOW_FACE_MATCH_SIMILARITY",
  "FACE_MATCH_MAX_ATTEMPTS_EXCEEDED",
  "LIVENESS_FACE_ATTACK",
  "LOW_LIVENESS_SCORE",
  "NAME_NOT_DETECTED",
  "DATE_OF_BIRTH_NOT_DETECTED",
  "NO_REFERENCE_IMAGE",
  "SELFIE_MATCH_NOT_COMPUTED",
  "NO_FACE_DETECTED",
  "PORTRAIT_IMAGE_NOT_DETECTED",
]);

/** Los tres pasos que tiene que haber hecho el flujo. Con uno menos no se confirma a nadie. */
export const PASOS = ["ID_VERIFICATION", "LIVENESS", "FACE_MATCH"] as const;

/** Lo único que se lee de una respuesta de Didit. */
export interface Decision {
  status: string;
  /** `live` o `sandbox`. */
  ambiente: string;
  flujo: string;
  /** El identificador al azar que mandamos al abrir. */
  intento: string;
  pasos: string[];
  /** De `PASOS`, los que se hicieron y salieron bien. `pasos` dice solo cuáles tiene el flujo. */
  aprobados: string[];
  /** Si ya hizo algún paso: desde ahí la revisión tiene un costo y su lugar del mes no vuelve. */
  algoHizo: boolean;
  /** Dijo que no al permiso para las fotos: la dejó ella, y no es que algo no se leyó. */
  rechazoElPermiso: boolean;
  /** Los códigos que decidieron el resultado, si los dice. */
  queDecidieron: string[];
  /** Las conexiones desde las que se hizo, y `?` por cada una que falta saber. Solo para compararlas: no se guardan ni se anotan. */
  conexiones: string[];
  /** Los de nivel de error, y todos. */
  errores: string[];
  todos: string[];
}

export type Resultado = { fin: "bien" } | { fin: "no"; motivo: Motivo; desconocidos: string[] } | { fin: "sigue" };

/** El motivo más útil de una lista de códigos (`MOTIVOS` va en ese orden), o null si no se conoce ninguno. */
function motivoDe(riesgos: readonly string[]): Motivo | null {
  const conocidos = new Set(riesgos.flatMap((r) => (Object.hasOwn(MOTIVO_DE_RIESGO, r) ? [MOTIVO_DE_RIESGO[r]] : [])));
  return MOTIVOS.find((m) => conocidos.has(m)) ?? null;
}

const no = (motivo: Motivo, desconocidos: string[] = []): Resultado => ({ fin: "no", motivo, desconocidos });

export function resultadoDe(d: Decision): Resultado {
  switch (d.status) {
    case "Approved": {
      const cortan = d.todos.filter((r) => NUNCA_PASAN.has(r));
      if (cortan.length) return no(motivoDe(cortan) ?? "no-se-leyo");
      if (!PASOS.every((p) => d.pasos.includes(p))) return no("no-se-leyo", ["FALTAN_PASOS"]);
      // Un flujo mal armado puede aprobar la revisión entera con un paso rechazado, en duda o sin hacer.
      return PASOS.every((p) => d.aprobados.includes(p)) ? { fin: "bien" } : no(motivoDe(d.errores) ?? "no-se-leyo", ["PASO_SIN_APROBAR"]);
    }
    case "Declined": {
      const desconocidos = d.errores.filter((r) => !Object.hasOwn(MOTIVO_DE_RIESGO, r));
      const rechazo = motivoDe(d.queDecidieron) ?? motivoDe(d.errores);
      return no(rechazo ?? (d.rechazoElPermiso ? "abandono" : (motivoDe(d.todos) ?? "no-se-leyo")), desconocidos);
    }
    // En duda: no hay nadie que lo mire a mano. Se borra y se prueba de nuevo.
    case "In Review":
      return no("no-se-leyo");
    // Había salido bien y el documento venció antes de que lo leyéramos.
    case "Kyc Expired":
      return no("vencido");
    case "Expired":
    case "Abandoned":
      return no("abandono");
    default:
      return { fin: "sigue" };
  }
}
