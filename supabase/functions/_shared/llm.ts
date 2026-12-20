// Shared helpers: CORS, LLM call, JSON parsing, validation helpers.
// Provider is chosen by env LLM_PROVIDER = "gemini" (default) | "anthropic".

export const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}

export type Part =
    | { kind: "text"; text: string }
    | { kind: "image"; mimeType: string; base64: string };

export async function callJSON(system: string, parts: Part[]): Promise<any> {
    return parseJSON(await callLLM(system, parts, true));
}

export async function callText(system: string, parts: Part[]): Promise<string> {
    return await callLLM(system, parts, false);
}

async function callLLM(system: string, parts: Part[], wantJSON: boolean): Promise<string> {
    const provider = (Deno.env.get("LLM_PROVIDER") ?? "gemini").toLowerCase();
    return provider === "anthropic"
        ? await callAnthropic(system, parts, wantJSON)
        : await callGemini(system, parts, wantJSON);
}

async function callGemini(system: string, parts: Part[], wantJSON: boolean): Promise<string> {
    const key = Deno.env.get("GEMINI_API_KEY");
    if (!key) throw new Error("GEMINI_API_KEY is not set");
    const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: system }] },
                contents: [{
                    role: "user",
                    parts: parts.map((p) =>
                        p.kind === "text"
                            ? { text: p.text }
                            : { inline_data: { mime_type: p.mimeType, data: p.base64 } }
                    ),
                }],
                generationConfig: {
                    temperature: 0,
                    ...(wantJSON ? { responseMimeType: "application/json" } : {}),
                },
            }),
        },
    );
    if (!res.ok) { console.error("Gemini error", res.status, await res.text()); throw new Error(`LLM error ${res.status}`); }
    const data = await res.json();
    return (data.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
}

async function callAnthropic(system: string, parts: Part[], wantJSON: boolean): Promise<string> {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
    const model = Deno.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5";
    const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
            model,
            max_tokens: 4096,
            temperature: 0,
            system: wantJSON ? system + "\nReturn ONLY one JSON object, no prose, no code fences." : system,
            messages: [{
                role: "user",
                content: parts.map((p) =>
                    p.kind === "text"
                        ? { type: "text", text: p.text }
                        : { type: "image", source: { type: "base64", media_type: p.mimeType, data: p.base64 } }
                ),
            }],
        }),
    });
    if (!res.ok) { console.error("Anthropic error", res.status, await res.text()); throw new Error(`LLM error ${res.status}`); }
    const data = await res.json();
    return (data.content ?? []).map((c: any) => c.text ?? "").join("");
}

export function parseJSON(text: string): any {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("Model did not return JSON");
    return JSON.parse(text.slice(start, end + 1));
}

/** Built-in category keys. User-defined categories are added per user from the DB. */
export const BUILTIN_CATEGORIES = [
    "groceries", "snacks_drinks", "eating_out", "household", "transport",
    "utilities_bills", "rent_housing", "phone_internet", "subscriptions",
    "health", "education", "shopping", "income_salary", "income_other",
    "transfer", "other",
];

export const CURRENCIES = ["KRW", "IDR", "USD", "JPY", "CNY", "EUR", "SGD", "MYR", "VND", "THB", "PHP", "GBP", "AUD"];

export function normCurrency(v: unknown, fallback: string): string {
    const c = typeof v === "string" ? v.trim().toUpperCase() : "";
    return /^[A-Z]{3}$/.test(c) ? c : fallback;
}

/** Mask resident / alien registration numbers, Indonesian NIK and card numbers before storing. */
export function maskPII(s: string): string {
    return s
        .replace(/\b\d{6}\s?-\s?[1-8]\d{6}\b/g, "******-*******")
        .replace(/\b(\d{4})[- ]?\d{4}[- ]?\d{4}[- ]?(\d{4})\b/g, "$1-****-****-$2")
        .replace(/\b\d{16}\b/g, "****************");
}

/** Parses numbers like 23400, "23,400원", "Rp 1.250.000", "$12.99". */
export function toNum(v: unknown): number | null {
    if (typeof v === "number" && Number.isFinite(v)) return Math.round(v * 100) / 100;
    if (typeof v !== "string" || !/\d/.test(v)) return null;
    let s = v.replace(/[^\d.,-]/g, "");
    // "1.250.000" (IDR style) or "1,250,000" → thousands separators
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
    else s = s.replace(/,/g, "");
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export function isISODate(s: unknown): s is string {
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
}

export function todaySeoul(): string {
    return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** Flags dates that look like a misread: in the future (unless a bill due date) or over a year old. */
export function dateReason(date: string, allowFuture = false): "date_in_future" | "date_too_old" | null {
    const today = todaySeoul();
    if (date > today) return allowFuture ? null : "date_in_future";
    const limit = new Date(Date.now() + 9 * 3600_000 - 365 * 86400_000).toISOString().slice(0, 10);
    return date < limit ? "date_too_old" : null;
}

/** Digits of an amount as it might be printed: 23400 → ["23400"], 12.5 → ["1250", "125"]. */
export function amountDigitVariants(n: number): string[] {
    if (Number.isInteger(n)) return [String(n)];
    const cents = String(Math.round(n * 100));
    return [...new Set([cents, cents.replace(/0$/, "")])];
}
