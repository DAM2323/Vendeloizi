import { LandingScreen } from "@/components/landing/landing-screen";
import { enterDemo } from "@/lib/server/actions/auth";
import { demoStoreSlug } from "@/lib/server/env";

export default function Page() {
  return <LandingScreen enterDemo={demoStoreSlug() ? enterDemo : null} />;
}
