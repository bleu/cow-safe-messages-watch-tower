import { z } from "zod";
import { Request, Response, NextFunction } from "express";

export const ethereumAddress = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Invalid Ethereum address");

export const messageHash = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, "Invalid message hash");

export const chainId = z.string().min(1, "chainId is required");

export const registerMessageSchema = z.object({
  address: ethereumAddress,
  chainId: chainId,
  messageHash: messageHash,
});

export const deleteMessageSchema = z.object({
  messageHash: messageHash,
});

export type RegisterMessageBody = z.infer<typeof registerMessageSchema>;
export type DeleteMessageBody = z.infer<typeof deleteMessageSchema>;

export function validate<T>(schema: z.ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors = result.error.issues.map((e) => ({
        field: e.path.join("."),
        message: e.message,
      }));
      res.status(400).json({ error: "Validation failed", details: errors });
      return;
    }
    req.body = result.data;
    next();
  };
}
