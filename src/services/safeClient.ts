import SafeApiKitImport from "@safe-global/api-kit";
import { getAddress } from "viem";

const SAFE_API_KEY = process.env.SAFE_API_KEY;

const SafeApiKit = SafeApiKitImport as unknown as new (config: {
  chainId: bigint;
  txServiceUrl?: string;
  apiKey?: string;
}) => {
  getMessage(messageHash: string): Promise<SafeApiKitMessage>;
  getSafeInfo(safeAddress: string): Promise<SafeInfo>;
};

interface SafeApiKitInstance {
  getMessage(messageHash: string): Promise<SafeApiKitMessage>;
  getSafeInfo(safeAddress: string): Promise<SafeInfo>;
}

interface SafeInfo {
  address: string;
  nonce: number;
  threshold: number;
  owners: string[];
  masterCopy: string;
  modules: string[];
  fallbackHandler: string;
  guard: string;
  version: string;
}

interface SafeApiKitMessage {
  messageHash: string;
  created: string;
  modified: string;
  message: string | Record<string, unknown>;
  confirmations: Array<{
    owner: { value: string; name?: string | null; logoUri?: string | null };
    signature: string;
  }>;
  confirmationsRequired: number;
  proposedBy: { value: string; name?: string | null; logoUri?: string | null };
  preparedSignature?: string | null;
}

// Cache API Kit instances per chain
const apiKitCache: Map<string, SafeApiKitInstance> = new Map();

function getApiKit(chainId: string): SafeApiKitInstance {
  const cached = apiKitCache.get(chainId);
  if (cached) {
    return cached;
  }

  const apiKit: SafeApiKitInstance = new SafeApiKit({
    chainId: BigInt(chainId),
    apiKey: SAFE_API_KEY,
  });

  apiKitCache.set(chainId, apiKit);

  return apiKit;
}

// EIP-712 typed data structure
export interface EIP712TypedData {
  types: Record<string, Array<{ name: string; type: string }>>;
  domain: Record<string, unknown>;
  primaryType: string;
  message: Record<string, unknown>;
}

export interface SafeMessageResponse {
  messageHash: string;
  status: "NEEDS_CONFIRMATION" | "CONFIRMED";
  message: string | EIP712TypedData;
  creationTimestamp: number;
  modifiedTimestamp: number;
  confirmationsSubmitted: number;
  confirmationsRequired: number;
  proposedBy: {
    value: string;
    name?: string;
    logoUri?: string;
  };
  confirmations: Array<{
    owner: {
      value: string;
      name?: string;
      logoUri?: string;
    };
    signature: string;
  }>;
  preparedSignature?: string;
}

function isEIP712TypedData(message: unknown): message is EIP712TypedData {
  if (typeof message !== "object" || message === null) {
    return false;
  }
  const msg = message as Record<string, unknown>;
  return (
    typeof msg.types === "object" &&
    typeof msg.domain === "object" &&
    typeof msg.primaryType === "string" &&
    typeof msg.message === "object"
  );
}

export async function getMessage(
  chainId: string,
  messageHash: string
): Promise<SafeMessageResponse> {
  const apiKit = getApiKit(chainId);

  const safeMessage = await apiKit.getMessage(messageHash);

  // Determine message format
  let formattedMessage: string | EIP712TypedData;
  if (typeof safeMessage.message === "string") {
    formattedMessage = safeMessage.message;
  } else if (isEIP712TypedData(safeMessage.message)) {
    formattedMessage = safeMessage.message;
  } else {
    // Fallback: treat as EIP712TypedData if it has the right shape
    formattedMessage = safeMessage.message as unknown as EIP712TypedData;
  }

  // Map SafeApiKit response to our interface
  return {
    messageHash: safeMessage.messageHash,
    status:
      safeMessage.confirmations.length >= safeMessage.confirmationsRequired
        ? "CONFIRMED"
        : "NEEDS_CONFIRMATION",
    message: formattedMessage,
    creationTimestamp: new Date(safeMessage.created).getTime(),
    modifiedTimestamp: new Date(safeMessage.modified).getTime(),
    confirmationsSubmitted: safeMessage.confirmations.length,
    confirmationsRequired: safeMessage.confirmationsRequired,
    proposedBy: {
      value: safeMessage.proposedBy.value,
      name: safeMessage.proposedBy.name || undefined,
      logoUri: safeMessage.proposedBy.logoUri || undefined,
    },
    confirmations: safeMessage.confirmations.map(
      (c: SafeApiKitMessage["confirmations"][number]) => ({
        owner: {
          value: c.owner.value,
          name: c.owner.name || undefined,
          logoUri: c.owner.logoUri || undefined,
        },
        signature: c.signature,
      })
    ),
    preparedSignature: safeMessage.preparedSignature || undefined,
  };
}

export function isMessageConfirmed(message: SafeMessageResponse, threshold: number): boolean {
  return message.confirmationsSubmitted >= threshold;
}

export interface SafeInfoResponse {
  address: string;
  threshold: number;
  owners: string[];
  nonce: number;
}

export async function getSafeInfo(
  chainId: string,
  safeAddress: string
): Promise<SafeInfoResponse> {
  const apiKit = getApiKit(chainId);
  // Convert to checksummed address (EIP-55) as required by the Safe API Kit
  const checksummedAddress = getAddress(safeAddress);
  const safeInfo = await apiKit.getSafeInfo(checksummedAddress);

  return {
    address: safeInfo.address,
    threshold: safeInfo.threshold,
    owners: safeInfo.owners,
    nonce: safeInfo.nonce,
  };
}

// Helper to extract order data from EIP-712 typed data or plain message
export function extractOrderFromMessage(
  message: string | EIP712TypedData
): Record<string, unknown> | null {
  if (typeof message === "string") {
    // Plain string message - not a typed data order
    return null;
  }

  // EIP-712 typed data - the order is in the message field
  if (message.primaryType === "Order" && message.message) {
    return message.message;
  }

  return null;
}

// Helper to extract expiration date from order
export function extractExpirationFromMessage(message: string | EIP712TypedData): Date | null {
  const order = extractOrderFromMessage(message);
  if (!order) {
    return null;
  }

  // validTo is a Unix timestamp (seconds since epoch)
  const validTo = order.validTo;
  if (typeof validTo === "number") {
    return new Date(validTo * 1000);
  }
  if (typeof validTo === "string") {
    const parsed = parseInt(validTo, 10);
    if (!isNaN(parsed)) {
      return new Date(parsed * 1000);
    }
  }

  return null;
}
