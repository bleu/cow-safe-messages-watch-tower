import express from "express";
import swaggerUi from "swagger-ui-express";
import { initDb } from "./db/index.js";
import { swaggerDocument } from "./swagger.js";
import messagesRouter from "./routes/messages.js";
import webhooksRouter from "./routes/webhooks.js";
import { startAllWorkers, closeQueue } from "./queue/index.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/messages", messagesRouter);
app.use("/webhooks", webhooksRouter);

async function main() {
  await initDb();

  // Start all workers (webhook processor + cron jobs)
  await startAllWorkers();

  const server = app.listen(PORT, () => {
    console.log(`Safe Messages Watch Tower running on port ${PORT}`);
    console.log(`Swagger docs available at http://localhost:${PORT}/docs`);
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);

    server.close(async () => {
      console.log("HTTP server closed");
      await closeQueue();
      process.exit(0);
    });

    // Force shutdown after 30 seconds
    setTimeout(() => {
      console.error("Forced shutdown after timeout");
      process.exit(1);
    }, 30000);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
