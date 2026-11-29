import "dotenv/config";
import { defineConfig } from "prisma/config";
import { isVercelDeployment, neonConnection } from "./src/lib/deployment";

const url = process.env.DATABASE_URL ?? "";
const isNeon = URL.parse(url)?.hostname.endsWith(".neon.tech");
const neonOperator = process.env.OPENASSET_NEON_MIGRATION === "1";
const allowed = !isVercelDeployment() && (neonOperator ? Boolean(neonConnection(url, false)) : !isNeon);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: { url: allowed ? url : "" },
});
