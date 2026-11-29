import { hashPassword } from "better-auth/crypto";
import type { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client";
import { audit, transaction } from "./inventory";
import { OperationError, requirePermission, type Actor, type Role } from "./permissions";
import type { userInput } from "./validation";

export class AdministratorAlreadyInitialized extends OperationError {
  constructor() {
    super("Administrator setup requires an empty user table and credential table.");
  }
}

export class AdministratorPasswordHashError extends Error {}

async function saveCredentialUser(
  db: PrismaClient, data: Omit<z.output<typeof userInput>, "password">, hashed: string,
  beforeCreate: (tx: Prisma.TransactionClient) => Promise<void>, actor?: Actor,
  options?: { maxWait?: number; timeout?: number },
) {
  return transaction(db, async tx => {
    await beforeCreate(tx);
    const user = await tx.user.create({ data: { ...data, emailVerified: true } });
    await tx.account.create({
      data: { userId: user.id, accountId: user.id, providerId: "credential", password: hashed },
    });
    if (actor) await audit(tx, actor, "User created", "User", user.id, { role: user.role });
    return user;
  }, options);
}

export async function createUser(db: PrismaClient, input: z.output<typeof userInput>, actor?: Actor) {
  if (actor) requirePermission(actor, "manage");
  const { password, ...data } = input;
  return saveCredentialUser(db, data, await hashPassword(password), async tx => {
    if (actor && (await tx.user.findUnique({ where: { id: actor.id }, select: { role: true } }))?.role !== "admin") {
      throw new OperationError("This action requires an administrator.");
    }
  }, actor);
}

export async function bootstrapAdministrator(
  db: PrismaClient, input: Omit<z.output<typeof userInput>, "role">, options?: { maxWait?: number; timeout?: number },
) {
  const { password, ...data } = input;
  const hashed = await hashPassword(password).catch((cause: unknown) => {
    throw new AdministratorPasswordHashError("Password hashing failed.", { cause });
  });
  return saveCredentialUser(db, { ...data, role: "admin" }, hashed, async tx => {
    // The serializable transaction retries concurrent first-user attempts.
    if (await tx.user.count() || await tx.account.count()) throw new AdministratorAlreadyInitialized();
  }, undefined, options);
}

export async function setUserRole(db: PrismaClient, actor: Actor, id: string, role: Role) {
  requirePermission(actor, "manage");
  if (id === actor.id) throw new OperationError("Your own role cannot be changed here.");
  return transaction(db, async tx => {
    const admin = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true } });
    if (admin?.role !== "admin") throw new OperationError("This action requires an administrator.");
    const changed = await tx.user.updateMany({ where: { id, role: { not: role } }, data: { role } });
    if (!changed.count) throw new OperationError("Choose a different role for an existing user.");
    await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, actor, "User role changed", "User", id, { role });
  });
}
