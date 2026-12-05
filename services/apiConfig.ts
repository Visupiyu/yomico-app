import { Alert, Linking } from "react-native";
import appJson from "../app.json";

// Base URL of the YOMICO web app's deployed API (Visupiyu/yogi, Next.js on
// Vercel) — the mobile app's server-authoritative order-creation endpoint
// lives there (app/api/mobile/place-order), since Firestore rules deny
// client-side order creation for every platform (orders' `allow create: if
// false`).
export const API_BASE_URL = "https://www.yomico.in";

// One idempotency key per Checkout visit — CheckoutScreen generates this
// once on mount (a fresh visit always gets a fresh key; a retry within the
// same visit, including a fast double-tap that slips past the loading
// guard, reuses it), matching app/api/mobile/place-order's
// IDEMPOTENCY_KEY_PATTERN (^[A-Za-z0-9_-]{8,64}$).
export function generateIdempotencyKey(): string {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2) +
    Math.random().toString(36).slice(2)
  );
}

// ---------------------------------------------------------------------------
// Minimum supported app version (server-controlled; see the web app's
// lib/customerAppVersion.ts). Every API request that the server version-gates
// carries the installed app version. This is a compatibility signal only —
// the server never treats it as identity or permission.
// ---------------------------------------------------------------------------

export const APP_VERSION: string = appJson.expo.version;
export const APP_VERSION_HEADER = "X-Yomico-App-Version";
export const APP_UPDATE_REQUIRED = "APP_UPDATE_REQUIRED";

// The store listing to open from the "Update required" prompt. NOT CONFIGURED:
// no published store URL exists in this repository yet. Set it (an https
// play.google.com / apps.apple.com URL) once the listing is live. Until then
// the prompt uses the URL the server sends (CUSTOMER_APP_UPDATE_URL), and if
// neither is set it shows the message without an Update button.
export const APP_STORE_URL: string | null = null;

const STORE_URL = /^https:\/\/(play\.google\.com|apps\.apple\.com)\/\S*$/;

export function appVersionHeaders(): Record<string, string> {
  return { [APP_VERSION_HEADER]: APP_VERSION };
}

/**
 * If a server response says this build is no longer supported, tell the
 * customer and offer the store page. Returns true when it handled the
 * response (the caller should stop), false otherwise.
 */
export function handleAppUpdateRequired(data: any): boolean {
  if (data?.code !== APP_UPDATE_REQUIRED) return false;
  const serverUrl = typeof data?.updateUrl === "string" && STORE_URL.test(data.updateUrl) ? data.updateUrl : null;
  const url = serverUrl || (APP_STORE_URL && STORE_URL.test(APP_STORE_URL) ? APP_STORE_URL : null);
  const minVersion = typeof data?.minVersion === "string" ? data.minVersion : "";
  const message =
    `This version of the YOMICO app (${APP_VERSION}) is no longer supported. ` +
    `Please update to ${minVersion ? `version ${minVersion} or later` : "the latest version"} to continue.`;
  Alert.alert(
    "Update Required",
    message,
    url
      ? [
          { text: "Later", style: "cancel" },
          { text: "Update", onPress: () => { Linking.openURL(url).catch(() => undefined); } },
        ]
      : [{ text: "OK" }]
  );
  return true;
}
