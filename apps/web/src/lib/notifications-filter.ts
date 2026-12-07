import { getSwitches } from "@/lib/switches";

/**
 * PostgREST filter that leaves out notifications pointing into Community while it is switched
 * off, so nobody taps into a page that is not there. Keeps notifications without a link.
 */
export async function notificationFilter(): Promise<string | null> {
  return (await getSwitches()).community
    ? null
    : "link.is.null,link.not.like./community*";
}
