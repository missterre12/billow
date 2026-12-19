// Loads per-user context (settings, custom categories) and builds the text parser
// shared by parse-text (manual) and ingest (automatic email / SMS).

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
    amountDigitVariants, BUILTIN_CATEGORIES, callJSON, isISODate, maskPII, normCurrency, toNum, todaySeoul,
} from "./llm.ts";

export interface UserContext {
    lang: "id" | "ko" | "en";
    defaultCurrency: string;
    categories: string[];
}

export async function loadUserContext(db: SupabaseClient, userId?: string): Promise<UserContext> {
    let sq = db.from("user_settings").select("lang,default_currency");
    let cq = db.from("categories").select("name");
    if (userId) { sq = sq.eq("user_id", userId); cq = cq.eq("user_id", userId); }
    const [{ data: s }, { data: c }] = await Promise.all([sq.maybeSingle(), cq]);
    return {
        lang: (s?.lang as UserContext["lang"]) ?? "id",
        defaultCurrency: s?.default_currency ?? "KRW",
        categories: [...BUILTIN_CATEGORIES, ...((c ?? []).map((r: any) => r.name))],
    };
}

export function cleanCategory(v: unknown, ctx: UserContext): string {
    return typeof v === "string" && ctx.categories.includes(v) ? v : "other";
}

export interface TxDraft {
    date: string;
    direction: "in" | "out";
    amount: number;
    currency: string;
    merchant: string | null;
    category: string;
    note: string | null;
    amount_quote: string;
    review_reasons: string[];
    needs_review: boolean;
}

const SYSTEM = (ctx: UserContext) => `You turn short notes, emails or SMS messages into money transactions.
Input may be Korean, English or Indonesian. Today's date (Asia/Seoul) is given.

Return JSON:
{
  "is_financial": boolean,      // false for ads, newsletters, OTP codes, shipping-only updates, login alerts
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "direction": "in" | "out",  // in = money received (salary, refund, transfer in, cancellation)
      "amount": number,           // plain number. "800rb" = 800000, "3만" = 30000, "1.2만원" = 12000, "Rp 1.250.000" = 1250000
      "currency": "ISO 4217 code", // e.g. KRW for 원/₩, IDR for Rp, USD for $. If not shown use "${ctx.defaultCurrency}"
      "merchant": string | null,  // store, sender, or company
      "category": one of ${JSON.stringify(ctx.categories)},
      "note": string | null,      // short description, e.g. "생수 2L x 6"
      "amount_quote": string      // exact text from the input that shows the amount
    }
  ]
}

Rules:
- Never invent an amount. If no amount is written, return an empty list.
- Ignore promotional amounts, "you could save", point balances, card limits and account balances (잔액, saldo).
- A card approval cancellation (승인취소) or refund is direction "in".
- One message usually = one transaction. A bank SMS "출금 23,400원 잔액 1,000,000원" is one "out" of 23400.
- If the date is missing, use today. Resolve "tgl 10" / "10일" to this month.`;

export async function parseMoneyText(raw: string, ctx: UserContext): Promise<{ is_financial: boolean; transactions: TxDraft[] }> {
    const clean = maskPII(raw).slice(0, 20000);
    const out = await callJSON(SYSTEM(ctx), [{ kind: "text", text: `TODAY: ${todaySeoul()}\nINPUT:\n${clean}` }]);
    const digits = clean.replace(/[^\d]/g, "");

    const transactions = (Array.isArray(out.transactions) ? out.transactions : []).map((t: any): TxDraft => {
        const reasons: string[] = [];
        const amount = toNum(t.amount) ?? 0;
        if (amount <= 0) reasons.push("amount_missing");
        const quote = String(t.amount_quote ?? "");
        const quoteInInput = quote !== "" && clean.includes(quote);
        const digitsInInput = amountDigitVariants(amount).some((d) => d.length > 0 && digits.includes(d));
        if (!quoteInInput && !digitsInInput) reasons.push("amount_not_found_in_text");
        let date = t.date;
        if (!isISODate(date)) { reasons.push("date_missing"); date = todaySeoul(); }
        return {
            date,
            direction: t.direction === "in" ? "in" : "out",
            amount,
            currency: normCurrency(t.currency, ctx.defaultCurrency),
            merchant: t.merchant ? String(t.merchant).slice(0, 120) : null,
            category: cleanCategory(t.category, ctx),
            note: t.note ? String(t.note).slice(0, 300) : null,
            amount_quote: quote,
            review_reasons: reasons,
            needs_review: reasons.length > 0,
        };
    }).filter((t: TxDraft) => t.amount > 0);

    return { is_financial: !!out.is_financial && transactions.length > 0, transactions };
}
