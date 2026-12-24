"use server";
import { revalidatePath } from "next/cache";

/** Sends the current page again, title included, and drops the pages kept in the browser in the old language. */
export async function refreshPage(): Promise<void> {
  revalidatePath("/", "layout");
}
