// scan-receipt: photo of a receipt or bill -> draft transaction with line items.
// Nothing is saved here. The app shows the draft, the user checks it, then saves.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
    amountDigitVariants, callJSON, corsHeaders, dateReason, isISODate, json, maskPII, normCurrency, toNum, todaySeoul,
} from "../_shared/llm.ts";
import { errorResponse, getUserId, HttpError, rateLimit, readJson } from "../_shared/guard.ts";
import { cleanCategory, loadUserContext, type UserContext } from "../_shared/context.ts";

const SYSTEM = (ctx: UserContext) => `You read shopping receipts and bills (Korean 영수증 / 관리비 / 전기 / 통신 고지서, Indonesian struk / tagihan, or any other language).
Extract data exactly as printed. Never invent values. If something is not visible, use null.

Return JSON:
{
  "doc_type": "receipt" | "bill" | "other",
  "store": string | null,
  "date": "YYYY-MM-DD" | null,           // purchase date, or due date for bills
  "currency": "ISO 4217 code",           // KRW for 원/₩, IDR for Rp, USD for $ ... If unclear use "${ctx.defaultCurrency}"
  "total": number | null,                // final amount paid / due
  "total_quote": string | null,          // exact printed text showing the total, e.g. "합계 23,400" or "TOTAL Rp 45.000"
  "payment_method": string | null,
  "items": [
    {
      "raw_name": string,                // exactly as printed, e.g. "서울우)흰우유1L"
      "normalized_name": string,         // clean product name with size, e.g. "서울우유 흰우유 1L"
      "category": one of ${JSON.stringify(ctx.categories)},
      "unit_price": number | null,
      "quantity": number,
      "line_total": number               // after item discount; negative for discount lines
    }
  ],
  "raw_text": string                     // full transcription, line by line
}

Rules:
- Numbers are plain numbers without separators (Rp 45.000 -> 45000, 23,400원 -> 23400, $12.99 -> 12.99).
- If one of the KNOWN NAMES below is the same product, reuse it exactly as normalized_name so prices can be compared.
- A discount line (할인, 쿠폰, diskon) is its own item with a negative line_total and category "other".
- Do not list tax summary lines (부가세, 과세물품가액, PPN, DPP) as items.
- For bills, add one item per charge line (일반관리비, 전기료 ...).

Date rules (read the format from the document's own language and country, never assume one order):
- Korean (Hangul, 원, ₩): year-month-day. "26-12-20", "26.12.20", "2026/12/20", "2026년 12월 20일" are all 2026-12-20. A 2-digit first number is the YEAR (26 = 2026).
- Indonesian (Rp, tgl, struk): day-month-year. "20-12-26", "20/12/2026", "20 Des 2026" are all 2026-12-20. A 2-digit last number is the year.
- English / US ($, USD): month/day/year. "12/20/26" is 2026-12-20. Other English-speaking countries (UK, AU) use day/month/year.
- If the language does not decide it, pick the order that gives a real calendar date (month 1-12, day 1-31) that is not in the future. 2-digit years mean 20xx.
- Output the date only as YYYY-MM-DD.
- Today's date (Asia/Seoul) is ${todaySeoul()}.`;

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
        const { image, mimeType } = await readJson(req, 4_000_000);
        if (!image || typeof image !== "string") throw new HttpError(400, "image_required");
        if (image.length > 2_800_000) throw new HttpError(413, "image_too_large"); // ~2 MB
        if (mimeType && !/^image\/(jpeg|png|webp|heic|heif)$/.test(String(mimeType))) throw new HttpError(400, "bad_image_type");
        await rateLimit(await getUserId(req), "scan");

        const db = createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_ANON_KEY")!,
            { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
        );
        const ctx = await loadUserContext(db);

        const { data: known } = await db
            .from("items").select("normalized_name").order("created_at", { ascending: false }).limit(400);
        const knownNames = [...new Set((known ?? []).map((r: any) => r.normalized_name))].slice(0, 200);

        const out = await callJSON(SYSTEM(ctx), [
            { kind: "text", text: `KNOWN NAMES:\n${knownNames.join("\n") || "(none yet)"}` },
            { kind: "image", mimeType: mimeType ?? "image/jpeg", base64: image },
        ]);

        return json(validate(out, ctx));
    } catch (e) {
        return errorResponse(e);
    }
});

/** Checks done in plain code, not by the AI. Anything suspicious becomes a review reason. */
function validate(out: any, ctx: UserContext) {
    const reasons: string[] = [];
    const rawText = maskPII(String(out.raw_text ?? ""));
    const digitsOf = (s: string) => s.replace(/[^\d]/g, "");
    // rounding tolerance: 10 for big-unit currencies (KRW, IDR), 5 cents otherwise
    const tol = (n: number) => (Math.abs(n) >= 1000 ? 10 : 0.05);

    const items = (Array.isArray(out.items) ? out.items : [])
        .map((it: any) => ({
            raw_name: String(it.raw_name ?? "").slice(0, 120),
            normalized_name: String(it.normalized_name ?? it.raw_name ?? "").slice(0, 120),
            category: cleanCategory(it.category, ctx),
            unit_price: toNum(it.unit_price),
            quantity: typeof it.quantity === "number" && it.quantity > 0 ? it.quantity : 1,
            line_total: toNum(it.line_total) ?? 0,
        }))
        .filter((it: any) => it.raw_name);

    const total = toNum(out.total);
    const itemsSum = Math.round(items.reduce((s: number, it: any) => s + it.line_total, 0) * 100) / 100;

    // 1. Total must be visible on the document.
    if (total === null) reasons.push("total_missing");
    else {
        const variants = amountDigitVariants(total);
        const quoteOk = variants.some((v) => digitsOf(String(out.total_quote ?? "")).includes(v));
        const inText = variants.some((v) => digitsOf(rawText).includes(v));
        if (!quoteOk && !inText) reasons.push("total_not_found_in_text");
    }

    // 2. Items must add up to the total.
    if (total !== null && items.length > 0 && Math.abs(itemsSum - total) > tol(total)) {
        reasons.push("items_sum_mismatch");
    }

    // 3. Date must be valid and not in the future (bills may have a future due date).
    let date = out.date;
    if (!isISODate(date)) { reasons.push("date_missing"); date = todaySeoul(); }
    else { const r = dateReason(date, out.doc_type === "bill"); if (r) reasons.push(r); }

    // 4. Unit price x quantity must match each line.
    for (const it of items) {
        if (it.unit_price !== null && it.line_total > 0 &&
            Math.abs(it.unit_price * it.quantity - it.line_total) > tol(it.line_total)) {
            reasons.push(`item_math:${it.raw_name}`);
        }
    }

    return {
        doc_type: ["receipt", "bill"].includes(out.doc_type) ? out.doc_type : "other",
        store: out.store ? String(out.store).slice(0, 120) : null,
        date,
        currency: normCurrency(out.currency, ctx.defaultCurrency),
        total: total ?? itemsSum,
        total_quote: out.total_quote ?? null,
        payment_method: out.payment_method ?? null,
        items,
        items_sum: itemsSum,
        raw_text: rawText,
        review_reasons: reasons,
        needs_review: reasons.length > 0,
    };
}
