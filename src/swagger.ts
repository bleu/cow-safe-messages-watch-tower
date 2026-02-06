export const swaggerDocument = {
  openapi: "3.0.0",
  info: {
    title: "Safe Messages Watch Tower API",
    version: "1.0.0",
    description: "Service to monitor Safe message confirmations via webhooks",
  },
  servers: [
    {
      url: "/",
      description: "Current server",
    },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Health check",
        responses: {
          "200": {
            description: "Service is healthy",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string", example: "ok" },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/messages": {
      get: {
        tags: ["Messages"],
        summary: "List all monitored messages",
        responses: {
          "200": {
            description: "List of monitored messages",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    messages: {
                      type: "array",
                      items: { $ref: "#/components/schemas/MonitoredMessage" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        tags: ["Messages"],
        summary: "Register a message to monitor",
        description:
          "Registers a Safe message for monitoring. If the message already has enough confirmations, the action is performed immediately without subscribing to webhooks.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterMessageRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Message already confirmed, action performed",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string", example: "already_confirmed" },
                    confirmationsSubmitted: { type: "integer", example: 2 },
                    confirmationsRequired: { type: "integer", example: 2 },
                  },
                },
              },
            },
          },
          "201": {
            description: "Message registered for monitoring",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/MonitoredMessage" },
              },
            },
          },
          "400": {
            description: "Validation error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ValidationError" },
              },
            },
          },
          "409": {
            description: "Message already monitored",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
          "500": {
            description: "Server error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
      delete: {
        tags: ["Messages"],
        summary: "Remove a message from monitoring",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/DeleteMessageRequest" },
            },
          },
        },
        responses: {
          "200": {
            description: "Message removed",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    message: { type: "string", example: "Message removed" },
                  },
                },
              },
            },
          },
          "400": {
            description: "Validation error",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ValidationError" },
              },
            },
          },
          "404": {
            description: "Message not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },
    "/webhooks/safe": {
      post: {
        tags: ["Webhooks"],
        summary: "Safe Events webhook receiver",
        description:
          "Endpoint for receiving webhook events from Safe Events Service. Responds with 202 immediately.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SafeWebhookEvent" },
            },
          },
        },
        responses: {
          "202": {
            description: "Event accepted",
          },
        },
      },
    },
  },
  components: {
    schemas: {
      MonitoredMessage: {
        type: "object",
        properties: {
          address: {
            type: "string",
            example: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
          },
          chainId: { type: "string", example: "1" },
          messageHash: {
            type: "string",
            example:
              "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
          },
          webhookId: { type: "string", example: "abc123" },
          addedAt: {
            type: "string",
            format: "date-time",
            example: "2024-01-01T00:00:00.000Z",
          },
        },
      },
      RegisterMessageRequest: {
        type: "object",
        required: ["address", "chainId", "messageHash"],
        properties: {
          address: {
            type: "string",
            pattern: "^0x[a-fA-F0-9]{40}$",
            example: "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
          },
          chainId: { type: "string", example: "1" },
          messageHash: {
            type: "string",
            pattern: "^0x[a-fA-F0-9]{64}$",
            example:
              "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
          },
        },
      },
      DeleteMessageRequest: {
        type: "object",
        required: ["messageHash"],
        properties: {
          messageHash: {
            type: "string",
            pattern: "^0x[a-fA-F0-9]{64}$",
            example:
              "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
          },
        },
      },
      SafeWebhookEvent: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["MESSAGE_CREATED", "MESSAGE_CONFIRMATION"],
          },
          address: { type: "string" },
          chainId: { type: "string" },
          messageHash: { type: "string" },
        },
      },
      Error: {
        type: "object",
        properties: {
          error: { type: "string" },
        },
      },
      ValidationError: {
        type: "object",
        properties: {
          error: { type: "string", example: "Validation failed" },
          details: {
            type: "array",
            items: {
              type: "object",
              properties: {
                field: { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
};
