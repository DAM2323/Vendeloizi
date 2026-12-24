"use client";

import type { ReactNode } from "react";
import { Dialog } from "@/components/ui/dialog";
import { useT } from "@/components/ui/i18n";

/** Asks before deleting. It stays open while the delete runs, so "Keep it" never promises too much. */
export function DeleteDialog({
  title,
  pending,
  onClose,
  onDelete,
  children,
}: {
  title: string;
  pending: boolean;
  onClose: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const close = () => {
    if (!pending) onClose();
  };
  return (
    <Dialog title={title} onClose={close}>
      <p>{children}</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-line" aria-disabled={pending} onClick={close}>
          {t.remove.keep}
        </button>
        <button type="button" className="btn btn-danger" aria-disabled={pending} onClick={onDelete}>
          {pending ? t.remove.deleting : t.remove.confirm}
        </button>
      </div>
    </Dialog>
  );
}
