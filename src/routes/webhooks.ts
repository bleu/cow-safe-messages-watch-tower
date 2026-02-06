import { Router, Request, Response } from "express";
import { SafeMessageEvent } from "../types.js";
import { addWebhookJob } from "../queue/index.js";

const router = Router();

router.post("/safe", async (req: Request, res: Response) => {
  const event = req.body as SafeMessageEvent;

  console.log(
    `[Webhook] Received event: ${event.type} for ${event.address} on chain ${event.chainId}`
  );

  // Add job to queue for async processing
  try {
    await addWebhookJob({
      type: event.type,
      address: event.address,
      chainId: event.chainId,
      messageHash: event.messageHash,
    });
  } catch (error) {
    console.error("[Webhook] Failed to add job to queue:", error);
    // Still respond 202 - we don't want Safe Events to retry immediately
  }

  // Respond immediately
  res.status(202).send();
});

export default router;
