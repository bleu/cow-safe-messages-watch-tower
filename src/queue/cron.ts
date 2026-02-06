import { Queue, Worker, Job } from "bullmq";
import { getRedisConnection } from "./connection.js";
import { refreshToken, deleteWebhook } from "../services/safeEvents.js";
import { messageStore } from "../store.js";
import { getMessage, isMessageConfirmed, getSafeInfo } from "../services/safeClient.js";
import { performMessageConfirmedAction } from "../services/messageAction.js";
import { maybeDeleteWebhook } from "./processor.js";

const CRON_QUEUE_NAME = "cron-jobs";

// Job types
type CronJobType = "refresh-token" | "check-pending-messages" | "cleanup-expired-messages";

interface CronJobData {
  type: CronJobType;
}

// Create the cron queue
let cronQueue: Queue<CronJobData> | null = null;
let cronWorker: Worker<CronJobData> | null = null;

function getCronQueue(): Queue<CronJobData> {
  if (!cronQueue) {
    cronQueue = new Queue<CronJobData>(CRON_QUEUE_NAME, {
      connection: getRedisConnection(),
    });
  }
  return cronQueue;
}

// Process cron jobs
async function processCronJob(job: Job<CronJobData>): Promise<void> {
  const { type } = job.data;

  switch (type) {
    case "refresh-token":
      await handleTokenRefresh();
      break;
    case "check-pending-messages":
      await handleCheckPendingMessages();
      break;
    case "cleanup-expired-messages":
      await handleCleanupExpiredMessages();
      break;
    default:
      console.log(`[Cron] Unknown job type: ${type}`);
  }
}

async function handleTokenRefresh(): Promise<void> {
  console.log("[Cron] Refreshing Safe Events API token...");
  try {
    await refreshToken();
    console.log("[Cron] Token refreshed successfully");
  } catch (error) {
    console.error("[Cron] Failed to refresh token:", error);
    throw error; // Let BullMQ handle retry
  }
}

async function handleCheckPendingMessages(): Promise<void> {
  console.log("[Cron] Checking pending messages...");

  try {
    const pendingMessages = await messageStore.getPending();

    if (pendingMessages.length === 0) {
      console.log("[Cron] No pending messages to check");
      return;
    }

    console.log(`[Cron] Found ${pendingMessages.length} pending messages to check`);

    for (const monitoredMessage of pendingMessages) {
      try {
        // Skip expired messages (they'll be handled by the cleanup job)
        if (monitoredMessage.expiresAt && monitoredMessage.expiresAt < new Date()) {
          console.log(`[Cron] Skipping expired message ${monitoredMessage.messageHash}`);
          continue;
        }

        const [message, safeInfo] = await Promise.all([
          getMessage(monitoredMessage.chainId, monitoredMessage.messageHash),
          getSafeInfo(monitoredMessage.chainId, monitoredMessage.address),
        ]);

        if (!isMessageConfirmed(message, safeInfo.threshold)) {
          console.log(
            `[Cron] Message ${monitoredMessage.messageHash} still needs confirmations (${message.confirmationsSubmitted}/${safeInfo.threshold})`
          );
          continue;
        }

        console.log(`[Cron] Message ${monitoredMessage.messageHash} is now fully confirmed`);

        // Perform the action (post order to CoW Protocol)
        const orderUid = await performMessageConfirmedAction({
          address: monitoredMessage.address,
          chainId: monitoredMessage.chainId,
          messageHash: monitoredMessage.messageHash,
          message,
        });

        // Mark as posted in the database
        await messageStore.markAsPosted(monitoredMessage.messageHash, orderUid);
        console.log(
          `[Cron] Message ${monitoredMessage.messageHash} marked as posted with order UID: ${orderUid}`
        );

        // Delete the webhook if no other pending messages exist
        await maybeDeleteWebhook(
          monitoredMessage.webhookId,
          monitoredMessage.address,
          monitoredMessage.chainId,
          monitoredMessage.messageHash
        );
      } catch (error) {
        console.error(
          `[Cron] Error processing message ${monitoredMessage.messageHash}:`,
          error
        );
        // Continue with next message
      }
    }
  } catch (error) {
    console.error("[Cron] Error checking pending messages:", error);
    throw error;
  }
}

