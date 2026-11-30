/** How people reach the team. The WhatsApp button is on every email and in Profile. */
export const WHATSAPP = {
  display: "+1 672-962-2219",
  url: "https://wa.me/16729622219",
} as const;

export const APP_STORE_URL = "https://apps.apple.com/app/chardikala-fitness/id6822478487";

export const WHATSAPP_BUTTON = `<p style="margin:0 0 10px"><a href="${WHATSAPP.url}" style="display:inline-block;background:#25d366;color:#0b2e17;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:999px">Chat with us on WhatsApp</a></p>`;

export const WHATSAPP_TEXT = `WhatsApp us: ${WHATSAPP.display} ${WHATSAPP.url}`;
