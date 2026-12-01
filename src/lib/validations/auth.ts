import { z } from "zod";
import { authStrings } from "@/lib/i18n/auth";

export const emailSchema = z
  .string()
  .trim()
  .min(1, authStrings.fields.emailRequired)
  .email(authStrings.fields.emailInvalid)
  .max(254, authStrings.fields.emailInvalid);

export const passwordSchema = z.string().min(1, authStrings.fields.passwordRequired);

export const credentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  next: z.string().optional(),
});

export const recoveryRequestSchema = z.object({ email: emailSchema });

export const recoveryUpdateSchema = z.object({
  password: passwordSchema,
  attemptId: z.uuid(),
});

export type EmailInput = z.infer<typeof emailSchema>;
