import { setDefaultResultOrder } from "node:dns";
import { setDefaultAutoSelectFamily } from "node:net";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { createDatabase } from "../src/lib/db";
import { AdministratorAlreadyInitialized, bootstrapAdministrator } from "../src/lib/users";
import { userInput } from "../src/lib/validation";
import { BootstrapFailure, safeFailureCode } from "./admin-diagnostics";
import { hiddenInput, readDirectNeonConnection, requirePrivateTerminal } from "./private-terminal";

let stage = "arguments";

async function bootstrap() {
  const [provider = "railway", mode, ...extra] = process.argv.slice(2);
  const neon = provider === "neon";
  const checkOnly = neon && mode === "--check";
  if ((!neon && provider !== "railway") || (mode && !checkOnly) || extra.length) {
    throw new BootstrapFailure("INVALID_ARGUMENTS", "Use npm run admin:bootstrap -- neon [--check] or npm run admin:bootstrap -- railway.");
  }
  stage = "terminal";
  requirePrivateTerminal();
  stage = "target";
  const url = neon ? await readDirectNeonConnection() : URL.parse(process.env.DATABASE_URL ?? "");
  if (!url || (!neon && (url.protocol !== "postgresql:" || !url.hostname.endsWith(".railway.internal") ||
    !url.username || !url.password || url.hash || !/^\/[\w-]+$/.test(url.pathname) ||
    [...url.searchParams.keys()].some(key => key !== "sslmode")))) {
    throw new BootstrapFailure("INVALID_TARGET", "Set DATABASE_URL to the direct private Railway PostgreSQL connection.");
  }

  const target = url.host + url.pathname;
  const terminal = createInterface({ input: stdin, output: stdout });
  const disconnect = new AbortController();
  terminal.on("close", () => disconnect.abort());
  try {
    if (await terminal.question(`Type ${target} to confirm the target database: `, { signal: disconnect.signal }) !== target) {
      throw new BootstrapFailure("TARGET_CONFIRMATION", "Database confirmation did not match.");
    }
  } finally {
    terminal.close();
  }

  if (neon) {
    // WSL can try several unreachable address families before a reachable IPv4
    // socket has had enough time to connect. TLS still uses the original hostname.
    setDefaultResultOrder("ipv4first");
    setDefaultAutoSelectFamily(false);
    // pg derives TLS options from sslmode when it is in the URL. Use explicit
    // certificate verification after validating the supplied Neon URL instead.
    url.searchParams.delete("sslmode");
  }
  stage = "connect";
  const db = createDatabase(url.href, neon ? {
    enableChannelBinding: true, connectionTimeoutMillis: 15000, max: 1, ssl: { rejectUnauthorized: true },
  } : undefined);
  try {
    if (neon) {
      stage = "preflight";
      const counts = await db.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const [identity] = await tx.$queryRaw<{
          database: string; role: string; canRead: boolean; canCreate: boolean;
        }[]>`
          SELECT current_database() AS database, current_user AS role,
            has_table_privilege('public."User"', 'SELECT') AND
              has_table_privilege('public."Account"', 'SELECT') AS "canRead",
            has_table_privilege('public."User"', 'INSERT') AND
              has_table_privilege('public."Account"', 'INSERT') AS "canCreate"
        `;
        if (identity?.database !== url.pathname.slice(1) || identity.role !== decodeURIComponent(url.username)) {
          throw new BootstrapFailure("IDENTITY_MISMATCH", "The connected database or role did not match the confirmed target.");
        }
        if (!identity.canRead) throw new BootstrapFailure("READ_PERMISSION", "The database role cannot read User and Account.");
        if (!identity.canCreate) throw new BootstrapFailure("INSERT_PERMISSION", "The database role cannot create the initial credential.");
        const users = await tx.user.count();
        const accounts = await tx.account.count();
        return { users, accounts };
      }, { maxWait: 16000, timeout: 15000 });
      console.log(`Administrator preflight passed. User rows: ${counts.users}. Account rows: ${counts.accounts}.`);
      if (checkOnly) return;
      if (counts.users || counts.accounts) throw new AdministratorAlreadyInitialized();
    }

    stage = "input";
    const name = await hiddenInput("Administrator name (hidden): ");
    const email = await hiddenInput("Administrator email (hidden): ");
    const password = await hiddenInput("Administrator password (hidden): ");
    if (await hiddenInput("Confirm password (hidden): ") !== password) {
      throw new BootstrapFailure("PASSWORD_MISMATCH", "Passwords did not match.");
    }
    const result = userInput.safeParse({ name, email, password, role: "admin" });
    if (!result.success) {
      const fields = (["name", "email", "password"] as const).filter(
        field => result.error.issues.some(issue => issue.path[0] === field),
      );
      throw new BootstrapFailure("INVALID_INPUT", `Check these fields: ${fields.join(", ")}. Passwords must be 14 to 128 characters.`);
    }
    if (neon && result.data.email === "admin@openasset.example") {
      throw new BootstrapFailure("DEMO_EMAIL", "Choose a non-demo administrator email.");
    }
    stage = "credential";
    await bootstrapAdministrator(db, result.data, neon ? { maxWait: 16000, timeout: 15000 } : undefined);
  } finally {
    await db.$disconnect();
  }
  console.log("Initial administrator created.");
}

bootstrap().catch((error: unknown) => {
  const code = safeFailureCode(error);
  console.error(`Administrator bootstrap failed [${stage}/${code}].`);
  if (error instanceof BootstrapFailure || error instanceof AdministratorAlreadyInitialized) console.error(error.message);
  process.exitCode = 1;
});
