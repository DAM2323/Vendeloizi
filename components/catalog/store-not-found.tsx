import Link from "next/link";
import { MessageScreen } from "@/components/ui/message-screen";

export function StoreNotFound() {
  return (
    <MessageScreen
      title="No store here"
      action={
        <Link href="/" className="btn-text self-start">
          Open your own store
        </Link>
      }
    >
      <p>Check the link: one wrong letter is enough. If it came from a seller, ask them to send it again.</p>
    </MessageScreen>
  );
}
