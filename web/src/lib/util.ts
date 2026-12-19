import { supabase, type ReceiptDraft, type TextTxDraft } from "./supabase";

/** Formats an amount in its own currency, e.g. ₩23,400 / Rp45.000 / $12.99. */
export function money(n: number, currency: string, locale: string) {
    try {
        return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(n));
    } catch {
        return `${currency} ${Number(n).toLocaleString(locale)}`;
    }
}

/** Resizes a photo to max 1600px JPEG and returns base64 (no data: prefix). */
export async function imageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { base64: dataUrl.split(",")[1], mimeType: "image/jpeg" };
}

function shiftDate(iso: string, days: number) {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

/** Same direction, amount and currency within one day → probably the same purchase (e.g. receipt + email). */
async function findDuplicate(date: string, amount: number, currency: string, direction: "in" | "out") {
    const { data } = await supabase
        .from("transactions").select("id")
        .eq("amount", amount).eq("currency", currency).eq("direction", direction)
        .gte("occurred_on", shiftDate(date, -1)).lte("occurred_on", shiftDate(date, 1))
        .limit(1);
    return data?.[0]?.id ?? null;
}

function mainCategory(d: ReceiptDraft) {
    if (d.doc_type === "bill") return d.items[0]?.category ?? "utilities_bills";
    const byCat: Record<string, number> = {};
    for (const it of d.items) if (it.line_total > 0) byCat[it.category] = (byCat[it.category] ?? 0) + it.line_total;
    return Object.entries(byCat).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "other";
}

export async function saveReceipt(d: ReceiptDraft, durationMs: number) {
    const { data: receipt, error: e1 } = await supabase.from("receipts").insert({
        store: d.store, purchased_on: d.date, total: d.total, currency: d.currency, raw_text: d.raw_text,
        validation: { review_reasons: d.review_reasons, items_sum: d.items_sum, duration_ms: durationMs },
    }).select("id").single();
    if (e1) throw e1;

    const dup = await findDuplicate(d.date, d.total, d.currency, "out");
    const { data: tx, error: e2 } = await supabase.from("transactions").insert({
        occurred_on: d.date, direction: "out", amount: d.total, currency: d.currency,
        merchant: d.store, category: mainCategory(d), source: "receipt",
        note: d.items.slice(0, 3).map((i) => i.normalized_name).join(", ") || null,
        receipt_id: receipt.id, needs_review: d.needs_review, review_reasons: d.review_reasons,
        possible_duplicate_of: dup,
    }).select("id").single();
    if (e2) throw e2;

    if (d.items.length) {
        const { error: e3 } = await supabase.from("items").insert(d.items.map((it) => ({
            receipt_id: receipt.id, transaction_id: tx.id, raw_name: it.raw_name,
            normalized_name: it.normalized_name, category: it.category, unit_price: it.unit_price,
            quantity: it.quantity, line_total: it.line_total, currency: d.currency,
            store: d.store, purchased_on: d.date,
        })));
        if (e3) throw e3;
    }
}

export async function saveTextTx(t: TextTxDraft) {
    const dup = await findDuplicate(t.date, t.amount, t.currency, t.direction);
    const { error } = await supabase.from("transactions").insert({
        occurred_on: t.date, direction: t.direction, amount: t.amount, currency: t.currency,
        merchant: t.merchant, category: t.category, source: t.source, note: t.note,
        needs_review: t.needs_review, review_reasons: t.review_reasons, possible_duplicate_of: dup,
    });
    if (error) throw error;
}

export function monthRange(ym: string) {
    const [y, m] = ym.split("-").map(Number);
    return { start: `${ym}-01`, end: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

export function currentMonth() {
    return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7);
}

export function shiftMonth(ym: string, delta: number) {
    const [y, m] = ym.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Short two-tone chime played when a transaction arrives while the app is open. */
export function chime() {
    try {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        [880, 1320].forEach((f, i) => {
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.frequency.value = f;
            g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.15);
            g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.15 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.15 + 0.3);
            o.connect(g).connect(ctx.destination);
            o.start(ctx.currentTime + i * 0.15);
            o.stop(ctx.currentTime + i * 0.15 + 0.32);
        });
    } catch { /* audio not allowed yet */ }
}

/** Subscribes this browser to Web Push and stores the subscription. */
export async function enablePush(): Promise<"granted" | "denied" | "unsupported" | "nokey"> {
    const key = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
    if (!key) return "nokey";
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return "denied";
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
    });
    const j = sub.toJSON();
    await supabase.from("push_subscriptions").upsert(
        { endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth },
        { onConflict: "endpoint" },
    );
    return "granted";
}

export async function pushIsOn() {
    if (!("serviceWorker" in navigator) || !("Notification" in window)) return false;
    if (Notification.permission !== "granted") return false;
    const reg = await navigator.serviceWorker.getRegistration();
    return !!(await reg?.pushManager.getSubscription());
}

function urlBase64ToUint8Array(base64: string) {
    const pad = "=".repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
