import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { DemoInbox } from "./DemoInbox";

export const metadata: Metadata = {
  title: "WhatsApp demo",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * A practice copy of Admin > WhatsApp for Meta's app reviewers. It needs a sign-in, shows only
 * made-up chats kept in this file, reads and writes no database and calls neither WhatsApp nor
 * the assistant. Real chats live in Admin > WhatsApp, which only owners, admins and coaches open.
 */
export default async function WhatsAppDemo() {
  await requireUser();
  return (
    <div className="admin-c min-h-dvh bg-white">
      <main className="mx-auto flex max-w-[1320px] flex-col gap-4 px-4 pb-24 pt-5 md:px-9 md:pt-8">
        <DemoInbox />
      </main>
    </div>
  );
}
