/**
 * Wraps every signed-in page and is re-created on each navigation, so the new design can let the
 * page "breathe" in (a soft fade and settle, see globals.css). The current design shows it unchanged.
 * It keeps the same column and spacing as <main>, so pages lay out exactly as before.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-breathe flex flex-col gap-3">{children}</div>;
}
