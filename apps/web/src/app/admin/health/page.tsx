import type { Metadata } from "next";
import { ABtn, Flash, H1, Panel, Status, Table, Tile } from "@/components/admin/ui";
import { OPS, requireStaff } from "@/lib/admin";
import { loadSiteHealth } from "@/lib/site-health";
import { clearErrors } from "./actions";

export const metadata: Metadata = { title: "Site health" };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** Owners and admins: server errors on the live site and the automatic check after every update. */
export default async function SiteHealthPage({
  searchParams,
}: {
  searchParams: Promise<{ cleared?: string }>;
}) {
  const sp = await searchParams;
  const { db } = await requireStaff(OPS);
  const { errors, checks } = await loadSiteHealth(db);
  const last = checks[0];
  const day = Date.now() - 86_400_000;
  const today = errors.filter((e) => new Date(e.last_at).getTime() > day);

  return (
    <>
      <H1 sub="After every update an automatic test opens the live site as a visitor, a member and an admin. Errors people hit on the site are listed here too. Owners and admins get an email when something breaks.">
        Site health
      </H1>
      {sp.cleared ? <Flash>Error list cleared.</Flash> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          value={last ? (last.ok ? "Passed" : "Failed") : "Not yet"}
          label="Last automatic check"
          tone={last ? (last.ok ? "green" : "pink") : undefined}
          note={last ? when(last.at) : "Runs after the next update"}
        />
        <Tile
          value={checks.filter((c) => c.ok).length + " / " + checks.length}
          label="Recent checks passed"
        />
        <Tile
          value={today.length}
          label="Kinds of error in the last 24 hours"
          tone={today.length ? "orange" : undefined}
        />
        <Tile
          value={today.reduce((n, e) => n + e.count, 0)}
          label="Times people hit them"
        />
      </div>

      <Panel title="Automatic checks after each update">
        {checks.length ? (
          <Table head={["When", "Result", "Update", "What it found"]}>
            {checks.map((c) => (
              <tr key={c.at}>
                <td className="whitespace-nowrap">{when(c.at)}</td>
                <td>
                  <Status tone={c.ok ? "ok" : "bad"}>{c.ok ? "Passed" : "Failed"}</Status>
                </td>
                <td className="font-mono text-xs">{c.sha || "-"}</td>
                <td className="text-sm">
                  {c.summary || "-"}{" "}
                  {c.url ? (
                    <a
                      href={c.url}
                      className="font-bold text-brand underline"
                      target="_blank"
                      rel="noopener"
                    >
                      Report
                    </a>
                  ) : null}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="text-sm text-muted">
            No check has reported yet. The first one runs after the next update.
          </p>
        )}
      </Panel>

      <Panel title="Errors people hit on the site">
        {errors.length ? (
          <>
            <Table head={["Last seen", "Page", "Error", "Times", "First seen"]}>
              {errors.map((e) => (
                <tr key={e.sig}>
                  <td className="whitespace-nowrap">{when(e.last_at)}</td>
                  <td className="font-mono text-xs">{e.path}</td>
                  <td className="max-w-md text-sm">{e.message}</td>
                  <td>{e.count}</td>
                  <td className="whitespace-nowrap">{when(e.first_at)}</td>
                </tr>
              ))}
            </Table>
            <form action={clearErrors} className="mt-3">
              <ABtn>Clear the list (after they are fixed)</ABtn>
            </form>
          </>
        ) : (
          <p className="text-sm text-muted">No errors recorded. All good.</p>
        )}
      </Panel>
    </>
  );
}
