import { officialContract } from "./chain";
import { codeTools } from "./codes";
import type { CodeTools } from "./types";

export const codes: CodeTools = codeTools;
export { Tinkazo } from "./tinkazo";
export { TinkazoError, isTinkazoError, type ErrorCode } from "./errors";
export { keySigner, throwawaySigner } from "./signers";
export { MAX_ENTRIES_PER_PERSON, MAX_LIST } from "./people";
/** The Tinkazo contract this package seals in, on the test network. A server that pays the fee compares with it what it is asked to sign. */
export const TINKAZO_CONTRACT: string = officialContract("testnet").contractId;
export type {
  AppPeople,
  CodeReference,
  CodeVerification,
  ConnectOptions,
  DrawOptions,
  DrawResult,
  EarlierDraw,
  FinishOptions,
  Network,
  People,
  Person,
  PersonById,
  PreparedCodes,
  SealOptions,
  SealedDraw,
  Signer,
  Ticket,
  Verification,
  VerifyStatus,
  Winner,
} from "./types";
