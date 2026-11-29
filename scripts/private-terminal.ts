import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { isVercelDeployment, neonConnection } from "../src/lib/deployment";
import { OperationError } from "../src/lib/permissions";

export function requirePrivateTerminal() {
  if (isVercelDeployment() || !stdin.isTTY || !stdout.isTTY) {
    throw new OperationError("Run this command in a private interactive terminal outside Vercel.");
  }
}

export async function hiddenInput(prompt: string) {
  const output = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const terminal = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  const interrupt = new AbortController();
  terminal.on("SIGINT", () => interrupt.abort());
  terminal.on("close", () => interrupt.abort());
  try {
    stdout.write(prompt);
    return await terminal.question("", { signal: interrupt.signal });
  } finally {
    terminal.close();
    stdout.write("\n");
  }
}

export async function readDirectNeonConnection() {
  const url = neonConnection(await hiddenInput("Direct Neon connection string (hidden): "), false);
  if (!url) throw new OperationError("Use the direct US East 1 Neon neondb connection with TLS and pooling disabled.");
  return url;
}
