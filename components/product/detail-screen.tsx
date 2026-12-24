"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CATEGORIES, MAX_QUANTITY, ONE_SIZE, type ProductStatus } from "@/lib/shared/constants";
import type { AppError, Result } from "@/lib/shared/result";
import type { SetStatusInput } from "@/lib/shared/schemas";
import type { AiProgress, Product, Store, Variant } from "@/lib/shared/types";
import { useAiProgress, type AdvanceJob, type RetryJob } from "@/components/ai/use-ai-progress";
import { StockToast } from "@/components/inventory/stock-toast";
import { useStock, type AdjustStock } from "@/components/inventory/use-stock";
import { DemoNotice } from "@/components/store/demo-notice";
import { focusFirstError, needsLogin, run } from "@/components/ui/client";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Price } from "@/components/ui/price";
import { DeleteDialog } from "./delete-dialog";
import { ProductFields } from "./product-fields";
import { ProductImages } from "./product-images";
import type { SaveProduct } from "./review-screen";
import { useProductDraft } from "./use-product-draft";

const sizeName = (size: string) => (size === ONE_SIZE ? "One size" : size);

function RestockDialog({ size, onClose, onAdd }: { size: string; onClose: () => void; onAdd: (units: number) => void }) {
  const [text, setText] = useState("1");
  const [error, setError] = useState<string>();
  return (
    <Dialog title={`Add stock, ${size === ONE_SIZE ? "one size" : `size ${size}`}`} onClose={onClose}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const units = Number(text);
          if (!Number.isInteger(units) || units < 1 || units > 999) return setError("Enter a number from 1 to 999.");
          onAdd(units);
        }}
      >
        <Field id="restock-units" label="How many came in?" error={error}>
          {(control) => (
            <input
              {...control}
              autoFocus
              className="input text-2xl font-bold"
              inputMode="numeric"
              maxLength={3}
              value={text}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setText(event.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-line" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn">
            Add
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function DetailScreen({
  product,
  progress: initialProgress,
  store,
  isDemo = false,
  justPublished = false,
  saveProduct,
  setProductStatus,
  adjustStock,
  deleteProduct,
  logOut,
  retry,
  advance,
  initialDialog = null,
  initialPending = false,
  initialError = null,
}: {
  product: Product;
  progress: AiProgress;
  store: Store;
  /** The server refuses edits to published garments in the shared demo, so they are not offered. */
  isDemo?: boolean;
  justPublished?: boolean;
  saveProduct: SaveProduct;
  setProductStatus: (input: SetStatusInput) => Promise<Result<{ status: ProductStatus }>>;
  adjustStock: AdjustStock;
  deleteProduct: (productId: string) => Promise<Result<null>>;
  logOut: () => Promise<Result<null>>;
  retry: RetryJob;
  advance?: AdvanceJob;
  initialDialog?: "delete" | null;
  initialPending?: boolean;
  initialError?: AppError | null;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [dialog, setDialog] = useState<"delete" | Variant | null>(initialDialog);
  const [pending, setPending] = useState<"save" | "status" | "delete" | null>(initialPending ? "save" : null);
  const [actionError, setActionError] = useState<AppError | null>(initialError);
  const [saved, setSaved] = useState(false);
  const ai = useAiProgress(initialProgress, { retry, advance });
  const draft = useProductDraft(product, null);
  const stock = useStock({
    source: product,
    adjust: adjustStock,
    onIdle: () => router.refresh(),
    onLoggedOut: () => router.replace("/login"),
  });
  const quantityOf = (variant: Variant) => stock.quantityOf(variant.id, variant.quantity);
  const left = product.variants.reduce((sum, variant) => sum + quantityOf(variant), 0);
  const name = product.name ?? "Untitled garment";
  const hidden = product.status === "hidden";
  const lastVariant = product.variants.find((variant) => variant.id === stock.last?.variantId);
  const target = (variant: Variant) => ({ variantId: variant.id, size: variant.size, name });

  function failed(error: AppError) {
    setPending(null);
    if (needsLogin(error)) return router.replace("/login");
    setActionError(error);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSaved(false);
    const input = draft.validate(true);
    if (!input.ok) {
      draft.setError(input.error);
      return focusFirstError(form.current);
    }
    setPending("save");
    draft.setError(null);
    const result = await run(() => saveProduct(input.data, "save"));
    if (!result.ok) {
      setPending(null);
      if (needsLogin(result.error)) return router.replace("/login");
      draft.setError(result.error);
      return focusFirstError(form.current);
    }
    setPending(null);
    setSaved(true);
    draft.reset();
    router.refresh();
  }

  async function toggleStatus() {
    if (pending) return;
    setPending("status");
    setActionError(null);
    const status = hidden ? "published" : "hidden";
    const result = await run(() => setProductStatus({ productId: product.id, status }));
    if (!result.ok) return failed(result.error);
    setPending(null);
    router.refresh();
  }

  async function remove() {
    if (pending) return;
    setPending("delete");
    setActionError(null);
    const result = await run(() => deleteProduct(product.id));
    if (result.ok || result.error.code === "NOT_FOUND") return router.replace("/app");
    setDialog(null);
    failed(result.error);
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col">
      <PageHeader title={name} backHref="/app">
        {product.price !== null ? (
          <span className="cut shrink-0 rotate-2 px-3 pt-2 pb-1.5">
            <Price amount={product.price} currency={store.currency} className="text-[1.625rem]" />
          </span>
        ) : null}
      </PageHeader>
      <main className="flex-1 px-4 pb-10">
        {justPublished && !hidden ? (
          <div role="status" className="cut cut-green mb-5 px-5 py-4">
            <p className="sign text-2xl">Published</p>
            <p>It is in your stock and in your store.</p>
            <div className="flex flex-wrap gap-x-6">
              <Link href="/app/new" className="btn-text">
                Snap another garment
              </Link>
              <Link href={`/s/${store.slug}`} className="btn-text">
                See it in my store
              </Link>
            </div>
          </div>
        ) : null}
        {hidden ? (
          <p className="mb-5 border-l-4 border-ink pl-3">
            <strong>Hidden.</strong> Customers can&apos;t see this garment.
          </p>
        ) : null}
        <FormError message={actionError?.message} />

        <div className="grid gap-x-12 gap-y-9 md:grid-cols-2">
          <div className="flex flex-col gap-9">
            <section aria-labelledby="stock-title">
              <h2 id="stock-title" className="sign flex items-center justify-between pb-2 text-2xl">
                Stock
                {left === 0 ? (
                  <span className="cut cut-orange px-3 pt-1 pb-1.5 text-xl">Sold out</span>
                ) : (
                  <span className="text-xl">{left} left</span>
                )}
              </h2>
              <ul className="border-b-2 border-ink">
                {product.variants.map((variant) => {
                  const quantity = quantityOf(variant);
                  return (
                    <li key={variant.id} className="flex min-h-16 items-center gap-2 border-t-2 border-ink py-1.5">
                      <span className="sign min-w-0 flex-1 text-2xl [overflow-wrap:anywhere]">{sizeName(variant.size)}</span>
                      <span className={`text-xl font-bold tabular-nums ${quantity === 0 ? "text-danger" : ""}`}>
                        {quantity === 0 ? "None" : quantity}
                      </span>
                      <button
                        type="button"
                        className="btn-text px-2"
                        disabled={quantity >= MAX_QUANTITY}
                        onClick={() => setDialog(variant)}
                      >
                        Add<span className="sr-only"> stock, size {variant.size}</span>
                      </button>
                      <button
                        type="button"
                        className="btn min-h-12 px-3.5 text-lg"
                        aria-label={`Sold one, size ${variant.size}`}
                        aria-disabled={quantity === 0}
                        onClick={() => quantity > 0 && stock.sell(target(variant), quantity)}
                      >
                        Sold one
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section aria-label="Photos">
              <ProductImages
                progress={ai.progress}
                draft={draft}
                readOnly={isDemo}
                retryJob={ai.retryJob}
                retrying={ai.retrying}
                retryError={ai.retryError}
              />
            </section>
          </div>

          <div className="flex flex-col gap-9">
            {isDemo ? (
              <>
                <section aria-labelledby="details-title">
                  <h2 id="details-title" className="sign pb-2 text-2xl">
                    Details
                  </h2>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                    <dt className="font-bold">Category</dt>
                    <dd>{product.category ? CATEGORIES[product.category] : "None"}</dd>
                    <dt className="font-bold">Color</dt>
                    <dd className="[overflow-wrap:anywhere]">{product.color ?? "None"}</dd>
                  </dl>
                </section>
                <DemoNotice logOut={logOut}>
                  You can sell and add stock here. To edit, hide or delete garments, open your own store.
                </DemoNotice>
              </>
            ) : (
              <>
                <form ref={form} id="details-form" noValidate onSubmit={save} className="flex flex-col gap-4">
                  <h2 className="sign text-2xl">Details</h2>
                  <ProductFields
                    draft={draft}
                    currency={store.currency}
                    savedStock={new Map(product.variants.map((variant) => [variant.size, quantityOf(variant)]))}
                  />
                </form>
                <section aria-label="More actions" className="flex flex-col gap-2 border-t-2 border-ink pt-4">
                  <button type="button" className="btn btn-line w-full" aria-disabled={pending !== null} onClick={toggleStatus}>
                    {pending === "status" ? "Saving..." : hidden ? "Show in my store" : "Hide from my store"}
                  </button>
                  <button type="button" className="btn-text text-danger" onClick={() => setDialog("delete")}>
                    Delete garment
                  </button>
                </section>
              </>
            )}
          </div>
        </div>
      </main>
      <div className="sticky bottom-0 z-10">
        <StockToast stock={stock} displayed={lastVariant ? quantityOf(lastVariant) : 0} />
        <p role="status" className={saved && !draft.dirty ? "border-t-[3px] border-ink bg-paper px-4 py-3 font-bold" : ""}>
          {saved && !draft.dirty ? "Changes saved." : ""}
        </p>
        {draft.dirty || pending === "save" ? (
          <div className="border-t-[3px] border-ink bg-paper pb-[max(1rem,env(safe-area-inset-bottom))]">
            <FormError message={draft.error?.message} />
            <div className="mx-auto max-w-md px-4 pt-3">
              <button type="submit" form="details-form" className="btn w-full" aria-disabled={pending !== null}>
                {pending === "save" ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {dialog === "delete" ? (
        <DeleteDialog
          title="Delete this garment?"
          pending={pending === "delete"}
          onClose={() => setDialog(null)}
          onDelete={remove}
        >
          <strong className="[overflow-wrap:anywhere]">{name}</strong>, its photos and its stock will be gone for good. To
          keep it out of your store only, hide it.
        </DeleteDialog>
      ) : dialog ? (
        <RestockDialog
          size={dialog.size}
          onClose={() => setDialog(null)}
          onAdd={(units) => {
            stock.restock(target(dialog), quantityOf(dialog), units);
            setDialog(null);
          }}
        />
      ) : null}
    </div>
  );
}
