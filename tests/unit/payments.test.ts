import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { paymentProvider } from "@/lib/payments";
import { forgetVerifiedAccounts } from "@/lib/payments/mercadopago";
import { validSignature } from "@/lib/payments/signature";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  forgetVerifiedAccounts();
});

describe("webhook signature", () => {
  const sign = (manifest: string) => createHmac("sha256", "secret").update(manifest).digest("hex");
  const check = (signature: string | null, dataId: string | null = "ABC1", requestId: string | null = "r-1") =>
    validSignature({ signature, dataId, requestId, secret: "secret" });

  it("accepts the documented manifest, with the id in lower case and missing parts left out", () => {
    expect(check(`ts=10,v1=${sign("id:abc1;request-id:r-1;ts:10;")}`)).toBe(true);
    expect(check(`ts=10, v1=${sign("ts:10;")}`, null, null)).toBe(true);
  });

  it("rejects anything else", () => {
    const good = `ts=10,v1=${sign("id:abc1;request-id:r-1;ts:10;")}`;
    expect(check(good, "abc2")).toBe(false);
    expect(check(good, "abc1", "r-2")).toBe(false);
    expect(check(good.replace("ts=10", "ts=11"))).toBe(false);
    for (const bad of [null, "", "ts=10", "v1=abc", "ts=10,v1=abc", `ts=10,v1=${"z".repeat(64)}`]) {
      expect(check(bad)).toBe(false);
    }
    expect(validSignature({ signature: good, dataId: "ABC1", requestId: "r-1", secret: "" })).toBe(false);
  });
});

describe("choosing the provider", () => {
  it("is off without a token, when turned off, or with an unknown name", () => {
    vi.stubEnv("PAYMENTS_PROVIDER", "");
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "");
    expect(paymentProvider()).toBeNull();
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "APP_USR-test");
    expect(paymentProvider()?.id).toBe("mercadopago");
    for (const name of ["off", "stripe"]) {
      vi.stubEnv("PAYMENTS_PROVIDER", name);
      expect(paymentProvider()).toBeNull();
    }
    vi.stubEnv("PAYMENTS_PROVIDER", "mercadopago");
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "");
    expect(paymentProvider()).toBeNull();
    vi.stubEnv("PAYMENTS_PROVIDER", "mock");
    expect(paymentProvider()?.id).toBe("mock");
  });

  it.each([
    ["no tags", () => Response.json({})],
    ["a real account", () => Response.json({ tags: ["normal"] })],
    ["a refused token", () => new Response("{}", { status: 401 })],
    ["no network", () => Promise.reject(new TypeError("fetch failed APP_USR-secret"))],
  ])("stays off with %s, without logging the token", async (_name, answer) => {
    vi.stubEnv("PAYMENTS_PROVIDER", "mercadopago");
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "APP_USR-secret");
    vi.stubGlobal("fetch", vi.fn(async () => answer()));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await paymentProvider()!.ready()).toBe(false);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("APP_USR");
  });
});
