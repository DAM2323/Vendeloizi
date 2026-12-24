import "server-only";
import { logError } from "./log";
import type { Db } from "./supabase";

export const BUCKET = "product-images";

export async function uploadImage(admin: Db, path: string, bytes: Uint8Array, mimeType: string): Promise<void> {
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mimeType, upsert: true });
  if (error) throw error;
}

export async function downloadImage(admin: Db, path: string): Promise<Uint8Array> {
  const { data, error } = await admin.storage.from(BUCKET).download(path);
  if (error) throw error;
  return new Uint8Array(await data.arrayBuffer());
}

/** An orphan file is only wasted space, so a failed removal is logged and ignored. */
export async function removeImages(admin: Db, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await admin.storage.from(BUCKET).remove(paths);
  if (error) logError("removeImages", error);
}
