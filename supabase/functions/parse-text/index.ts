// parse-text: a typed note or a pasted email/SMS -> draft transactions (user reviews, then saves).

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/llm.ts";
import { loadUserContext, parseMoneyText } from "../_shared/context.ts";

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
        const { text, source } = await req.json();
        if (!text || typeof text !== "string") return json({ error: "text is required" }, 400);

        const db = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_ANON_KEY")!,
            { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
        );
        const ctx = await loadUserContext(db);
        const r = await parseMoneyText(text, ctx);
        const src = ["email", "sms"].includes(source) ? source : "manual";
        return json({ ...r, transactions: r.transactions.map((t) => ({ ...t, source: src })) });
    } catch (e: any) {
        return json({ error: String(e?.message ?? e) }, 500);
    }
});
