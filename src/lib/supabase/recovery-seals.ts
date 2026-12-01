import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";
import { z } from "zod";

export const recoveryVerifier = {
  name: "it-recovery-verifier",
  maxAge: 3600,
  schema: z.object({ attemptId: z.uuid(), verifier: z.string().min(1), expiresAt: z.number() }),
};

export const recoveryPermit = {
  name: "it-recovery-permit",
  maxAge: 600,
  schema: z.object({ attemptId: z.uuid(), sub: z.uuid(), sessionId: z.uuid(), expiresAt: z.number() }),
};

const nonceBytes = 12;
const tagBytes = 16;

export function recoveryKey() {
  const secret = process.env.AUTH_RECOVERY_SECRET;
  return secret && /^[0-9a-f]{64}$/i.test(secret) ? Buffer.from(secret, "hex") : null;
}

export function openRecoveryCookie<T extends { expiresAt: number }>(
  key: Buffer,
  cookie: { name: string; schema: z.ZodType<T> },
  encoded: string | undefined,
) {
  if (!encoded || encoded.length > 4096 || !/^[a-zA-Z0-9_-]+$/.test(encoded)) return null;
  const sealed = Buffer.from(encoded, "base64url");
  if (sealed.length <= nonceBytes + tagBytes || sealed.toString("base64url") !== encoded) return null;

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, nonceBytes));
    decipher.setAAD(Buffer.from(cookie.name));
    decipher.setAuthTag(sealed.subarray(nonceBytes, nonceBytes + tagBytes));
    const raw = Buffer.concat([decipher.update(sealed.subarray(nonceBytes + tagBytes)), decipher.final()]);
    const parsed = cookie.schema.safeParse(JSON.parse(raw.toString("utf8")));
    return parsed.success && parsed.data.expiresAt > Date.now() ? parsed.data : null;
  } catch {
    return null;
  }
}

export function setRecoveryCookie<T extends { expiresAt: number }>(
  response: NextResponse,
  origin: string,
  key: Buffer,
  cookie: { name: string; maxAge: number; schema: z.ZodType<T> },
  data: Omit<T, "expiresAt">,
) {
  const nonce = randomBytes(nonceBytes);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(cookie.name));
  const raw = JSON.stringify({ ...data, expiresAt: Date.now() + cookie.maxAge * 1000 });
  const ciphertext = Buffer.concat([cipher.update(raw, "utf8"), cipher.final()]);
  const sealed = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString("base64url");
  writeCookie(response, origin, cookie.name, sealed, cookie.maxAge);
}

export function clearRecoveryCookie(response: NextResponse, origin: string, name: string) {
  writeCookie(response, origin, name, "", 0);
}

function writeCookie(response: NextResponse, origin: string, name: string, value: string, maxAge: number) {
  response.cookies.set(name, value, {
    httpOnly: true,
    secure: new URL(origin).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}
