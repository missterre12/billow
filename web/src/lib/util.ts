import { SUPABASE_URL, supabase, type ReceiptDraft, type TextTxDraft } from "./supabase";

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

/** Turns a raw error into a short message the user can act on (technical detail stays in the console). */
export function friendlyError(e: unknown, t: (k: "errNetwork" | "errBusy" | "errLimit" | "errNotReceipt" | "errGeneric") => string) {
    const msg = String((e as any)?.message ?? e ?? "");
    console.error(e);
    if (/rate_limited|too many/i.test(msg)) return t("errLimit");
    if (/429|quota|rate|resource.?exhausted|overload|503/i.test(msg)) return t("errBusy");
    if (/failed to fetch|network|timeout|timed out|load failed/i.test(msg)) return t("errNetwork");
    if (/not a receipt|no receipt|unreadable|doc_type/i.test(msg)) return t("errNotReceipt");
    return t("errGeneric");
}

const DEMO = "demo:";

function daysAgo(n: number) {
    return new Date(Date.now() + 9 * 3600_000 - n * 86400_000).toISOString().slice(0, 10);
}

/** Fills the account with sample receipts/emails so every screen has something to show. */
export async function seedDemoData() {
    type L = [raw: string, name: string, cat: string, qty: number, unit: number];
    const receipts: { store: string; ago: number; lines: L[] }[] = [
        { store: "이마트", ago: 24, lines: [["서울우유1L", "서울우유 흰우유 1L", "groceries", 1, 2980], ["신라면5입", "신라면 5입", "groceries", 1, 4200], ["계란30구", "계란 30구", "groceries", 1, 7500]] },
        { store: "GS25", ago: 17, lines: [["서울우)흰우유1L", "서울우유 흰우유 1L", "groceries", 1, 3450], ["츄파춥스", "츄파춥스", "snacks_drinks", 3, 700], ["코카콜라500", "코카콜라 500ml", "snacks_drinks", 2, 2000]] },
        { store: "이마트", ago: 9, lines: [["서울우유1L", "서울우유 흰우유 1L", "groceries", 1, 3150], ["계란30구", "계란 30구", "groceries", 1, 8200], ["신라면5입", "신라면 5입", "groceries", 1, 4200]] },
        { store: "GS25", ago: 4, lines: [["서울우)흰우유1L", "서울우유 흰우유 1L", "groceries", 1, 3450], ["신라면컵", "신라면 컵", "snacks_drinks", 2, 1300], ["새우깡", "새우깡", "snacks_drinks", 1, 1700]] },
        { store: "쿠팡", ago: 2, lines: [["계란30구", "계란 30구", "groceries", 1, 9100], ["세제", "세탁세제", "household", 1, 12900]] },
    ];
    for (const r of receipts) {
        const date = daysAgo(r.ago);
        const total = r.lines.reduce((s, l) => s + l[3] * l[4], 0);
        const { data: rc, error: e1 } = await supabase.from("receipts").insert({
            store: r.store, purchased_on: date, total, currency: "KRW", raw_text: "__demo__",
            validation: { review_reasons: [], items_sum: total, duration_ms: 0 },
        }).select("id").single();
        if (e1) throw e1;
        const cats: Record<string, number> = {};
        for (const l of r.lines) cats[l[2]] = (cats[l[2]] ?? 0) + l[3] * l[4];
        const main = Object.entries(cats).sort((a, b) => b[1] - a[1])[0][0];
        const { data: tx, error: e2 } = await supabase.from("transactions").insert({
            occurred_on: date, direction: "out", amount: total, currency: "KRW", merchant: r.store,
            category: main, source: "receipt", note: `${DEMO} ${r.lines.map((l) => l[1]).join(", ")}`,
            receipt_id: rc.id, needs_review: false, review_reasons: [],
        }).select("id").single();
        if (e2) throw e2;
        const { error: e3 } = await supabase.from("items").insert(r.lines.map((l) => ({
            receipt_id: rc.id, transaction_id: tx.id, raw_name: l[0], normalized_name: l[1], category: l[2],
            unit_price: l[4], quantity: l[3], line_total: l[3] * l[4], currency: "KRW", store: r.store, purchased_on: date,
        })));
        if (e3) throw e3;
    }
    const others = [
        { ago: 12, direction: "in", amount: 800000, merchant: "아르바이트", category: "income_salary", source: "manual", note: "아르바이트 월급" },
        { ago: 14, direction: "out", amount: 17000, merchant: "Netflix", category: "subscriptions", source: "email", note: "월 구독료" },
        { ago: 8, direction: "out", amount: 84500, merchant: "관리비", category: "rent_housing", source: "manual", note: "관리비 납부" },
        { ago: 5, direction: "out", amount: 23400, merchant: "쿠팡", category: "shopping", source: "email", note: "주문 완료" },
        { ago: 1, direction: "out", amount: 12500, merchant: "카페 어니언", category: "eating_out", source: "sms", note: "카드 결제" },
    ];
    const { error } = await supabase.from("transactions").insert(others.map((o) => ({
        occurred_on: daysAgo(o.ago), direction: o.direction, amount: o.amount, currency: "KRW", merchant: o.merchant,
        category: o.category, source: o.source, note: `${DEMO} ${o.note}`, needs_review: false, review_reasons: [],
    })));
    if (error) throw error;
}