async function handleCleanupExpiredMessages(): Promise<void> {
  console.log("[Cron] Cleaning up expired messages...");

  try {
    const expiredMessages = await messageStore.getExpired();

    if (expiredMessages.length === 0) {
      console.log("[Cron] No expired messages to clean up");
      return;
    }

    console.log(`[Cron] Found ${expiredMessages.length} expired messages to clean up`);

    // Group by address/chain to handle webhooks efficiently
    const groupedByAddressChain = new Map<string, typeof expiredMessages>();
    for (const msg of expiredMessages) {
      const key = `${msg.address.toLowerCase()}-${msg.chainId}`;
      const existing = groupedByAddressChain.get(key) || [];
      existing.push(msg);
      groupedByAddressChain.set(key, existing);
    }

    for (const [key, messages] of groupedByAddressChain) {
      console.log(`[Cron] Processing ${messages.length} expired messages for ${key}`);

      // Mark all expired messages as expired
      for (const msg of messages) {
        try {
          await messageStore.markAsExpired(msg.messageHash);
          console.log(`[Cron] Marked message ${msg.messageHash} as expired`);
        } catch (error) {
          console.error(`[Cron] Error marking message ${msg.messageHash} as expired:`, error);
        }
      }

      // Check if there are any remaining pending messages for this address/chain
      const [address, chainId] = key.split("-");
      const webhookId = messages[0].webhookId;

      if (webhookId && webhookId !== "none") {
        const hasPending = await messageStore.hasPendingForAddressAndChain(address, chainId);

        if (!hasPending) {
          try {
            await deleteWebhook(webhookId);
            console.log(
              `[Cron] Deleted webhook ${webhookId} for ${address} on chain ${chainId} (all messages expired)`
            );
          } catch (error) {
            console.error(`[Cron] Error deleting webhook ${webhookId}:`, error);
          }
        } else {
          console.log(
            `[Cron] Keeping webhook ${webhookId} for ${address} on chain ${chainId} (other pending messages exist)`
          );
        }
      }
    }
  } catch (error) {
    console.error("[Cron] Error cleaning up expired messages:", error);
    throw error;
  }
}

export function startCronWorker(): Worker<CronJobData> {
  if (cronWorker) {
    return cronWorker;
  }

  cronWorker = new Worker<CronJobData>(CRON_QUEUE_NAME, processCronJob, {
    connection: getRedisConnection(),
    concurrency: 1, // Process cron jobs one at a time
  });

  cronWorker.on("completed", (job) => {
    console.log(`[Cron] Job ${job.data.type} completed successfully`);
  });

  cronWorker.on("failed", (job, err) => {
    console.error(`[Cron] Job ${job?.data.type} failed with error:`, err.message);
  });

  cronWorker.on("error", (err) => {
    console.error("[Cron] Worker error:", err);
  });

  console.log("[Cron] Cron worker started");
  return cronWorker;
}

export async function setupCronJobs(): Promise<void> {
  const queue = getCronQueue();

  // Remove any existing repeatable jobs first
  const existingJobs = await queue.getRepeatableJobs();
  for (const job of existingJobs) {
    await queue.removeRepeatableByKey(job.key);
  }

  // Token refresh: every 30 minutes
  await queue.add(
    "refresh-token",
    { type: "refresh-token" },
    {
      repeat: {
        pattern: "*/30 * * * *", // Every 30 minutes
      },
      jobId: "refresh-token",
    }
  );
  console.log("[Cron] Scheduled token refresh job (every 30 minutes)");

  // Check pending messages: every 10 minutes
  await queue.add(
    "check-pending-messages",
    { type: "check-pending-messages" },
    {
      repeat: {
        pattern: "*/10 * * * *", // Every 10 minutes
      },
      jobId: "check-pending-messages",
    }
  );
  console.log("[Cron] Scheduled pending messages check job (every 10 minutes)");

  // Cleanup expired messages: every 5 minutes
  await queue.add(
    "cleanup-expired-messages",
    { type: "cleanup-expired-messages" },
    {
      repeat: {
        pattern: "*/5 * * * *", // Every 5 minutes
      },
      jobId: "cleanup-expired-messages",
    }
  );
  console.log("[Cron] Scheduled expired messages cleanup job (every 5 minutes)");
}

export async function stopCronWorker(): Promise<void> {
  if (cronWorker) {
    await cronWorker.close();
    cronWorker = null;
    console.log("[Cron] Cron worker stopped");
  }
}

export async function closeCronQueue(): Promise<void> {
  await stopCronWorker();
  if (cronQueue) {
    await cronQueue.close();
    cronQueue = null;
    console.log("[Cron] Cron queue closed");
  }
}
