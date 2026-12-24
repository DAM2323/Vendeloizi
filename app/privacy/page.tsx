import { PrivacyScreen } from "@/components/landing/privacy-screen";
import { titled } from "@/lib/server/i18n";

export const generateMetadata = titled("privacy");

export default function Page() {
  return <PrivacyScreen />;
}
