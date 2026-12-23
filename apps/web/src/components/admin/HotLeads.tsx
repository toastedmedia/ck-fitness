import Link from "next/link";
import {
  CALL_OUTCOMES,
  HOT_LEADS_PER_DAY,
  formatPhone,
  toE164,
  whatsappLink,
  type HotLead,
} from "@ck/core";
import { logHotContact } from "@/app/admin/hot-actions";
import { SubmitBtn } from "./SubmitBtn";
import { Panel, btnCls } from "./ui";

/** Today: the few people most likely to join, why, and one tap to reach them. */
export function HotLeads({ people, done }: { people: HotLead[]; done: number }) {
  return (
    <Panel
      hot
      title="Contact today"
      right={
        <span className="text-[13px] font-semibold text-muted">
          {done} of {HOT_LEADS_PER_DAY} done
        </span>
      }
    >
      {people.length === 0 ? (
        <p className="py-2 text-[15px] text-muted">
          {done >= HOT_LEADS_PER_DAY
            ? "All 5 are done for today. A new list is ready tomorrow."
            : "Nobody else is close to joining right now. People appear here when they open checkout, ask about membership or train twice."}
        </p>
      ) : (
        <ol>
          {people.map((p) => {
            const e164 = toE164(p.phone);
            const wa = whatsappLink(e164, p.opener);
            return (
              <li key={p.key} className="border-t border-[#e3e5ee] py-4 first:border-t-0">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <Link
                      href={
                        p.contactId
                          ? `/admin/leads?lead=${p.contactId}`
                          : `/admin/users/${p.userId}`
                      }
                      className="text-base font-semibold text-brand hover:underline"
                    >
                      {p.name}
                    </Link>
                    <ul className="mt-0.5 text-[13px] text-muted">
                      {p.reasons.slice(0, 3).map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {wa ? (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={btnCls("primary")}
                        aria-label={`WhatsApp ${p.name}`}
                      >
                        WhatsApp
                      </a>
                    ) : null}
                    {e164 ? (
                      <a
                        href={`tel:${e164}`}
                        className={btnCls()}
                        aria-label={`Call ${p.name}`}
                      >
                        Call {formatPhone(e164)}
                      </a>
                    ) : null}
                    {!e164 && p.email ? (
                      <a
                        href={`mailto:${p.email}`}
                        className={btnCls("primary")}
                        aria-label={`Email ${p.name}`}
                      >
                        Email
                      </a>
                    ) : null}
                  </div>
                </div>
                <form
                  action={logHotContact.bind(null, p.userId, p.contactId)}
                  className="mt-3 flex flex-wrap items-center gap-2"
                >
                  <select
                    name="outcome"
                    aria-label={`What happened with ${p.name}`}
                    defaultValue="messaged"
                    className="min-h-10 rounded-[10px] border border-[#c9ccda] bg-white px-2 text-sm"
                  >
                    <option value="messaged">Sent a message</option>
                    {CALL_OUTCOMES.map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <input
                    name="note"
                    maxLength={400}
                    aria-label={`Note about ${p.name}`}
                    placeholder="Short note (optional)"
                    className="min-h-10 min-w-40 flex-1 rounded-[10px] border border-[#c9ccda] bg-white px-3 text-sm"
                  />
                  <SubmitBtn busy="Saving...">Save</SubmitBtn>
                </form>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
