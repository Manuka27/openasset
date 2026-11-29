import assert from "node:assert/strict";
import test from "node:test";
import { BootstrapFailure, safeFailureCode } from "../scripts/admin-diagnostics";
import { database } from "../src/lib/db";
import { neonConnection } from "../src/lib/deployment";
import { AdministratorAlreadyInitialized, AdministratorPasswordHashError } from "../src/lib/users";

const direct = "postgresql://fixture:dummy@ep-fixture.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
const pooled = direct.replace("ep-fixture.", "ep-fixture-pooler.");
const cellDirect = direct.replace(".us-east-1.", ".c-2.us-east-1.");
const cellPooled = pooled.replace(".us-east-1.", ".c-2.us-east-1.");

test("administrator diagnostics report approved codes without emitting error details", () => {
  const reason = new Error(direct);
  assert.equal(safeFailureCode(new Error("wrapped", { cause: Object.assign(reason, { code: "ETIMEDOUT" }) })), "ETIMEDOUT");
  assert.equal(safeFailureCode({ code: "P2028", message: direct, meta: { reason: direct } }), "P2028");
  assert.equal(safeFailureCode({ code: direct }), "UNCLASSIFIED");
  assert.equal(safeFailureCode(new AdministratorAlreadyInitialized()), "ALREADY_INITIALIZED");
  assert.equal(safeFailureCode(new AdministratorPasswordHashError("hash failure", { cause: reason })), "PASSWORD_HASH");
  assert.equal(safeFailureCode(new BootstrapFailure("INVALID_INPUT", "Check email.")), "INVALID_INPUT");
});

test("Neon connection validation separates direct and pooled endpoints and requires TLS", () => {
  assert.ok(neonConnection(direct, false));
  assert.ok(neonConnection(pooled, true));
  assert.equal(neonConnection(direct, true), null);
  assert.equal(neonConnection(pooled, false), null);
  assert.ok(neonConnection(cellDirect, false));
  assert.ok(neonConnection(cellPooled, true));
  assert.equal(neonConnection(cellPooled, false), null);
  assert.equal(neonConnection(cellDirect.replace(".c-2.", ".other."), false), null);
  assert.equal(neonConnection(cellDirect.replace("us-east-1", "us-east-2"), false), null);
  assert.equal(neonConnection(direct.replace("neondb", "other"), false), null);
  assert.equal(neonConnection(direct.replace("sslmode=require", "sslmode=disable"), false), null);
  assert.equal(neonConnection(direct + "&host=localhost", false), null);
  assert.equal(neonConnection(direct.replace("aws.neon.tech", "aws.neon.tech.example.com"), false), null);
});

test("preview and missing Vercel metadata both block access to a Neon URL", () => {
  const before = { ...process.env };
  try {
    process.env.DATABASE_URL = pooled;
    process.env.VERCEL = "1";
    process.env.VERCEL_ENV = "preview";
    assert.throws(database, /Database access is disabled/);
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    assert.throws(database, /Database access is disabled/);
    process.env.VERCEL_ENV = "production";
    process.env.DATABASE_URL = direct;
    assert.throws(database, /requires the pooled/);
  } finally {
    for (const key of ["DATABASE_URL", "VERCEL", "VERCEL_ENV"]) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
});
