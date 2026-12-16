import { existsSync } from "node:fs";
import { join } from "node:path";
import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android push needs Firebase: the push plugin crashes the app when android/app/google-services.json
 * is missing. So the plugin is part of the Android build only once that file is in the repo (it holds
 * public app settings, not secrets). The server key stays in Vercel (FCM_SERVICE_ACCOUNT).
 */
const androidPush = existsSync(join(process.cwd(), "android/app/google-services.json"));

/**
 * The app is a native shell around the live CK Fitness web app, so every web update reaches
 * members instantly with no store review. "CKFitnessApp" in the browser identity tells the web app
 * to hide prices and purchase buttons inside the store apps (see apps/web/src/lib/native.ts).
 */
const config: CapacitorConfig = {
  appId: "com.chardikalafitness.app",
  appName: "Chardikala Fitness",
  webDir: "www",
  server: {
    url: "https://app.chardikalafitness.com",
    cleartext: false,
    errorPath: "error.html",
    // Links to other sites open in Safari instead of inside the app.
    allowNavigation: ["app.chardikalafitness.com", "*.supabase.co"],
  },
  ios: {
    appendUserAgent: "CKFitnessApp",
    // The page fills the whole screen; the web app keeps its own fixed navy strips behind the clock
    // and the home indicator (see globals.css, html[data-native]).
    contentInset: "never",
    backgroundColor: "#1b1b36",
    limitsNavigationsToAppBoundDomains: false,
  },
  android: {
    appendUserAgent: "CKFitnessApp",
    backgroundColor: "#1b1b36",
    allowMixedContent: false,
    // Android 15+ draws apps under the status and navigation bars; keep the page between them.
    adjustMarginsForEdgeToEdge: "auto",
    // Push needs Firebase (google-services.json) on Android, and Health is iPhone only. Without
    // Firebase the push plugin would crash the app, so it only joins the Android build once that
    // file exists (see androidPush above).
    includePlugins: [
      ...(androidPush ? ["@capacitor/push-notifications"] : []),
      "@capacitor/app",
      "@capacitor/haptics",
      "@capacitor/keyboard",
      "@capacitor/network",
      "@capacitor/share",
      "@capacitor/splash-screen",
      "@capacitor/status-bar",
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: "#ffffff",
      showSpinner: false,
    },
    StatusBar: { style: "DARK", backgroundColor: "#1b1b36" },
    Keyboard: { resize: "body" },
    // Show notifications as a banner with sound even while the app is open (1.0.1).
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
