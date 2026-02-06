import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { postOrder, OrderCreation } from "../../src/services/cowApi.js";

describe("cowApi", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("postOrder", () => {
    const mockOrder: OrderCreation = {
      sellToken: "0x6B175474E89094C44Da98b954EesfdcdFA1e78a8",
      buyToken: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      sellAmount: "1000000000000000000",
      buyAmount: "1000000",
      validTo: 1699999999,
      appData: "0x0000000000000000000000000000000000000000000000000000000000000000",
      feeAmount: "0",
      kind: "sell",
      partiallyFillable: false,
      receiver: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
      from: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
      signature: "0xsignature",
      signingScheme: "eip1271",
    };

    it("should post order to mainnet API", async () => {
      const mockUid = "0xorderuid123";
      vi.mocked(global.fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => mockUid,
      } as Response);

      const result = await postOrder("1", mockOrder);

      expect(result).toBe(mockUid);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.cow.fi/mainnet/api/v1/orders",
        expect.objectContaining({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mockOrder),
        })
      );
    });

    it("should post order to gnosis chain API", async () => {
      const mockUid = "0xorderuid456";
      vi.mocked(global.fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => mockUid,
      } as Response);

      const result = await postOrder("100", mockOrder);

      expect(result).toBe(mockUid);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.cow.fi/xdai/api/v1/orders",
        expect.any(Object)
      );
    });

    it("should post order to sepolia API", async () => {
      const mockUid = "0xorderuid789";
      vi.mocked(global.fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => mockUid,
      } as Response);

      const result = await postOrder("11155111", mockOrder);

      expect(result).toBe(mockUid);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.cow.fi/sepolia/api/v1/orders",
        expect.any(Object)
      );
    });

    it("should post order to arbitrum API", async () => {
      const mockUid = "0xorderuidabc";
      vi.mocked(global.fetch).mockResolvedValueOnce({
        ok: true,
        json: async () => mockUid,
      } as Response);

      const result = await postOrder("42161", mockOrder);

      expect(result).toBe(mockUid);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://api.cow.fi/arbitrum_one/api/v1/orders",
        expect.any(Object)
      );
    });

    it("should throw error for unsupported chain", async () => {
      await expect(postOrder("999", mockOrder)).rejects.toThrow(
        "Unsupported chain ID: 999"
      );
    });

    it("should throw error when API returns error", async () => {
      vi.mocked(global.fetch).mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: async () => "Invalid order",
      } as Response);

      await expect(postOrder("1", mockOrder)).rejects.toThrow(
        "Failed to post order: 400 - Invalid order"
      );
    });
  });
});
