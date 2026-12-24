"use client";

import { useState, useSyncExternalStore } from "react";
import type { Store } from "@/lib/shared/types";
import { useT } from "@/components/ui/i18n";

const CHANGED = "store-shared";
const key = (storeId: string) => `shared:${storeId}`;

function subscribe(listener: () => void) {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}
function read(storeId: string): boolean {
  try {
    return localStorage.getItem(key(storeId)) !== null;
  } catch {
    return true;
  }
}
/** Only this device knows that the link was shared: nothing on the server depends on it. */
export function markShared(storeId: string) {
  try {
    localStorage.setItem(key(storeId), "1");
  } catch {
    // Private mode: the step simply stays open.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Shares the public link with the menu of the phone, or copies it where there is none. */
export function useShare(store: Pick<Store, "id" | "name" | "slug">) {
  const t = useT();
  const [note, setNote] = useState("");
  // On the server it counts as shared, so the last step never flashes for those who are done.
  const shared = useSyncExternalStore(subscribe, () => read(store.id), () => true);

  async function share() {
    const url = `${window.location.origin}/s/${store.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: store.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setNote(t.common.linkCopied);
      }
      markShared(store.id);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setNote(url);
    }
  }
  return { share, shared, note };
}
