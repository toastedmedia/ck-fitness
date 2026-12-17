/**
 * Names as people typed them, shown with tidy capitals: "simran dhanjal" and "SIMRAN DHANJAL" both
 * become "Simran Dhanjal". Mixed words ("McDonald"), short initials ("JP") and emails stay as they
 * are. For showing only: what people typed is never changed in the database.
 */
export function nameCase(name: string | null | undefined): string {
  const typed = (name ?? "").trim();
  if (typed.startsWith("(")) return typed; // "(no name)"
  return typed.replace(/\S+/g, (w) => {
    if (/[@\d_]|\.\p{L}/u.test(w)) return w;
    const small = w === w.toLowerCase();
    // Two letters in capitals are more likely initials than a name.
    const shouted = w === w.toUpperCase() && (w.match(/\p{L}/gu) ?? []).length > 2;
    if (!small && !shouted) return w;
    return w
      .toLowerCase()
      .replace(/(^|[-'’])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  });
}

/** First and last name with capitals, or "" when there is none. */
export function personName(
  p: { first_name?: string | null; last_name?: string | null } | null | undefined,
): string {
  return nameCase([p?.first_name, p?.last_name].filter(Boolean).join(" "));
}
