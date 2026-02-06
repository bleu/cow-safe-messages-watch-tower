const SAFE_EVENTS_API_URL = (
  process.env.SAFE_EVENTS_API_URL || "https://safe-auth.safe.global/api/v1"
).replace(/\/$/, ""); // Remove trailing slash if present

// OAuth2 credentials for Safe Events API
const SAFE_EVENTS_USERNAME = process.env.SAFE_EVENTS_USERNAME;
const SAFE_EVENTS_PASSWORD = process.env.SAFE_EVENTS_PASSWORD;

// Cached access token
let cachedToken: string | null = null;
let tokenExpiry: number | null = null;

// For testing: reset the token cache
export function resetTokenCache(): void {
  cachedToken = null;
  tokenExpiry = null;
}

// Force refresh the token (for cron job)
export async function refreshToken(): Promise<void> {
  // Clear cache to force a new token fetch
  cachedToken = null;
  tokenExpiry = null;
  await getAccessToken();
}

interface TokenResponse {
  access_token: string;
  token_type: string;
}

interface JwtPayload {
  exp?: number;
  [key: string]: unknown;
}

function decodeJwtPayload(token: string): JwtPayload {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid JWT token format");
  }

  const payload = parts[1];
  // Base64url decode: replace - with + and _ with /
  const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
  const jsonPayload = Buffer.from(base64, "base64").toString("utf-8");

  return JSON.parse(jsonPayload);
}

async function getAccessToken(): Promise<string> {
  // Return cached token if still valid (with 60s buffer)
  if (cachedToken && tokenExpiry && Date.now() < tokenExpiry - 60000) {
    return cachedToken;
  }

  if (!SAFE_EVENTS_USERNAME || !SAFE_EVENTS_PASSWORD) {
    throw new Error(
      "SAFE_EVENTS_USERNAME and SAFE_EVENTS_PASSWORD environment variables are required"
    );
  }

  const formData = new URLSearchParams();
  formData.append("username", SAFE_EVENTS_USERNAME);
  formData.append("password", SAFE_EVENTS_PASSWORD);

  const response = await fetch(`${SAFE_EVENTS_API_URL}/users/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formData.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(
      `Failed to authenticate with Safe Events API: ${response.status} - ${error}`
    );
  }

  const tokenData: TokenResponse = await response.json();
  cachedToken = tokenData.access_token;

  // Decode JWT to get expiration from the exp claim
  const payload = decodeJwtPayload(cachedToken);
  if (payload.exp) {
    // exp is in seconds, convert to milliseconds
    tokenExpiry = payload.exp * 1000;
  } else {
    // Fallback: default to 1 hour from now
    tokenExpiry = Date.now() + 3600 * 1000;
  }

  return cachedToken;
}

interface WebhookCreateRequest {
  description: string;
  url: string;
  authorization?: string;
  chains: number[];
  addresses: string[];
  events: string[];
  isActive: boolean;
}

interface WebhookResponse extends WebhookCreateRequest {
  id: string;
}

export async function createWebhook(
  address: string,
  chainId: string,
  webhookUrl: string
): Promise<WebhookResponse> {
  const body: WebhookCreateRequest = {
    description: `Watch Tower - ${address} on chain ${chainId}`,
    url: webhookUrl,
    chains: [parseInt(chainId, 10)],
    addresses: [address],
    events: ["SEND_MESSAGES", "SEND_CONFIRMATIONS"],
    isActive: true,
  };

  const accessToken = await getAccessToken();

  const response = await fetch(`${SAFE_EVENTS_API_URL}/webhooks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to create webhook: ${response.status} - ${error}`);
  }

  return response.json();
}

export async function deleteWebhook(webhookId: string): Promise<void> {
  const accessToken = await getAccessToken();

  const response = await fetch(`${SAFE_EVENTS_API_URL}/webhooks/${webhookId}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok && response.status !== 404) {
    const error = await response.text();
    throw new Error(`Failed to delete webhook: ${response.status} - ${error}`);
  }
}
