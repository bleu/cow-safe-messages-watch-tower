# Safe Messages Watch Tower

Service to monitor Safe message confirmations and automatically submit CoW Protocol orders when messages are fully signed.

## Overview

This service:
1. Monitors Safe messages for confirmations via webhooks
2. When a message reaches the required confirmations, extracts the CoW order
3. Submits the order to the CoW Protocol orderbook with EIP-1271 signature

## Prerequisites

- Node.js 20+
- Docker (for PostgreSQL and Redis)
- ngrok or similar (for exposing local webhook endpoint)

## Local Development

### 1. Start PostgreSQL and Redis

```bash
docker compose up -d
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your credentials (see `.env.example` for all available variables):

```env
DATABASE_URL=postgresql://watchtower:watchtower@localhost:5432/watchtower
REDIS_URL=redis://localhost:6379
WEBHOOK_URL=https://your-ngrok-url.ngrok.io/webhooks/safe
PORT=3000
SAFE_EVENTS_API_URL=https://safe-auth.safe.global/api/v1/
SAFE_API_KEY=your-safe-api-key
SAFE_EVENTS_USERNAME=your-username
SAFE_EVENTS_PASSWORD=your-password
```

### 3. Expose Local Server (for webhooks)

```bash
ngrok http 3000
```

Copy the HTTPS URL and set it as `WEBHOOK_URL` in your `.env` file.

### 4. Run the Server

```bash
# Load environment variables and start
export $(cat .env | xargs) && npm run dev
```

The server will start at `http://localhost:3000`.

## API Endpoints

### Swagger Documentation

Open `http://localhost:3000/docs` for interactive API documentation.

### Health Check

```bash
curl http://localhost:3000/health
```

### Register a Message to Monitor

```bash
curl -X POST http://localhost:3000/messages \
  -H "Content-Type: application/json" \
  -d '{
    "address": "0xYourSafeAddress",
    "chainId": "1",
    "messageHash": "0xYourMessageHash"
  }'
```

**Responses:**
- `201` - Message registered for monitoring (needs more confirmations)
- `200` - Message already confirmed, order submitted immediately
- `409` - Message already being monitored

### List Monitored Messages

```bash
curl http://localhost:3000/messages
```

### Remove a Message from Monitoring

```bash
curl -X DELETE http://localhost:3000/messages \
  -H "Content-Type: application/json" \
  -d '{
    "messageHash": "0xYourMessageHash"
  }'
```

### Simulate a Webhook (for testing)

```bash
curl -X POST http://localhost:3000/webhooks/safe \
  -H "Content-Type: application/json" \
  -d '{
    "type": "MESSAGE_CONFIRMATION",
    "address": "0xYourSafeAddress",
    "chainId": "1",
    "messageHash": "0xYourMessageHash"
  }'
```

## Testing

```bash
# Run tests
npm test

# Watch mode
npm run test:watch

# With coverage
npm run test:coverage
```

## Creating a Test Order

A script is provided to create a test CoW order and post it as a Safe message.

### 1. Configure Test Parameters

Add to your `.env`:

```env
SAFE_ADDRESS=0xYourSafeAddress
OWNER_PRIVATE_KEY=0xYourPrivateKey
```

### 2. Edit Order Parameters (optional)

Edit `scripts/create-test-order.ts` to customize:
- `chainId` - Network to use (default: Sepolia)
- `order.sellToken` / `order.buyToken` - Tokens to trade
- `order.sellAmount` / `order.buyAmount` - Amounts

### 3. Run the Script

```bash
npm run create-test-order
```

The script will:
1. Create a CoW order with the specified parameters
2. Compute the order digest (EIP-712 hash)
3. Sign it with the provided private key
4. Post it as a Safe message to the Safe Transaction Service
5. Output the `curl` command to register it with the Watch Tower

## Build

```bash
npm run build
npm start
```

## Supported Chains

All chains supported by the [CoW Protocol SDK](https://github.com/cowprotocol/cow-sdk):

| Chain | Chain ID |
|-------|----------|
| Ethereum Mainnet | 1 |
| BNB Chain | 56 |
| Gnosis Chain | 100 |
| Polygon | 137 |
| Lens | 232 |
| Base | 8453 |
| Plasma | 9745 |
| Arbitrum One | 42161 |
| Avalanche | 43114 |
| Ink | 57073 |
| Linea | 59144 |
| Sepolia (testnet) | 11155111 |

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Safe Events    │────▶│  Watch Tower     │────▶│  CoW Protocol   │
│  Service        │     │  Service         │     │  Orderbook      │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                               │
                        ┌──────┴───────┐
                        ▼              ▼
                 ┌────────────┐ ┌────────────┐
                 │ PostgreSQL │ │   Redis    │
                 │ (storage)  │ │ (queues)   │
                 └────────────┘ └────────────┘
```

## Flow

1. Client registers a message via `POST /messages`
2. Service checks if message is already fully confirmed
   - If yes: submits order immediately
   - If no: stores in PostgreSQL and subscribes to Safe Events webhook
3. When confirmation webhook arrives, event is queued via BullMQ (Redis) for async processing
4. Worker processes the event: fetches message and checks confirmation count
5. Once threshold is reached, service:
   - Extracts the CoW order from the Safe message
   - Submits order to CoW Protocol with EIP-1271 signing scheme
   - Marks message as posted in the database
   - Deletes webhook if no other pending messages exist for that Safe/chain

### Background Cron Jobs

The service runs periodic background jobs via BullMQ:

- **Token refresh** (every 30 min): Refreshes Safe Events API OAuth2 token
- **Check pending messages** (every 10 min): Fallback check for messages that may have been missed by webhooks
- **Cleanup expired messages** (every 5 min): Marks and cleans up messages whose orders have expired

## TODO

- [ ] Add webhook authentication (verify incoming webhook signatures)
- [ ] Optimize cron jobs periods
- [ ] Add all CoW Protocol and Safe supported chains
- [ ] Consolidate webhook management to use a single webhook with edits instead of creating/deleting multiple webhooks
- [ ] Add query endpoints to get message status (e.g. `GET /messages/:messageHash/status`)
