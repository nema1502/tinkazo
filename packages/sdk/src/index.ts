import { codeTools } from "./codes";
import type { CodeTools } from "./types";

export const codes: CodeTools = codeTools;
export { Tinkazo } from "./tinkazo";
export { TinkazoError, isTinkazoError, type ErrorCode } from "./errors";
export { keySigner, throwawaySigner } from "./signers";
export { MAX_ENTRIES_PER_PERSON, MAX_LIST } from "./people";
export type {
  CodeReference,
  CodeVerification,
  PreparedCodes,
  ConnectOptions,
  DrawOptions,
  DrawResult,
  EarlierDraw,
  Network,
  People,
  Person,
  SealOptions,
  SealedDraw,
  Signer,
  Verification,
  VerifyStatus,
  Winner,
} from "./types";
