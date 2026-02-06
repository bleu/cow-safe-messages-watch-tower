import { describe, it, expect, vi, beforeEach } from "vitest";
import express, { Express } from "express";
import request from "supertest";

// Mock the queue
vi.mock("../../src/queue/index.js", () => ({
  addWebhookJob: vi.fn().mockResolvedValue({ id: "job-123" }),
}));

import { addWebhookJob } from "../../src/queue/index.js";
import webhooksRouter from "../../src/routes/webhooks.js";

describe("Webhooks Routes", () => {
  let app: Express;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use("/webhooks", webhooksRouter);
    vi.clearAllMocks();
  });

  describe("POST /webhooks/safe", () => {
    it("should return 202 immediately and add job to queue", async () => {
      const event = {
        type: "MESSAGE_CONFIRMATION",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      };

      const response = await request(app).post("/webhooks/safe").send(event);

      expect(response.status).toBe(202);
      expect(addWebhookJob).toHaveBeenCalledWith({
        type: event.type,
        address: event.address,
        chainId: event.chainId,
        messageHash: event.messageHash,
      });
    });

    it("should add MESSAGE_CREATED events to queue as well", async () => {
      const event = {
        type: "MESSAGE_CREATED",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      };

      const response = await request(app).post("/webhooks/safe").send(event);

      expect(response.status).toBe(202);
      expect(addWebhookJob).toHaveBeenCalledWith({
        type: event.type,
        address: event.address,
        chainId: event.chainId,
        messageHash: event.messageHash,
      });
    });

    it("should return 202 even if queue fails", async () => {
      vi.mocked(addWebhookJob).mockRejectedValueOnce(new Error("Queue error"));

      const event = {
        type: "MESSAGE_CONFIRMATION",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      };

      const response = await request(app).post("/webhooks/safe").send(event);

      expect(response.status).toBe(202);
    });
  });
});
