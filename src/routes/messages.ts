import { Router, Request, Response } from "express";
import { messageStore } from "../store.js";
import { createWebhook, deleteWebhook } from "../services/safeEvents.js";
import { getMessage, isMessageConfirmed, extractExpirationFromMessage, getSafeInfo } from "../services/safeClient.js";
import { performMessageConfirmedAction } from "../services/messageAction.js";
import {
  validate,
  registerMessageSchema,
  deleteMessageSchema,
  RegisterMessageBody,
  DeleteMessageBody,
} from "../validation.js";

const router = Router();

const WEBHOOK_URL = process.env.WEBHOOK_URL;

router.get("/", async (_req: Request, res: Response) => {
  const messages = await messageStore.getAll();
  res.json({ messages });
});

router.post(
  "/",
  validate(registerMessageSchema),
  async (req: Request<unknown, unknown, RegisterMessageBody>, res: Response) => {
    const { address, chainId, messageHash } = req.body;

    if (!WEBHOOK_URL) {
      res.status(500).json({ error: "WEBHOOK_URL environment variable is not set" });
      return;
    }

    const existing = await messageStore.getByMessageHash(messageHash);
    if (existing) {
      res.status(409).json({ error: "Message already monitored" });
      return;
    }

    try {
      const [message, safeInfo] = await Promise.all([
        getMessage(chainId, messageHash),
        getSafeInfo(chainId, address),
      ]);

      // Extract expiration from the order
      const expiresAt = extractExpirationFromMessage(message.message);

      if (isMessageConfirmed(message, safeInfo.threshold)) {
        console.log(
          `[Messages] Message ${messageHash} already confirmed, performing action immediately`
        );

        const orderUid = await performMessageConfirmedAction({
          address,
          chainId,
          messageHash,
          message,
        });

        // Add to database and mark as posted (no webhook needed)
        await messageStore.add(address, chainId, messageHash, "none", expiresAt || undefined);
        await messageStore.markAsPosted(messageHash, orderUid);

        res.status(200).json({
          status: "already_confirmed",
          orderUid,
          confirmationsSubmitted: message.confirmationsSubmitted,
          confirmationsRequired: safeInfo.threshold,
        });
        return;
      }

      // Check if we already have a webhook for this address/chain
      const existingPending = await messageStore.getPendingByAddressAndChain(address, chainId);
      let webhookId: string;

      if (existingPending.length > 0 && existingPending[0].webhookId !== "none") {
        // Reuse existing webhook
        webhookId = existingPending[0].webhookId;
        console.log(
          `[Messages] Reusing existing webhook ${webhookId} for address ${address} on chain ${chainId}`
        );
      } else {
        // Create new webhook
        const webhook = await createWebhook(address, chainId, WEBHOOK_URL);
        webhookId = webhook.id;
        console.log(`[Messages] Created new webhook ${webhookId} for address ${address} on chain ${chainId}`);
      }

      const entry = await messageStore.add(address, chainId, messageHash, webhookId, expiresAt || undefined);

      console.log(
        `[Messages] Subscribed to webhook for message ${messageHash} (${message.confirmationsSubmitted}/${safeInfo.threshold} confirmations)${expiresAt ? `, expires at ${expiresAt.toISOString()}` : ""}`
      );

      res.status(201).json(entry);
    } catch (error) {
      console.error("Failed to register message:", error);
      res.status(500).json({ error: "Failed to register message for monitoring" });
    }
  }
);

router.delete(
  "/",
  validate(deleteMessageSchema),
  async (req: Request<unknown, unknown, DeleteMessageBody>, res: Response) => {
    const { messageHash } = req.body;

    const entry = await messageStore.getByMessageHash(messageHash);
    if (!entry) {
      res.status(404).json({ error: "Message not found" });
      return;
    }

    try {
      // Check if there are other pending messages for this address/chain before deleting webhook
      const hasOtherPending = await messageStore.hasPendingForAddressAndChain(
        entry.address,
        entry.chainId,
        messageHash
      );

      if (!hasOtherPending && entry.webhookId !== "none") {
        await deleteWebhook(entry.webhookId);
        console.log(`[Messages] Deleted webhook ${entry.webhookId} (no other pending messages)`);
      } else if (hasOtherPending) {
        console.log(
          `[Messages] Keeping webhook ${entry.webhookId} (other pending messages exist for this address/chain)`
        );
      }

      await messageStore.remove(messageHash);
      res.status(200).json({ message: "Message removed" });
    } catch (error) {
      console.error("Failed to delete message:", error);
      res.status(500).json({ error: "Failed to remove message" });
    }
  }
);

export default router;
