// Sends a Web Push notification to every device the user has subscribed.

import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

let configured = false;
function configure() {
    if (configured) return true;
    const pub = Deno.env.get("VAPID_PUBLIC_KEY");
    const priv = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!pub || !priv) return false;
    webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com", pub, priv);
    configured = true;
    return true;
}

export async function pushToUser(
    admin: SupabaseClient, userId: string, payload: { title: string; body: string; url?: string },
) {
    if (!configure()) return { sent: 0, skipped: "VAPID keys not set" };
    const { data: subs } = await admin.from("push_subscriptions")
        .select("id,endpoint,p256dh,auth").eq("user_id", userId);
    let sent = 0;
    for (const s of subs ?? []) {
        try {
            await webpush.sendNotification(
                { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                JSON.stringify(payload),
                { TTL: 3600, urgency: "high" },
            );
            sent++;
        } catch (e: any) {
            // 404/410 = the browser unsubscribed; clean it up.
            if (e?.statusCode === 404 || e?.statusCode === 410) {
                await admin.from("push_subscriptions").delete().eq("id", s.id);
            }
        }
    }
    return { sent };
}
