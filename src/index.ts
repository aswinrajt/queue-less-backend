import "express-async-errors";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { log } from "./lib/log.js";
import { attachRealtime } from "./modules/realtime/hub.js";

const app = createApp();

const server = app.listen(env.port, () => {
  log("info", "QueueLess API listening", { port: env.port, env: env.nodeEnv });
});

attachRealtime(server);

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
