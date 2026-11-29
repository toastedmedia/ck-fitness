import { flags } from "@/lib/flags";
import { AppleHealthCard } from "@/components/home/AppleHealthCard";

/**
 * Apple Health on Home. "top": the iPhone app 1.0.2+ (Connect card and one-time popup). "bottom": the
 * website and older app versions keep the quiet "Coming soon" card unless the preview flag is off.
 */
export function AppleHealthPreview({ placement }: { placement: "top" | "bottom" }) {
  return (
    <AppleHealthCard preview={flags.show_apple_health_preview} placement={placement} />
  );
}
