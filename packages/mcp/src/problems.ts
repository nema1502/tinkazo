import { TinkazoError, type ErrorCode } from "../../sdk/src/errors";

/** Lo que solo pasa acá, y no en el paquete. Viaja como un error suyo: con su código, qué pasó y qué hacer. */
export type ServerCode = "already-drawn" | "needs-approval" | "declined" | "too-many-draws" | "look-first";

export const problem = (code: ServerCode, message: string, fix: string): TinkazoError => new TinkazoError(code as unknown as ErrorCode, message, fix);

export const badOption = (message: string, fix: string): TinkazoError => new TinkazoError("option-invalid", message, fix);
