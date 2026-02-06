import { describe, it, expect } from "vitest";
import { isMessageConfirmed, SafeMessageResponse } from "../../src/services/safeClient.js";

describe("safeClient", () => {
  describe("isMessageConfirmed", () => {
    it("should return true when confirmations meet threshold", () => {
      const message: SafeMessageResponse = {
        messageHash: "0x123",
        status: "CONFIRMED",
        message: {},
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 2,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
      };

      expect(isMessageConfirmed(message, 2)).toBe(true);
    });

    it("should return true when confirmations exceed threshold", () => {
      const message: SafeMessageResponse = {
        messageHash: "0x123",
        status: "CONFIRMED",
        message: {},
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 3,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
      };

      expect(isMessageConfirmed(message, 2)).toBe(true);
    });

    it("should return false when confirmations are below threshold", () => {
      const message: SafeMessageResponse = {
        messageHash: "0x123",
        status: "NEEDS_CONFIRMATION",
        message: {},
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 1,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
      };

      expect(isMessageConfirmed(message, 2)).toBe(false);
    });

    it("should return false when no confirmations", () => {
      const message: SafeMessageResponse = {
        messageHash: "0x123",
        status: "NEEDS_CONFIRMATION",
        message: {},
        creationTimestamp: 0,
        modifiedTimestamp: 0,
        confirmationsSubmitted: 0,
        confirmationsRequired: 2,
        proposedBy: { value: "0x123" },
        confirmations: [],
      };

      expect(isMessageConfirmed(message, 2)).toBe(false);
    });
  });
});
