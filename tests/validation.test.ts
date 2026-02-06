import { describe, it, expect } from "vitest";
import {
  ethereumAddress,
  messageHash,
  chainId,
  registerMessageSchema,
  deleteMessageSchema,
} from "../src/validation.js";

describe("Validation Schemas", () => {
  describe("ethereumAddress", () => {
    it("should accept valid ethereum addresses", () => {
      const validAddresses = [
        "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        "0x0000000000000000000000000000000000000000",
        "0xffffffffffffffffffffffffffffffffffffffff",
        "0xABCDEF1234567890ABCDEF1234567890ABCDEF12",
      ];

      for (const address of validAddresses) {
        expect(ethereumAddress.safeParse(address).success).toBe(true);
      }
    });

    it("should reject invalid ethereum addresses", () => {
      const invalidAddresses = [
        "",
        "0x",
        "0x123",
        "742d35Cc6634C0532925a3b844Bc454e4438f44e", // missing 0x
        "0x742d35Cc6634C0532925a3b844Bc454e4438f44e00", // too long
        "0x742d35Cc6634C0532925a3b844Bc454e4438f4", // too short
        "0xGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG", // invalid chars
      ];

      for (const address of invalidAddresses) {
        expect(ethereumAddress.safeParse(address).success).toBe(false);
      }
    });
  });

  describe("messageHash", () => {
    it("should accept valid message hashes", () => {
      const validHashes = [
        "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
        "0x0000000000000000000000000000000000000000000000000000000000000000",
        "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      ];

      for (const hash of validHashes) {
        expect(messageHash.safeParse(hash).success).toBe(true);
      }
    });

    it("should reject invalid message hashes", () => {
      const invalidHashes = [
        "",
        "0x",
        "0x1234",
        "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef", // missing 0x
        "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef00", // too long
        "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcde", // too short
      ];

      for (const hash of invalidHashes) {
        expect(messageHash.safeParse(hash).success).toBe(false);
      }
    });
  });

  describe("chainId", () => {
    it("should accept valid chain IDs", () => {
      expect(chainId.safeParse("1").success).toBe(true);
      expect(chainId.safeParse("100").success).toBe(true);
      expect(chainId.safeParse("11155111").success).toBe(true);
    });

    it("should reject empty chain ID", () => {
      expect(chainId.safeParse("").success).toBe(false);
    });
  });

  describe("registerMessageSchema", () => {
    it("should accept valid register message request", () => {
      const validRequest = {
        address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        chainId: "1",
        messageHash:
          "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      };

      const result = registerMessageSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it("should reject request with missing fields", () => {
      expect(registerMessageSchema.safeParse({}).success).toBe(false);
      expect(
        registerMessageSchema.safeParse({
          address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        }).success
      ).toBe(false);
      expect(
        registerMessageSchema.safeParse({
          address: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
          chainId: "1",
        }).success
      ).toBe(false);
    });

    it("should reject request with invalid fields", () => {
      expect(
        registerMessageSchema.safeParse({
          address: "invalid",
          chainId: "1",
          messageHash:
            "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
        }).success
      ).toBe(false);
    });
  });

  describe("deleteMessageSchema", () => {
    it("should accept valid delete message request", () => {
      const validRequest = {
        messageHash:
          "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
      };

      const result = deleteMessageSchema.safeParse(validRequest);
      expect(result.success).toBe(true);
    });

    it("should reject request with missing messageHash", () => {
      expect(deleteMessageSchema.safeParse({}).success).toBe(false);
    });

    it("should reject request with invalid messageHash", () => {
      expect(
        deleteMessageSchema.safeParse({ messageHash: "invalid" }).success
      ).toBe(false);
    });
  });
});
