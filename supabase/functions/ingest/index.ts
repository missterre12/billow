// ingest: automatic import from email (Gmail Apps Script) or SMS (iPhone Shortcuts / Android forwarder).
// Auth: the user's secret ingest_token (no login on those devices). Deployed with verify_jwt = false.
// Flow: token -> user, skip if already imported, AI parse, save, push notification.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/llm.ts";
import { errorResponse, rateLimit, readJson } from "../_shared/guard.ts";
import { loadUserContext, parseMoneyText } from "../_shared/context.ts";
import { pushToUser } from "../_shared/push.ts";

const MSG = {
    out: { id: "Transaksi keluar", ko: "지출 기록", en: "Money out" },
    in: { id: "Uang masuk", ko: "입금 기록", en: "Money in" },
    check: { id: "cek lagi", ko: "확인 필요", en: "please check" },
};

function fmt(amount: number, currency: string, lang: string) {
    const locale = lang === "ko" ? "ko-KR" : lang === "id" ? "id-ID" : "en-US";
    try { return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount); }
    catch { return `${currency} ${amount}`; }
}

async function sha256(s: string) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
        const body = await readJson(req, 200_000);
        const { token, text, subject, from } = body ?? {};
        const source = body?.source === "sms" ? "sms" : "email";
        if (!token || typeof token !== "string") return json({ error: "token required" }, 401);

        const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
        const { data: settings } = await admin.from("user_settings")
            .select("user_id").eq("ingest_token", token).maybeSingle();
        if (!settings) return json({ error: "invalid token" }, 401);
        const userId = settings.user_id as string;

        // "Test notification" button in Settings: push only, nothing saved.
        if (body.test === true) {
            await rateLimit(userId, "test");
            const r = await pushToUser(admin, userId, { title: "🔔 Billow", body: "Test OK ✓", url: "/" });
            return json({ status: "test", ...r });
        }
        if (!text || typeof text !== "string") return json({ error: "text required" }, 400);

        // Same email/SMS twice -> import once.
        const externalId = String(body.external_id ?? "") || await sha256(`${source}|${subject ?? ""}|${text}`);
        const { data: existing } = await admin.from("transactions")
            .select("id").eq("user_id", userId).eq("external_id", externalId).limit(1);
        if (existing?.length) return json({ status: "already_imported" });

        await rateLimit(userId, "ingest");
        const ctx = await loadUserContext(admin, userId);
        const input = [from ? `From: ${from}` : "", subject ? `Subject: ${subject}` : "", text].filter(Boolean).join("\n");
        const parsed = await parseMoneyText(input, ctx);
        if (!parsed.is_financial) return json({ status: "not_financial" });

        const saved = [];
        for (const [i, t] of parsed.transactions.entries()) {
            // possible duplicate of a receipt already scanned (same amount, ±1 day)
            const d0 = new Date(t.date + "T00:00:00Z");
            const lo = new Date(d0.getTime() - 86400_000).toISOString().slice(0, 10);
            const hi = new Date(d0.getTime() + 86400_000).toISOString().slice(0, 10);
            const { data: dup } = await admin.from("transactions").select("id")
                .eq("user_id", userId).eq("amount", t.amount).eq("direction", t.direction)
                .gte("occurred_on", lo).lte("occurred_on", hi).limit(1);

            const { data: row, error } = await admin.from("transactions").insert({
                user_id: userId,
                occurred_on: t.date,
                direction: t.direction,
                amount: t.amount,
                currency: t.currency,
                merchant: t.merchant,
                category: t.category,
                source,
                note: t.note,
                external_id: i === 0 ? externalId : `${externalId}#${i}`,
                needs_review: t.needs_review,
                review_reasons: t.review_reasons,
                possible_duplicate_of: dup?.[0]?.id ?? null,
            }).select("id").single();
            if (error) {
                if (error.code === "23505") continue; // unique external_id: imported by a parallel call
                throw error;
            }
            saved.push(row.id);

            const lang = ctx.lang;
            const title = `${t.direction === "out" ? "💸" : "💰"} ${MSG[t.direction][lang]} ${fmt(t.amount, t.currency, lang)}`;
            const bodyText = [t.merchant, t.note, t.needs_review ? `⚠ ${MSG.check[lang]}` : ""].filter(Boolean).join(" · ");
            await pushToUser(admin, userId, { title, body: bodyText || source, url: "/" });
        }
        return json({ status: "saved", ids: saved });
    } catch (e) {
        return errorResponse(e);
    }
});
