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

/** Paths of the files in one {store_id}/{product_id} folder. A failure is logged and gives none. */
export async function listProductImages(admin: Db, folder: string): Promise<string[]> {
  const { data, error } = await admin.storage.from(BUCKET).list(folder, { limit: 100 });
  if (error) logError("listProductImages", error);
  return (data ?? []).map((file) => `${folder}/${file.name}`);
}

/** An orphan file is only wasted space, so a failed removal is logged and ignored. */
export async function removeImages(admin: Db, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await admin.storage.from(BUCKET).remove(paths);
  if (error) logError("removeImages", error);
}
