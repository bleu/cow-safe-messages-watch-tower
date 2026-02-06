import { describe, it, expect, vi, beforeEach } from "vitest";
import { postOrder } from "../../src/services/cowApi.js";
import { OrderBookApi } from "@cowprotocol/cow-sdk";

vi.mock("@cowprotocol/cow-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@cowprotocol/cow-sdk")>();
  const MockOrderBookApi = vi.fn();
  return {
    ...actual,
    OrderBookApi: MockOrderBookApi,
  };
});

describe("cowApi", () => {
  const mockSendOrder = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(OrderBookApi).mockImplementation(
      function () {
        return { sendOrder: mockSendOrder } as unknown as OrderBookApi;
      } as unknown as typeof OrderBookApi
    );
  });

  const mockOrder = {
    sellToken: "0x6B175474E89094C44Da98b954EesfdcdFA1e78a8",
    buyToken: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    sellAmount: "1000000000000000000",
    buyAmount: "1000000",
    validTo: 1699999999,
    appData:
      "0x0000000000000000000000000000000000000000000000000000000000000000",
    feeAmount: "0",
    kind: "sell" as const,
    partiallyFillable: false,
    receiver: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
    from: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
    signature: "0xsignature",
    signingScheme: "eip1271" as const,
  };

  describe("postOrder", () => {
    it("should post order using OrderBookApi for mainnet", async () => {
      const mockUid = "0xorderuid123";
      mockSendOrder.mockResolvedValueOnce(mockUid);

      const result = await postOrder("1", mockOrder);

      expect(result).toBe(mockUid);
      expect(OrderBookApi).toHaveBeenCalledWith({ chainId: 1 });
      expect(mockSendOrder).toHaveBeenCalledWith(mockOrder);
    });

    it("should post order using OrderBookApi for gnosis chain", async () => {
      const mockUid = "0xorderuid456";
      mockSendOrder.mockResolvedValueOnce(mockUid);

      const result = await postOrder("100", mockOrder);

      expect(result).toBe(mockUid);
      expect(OrderBookApi).toHaveBeenCalledWith({ chainId: 100 });
    });

    it("should post order using OrderBookApi for base", async () => {
      const mockUid = "0xorderuidbase";
      mockSendOrder.mockResolvedValueOnce(mockUid);

      const result = await postOrder("8453", mockOrder);

      expect(result).toBe(mockUid);
      expect(OrderBookApi).toHaveBeenCalledWith({ chainId: 8453 });
    });

    it("should post order using OrderBookApi for arbitrum", async () => {
      const mockUid = "0xorderuidarb";
      mockSendOrder.mockResolvedValueOnce(mockUid);

      const result = await postOrder("42161", mockOrder);

      expect(result).toBe(mockUid);
      expect(OrderBookApi).toHaveBeenCalledWith({ chainId: 42161 });
    });

    it("should throw error for unsupported chain", async () => {
      await expect(postOrder("999", mockOrder)).rejects.toThrow(
        "Unsupported chain ID: 999"
      );
    });

    it("should propagate errors from OrderBookApi", async () => {
      mockSendOrder.mockRejectedValueOnce(new Error("Order validation failed"));

      await expect(postOrder("1", mockOrder)).rejects.toThrow(
        "Order validation failed"
      );
    });
  });
});
