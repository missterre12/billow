import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
export const supabase = createClient(SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string);

/** Signs in anonymously once per device and makes sure a settings row exists. */
export async function ensureSession(lang: string) {
    let { data } = await supabase.auth.getSession();
    if (!data.session) {
        const r = await supabase.auth.signInAnonymously();
        if (r.error) throw r.error;
        data = { session: r.data.session };
    }
    const { data: s } = await supabase.from("user_settings").select("user_id").maybeSingle();
    if (!s) await supabase.from("user_settings").insert({ lang });
    return data.session;
}

/** Calls an edge function and throws a readable error if it fails. */
export async function callFn<T>(name: string, body: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.functions.invoke(name, { body });
    if (error) {
        let msg = error.message;
        try {
            const ctx = (error as any).context;
            if (ctx?.json) msg = (await ctx.json()).error ?? msg;
        } catch { /* keep original message */ }
        throw new Error(msg);
    }
    if ((data as any)?.error) throw new Error((data as any).error);
    return data as T;
}

export type Direction = "in" | "out";
export type Source = "receipt" | "email" | "sms" | "manual";

export interface Item {
    raw_name: string;
    normalized_name: string;
    category: string;
    unit_price: number | null;
    quantity: number;
    line_total: number;
}

export interface ReceiptDraft {
    doc_type: "receipt" | "bill" | "other";
    store: string | null;
    date: string;
    currency: string;
    total: number;
    total_quote: string | null;
    payment_method: string | null;
    items: Item[];
    items_sum: number;
    raw_text: string;
    review_reasons: string[];
    needs_review: boolean;
}

export interface TextTxDraft {
    date: string;
    direction: Direction;
    amount: number;
    currency: string;
    merchant: string | null;
    category: string;
    note: string | null;
    amount_quote: string;
    source: "email" | "sms" | "manual";
    review_reasons: string[];
    needs_review: boolean;
}

export interface Tx {
    id: string;
    occurred_on: string;
    direction: Direction;
    amount: number;
    currency: string;
    merchant: string | null;
    category: string;
    source: Source;
    note: string | null;
    receipt_id: string | null;
    needs_review: boolean;
    review_reasons: string[];
    possible_duplicate_of: string | null;
}

export interface Settings {
    lang: string;
    default_currency: string;
    ingest_token: string;
}
