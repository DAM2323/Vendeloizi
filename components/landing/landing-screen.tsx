import Link from "next/link";
import { TryDemo, type EnterDemo } from "./try-demo";

const steps = [
  {
    title: "Snap it",
    card: "",
    text: "Lay the garment flat or hang it up, on its own, and take one photo. Vendeloizi can suggest its name, category and color.",
  },
  {
    title: "List it",
    card: "cut-pink",
    text: "Add the price and how many you have in each size. Publish, and it is in your stock and your online store.",
  },
  {
    title: "Sell it",
    card: "cut-green",
    text: "Share your link. Customers pick a size and write to your WhatsApp. When you sell one, tap its size.",
  },
];

/** enterDemo is null when this deployment has no demo store. */
export function LandingScreen({ enterDemo }: { enterDemo: EnterDemo | null }) {
  return (
    <>
      <div className="on-blue">
        <div className="mx-auto max-w-6xl px-4 md:px-8">
          <header className="flex min-h-14 items-center justify-between py-1">
            <span className="sign text-[1.4375rem]">Vendeloizi</span>
            <Link href="/login" className="btn-text">
              Log in
            </Link>
          </header>
          <main className="grid gap-x-16 pt-2 pb-5 md:grid-cols-[1.15fr_1fr] md:items-center md:pt-10 md:pb-20">
            <div>
              <h1 className="sign flex flex-col items-start text-[4.1rem] leading-none md:text-[6.5rem]">
                <span className="cut px-[0.26em] pt-[0.13em] pb-[0.19em]">Snap it, </span>
                <span className="cut cut-pink -mt-1 ml-[0.5em] -rotate-[1.6deg] px-[0.26em] pt-[0.13em] pb-[0.19em]">
                  list it,{" "}
                </span>
                <span className="cut cut-green -mt-1 ml-[0.1em] rotate-1 px-[0.26em] pt-[0.13em] pb-[0.19em]">
                  sell it.
                </span>
              </h1>
              <p className="mt-5 max-w-[40ch] text-lg md:text-2xl">
                Take one photo of a garment. In under a minute it is in your stock and in your online store.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-6 max-md:hidden">
                <Link href="/signup" className="btn btn-paper px-10">
                  Start free
                </Link>
                {enterDemo ? <TryDemo enterDemo={enterDemo} /> : null}
              </div>
            </div>
            <figure className="mt-4 md:mt-0">
              <div className="grid grid-cols-2 gap-2 md:gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/tee-photo.svg"
                  alt="Drawing of a striped tee photographed on a tiled floor"
                  width={800}
                  height={960}
                  className="aspect-[8/7] w-full object-cover md:aspect-[5/6]"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/illustrations/tee-on-model.svg"
                  alt="Drawing of the same striped tee worn by a model"
                  width={800}
                  height={960}
                  className="aspect-[8/7] w-full object-cover object-[50%_35%] md:aspect-[5/6]"
                />
              </div>
              <figcaption className="mt-2">
                <strong>Illustration.</strong> Your photo on the left, a preview on a model on the right.
              </figcaption>
            </figure>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 md:hidden">
              <Link href="/signup" className="btn btn-paper flex-1 whitespace-nowrap">
                Start free
              </Link>
              {enterDemo ? <TryDemo enterDemo={enterDemo} /> : null}
            </div>
          </main>
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-20">
        <h2 className="sign text-4xl md:text-5xl">From the rack to WhatsApp</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {steps.map((step) => (
            <li key={step.title}>
              <h3 className={`sign cut inline-block px-4 pt-2 pb-3 text-3xl ${step.card}`}>{step.title}</h3>
              <p className="mt-3 max-w-[42ch] text-lg">{step.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 max-w-[60ch] border-l-4 border-ink pl-4 text-lg">
          AI previews are optional. They always appear next to your real photo, clearly marked, and only if you turn them
          on.
        </p>
        <Link href="/signup" className="btn mt-10 w-full md:w-auto md:px-10">
          Open my store
        </Link>
        <footer className="mt-10">
          <Link href="/privacy" className="btn-text">
            What we do with your data
          </Link>
        </footer>
      </section>
    </>
  );
}
