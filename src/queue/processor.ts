import { messageStore } from "../store.js";
import { getMessage, isMessageConfirmed, getSafeInfo } from "../services/safeClient.js";
import { deleteWebhook } from "../services/safeEvents.js";
import { performMessageConfirmedAction } from "../services/messageAction.js";

// Job data interface
export interface WebhookJobData {
  type: string;
  address: string;
  chainId: string;
  messageHash: string;
}

// Helper to check and delete webhook if no other pending messages exist
export async function maybeDeleteWebhook(
  webhookId: string,
  address: string,
  chainId: string,
  excludeMessageHash: string
): Promise<boolean> {
  if (webhookId === "none") {
    return false;
  }

  const hasOtherPending = await messageStore.hasPendingForAddressAndChain(
    address,
    chainId,
    excludeMessageHash
  );

  if (!hasOtherPending) {
    await deleteWebhook(webhookId);
    console.log(`[Worker] Webhook ${webhookId} deleted (no other pending messages)`);
    return true;
  } else {
    console.log(
      `[Worker] Keeping webhook ${webhookId} (other pending messages exist for this address/chain)`
    );
    return false;
  }
}

// Process webhook events - exported for testing
export async function processWebhookEvent(
  jobId: string,
  data: WebhookJobData
): Promise<void> {
  const { type, address, chainId, messageHash } = data;

  console.log(`[Worker] Processing job ${jobId}: ${type} for ${address} on chain ${chainId}`);

  // Only process MESSAGE_CONFIRMATION events
  if (type !== "MESSAGE_CONFIRMATION") {
    console.log(`[Worker] Ignoring event type: ${type}`);
    return;
  }

  // Check if this message is being monitored
  const monitoredMessage = await messageStore.getByMessageHash(messageHash);
  if (!monitoredMessage) {
    console.log(`[Worker] Message ${messageHash} is not monitored, ignoring`);
    return;
  }

  // Skip if already posted or expired
  if (monitoredMessage.status === "posted") {
    console.log(`[Worker] Message ${messageHash} already posted, skipping`);
    return;
  }

  if (monitoredMessage.status === "expired") {
    console.log(`[Worker] Message ${messageHash} is expired, skipping`);
    return;
  }

  // Check if message has expired
  if (monitoredMessage.expiresAt && monitoredMessage.expiresAt < new Date()) {
    console.log(`[Worker] Message ${messageHash} has expired, marking as expired`);
    await messageStore.markAsExpired(messageHash);
    await maybeDeleteWebhook(monitoredMessage.webhookId, address, chainId, messageHash);
    return;
  }

  // Fetch message details and Safe info from Safe API
  const [message, safeInfo] = await Promise.all([
    getMessage(chainId, messageHash),
    getSafeInfo(chainId, address),
  ]);

  // Check if fully confirmed using threshold from Safe info
  if (!isMessageConfirmed(message, safeInfo.threshold)) {
    console.log(
      `[Worker] Message ${messageHash} still needs confirmations (${message.confirmationsSubmitted}/${safeInfo.threshold})`
    );
    return;
  }

  console.log(`[Worker] Message ${messageHash} is now fully confirmed`);

  // Perform the action (post order to CoW Protocol)
  const orderUid = await performMessageConfirmedAction({
    address,
    chainId,
    messageHash,
    message,
  });

  // Mark as posted in the database
  await messageStore.markAsPosted(messageHash, orderUid);
  console.log(`[Worker] Message ${messageHash} marked as posted with order UID: ${orderUid}`);

  // Delete the webhook if no other pending messages exist
  await maybeDeleteWebhook(monitoredMessage.webhookId, address, chainId, messageHash);
}
