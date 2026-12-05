import type { Metadata } from "next";
import Link from "next/link";
import { ALWAYS_SENT, EMAIL_LABELS, renderEmail, type EmailKey } from "@ck/core";
import { EmailHeader } from "@/components/admin/EmailTabs";
import { ABtn, Flash, Panel, Status, chipCls } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { emailConfigured } from "@/lib/email/send";
import { sendTestEmail } from "../../actions";

export const metadata: Metadata = { title: "App emails" };

/** Emails the app sends by itself (welcome, reminders, receipts), shown as members see them. */
export default async function AppEmails({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; k?: string }>;
}) {
  const sp = await searchParams;
  await requireStaff(OPS);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://app.chardikalafitness.com";
  const keys = Object.keys(EMAIL_LABELS) as EmailKey[];
  const open = keys.includes(sp.k as EmailKey) ? (sp.k as EmailKey) : keys[0];
  const e = renderEmail(
    open,
    { name: "Priya" },
    {
      siteUrl: site,
      unsubscribeUrl: ALWAYS_SENT.includes(open)
        ? undefined
        : `${site}/unsubscribe-sample`,
    },
  );
  return (
    <>
      <EmailHeader on="automations" />
      <nav className="flex flex-wrap gap-2" aria-label="Automation type">
        <Link href="/admin/emails/series" className={chipCls(false)}>
          Email journeys
        </Link>
        <Link href="/admin/emails/app" aria-current="page" className={chipCls(true)}>
          Built-in app emails
        </Link>
      </nav>
      {sp.sent ? (
        <Flash>Test email sent to {sp.sent}. Check your inbox (and spam).</Flash>
      ) : null}
      {sp.error ? (
        <Flash bad>
          The test email did not send. Check the email connection in Vercel.
        </Flash>
      ) : null}
      {emailConfigured() ? null : (
        <Flash bad>
          Sending is not connected yet: add RESEND_API_KEY in Vercel and redeploy.
        </Flash>
      )}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Panel title="Sent by the app on its own">
          <p className="mb-3 text-xs text-muted">
            Reminders follow each member&apos;s choices in Profile and have a turn-off
            link. Account, billing and booking emails always send. No email contains
            health details.
          </p>
          <ul className="grid gap-1">
            {keys.map((k) => (
              <li key={k}>
                <Link
                  href={`/admin/emails/app?k=${k}`}
                  aria-current={k === open ? "page" : undefined}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm ${k === open ? "bg-brand text-on-brand" : "hover:bg-page"}`}
                >
                  <span className="font-semibold">{EMAIL_LABELS[k]}</span>
                  {ALWAYS_SENT.includes(k) ? (
                    <span
                      className={`text-[11px] ${k === open ? "text-white/70" : "text-muted"}`}
                    >
                      Always
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={EMAIL_LABELS[open]}>
          <p className="text-xs text-muted">
            Subject: <b className="text-brand">{e.subject}</b> ·{" "}
            <Status tone={ALWAYS_SENT.includes(open) ? "mute" : "ok"}>
              {ALWAYS_SENT.includes(open)
                ? "Always sent"
                : "Follows the member's email choices"}
            </Status>
          </p>
          <iframe
            title={`Preview: ${EMAIL_LABELS[open]}`}
            srcDoc={e.html}
            sandbox=""
            className="mt-3 h-[560px] w-full rounded-xl border border-line bg-white"
          />
          <form action={sendTestEmail} className="mt-3">
            <input type="hidden" name="key" value={open} />
            <ABtn variant="ghost">Send a test to me</ABtn>
          </form>
        </Panel>
      </div>
    </>
  );
}
