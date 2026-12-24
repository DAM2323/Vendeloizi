import Link from "next/link";
import { MessageScreen } from "@/components/ui/message-screen";

export function ProductNotFound() {
  return (
    <MessageScreen
      title="This garment is gone"
      action={
        <Link href="/app" className="btn">
          Go to my garments
        </Link>
      }
    >
      <p>It was deleted, or the link belongs to another store.</p>
    </MessageScreen>
  );
}
