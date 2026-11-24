import "reflect-metadata";
import "dotenv/config";
import { parseApiEnv } from "@cinebridge/config";
import { createExpressApp } from "./app.js";
import { createApiContainer } from "./container.js";

async function main() {
  const env = parseApiEnv(process.env);
  const { container, prisma, redis, pino } = createApiContainer(env);
  const app = createExpressApp(container, env, pino);

  const server = app.listen(env.API_PORT, env.API_HOST, () => {
    pino.info({ host: env.API_HOST, port: env.API_PORT }, "CineBridge API server started");
  });

  const shutdown = async (signal: string) => {
    pino.info({ signal }, "Shutting down CineBridge API server");
    server.close(async () => {
      if (redis) {
        redis.disconnect();
      }
      if (prisma) {
        await prisma.$disconnect();
      }
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
