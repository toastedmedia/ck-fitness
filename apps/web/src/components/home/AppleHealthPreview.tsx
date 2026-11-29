import { flags } from "@/lib/flags";
import { AppleHealthCard } from "@/components/home/AppleHealthCard";

/**
 * Apple Health on Home. The iPhone app 1.0.2+ offers Connect (see AppleHealthCard); the website and
 * older app versions keep the quiet "Coming soon" card unless the preview flag is off.
 */
export function AppleHealthPreview() {
  return <AppleHealthCard preview={flags.show_apple_health_preview} />;
}
