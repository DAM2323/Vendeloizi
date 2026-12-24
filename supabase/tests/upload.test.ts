import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/jobs/[jobId]/advance/route";
import { UPLOAD_MAX_BYTES } from "@/lib/shared/constants";
import * as app from "./helpers/app";
import { withJar } from "./helpers/next";

vi.mock("next/headers", async () => (await import("./helpers/next")).headersMock);
vi.mock("next/cache", async () => (await import("./helpers/next")).cacheMock);

let seller: app.Seller;

beforeAll(async () => {
  seller = await app.createSeller();
});
afterAll(app.cleanup);

const outcome = async (options: Parameters<typeof app.upload>[1]) => {
  const { status, body, productId } = await app.upload(seller.jar, options);
  const left = await app.admin.storage.from(app.BUCKET).list(`${seller.store.id}/${productId}`);
  return { status, code: app.codeOf(body), files: left.data?.length };
};
const rejected = (status: number, code: string) => ({ status, code, files: 0 });

const storedOriginal = async (productId: string) => {
  const { data } = await app.admin.from("product_images").select("*").eq("product_id", productId).single();
  const file = await app.admin.storage.from(app.BUCKET).download(data!.storage_path);
  return { row: data!, bytes: Buffer.from(await file.data!.arrayBuffer()) };
};

describe("upload validation", () => {
  it("judges the file by its bytes, not its name or declared type", async () => {
    const text = new TextEncoder().encode("<script>alert(1)</script>");
    expect(await outcome({ bytes: text })).toEqual(rejected(400, "UNSUPPORTED_FILE"));
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).gif().toBuffer();
    expect(await outcome({ bytes: gif })).toEqual(rejected(400, "UNSUPPORTED_FILE"));
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    expect(await outcome({ bytes: broken })).toEqual(rejected(400, "INVALID_IMAGE"));
  });

  it("rejects files that are too heavy or decode into too many pixels", async () => {
    const heavy = new Uint8Array(UPLOAD_MAX_BYTES + 1);
    heavy.set([0xff, 0xd8, 0xff]);
    expect(await outcome({ bytes: heavy })).toEqual(rejected(413, "FILE_TOO_LARGE"));
    const huge = new Uint8Array(UPLOAD_MAX_BYTES + 100_000);
    expect(await outcome({ bytes: huge })).toEqual(rejected(413, "FILE_TOO_LARGE"));
    const bomb = await sharp({ create: { width: 7000, height: 7000, channels: 3, background: "#fff" } })
      .png()
      .toBuffer();
    expect(await outcome({ bytes: bomb })).toEqual(rejected(400, "INVALID_IMAGE"));
  });

  it("rejects foreign origins", async () => {
    expect(await outcome({ origin: "https://evil.example" })).toEqual(rejected(403, "FORBIDDEN"));
    expect(await outcome({ origin: null })).toEqual(rejected(403, "FORBIDDEN"));
    const request = new Request("http://localhost:3000/api/ai/jobs/x/advance", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "https://evil.example" },
    });
    const response = await withJar(seller.jar, () => POST(request, { params: Promise.resolve({ jobId: "x" }) }));
    expect(response.status).toBe(403);
  });

  it("applies the orientation, caps the size and strips EXIF and GPS", async () => {
    const tagged = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#884422" } })
      .jpeg()
      .withExif({
        IFD0: { Make: "SecretPhone" },
        IFD3: { GPSLatitudeRef: "S", GPSLatitude: "12/1 2/1 3/1" },
      })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(tagged).metadata()).exif?.toString("latin1")).toContain("SecretPhone");

    const { status, productId } = await app.upload(seller.jar, { bytes: tagged });
    expect(status).toBe(201);
    const { row, bytes } = await storedOriginal(productId);
    const meta = await sharp(bytes).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 800, height: 1600 });
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(bytes.toString("latin1")).not.toContain("SecretPhone");
    expect(row).toMatchObject({ width: 800, height: 1600, storage_path: `${seller.store.id}/${productId}/original.jpg` });
  });

  it("is idempotent for a repeated productId, also when the retries overlap", async () => {
    const productId = randomUUID();
    const first = await Promise.all([1, 2, 3].map(() => app.upload(seller.jar, { productId })));
    expect(first.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    const before = await storedOriginal(productId);
    const again = await app.upload(seller.jar, { productId: productId.toUpperCase(), bytes: await app.photo("#000000") });
    expect(again).toMatchObject({ status: 200, body: { ok: true, data: { productId } } });
    expect((await storedOriginal(productId)).bytes.equals(before.bytes)).toBe(true);
    expect(await app.jobsOf(productId)).toHaveLength(3);
  });

  it("validates the fields", async () => {
    expect((await app.upload(seller.jar, { productId: "../../etc" })).status).toBe(400);
    expect((await app.upload(seller.jar, { modelId: "nobody" as never })).status).toBe(400);
  });
});
