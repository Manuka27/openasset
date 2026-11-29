import { AdministratorAlreadyInitialized, AdministratorPasswordHashError } from "../src/lib/users";
import { OperationError } from "../src/lib/permissions";

export class BootstrapFailure extends Error {
  constructor(readonly code: "INVALID_ARGUMENTS" | "INVALID_TARGET" | "TARGET_CONFIRMATION" | "IDENTITY_MISMATCH" |
    "READ_PERMISSION" | "INSERT_PERMISSION" | "PASSWORD_MISMATCH" | "INVALID_INPUT" | "DEMO_EMAIL", message: string) {
    super(message);
  }
}

const safeCodes = new Set([
  "ABORT_ERR", "ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "ECONNREFUSED",
  "EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "08001", "08006", "25006", "28000", "28P01", "40001", "42501", "42P01", "57P03",
]);

export function safeFailureCode(error: unknown) {
  if (error instanceof BootstrapFailure) return error.code;
  if (error instanceof AdministratorAlreadyInitialized) return "ALREADY_INITIALIZED";
  if (error instanceof AdministratorPasswordHashError) return "PASSWORD_HASH";
  if (error instanceof OperationError) return "REJECTED";
  for (let depth = 0; depth < 4 && error && typeof error === "object"; depth++) {
    const code = "code" in error ? error.code : "errorCode" in error ? error.errorCode : undefined;
    if (typeof code === "string" && (safeCodes.has(code) || /^P[0-9]{4}$/.test(code))) return code;
    if ("message" in error && error.message === "Connection terminated due to connection timeout") return "ETIMEDOUT";
    error = "cause" in error ? error.cause : undefined;
  }
  return "UNCLASSIFIED";
}
