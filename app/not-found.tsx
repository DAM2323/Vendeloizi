import Link from "next/link";
import { MessageScreen } from "@/components/ui/message-screen";

export default function NotFound() {
  return (
    <MessageScreen
      title="Nothing here"
      action={
        <Link href="/" className="btn">
          Go to the start page
        </Link>
      }
    >
      <p>This page does not exist. The link may be old or incomplete.</p>
    </MessageScreen>
  );
}
