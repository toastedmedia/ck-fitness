import type { Metadata } from "next";
import Link from "next/link";
import { waDisplay } from "@ck/core";
import { ABtn, Flash, H1, Panel, Status, aInput } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { loadWaSettings, loadWaSync } from "@/lib/whatsapp";
import {
  checkWa,
  finishWa,
  newVerifyWord,
  saveWaSettings,
  subscribeWa,
} from "../actions";
import { ConnectButton } from "../ConnectButton";

export const metadata: Metadata = { title: "WhatsApp connection" };

const WEBHOOK = "https://app.chardikalafitness.com/api/whatsapp/webhook";
const lab = "text-xs font-bold text-brand";
const hint = "mt-1 text-xs text-muted";
const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-CA", {
        timeZone: "America/Vancouver",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "never";

export default async function WhatsAppSetup({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    error?: string;
    checked?: string;
    subscribed?: string;
    finished?: string;
  }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const { row, missing } = await loadWaSettings(db);
  const SUB =
    "Connect CK's WhatsApp Business number so chats appear in Admin -> WhatsApp.";
  if (missing || !row)
    return (
      <>
        <H1 sub={SUB}>WhatsApp connection</H1>
        <Panel title="One step first">
          <p className="text-sm">
            Paste and run <code>supabase/migrations/20261216000054_whatsapp.sql</code>{" "}
            (SQL 0054) in the Supabase SQL Editor, then reload this page.
          </p>
        </Panel>
      </>
    );
  const connected = Boolean(row.phone_number_id && row.token_enc);
  const sync = await loadWaSync(db);
  const started = Boolean(row.token_enc && row.waba_id);
  const unfinished =
    started &&
    (!row.phone_number_id || (row.coexistence && !(sync.contacts_at && sync.history_at)));
  return (
    <>
      <H1
        sub={SUB}
        right={
          <Link
            href="/admin/whatsapp"
            className="text-sm font-semibold text-brand underline"
          >
            Open the inbox
          </Link>
        }
      >
        WhatsApp connection
      </H1>
      {sp.saved ? <Flash>Saved.</Flash> : null}
      {sp.subscribed ? (
        <Flash>Meta will now send this app the WhatsApp messages.</Flash>
      ) : null}
      {sp.finished ? <Flash>Connected.</Flash> : null}
      {sp.checked ? <Flash>Meta says it works: {sp.checked}</Flash> : null}
      {sp.error ? <Flash bad>{sp.error}</Flash> : null}

      <Panel title="Status">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {row.enabled && connected ? (
            <Status tone="ok">On</Status>
          ) : connected ? (
            <Status tone="warn">Connected, switched off</Status>
          ) : (
            <Status tone="mute">Not connected</Status>
          )}
          {row.display_number ? (
            <span>{waDisplay(row.display_number.replace(/\D/g, ""))}</span>
          ) : null}
          {row.coexistence ? <Status tone="ok">Also on the phone app</Status> : null}
          <span className="text-muted">
            Last message from Meta: {when(row.last_webhook_at)}
          </span>
        </div>
        {row.last_error ? (
          <p className="mt-2 text-sm text-danger">Last problem: {row.last_error}</p>
        ) : null}
        {started && row.coexistence ? (
          <p className="mt-2 text-sm">
            <b>Old chats from the phone:</b>{" "}
            {sync.declined
              ? "not shared (this was turned off in the WhatsApp Business app)."
              : !sync.history_at
                ? "not asked for yet. Meta allows this for 24 hours after connecting."
                : (sync.progress ?? 0) >= 100
                  ? "all here. Find them in the inbox under All or Done."
                  : `on their way (${sync.progress ?? 0}%). Keep WhatsApp Business open on the phone.`}
          </p>
        ) : null}
        {unfinished ? (
          <form action={finishWa} className="mt-3">
            <ABtn variant="primary">Finish connecting</ABtn>
          </form>
        ) : null}
        {connected ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={checkWa}>
              <ABtn>Check with Meta</ABtn>
            </form>
            <form action={subscribeWa}>
              <ABtn>Receive messages (subscribe)</ABtn>
            </form>
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="1. Webhook (paste these into Meta)">
          <p className="text-sm">
            Meta app -&gt; WhatsApp -&gt; Configuration -&gt; Webhook -&gt; Edit. Then
            tick <b>messages</b>. If the number stays on the phone app, also tick{" "}
            <b>smb_message_echoes</b>, <b>history</b> and <b>smb_app_state_sync</b>{" "}
            <b>before</b> connecting: Meta sends the old chats only once.
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className={lab}>Callback URL</dt>
              <dd className="break-all font-mono text-xs">{WEBHOOK}</dd>
            </div>
            <div>
              <dt className={lab}>Verify token</dt>
              <dd className="break-all font-mono text-xs">{row.verify_token}</dd>
            </div>
          </dl>
          <p className={hint}>
            The App secret must be saved below first, or the app ignores Meta&apos;s
            messages.
          </p>
          <form action={newVerifyWord} className="mt-2">
            <ABtn>Make a new verify token</ABtn>
          </form>
        </Panel>

        <Panel title="2. Connect with Meta's pop-up (recommended)">
          {connected ? null : (
            <p className="mb-3 text-sm">
              <b>Publish the Meta app first.</b> Until then Meta sends no messages here,
              and the old chats, which it sends only once, would be missed.
            </p>
          )}
          {row.meta_app_id && row.signup_config_id && row.app_secret_enc ? (
            <ConnectButton appId={row.meta_app_id} configId={row.signup_config_id} />
          ) : (
            <p className="text-sm text-muted">
              Save the Meta app ID, the Embedded Signup configuration ID and the App
              secret below, then a green &quot;Connect WhatsApp with Meta&quot; button
              appears here. It keeps the number on the WhatsApp Business app on the phone.
            </p>
          )}
        </Panel>
      </div>

      <Panel title="3. Connection details">
        <form action={saveWaSettings} className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className={lab}>Meta app ID</span>
            <input
              name="meta_app_id"
              defaultValue={row.meta_app_id ?? ""}
              inputMode="numeric"
              className={aInput}
            />
            <p className={hint}>
              developers.facebook.com -&gt; your app -&gt; App settings -&gt; Basic.
            </p>
          </label>
          <label className="block">
            <span className={lab}>
              App secret {row.app_secret_enc ? "(saved; leave empty to keep)" : ""}
            </span>
            <input
              name="app_secret"
              type="password"
              autoComplete="off"
              className={aInput}
            />
            <p className={hint}>
              Same page, &quot;Show&quot;. Stored encrypted; never shown again.
            </p>
          </label>
          <label className="block">
            <span className={lab}>Embedded Signup configuration ID</span>
            <input
              name="signup_config_id"
              defaultValue={row.signup_config_id ?? ""}
              inputMode="numeric"
              className={aInput}
            />
            <p className={hint}>
              Facebook Login for Business -&gt; Configurations (WhatsApp Embedded Signup).
            </p>
          </label>
          <label className="block">
            <span className={lab}>WhatsApp number</span>
            <input
              name="display_number"
              defaultValue={row.display_number ?? "+16729622219"}
              className={aInput}
            />
          </label>
          <label className="block">
            <span className={lab}>Phone number ID</span>
            <input
              name="phone_number_id"
              defaultValue={row.phone_number_id ?? ""}
              inputMode="numeric"
              className={aInput}
            />
            <p className={hint}>
              Filled in by the pop-up, or copy from WhatsApp -&gt; API Setup.
            </p>
          </label>
          <label className="block">
            <span className={lab}>WhatsApp Business Account ID</span>
            <input
              name="waba_id"
              defaultValue={row.waba_id ?? ""}
              inputMode="numeric"
              className={aInput}
            />
          </label>
          <label className="block md:col-span-2">
            <span className={lab}>
              Access key{" "}
              {row.token_hint
                ? `(saved, ends in ${row.token_hint}; leave empty to keep)`
                : "(only if not using the pop-up)"}
            </span>
            <input name="token" type="password" autoComplete="off" className={aInput} />
            <p className={hint}>
              A permanent System User key with whatsapp_business_messaging and
              whatsapp_business_management. Stored encrypted.
            </p>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="coexistence" defaultChecked={row.coexistence} />{" "}
            The number also stays on the WhatsApp Business app
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="enabled" defaultChecked={row.enabled} /> WhatsApp
            is on (send and receive in Admin)
          </label>
          <div className="md:col-span-2">
            <ABtn variant="primary">Save</ABtn>
          </div>
        </form>
      </Panel>
    </>
  );
}
