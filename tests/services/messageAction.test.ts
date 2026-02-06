import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SafeMessageResponse, EIP712TypedData } from "../../src/services/safeClient.js";
import type { MessageActionContext } from "../../src/services/messageAction.js";

vi.mock("../../src/services/cowApi.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/services/cowApi.js")>();
  return {
    ...actual,
    postOrder: vi.fn(),
  };
});

import { postOrder } from "../../src/services/cowApi.js";
import { performMessageConfirmedAction } from "../../src/services/messageAction.js";

describe("messageAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("performMessageConfirmedAction", () => {
    const validOrderMessage = {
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
    };

    // Create EIP-712 typed data wrapper for order
    const createTypedDataMessage = (
      orderMessage: Record<string, unknown>
    ): EIP712TypedData => ({
      types: {
        EIP712Domain: [
          { name: "name", type: "string" },
          { name: "version", type: "string" },
          { name: "chainId", type: "uint256" },
          { name: "verifyingContract", type: "address" },
        ],
        Order: [
          { name: "sellToken", type: "address" },
          { name: "buyToken", type: "address" },
          { name: "receiver", type: "address" },
          { name: "sellAmount", type: "uint256" },
          { name: "buyAmount", type: "uint256" },
          { name: "validTo", type: "uint32" },
          { name: "appData", type: "bytes32" },
          { name: "feeAmount", type: "uint256" },
          { name: "kind", type: "string" },
          { name: "partiallyFillable", type: "bool" },
          { name: "sellTokenBalance", type: "string" },
          { name: "buyTokenBalance", type: "string" },
        ],
      },
      domain: {
        name: "Gnosis Protocol",
        version: "v2",
        chainId: 1,
        verifyingContract: "0x9008D19f58AAbD9eD0D60971565AA8510560ab41",
      },
      primaryType: "Order",
      message: orderMessage,
    });

    const createContext = (
      messageOverrides: Partial<SafeMessageResponse> = {}
    ): MessageActionContext => ({
      address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
      chainId: "1",
      messageHash: "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      message: {
        messageHash: "0x1234",
        status: "CONFIRMED",
        message: createTypedDataMessage(validOrderMessage),
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 2,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
        preparedSignature: "0xpreparedsignature",
        ...messageOverrides,
      },
    });

    it("should post order to CoW API with correct parameters", async () => {
      vi.mocked(postOrder).mockResolvedValueOnce("0xorderuid123");

      const context = createContext();
      await performMessageConfirmedAction(context);

      expect(postOrder).toHaveBeenCalledWith("1", {
        sellToken: validOrderMessage.sellToken,
        buyToken: validOrderMessage.buyToken,
        sellAmount: validOrderMessage.sellAmount,
        buyAmount: validOrderMessage.buyAmount,
        validTo: validOrderMessage.validTo,
        appData: validOrderMessage.appData,
        feeAmount: validOrderMessage.feeAmount,
        kind: validOrderMessage.kind,
        partiallyFillable: validOrderMessage.partiallyFillable,
        receiver: validOrderMessage.receiver,
        from: context.address,
        signature: "0xpreparedsignature",
        signingScheme: "eip1271",
      });
    });

    it("should throw error if preparedSignature is missing", async () => {
      const context = createContext({ preparedSignature: undefined });

      await expect(performMessageConfirmedAction(context)).rejects.toThrow(
        "Message does not have a prepared signature"
      );
    });

    it("should throw error if message is not a valid CoW order", async () => {
      const context = createContext({
        message: createTypedDataMessage({ invalid: "message" }),
      });

      await expect(performMessageConfirmedAction(context)).rejects.toThrow(
        "Message is not a valid CoW order"
      );
    });

    it("should throw error if message is a string instead of order object", async () => {
      const context = createContext({
        message: "some string message",
      });

      await expect(performMessageConfirmedAction(context)).rejects.toThrow(
        "Could not extract order from message"
      );
    });

    it("should throw error for non-Order typed data", async () => {
      const context = createContext({
        message: {
          types: {},
          domain: {},
          primaryType: "NotAnOrder",
          message: validOrderMessage,
        },
      });

      await expect(performMessageConfirmedAction(context)).rejects.toThrow(
        "Could not extract order from message"
      );
    });

    it("should include optional sellTokenBalance if present", async () => {
      vi.mocked(postOrder).mockResolvedValueOnce("0xorderuid123");

      const context = createContext({
        message: createTypedDataMessage({
          ...validOrderMessage,
          sellTokenBalance: "external",
        }),
      });

      await performMessageConfirmedAction(context);

      expect(postOrder).toHaveBeenCalledWith(
        "1",
        expect.objectContaining({
          sellTokenBalance: "external",
        })
      );
    });

    it("should include optional buyTokenBalance if present", async () => {
      vi.mocked(postOrder).mockResolvedValueOnce("0xorderuid123");

      const context = createContext({
        message: createTypedDataMessage({
          ...validOrderMessage,
          buyTokenBalance: "internal",
        }),
      });

      await performMessageConfirmedAction(context);

      expect(postOrder).toHaveBeenCalledWith(
        "1",
        expect.objectContaining({
          buyTokenBalance: "internal",
        })
      );
    });

    it("should propagate errors from postOrder", async () => {
      vi.mocked(postOrder).mockRejectedValueOnce(new Error("API error"));

      const context = createContext();

      await expect(performMessageConfirmedAction(context)).rejects.toThrow("API error");
    });
  });
});
