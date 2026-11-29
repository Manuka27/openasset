import { spawnSync } from "node:child_process";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { OperationError } from "../src/lib/permissions";
import { readDirectNeonConnection, requirePrivateTerminal } from "./private-terminal";

async function migrate() {
  const [action, ...extra] = process.argv.slice(2);
  if ((action !== "status" && action !== "deploy") || extra.length) {
    throw new OperationError("Use npm run db:neon -- status or npm run db:neon -- deploy.");
  }
  requirePrivateTerminal();
  const url = await readDirectNeonConnection();
  const confirmation = `${action} ${url.host}${url.pathname}`;
  const terminal = createInterface({ input: stdin, output: stdout });
  const interrupt = new AbortController();
  terminal.on("close", () => interrupt.abort());
  try {
    if (await terminal.question(`Type ${confirmation} to confirm the target and operation: `, { signal: interrupt.signal }) !== confirmation) {
      throw new OperationError("Database confirmation did not match.");
    }
  } finally {
    terminal.close();
  }

  const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", action], {
    env: { ...process.env, DATABASE_URL: url.href, OPENASSET_NEON_MIGRATION: "1", DOTENV_CONFIG_OVERRIDE: "", DEBUG: "", CHECKPOINT_DISABLE: "1" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Emit only migration names and fixed status lines. Raw output may contain connection details.
  const lines = result.stdout?.split(/\r?\n/) ?? [];
  for (const line of lines) {
    if (/^(?:Applying migration `\d{14}_[a-z0-9_]+`|\d{14}_[a-z0-9_]+|\d+ migrations? found in prisma\/migrations|Database schema is up to date!|All migrations have been successfully applied\.|No pending migrations to apply\.)$/i.test(line)) {
      console.log(line);
    }
  }
  if (action === "status" && lines.some(line => line.startsWith("Following migration"))) {
    console.log("Prisma reports pending migrations. Review the selected Neon branch before deployment.");
  }
  if (result.status !== 0) {
    const code = result.stderr?.match(/^Error: (P\d{4})\b/m)?.[1];
    throw new OperationError(`Prisma migrate ${action} did not complete successfully${code ? ` (${code})` : ""}. Check the target and migration history before retrying.`);
  }
}

migrate().catch(error => {
  console.error(error instanceof OperationError ? error.message : "Neon migration command failed.");
  process.exitCode = 1;
});
