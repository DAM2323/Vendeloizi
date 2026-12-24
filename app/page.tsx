import { LandingScreen } from "@/components/landing/landing-screen";
import { enterDemo } from "@/lib/server/actions/auth";
import { demoStoreSlug } from "@/lib/server/env";

/** Prerendered: turning the demo on or off with DEMO_STORE_SLUG shows here after the next build. */
export default function Page() {
  return <LandingScreen enterDemo={demoStoreSlug() ? enterDemo : null} />;
}
