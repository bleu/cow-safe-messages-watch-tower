import { Queue, Worker, Job } from "bullmq";
import { getRedisConnection, closeRedisConnection } from "./connection.js";
import { processWebhookEvent, WebhookJobData } from "./processor.js";
import { startCronWorker, setupCronJobs, stopCronWorker, closeCronQueue } from "./cron.js";

export type { WebhookJobData } from "./processor.js";

// Queue name
const QUEUE_NAME = "webhook-events";

// Create the queue
let webhookQueue: Queue<WebhookJobData> | null = null;

function getWebhookQueue(): Queue<WebhookJobData> {
  if (!webhookQueue) {
    webhookQueue = new Queue<WebhookJobData>(QUEUE_NAME, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: "exponential",
          delay: 1000, // Start with 1 second, then 2s, 4s, 8s, 16s
        },
        removeOnComplete: {
          age: 24 * 3600, // Keep completed jobs for 24 hours
          count: 1000, // Keep last 1000 completed jobs
        },
        removeOnFail: {
          age: 7 * 24 * 3600, // Keep failed jobs for 7 days
        },
      },
    });
  }
  return webhookQueue;
}

// Create the worker
let worker: Worker<WebhookJobData> | null = null;

export function startWorker(): Worker<WebhookJobData> {
  if (worker) {
    return worker;
  }

  worker = new Worker<WebhookJobData>(
    QUEUE_NAME,
    async (job: Job<WebhookJobData>) => {
      await processWebhookEvent(job.id || "unknown", job.data);
    },
    {
      connection: getRedisConnection(),
      concurrency: 5, // Process up to 5 jobs concurrently
    }
  );

  worker.on("completed", (job) => {
    console.log(`[Worker] Job ${job.id} completed successfully`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[Worker] Job ${job?.id} failed with error:`, err.message);
    if (job && job.attemptsMade < (job.opts.attempts || 5)) {
      console.log(
        `[Worker] Job ${job.id} will be retried (attempt ${job.attemptsMade}/${job.opts.attempts})`
      );
    }
  });

  worker.on("error", (err) => {
    console.error("[Worker] Worker error:", err);
  });

  console.log("[Worker] Webhook worker started");
  return worker;
}

export async function stopWorker(): Promise<void> {
  if (worker) {
    await worker.close();
    worker = null;
    console.log("[Worker] Webhook worker stopped");
  }
}

// Add a job to the queue
export async function addWebhookJob(data: WebhookJobData): Promise<Job<WebhookJobData>> {
  const queue = getWebhookQueue();
  const job = await queue.add("process-webhook", data, {
    jobId: `${data.messageHash}-${Date.now()}`, // Unique job ID
  });
  console.log(`[Queue] Added job ${job.id} for message ${data.messageHash}`);
  return job;
}

// Start all workers and cron jobs
export async function startAllWorkers(): Promise<void> {
  startWorker();
  startCronWorker();
  await setupCronJobs();
}

// Graceful shutdown
export async function closeQueue(): Promise<void> {
  await stopWorker();
  await stopCronWorker();
  await closeCronQueue();
  if (webhookQueue) {
    await webhookQueue.close();
    webhookQueue = null;
  }
  await closeRedisConnection();
  console.log("[Queue] All queues and connections closed");
}
