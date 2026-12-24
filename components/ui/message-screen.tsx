import type { ReactNode } from "react";

/** Full page message for things that are missing or broken: says what happened and what to do next. */
export function MessageScreen({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-4 py-10">
      <h1 className="self-start">
        <span className="sign cut inline-block -rotate-1 px-5 py-4 text-4xl">{title}</span>
      </h1>
      <div className="text-lg">{children}</div>
      {action}
    </main>
  );
}
