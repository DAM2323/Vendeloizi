import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * x-signature is "ts=...,v1=<hex>". The signed text is "id:{data.id};request-id:{x-request-id};ts:{ts};",
 * leaving out the parts the notification does not have.
 */
export function validSignature(input: {
  signature: string | null;
  requestId: string | null;
  dataId: string | null;
  secret: string;
}): boolean {
  if (!input.signature || !input.secret) return false;
  const parts = new Map(
    input.signature.split(",").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
    }),
  );
  const ts = parts.get("ts");
  const hash = parts.get("v1");
  if (!ts || !hash || !/^[0-9a-f]{64}$/i.test(hash)) return false;
  const manifest =
    (input.dataId ? `id:${input.dataId.toLowerCase()};` : "") +
    (input.requestId ? `request-id:${input.requestId};` : "") +
    `ts:${ts};`;
  const expected = createHmac("sha256", input.secret).update(manifest).digest();
  return timingSafeEqual(expected, Buffer.from(hash, "hex"));
}
