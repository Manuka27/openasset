# OpenAsset deployment on Vercel and Neon

Step 86 prepares a personal learning demo on Vercel Hobby and Neon Free. The cloud database starts empty. The WSL application, Compose database, and local `.env` keep their existing settings. [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)

Vercel hosts the Next.js app, and Neon stores its records. Think of Vercel as the Power Apps environment and Neon as its separate data source. Local database එක වෙනස් වෙන්නේ නැහැ. Cloud demo එකට වෙනම database connection එකක් තියෙනවා.

## 1. Confirm the target before connecting

| Setting | Expected target |
| --- | --- |
| GitHub repository | `Manuka27/openasset` |
| Vercel production branch | `main`, after the prepared source is reviewed and published |
| Neon project | `openasset-staging` |
| Neon branch | `production` within that demo project |
| Neon database | `neondb` |
| Region | Neon AWS US East 1 and Vercel `iad1` |

In the Neon dashboard, open **Connect** and verify the project, branch, database, and role. A pooled hostname contains `-pooler` before the region. A direct hostname omits `-pooler`. Confirm the endpoints refer to the same Neon branch and keep the SSL options from Neon. The local operator commands verify URL format, region, database, and endpoint type. The dashboard selection establishes which Neon project and branch you are authorizing. [Neon Prisma connection guide](https://github.com/neondatabase/website/blob/main/content/docs/guides/prisma.md) · [Vercel regions](https://vercel.com/docs/regions)

## 2. Set Production environment variables after approval

In Vercel, select the Next.js framework preset, the repository root, Node.js **24.x**, and the `main` production branch. Keep Vercel system environment variables exposed so the runtime can identify its deployment environment. `vercel.json` selects `iad1`, runs `npm ci`, and runs `npm run build`. The build runs `prisma generate` via `prebuild`. Vercel runs Next.js directly through its framework integration. The `npm start` command remains available for self-hosted and local checks. [Vercel build settings](https://vercel.com/docs/builds/configure-a-build) · [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables)

Go to **Project → Settings → Environment Variables**. Select **Production only** for all three variables. Mark the database URL and auth secret **Sensitive**. [Vercel sensitive variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

| Name | Where the value comes from |
| --- | --- |
| `DATABASE_URL` | Neon’s pooled URL for the intended `neondb` branch. Use a runtime role limited to application reads and writes when you have provisioned one. |
| `BETTER_AUTH_URL` | The one canonical HTTPS origin shown under Vercel Domains. Enter the origin only, without a path, and sign in through that hostname. |
| `BETTER_AUTH_SECRET` | Generate a unique random value with `openssl rand -hex 32` in a private terminal. Save it directly in Vercel and keep it stable across deployments. |

Keep the direct URL with the operator. The private CLI prompts accept it in memory and pass it only to the requested operation. There is no direct URL variable to add on Vercel. Keep the local Compose values, demo passwords, test variables, and `BETTER_AUTH_TRUSTED_ORIGINS` out of the project settings. Keep these secrets out of Git, chat, and any `NEXT_PUBLIC_` variable.

**Preview isolation.** Leave the three production values unassigned to Preview and Development. The runtime blocks database calls on Vercel previews and refuses Neon access when Vercel metadata is missing. Prisma CLI configuration clears the datasource on Vercel, and the operator commands refuse to run there. Previews can render static screens and check the build. Use local or CI disposable PostgreSQL for authenticated workflow tests. Preview Branch එකට production database credentials දෙන්න එපා.

## 3. Verify the Neon migration checkpoint

For the OpenAsset demo, both reviewed migrations are already applied on `openasset-staging` → `production` → `neondb`. Continue to the release review in section 5. The setup below documents the process for a fresh database.

Run these commands from the project root in a private local terminal, using the reviewed source. The new Neon target is the only intended target for these commands. No step here requires changing `.env`.

```sh
npm ci
npx --no-install prisma generate
npm run db:neon -- status
```

1. Confirm the selected `neondb` has an empty application schema in Neon's Tables view. Copy the direct connection string from the confirmed Neon dashboard selection with **Connection pooling off**. Paste it only into the hidden prompt. Type the displayed `status` command confirmation with the reviewed endpoint and database. An empty database should report pending migrations and the status command may exit nonzero. Unexpected tables, history, or an unexpected target need review before proceeding.
2. After approving the schema change, run `npm run db:neon -- deploy`. Enter the direct URL again and type the displayed `deploy` confirmation. The command runs `prisma migrate deploy` using that connection only. It reports migration names and approved status lines without printing raw connection errors. Check that `20261126080258_init` and `20261126110000_employee_and_assignment_lifecycle` apply successfully. `prisma migrate dev`, `db push`, resets and seeds belong outside this procedure.
3. Run `npm run db:neon -- status` again. Expect Prisma to report the schema up to date. Resolve a failure before enabling the Vercel deployment. [Prisma production migration guidance](https://www.prisma.io/docs/orm/v7/prisma-client/deployment/deploy-database-changes-with-prisma-migrate)

### Read-only connection troubleshooting

- A direct US East 1 endpoint may include a cell label such as `c-16`. Keep the full hostname and confirm it against the `openasset-staging` → `production` → `neondb` selection in Neon Connect. Use the `neondb_owner` role for the initial administrative check. [Neon cell identifiers](https://neon.com/blog/may-june-recap)
- Check DNS and TCP reachability to port 5432 before changing credentials. Distinguish a certificate or channel-binding failure from a rejected login. Verify the client socket's certificate and hostname because a server-side PostgreSQL SSL statistic describes the server's own connection through the proxy. Keep TLS verification enabled and use the hidden terminal prompt for the current URL. [Neon security overview](https://github.com/neondatabase/website/blob/main/content/docs/security/security-overview.md) · [Neon connection errors](https://github.com/neondatabase/website/blob/main/content/docs/connect/connection-errors.md)
- A useful verification report includes only the endpoint, database and role, verified TLS, table counts, and migration status. Keep passwords, URLs and raw client errors out of the report.

## 4. Create the first administrator privately

The demo database already has its initial administrator. A separate read-only check verified one administrator, one linked Better Auth credential, and zero demo or inventory records. The procedure below applies when establishing a fresh database.

Start with `npm run admin:bootstrap -- neon --check` in a private local terminal. Paste the verified direct URL into the hidden prompt and confirm the displayed endpoint and database. The command uses verified TLS and a read-only transaction to check database and role identity, table permissions, and User and Account counts. Both counts must be zero for a first administrator.

After separate approval, use `npm run admin:bootstrap -- neon`. The command repeats the preflight, then asks for the administrator’s name, email, and password through hidden prompts. Use a unique password from your password manager. The command creates the administrator and Better Auth credential together in a serializable transaction and refuses a repeat. The Users screen can manage later accounts.

If bootstrap fails, keep the reported phase and code, such as `credential/P2028`. The code is safe to share. Check the User and Account counts before authorizing a retry, especially after an ambiguous connection failure.

The bootstrap creates only the first named administrator. Public signup stays disabled. The existing demo seed remains restricted to opt-in local development, and no build or hosted command runs it. Local demo records and accounts stay in WSL.

## 5. Deploy and verify after approval

1. Review the staged release on `feature/vercel-neon-deployment`. After approval, commit and push that branch and open a pull request into `main` once authorized. Verify both the feature push and pull request CI checks before requesting merge approval. Verify `main` CI after merging.
2. Import or link the GitHub repository under the personal Vercel Hobby account after deployment is approved. An import can trigger the first deployment. Select the settings in section 2. Use the canonical Production domain for `BETTER_AUTH_URL` and scope all three variables to Production. Redeploy the reviewed revision if the production domain or variables change. [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json) · [Vercel variable scopes](https://vercel.com/docs/environment-variables)
3. Open the canonical HTTPS `/login` URL. Confirm anonymous dashboard access redirects to login. Sign in with the new hosted account, reload, open Dashboard, Assets, and Assignments, and sign out. Use fictional records for the demo. Hosted Neon connectivity, TLS negotiation, and Vercel deployment behavior still need this later smoke test.
4. Before future schema changes, check the Neon project's restore window and rehearse a restore to a separate branch. Review the SQL and retain a private backup when appropriate. A Vercel rollback changes the app revision. Restore or repair the database separately if a migration caused a data issue. [Neon branching and restore](https://neon.com/docs/introduction/branching)

For future updates, develop locally, run the tests, commit to a feature branch, and push for PR review. Wait for GitHub CI, then merge and deploy the reviewed revision with approval. For schema changes, inspect the SQL, rehearse it on a disposable database, and use the verified direct Neon endpoint for the approved migration. Keep the old app revision compatible during the rollout where practical. Monitor Vercel build and function usage plus Neon compute, storage, and network usage. Keep the project on its free plans and allow for an initial connection delay after Neon compute suspends. [Vercel Hobby usage](https://vercel.com/docs/plans/hobby) · [Neon Free monitoring](https://neon.com/blog/how-to-make-the-most-of-neons-free-plan)

## Release notes

- Step 86 passed Prisma generation and validation, TypeScript, ESLint, credential-free Preview and Production builds, and all 14 tests. PostgreSQL integration used a disposable schema-only copy. Local tests also verified the Prisma target guards and hidden migration and administrator prompts. Neon and hosted Vercel remain untested.
- Railway’s root configuration is archived in [railway.toml](archive/railway.toml) alongside the [historical Railway guide](archive/RAILWAY_DEPLOYMENT.md). The repository root no longer contains its pre-deploy hook. Existing GitHub CI continues to use disposable PostgreSQL.
- Prisma CLI, Client, and the PostgreSQL adapter remain at `7.10.1`. The scoped Effect `3.22.1` override remains in the lockfile. The previous production audit found zero vulnerabilities. The full audit reported seven moderate development entries tied to `minimatch`. [Effect advisory](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw)
