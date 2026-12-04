import { config } from "dotenv";
import { fileURLToPath } from "node:url";
config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });
import { getEnv } from "@clipx/config";
import { createApp } from "./app.js";

const env = getEnv();
const app = createApp(env);

const server = app.listen(env.API_PORT, () => {
  console.log(`[api] listening on http://localhost:${env.API_PORT}/api/v1`);
  console.log(`[api] environment ${env.APP_ENV}, razorpay mode ${env.RAZORPAY_MODE}`);
});

const shutdown = (signal: string): void => {
  console.log(`[api] ${signal} received`);
  server.close(() => process.exit(0));
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
