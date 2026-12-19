// ask: a plain-language question about the user's own money data.
// Totals are computed in code; the model only explains them, so it can't make up sums.

import { createClient } from "npm:@supabase/supabase-js@2";
import { errorResponse, getUserId, HttpError, rateLimit, readJson } from "../_shared/guard.ts";
import { callText, corsHeaders, json, todaySeoul } from "../_shared/llm.ts";

const SYSTEM = `You are a personal spending assistant. Answer the user's question using ONLY the data given.
- Use the PRECOMPUTED TOTALS for any sum; do not add numbers yourself unless they are not precomputed.
- Write amounts with their currency (₩23,400 / Rp45.000 / $12.99). Never add different currencies together.
- If the data can't answer the question, say so and say what data is missing.
- Answer in the same language as the question. Keep it under 120 words.`;

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
        const body = await readJson(req, 4_000);
        const question = typeof body?.question === "string" ? body.question.trim().slice(0, 500) : "";
        if (!question) throw new HttpError(400, "question_required");
        await rateLimit(await getUserId(req), "ask");

        const supabase = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_ANON_KEY")!,
            { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
        );

        const since = new Date(Date.now() - 180 * 86400_000).toISOString().slice(0, 10);
        const [{ data: txs }, { data: items }] = await Promise.all([
            supabase.from("transactions")
                .select("occurred_on,direction,amount,currency,merchant,category,source,note")
                .gte("occurred_on", since).order("occurred_on", { ascending: false }).limit(1000),
            supabase.from("items")
                .select("normalized_name,store,purchased_on,unit_price,quantity,line_total,currency,category")
                .gte("purchased_on", since).order("purchased_on", { ascending: false }).limit(1500),
        ]);

        // Precomputed totals: per month, per direction, per category.
        const totals: Record<string, number> = {};
        for (const t of txs ?? []) {
            const m = t.occurred_on.slice(0, 7);
            for (const k of [`${m} ${t.currency} ${t.direction} TOTAL`, `${m} ${t.currency} ${t.direction} ${t.category}`]) {
                totals[k] = (totals[k] ?? 0) + Number(t.amount);
            }
        }
        const itemTotals: Record<string, number> = {};
        for (const it of items ?? []) {
            const m = (it.purchased_on ?? "").slice(0, 7);
            const k = `${m} ${it.currency} items ${it.category}`;
            itemTotals[k] = (itemTotals[k] ?? 0) + Number(it.line_total);
        }

        const csv = (rows: any[], cols: string[]) =>
            [cols.join(","), ...rows.map((r) => cols.map((c) => String(r[c] ?? "").replace(/,/g, " ")).join(","))].join("\n");

        const context = [
            `TODAY: ${todaySeoul()}`,
            `PRECOMPUTED TOTALS (month currency direction category: amount):\n${Object.entries({ ...totals, ...itemTotals }).sort().map(([k, v]) => `${k}: ${v}`).join("\n")}`,
            `TRANSACTIONS:\n${csv(txs ?? [], ["occurred_on", "direction", "amount", "currency", "merchant", "category", "source", "note"])}`,
            `ITEMS:\n${csv(items ?? [], ["purchased_on", "store", "normalized_name", "unit_price", "quantity", "line_total", "currency", "category"])}`,
        ].join("\n\n");

        const answer = await callText(SYSTEM, [
            { kind: "text", text: `${context}\n\nQUESTION: ${question}` },
        ]);
        return json({ answer: answer.trim() });
    } catch (e) {
        return errorResponse(e);
    }
});
