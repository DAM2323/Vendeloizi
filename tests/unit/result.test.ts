import { describe, expect, it } from "vitest";
import { ERROR_MESSAGES, err, ok, type AiErrorCode } from "../../lib/shared/result";

describe("ok", () => {
  it("wraps data without an error", () => {
    expect(ok({ id: 1 })).toEqual({ ok: true, data: { id: 1 } });
  });

  it("keeps falsy payloads", () => {
    expect(ok(0)).toEqual({ ok: true, data: 0 });
    expect(ok("")).toEqual({ ok: true, data: "" });
    expect(ok(null)).toEqual({ ok: true, data: null });
  });
});

describe("err", () => {
  it("uses the catalogue message for the code", () => {
    expect(err("SLUG_TAKEN")).toEqual({
      ok: false,
      error: { code: "SLUG_TAKEN", message: ERROR_MESSAGES.SLUG_TAKEN },
    });
  });

  it("omits the fields key when no fields are given", () => {
    const result = err("INTERNAL");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect("fields" in result.error).toBe(false);
  });

  it("carries field messages keyed by zod path", () => {
    expect(err("VALIDATION", { "variants.0.size": "Use up to 12 letters or numbers." })).toEqual({
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Please check the highlighted fields.",
        fields: { "variants.0.size": "Use up to 12 letters or numbers." },
      },
    });
  });

  it("keeps an empty fields object when one is passed", () => {
    const result = err("VALIDATION", {});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.fields).toEqual({});
  });
});

describe("ERROR_MESSAGES", () => {
  it("has a non-empty message for every code", () => {
    for (const [code, message] of Object.entries(ERROR_MESSAGES)) {
      expect(message.trim().length, code).toBeGreaterThan(0);
    }
  });

  it("gives AI errors messages that offer a publish-with-photo fallback where promised", () => {
    expect(ERROR_MESSAGES.AI_LIMIT_REACHED).toContain("publish with your photo");
    expect(ERROR_MESSAGES.AI_TIMEOUT).toContain("publish with your photo");
  });

  it("types AI error codes as a subset of all codes", () => {
    const aiCodes: AiErrorCode[] = ["AI_TIMEOUT", "AI_INVALID_OUTPUT"];
    for (const code of aiCodes) {
      expect(code.startsWith("AI_")).toBe(true);
      expect(ERROR_MESSAGES[code]).toBeDefined();
    }
  });
});