export async function clearDemoData() {
    await supabase.from("receipts").delete().eq("raw_text", "__demo__");
    await supabase.from("transactions").delete().like("note", `${DEMO}%`);
    await supabase.from("transactions").delete().like("external_id", `${DEMO}%`);
}

type DemoEmail = { from: string; subject: string; text: string };

function demoEmails(lang: "id" | "ko" | "en"): DemoEmail[] {
    const d = daysAgo(0);
    if (lang === "ko") return [
        { from: "no-reply@coupang.com", subject: "[쿠팡] 주문이 완료되었습니다", text: `주문일: ${d}\n주문 상품: 서울우유 1L x2, 신라면 5입\n결제 금액: 18,900원\n결제 수단: 신한카드` },
        { from: "billing@netflix.com", subject: "넷플릭스 결제 영수증", text: `${d} 월 구독료 17,000원이 결제되었습니다.\n감사합니다.` },
        { from: "alert@kbbank.com", subject: "[KB국민] 입금 안내", text: `${d} 홍길동님 계좌로 800,000원이 입금되었습니다. (아르바이트 급여)` },
    ];
    if (lang === "id") return [
        { from: "no-reply@tokopedia.com", subject: "Pembayaran berhasil", text: `Tanggal: ${d}\nPesanan: Sabun cuci 2 pcs\nTotal pembayaran: Rp45.000\nMetode: Transfer BCA` },
        { from: "billing@netflix.com", subject: "Struk pembayaran Netflix", text: `Pembayaran langganan bulanan Rp186.000 berhasil pada ${d}.` },
        { from: "alert@bca.co.id", subject: "Notifikasi transfer masuk", text: `Pada ${d} rekening Anda menerima transfer Rp800.000 (gaji part-time).` },
    ];
    return [
        { from: "no-reply@amazon.com", subject: "Your order has been placed", text: `Order date: ${d}\nItems: USB-C cable x1\nOrder total: $12.99\nPaid with Visa` },
        { from: "billing@netflix.com", subject: "Your Netflix payment receipt", text: `On ${d} we charged $15.49 for your monthly subscription.` },
        { from: "alert@bank.com", subject: "Deposit received", text: `On ${d} a deposit of $800.00 was credited to your account (part-time pay).` },
    ];
}

/** Sends a sample email through the real ingest pipeline (token → AI parse → save → push), skipping only Gmail. */
export async function sendDemoEmail(token: string, lang: "id" | "ko" | "en") {
    const list = demoEmails(lang);
    const mail = list[Math.floor(Math.random() * list.length)];
    const res = await fetch(`${SUPABASE_URL}/functions/v1/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, source: "email", external_id: `${DEMO}${Date.now()}`, ...mail }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out?.error ?? `HTTP ${res.status}`);
    return out.status as string;
}
