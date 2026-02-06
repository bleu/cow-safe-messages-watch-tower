import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock dependencies before importing the module
vi.mock("../../src/store.js", () => ({
  messageStore: {
    getByMessageHash: vi.fn(),
    markAsPosted: vi.fn(),
    markAsExpired: vi.fn(),
    hasPendingForAddressAndChain: vi.fn(),
  },
}));

vi.mock("../../src/services/safeClient.js", () => ({
  getMessage: vi.fn(),
  isMessageConfirmed: vi.fn(),
  getSafeInfo: vi.fn(),
}));

vi.mock("../../src/services/safeEvents.js", () => ({
  deleteWebhook: vi.fn(),
}));

vi.mock("../../src/services/messageAction.js", () => ({
  performMessageConfirmedAction: vi.fn(),
}));

import { messageStore } from "../../src/store.js";
import { getMessage, isMessageConfirmed, getSafeInfo } from "../../src/services/safeClient.js";
import { deleteWebhook } from "../../src/services/safeEvents.js";
import { performMessageConfirmedAction } from "../../src/services/messageAction.js";
import { processWebhookEvent } from "../../src/queue/processor.js";

describe("Queue Processor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("processWebhookEvent", () => {
    it("should ignore non-MESSAGE_CONFIRMATION events", async () => {
      await processWebhookEvent("job-123", {
        type: "MESSAGE_CREATED",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234",
      });

      expect(messageStore.getByMessageHash).not.toHaveBeenCalled();
    });

    it("should ignore unmonitored messages", async () => {
      vi.mocked(messageStore.getByMessageHash).mockResolvedValueOnce(null);

      await processWebhookEvent("job-123", {
        type: "MESSAGE_CONFIRMATION",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234",
      });

      expect(getMessage).not.toHaveBeenCalled();
    });

    it("should skip already posted messages", async () => {
      vi.mocked(messageStore.getByMessageHash).mockResolvedValueOnce({
        messageHash: "0x1234",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        webhookId: "webhook-123",
        status: "posted",
        addedAt: new Date(),
      });

      await processWebhookEvent("job-123", {
        type: "MESSAGE_CONFIRMATION",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234",
      });

      expect(getMessage).not.toHaveBeenCalled();
    });

    it("should not perform action if message still needs confirmations", async () => {
      vi.mocked(messageStore.getByMessageHash).mockResolvedValueOnce({
        messageHash: "0x1234",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        webhookId: "webhook-123",
        status: "pending",
        addedAt: new Date(),
      });

      vi.mocked(getMessage).mockResolvedValueOnce({
        messageHash: "0x1234",
        status: "NEEDS_CONFIRMATION",
        message: {},
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 1,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
      });

      vi.mocked(getSafeInfo).mockResolvedValueOnce({
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        threshold: 2,
        owners: ["0x123", "0x456"],
        nonce: 0,
      });

      vi.mocked(isMessageConfirmed).mockReturnValueOnce(false);

      await processWebhookEvent("job-123", {
        type: "MESSAGE_CONFIRMATION",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234",
      });

      expect(performMessageConfirmedAction).not.toHaveBeenCalled();
    });

    it("should perform action, mark as posted, and delete webhook when message is confirmed", async () => {
      const mockMessage = {
        messageHash: "0x1234",
        status: "CONFIRMED" as const,
        message: {},
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 2,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
        preparedSignature: "0xsig",
      };

      vi.mocked(messageStore.getByMessageHash).mockResolvedValueOnce({
        messageHash: "0x1234",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        webhookId: "webhook-123",
        status: "pending",
        addedAt: new Date(),
      });

      vi.mocked(getMessage).mockResolvedValueOnce(mockMessage);
      vi.mocked(getSafeInfo).mockResolvedValueOnce({
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        threshold: 2,
        owners: ["0x123", "0x456"],
        nonce: 0,
      });
      vi.mocked(isMessageConfirmed).mockReturnValueOnce(true);
      vi.mocked(performMessageConfirmedAction).mockResolvedValueOnce("0xorderuid123");
      vi.mocked(messageStore.markAsPosted).mockResolvedValueOnce({
        messageHash: "0x1234",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        webhookId: "webhook-123",
        status: "posted",
        orderUid: "0xorderuid123",
        addedAt: new Date(),
        postedAt: new Date(),
      });
      vi.mocked(messageStore.hasPendingForAddressAndChain).mockResolvedValueOnce(false);
      vi.mocked(deleteWebhook).mockResolvedValueOnce(undefined);

      await processWebhookEvent("job-123", {
        type: "MESSAGE_CONFIRMATION",
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234",
      });

      expect(performMessageConfirmedAction).toHaveBeenCalledWith({
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash: "0x1234",
        message: mockMessage,
      });
      expect(messageStore.markAsPosted).toHaveBeenCalledWith("0x1234", "0xorderuid123");
      expect(deleteWebhook).toHaveBeenCalledWith("webhook-123");
    });
  });
});
