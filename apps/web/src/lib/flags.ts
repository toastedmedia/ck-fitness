/** Later-phase features stay off until their phase ships (Build Guide §1). */
export const flags = {
  // Off since 2026-11-20 (owner decision): taken out of iOS 1.0 so Apple's review can finish.
  // Turn back on after approval; posts and settings are kept.
  community: false,
  aiCoach: false,
  nutrition: false,
  /**
   * CK Nutrition tracker + AI meal scanner. ON for every CK Member (paying or complimentary) since
   * 2026-12-06 (owner decision); free accounts see it locked. Uses Claude API credit (Admin -> Settings: scans a day).
   */
  nutrition_tracker_enabled: true,
  /** Unused since 2026-11-29: Apple Health turns itself on in the iPhone app 1.0.2+ (lib/native-health.ts). */
  apple_health_enabled: false,
  /** Unused since 2026-11-29: the "Coming soon" Apple Health card was removed from Home (owner wants Home simple). */
  show_apple_health_preview: true,
  progressPhotos: true,
  /**
   * Members buying CK Membership by themselves (Stripe checkout on the website). OFF: paid trainings are
   * included for studio clients and switched on by CK staff (Admin -> Give access). Existing subscribers keep access.
   */
  selfServeMembership: false,
  /**
   * The new design (Dec 2026: navy and white, Cal Sans headings, training thumbnails, floating tab bar).
   * ON for every member since 2026-12-01 (owner decision). OFF = only owners and admins see it.
   * Owners and admins can still switch themselves back in Profile. Website only: no Apple review needed.
   */
  newDesign: true,
} as const;
