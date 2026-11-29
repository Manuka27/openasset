import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { isVercelDeployment, neonConnection } from "./deployment";

const globalDatabase = globalThis as typeof globalThis & { openAssetDb?: PrismaClient };

export function createDatabase(connectionString: string, options: {
  max?: number; connectionTimeoutMillis?: number; enableChannelBinding?: boolean; ssl?: { rejectUnauthorized: true };
} = {}) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, ...options }) });
}

export function database() {
  const url = process.env.DATABASE_URL;
  const hosted = isVercelDeployment() || URL.parse(url ?? "")?.hostname.endsWith(".neon.tech");
  if (hosted && process.env.VERCEL_ENV !== "production") {
    throw new Error("Database access is disabled on Vercel previews and development deployments.");
  }
  if (!globalDatabase.openAssetDb) {
    if (!url) throw new Error("Set DATABASE_URL before starting OpenAsset.");
    if (hosted && !neonConnection(url, true)) {
      throw new Error("Vercel Production requires the pooled US East 1 Neon neondb connection with TLS.");
    }
    globalDatabase.openAssetDb = createDatabase(url, hosted ? { max: 3, connectionTimeoutMillis: 10000, enableChannelBinding: true } : undefined);
  }
  return globalDatabase.openAssetDb;
}
