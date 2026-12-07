import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { canSwitchDesign, DESIGN_COOKIE, showNewDesign } from "@ck/core";
import { getSwitches } from "@/lib/switches";
import { getViewer } from "@/lib/viewer";

/**
 * The Dec 2026 design: owners and admins first (switch in Profile), everyone once the New app design switch is on (Admin -> Settings).
 * Decided on the server from her staff roles, never from the browser alone.
 */
export const getDesign = cache(async () => {
  const [{ viewer }, jar] = await Promise.all([getViewer(), cookies()]);
  const input = {
    everyone: (await getSwitches()).newDesign,
    roles: viewer.staffRoles,
    cookie: jar.get(DESIGN_COOKIE)?.value,
  };
  return { v2: showNewDesign(input), canSwitch: canSwitchDesign(input) };
});
