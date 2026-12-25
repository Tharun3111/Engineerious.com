import { runDeployMigrations } from "@/lib/deploy-migrations";

/** Runs before `next build` on Vercel (see vercel.json). A non-zero exit stops the deploy. */
export async function main(): Promise<void> {
  const ok = await runDeployMigrations({
    vercelEnv: process.env.VERCEL_ENV,
    databaseUrl: process.env.DATABASE_URL,
  });
  if (!ok) process.exitCode = 1;
}

void main();
