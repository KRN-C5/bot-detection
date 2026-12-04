import EmbeddedPostgres from "embedded-postgres";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const dataDir = resolve(process.cwd(), ".data/postgres");
const port = Number(process.env.LOCAL_POSTGRES_PORT ?? 5432);
const user = "clipx";
const password = "clipx";

if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user,
  password,
  port,
  persistent: true,
  onLog: (message: string) => console.log(`[postgres] ${message}`),
});

async function main(): Promise<void> {
  const initialised = existsSync(resolve(dataDir, "PG_VERSION"));
  if (!initialised) {
    await pg.initialise();
  }
  await pg.start();

  try {
    await pg.createDatabase("clipx");
    console.log("[postgres] created database clipx");
  } catch {
    console.log("[postgres] database clipx already exists");
  }

  console.log(`[postgres] listening on 127.0.0.1:${port}`);
  console.log(`[postgres] DATABASE_URL=postgresql://${user}:${password}@127.0.0.1:${port}/clipx?schema=public`);

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[postgres] ${signal} received, stopping`);
    await pg.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  // Keep the process alive while the embedded server runs.
  await new Promise<void>(() => undefined);
}

main().catch((error: unknown) => {
  console.error("[postgres] failed to start", error);
  process.exit(1);
});
