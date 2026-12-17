/**
 * Names as people typed them, shown with capitals: "simran dhanjal" -> "Simran Dhanjal".
 * Only words typed fully in small letters change, so "McDonald", "JP" and emails stay as they are.
 * For showing only: what people typed is never changed in the database.
 */
export function nameCase(name: string | null | undefined): string {
  const typed = (name ?? "").trim();
  if (typed.startsWith("(")) return typed; // "(no name)"
  return typed.replace(/\S+/g, (w) =>
    /[@\d_]|\.\p{L}/u.test(w) || w !== w.toLowerCase()
      ? w
      : w.replace(/(^|[-'’])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()),
  );
}

/** First and last name with capitals, or "" when there is none. */
export function personName(
  p: { first_name?: string | null; last_name?: string | null } | null | undefined,
): string {
  return nameCase([p?.first_name, p?.last_name].filter(Boolean).join(" "));
}
