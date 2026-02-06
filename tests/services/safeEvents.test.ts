import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Set environment variables before importing the module
vi.stubEnv("SAFE_EVENTS_USERNAME", "test-user");
vi.stubEnv("SAFE_EVENTS_PASSWORD", "test-password");

const { createWebhook, deleteWebhook, resetTokenCache } = await import(
  "../../src/services/safeEvents.js"
);

describe("safeEvents", () => {
  const originalFetch = global.fetch;

  // Create a mock JWT token with exp claim (1 hour from now)
  const mockExpiry = Math.floor(Date.now() / 1000) + 3600;
  const mockPayload = { sub: "test-user", exp: mockExpiry };
  const mockJwtToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify(mockPayload)).toString("base64url")}.mock-signature`;

  const mockTokenResponse = {
    access_token: mockJwtToken,
    token_type: "bearer",
  };

  beforeEach(() => {
    global.fetch = vi.fn();
    vi.clearAllMocks();
    resetTokenCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("createWebhook", () => {
    it("should authenticate and create webhook with correct parameters", async () => {
      const mockWebhookResponse = {
        id: "webhook-123",
        description: "Watch Tower - 0x742d35cc6634c0532925a3b844bc454e4438f44e on chain 1",
        url: "https://test.example.com/webhooks/safe",
        isActive: true,
        chains: [1],
        addresses: ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
        events: ["MESSAGE_CREATED", "MESSAGE_CONFIRMATION"],
      };

      // Mock login endpoint, then webhook endpoint
      vi.mocked(global.fetch)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockTokenResponse,
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockWebhookResponse,
        } as Response);

      const result = await createWebhook(
        "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        "1",
        "https://test.example.com/webhooks/safe"
      );

      expect(result).toEqual(mockWebhookResponse);

      // Verify login was called
      expect(global.fetch).toHaveBeenNthCalledWith(
        1,
        "https://safe-auth.safe.global/api/v1/users/login",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
        })
      );

      // Verify webhook creation was called with Bearer token
      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        "https://safe-auth.safe.global/api/v1/webhooks",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "Content-Type": "application/json",
            Authorization: `Bearer ${mockJwtToken}`,
          }),
          body: expect.stringContaining('"events":["SEND_MESSAGES","SEND_CONFIRMATIONS"]'),
        })
      );
    });

    it("should throw error when API returns error", async () => {
      // Mock successful login, then failed webhook creation
      vi.mocked(global.fetch)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockTokenResponse,
        } as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: async () => "Internal server error",
        } as Response);

      await expect(
        createWebhook(
          "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
          "1",
          "https://test.example.com/webhooks/safe"
        )
      ).rejects.toThrow("Failed to create webhook: 500 - Internal server error");
    });
  });

  describe("deleteWebhook", () => {
    it("should delete webhook successfully", async () => {
      // Mock login endpoint, then delete endpoint
      vi.mocked(global.fetch)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockTokenResponse,
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
        } as Response);

      await expect(deleteWebhook("webhook-123")).resolves.toBeUndefined();

      expect(global.fetch).toHaveBeenNthCalledWith(
        2,
        "https://safe-auth.safe.global/api/v1/webhooks/webhook-123",
        expect.objectContaining({
          method: "DELETE",
          headers: { Authorization: `Bearer ${mockJwtToken}` },
        })
      );
    });

    it("should not throw error when webhook not found (404)", async () => {
      vi.mocked(global.fetch)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockTokenResponse,
        } as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          text: async () => "Not found",
        } as Response);

      await expect(deleteWebhook("webhook-123")).resolves.toBeUndefined();
    });

    it("should throw error for other error statuses", async () => {
      vi.mocked(global.fetch)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockTokenResponse,
        } as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: async () => "Internal server error",
        } as Response);

      await expect(deleteWebhook("webhook-123")).rejects.toThrow(
        "Failed to delete webhook: 500 - Internal server error"
      );
    });
  });
});
