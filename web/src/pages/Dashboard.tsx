import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase, type Tx } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { currentMonth, money, monthRange, shiftMonth } from "../lib/util";

interface ItemRow { transaction_id: string; normalized_name: string; quantity: number; line_total: number; }

const SOURCE_ICON: Record<string, string> = { receipt: "🧾", email: "✉️", sms: "💬", manual: "✍️" };

export default function Dashboard({ refreshKey }: { refreshKey: number }) {
    const { t, cat, reason, locale } = useT();
    const { settings, allCategories } = useSettings();
    const main = settings?.default_currency ?? "KRW";
    const [month, setMonth] = useState(currentMonth());
    const [txs, setTxs] = useState<Tx[]>([]);
    const [items, setItems] = useState<ItemRow[]>([]);
    const [open, setOpen] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    async function load() {
        setLoading(true);
        const { start, end } = monthRange(month);
        const { data } = await supabase.from("transactions").select("*")
            .gte("occurred_on", start).lte("occurred_on", end)
            .order("occurred_on", { ascending: false }).order("created_at", { ascending: false });
        const list = ((data ?? []) as Tx[]).map((x) => ({ ...x, amount: Number(x.amount) }));
        setTxs(list);
        const ids = list.filter((x) => x.source === "receipt").map((x) => x.id);
        if (ids.length) {
            const { data: it } = await supabase.from("items")
                .select("transaction_id,normalized_name,quantity,line_total").in("transaction_id", ids);
            setItems((it ?? []) as ItemRow[]);
        } else setItems([]);
        setLoading(false);
    }
    useEffect(() => { load(); }, [month, refreshKey]);

    // Totals per currency. The main currency drives the cards and chart; others are listed, not converted.
    const totals = useMemo(() => {
        const per: Record<string, { in: number; out: number }> = {};
        const byCat: Record<string, number> = {};
        for (const x of txs) {
            per[x.currency] ??= { in: 0, out: 0 };
            per[x.currency][x.direction] += x.amount;
            if (x.direction === "out" && x.currency === main) byCat[x.category] = (byCat[x.category] ?? 0) + x.amount;
        }
        const chart = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ name: cat(c), value: v }));
        const mainT = per[main] ?? { in: 0, out: 0 };
        const others = Object.entries(per).filter(([c]) => c !== main);
        return { mainT, others, chart };
    }, [txs, cat, main]);

    async function remove(id: string) {
        if (!confirm(t("confirmDelete"))) return;
        const tx = txs.find((x) => x.id === id);
        if (tx?.receipt_id) await supabase.from("receipts").delete().eq("id", tx.receipt_id);
        else await supabase.from("transactions").delete().eq("id", id);
        load();
    }

    async function setCategory(id: string, category: string) {
        await supabase.from("transactions").update({ category }).eq("id", id);
        setTxs(txs.map((x) => (x.id === id ? { ...x, category } : x)));
    }

    return (
        <div className="page">
            <div className="month">
                <button className="ghost" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
                <strong>{month}</strong>
                <button className="ghost" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            </div>

            <div className="stats">
                <div className="stat"><span>{t("moneyIn")}</span><b className="in">{money(totals.mainT.in, main, locale)}</b></div>
                <div className="stat"><span>{t("moneyOut")}</span><b className="out">{money(totals.mainT.out, main, locale)}</b></div>
                <div className="stat"><span>{t("net")}</span><b>{money(totals.mainT.in - totals.mainT.out, main, locale)}</b></div>
            </div>
            {totals.others.length > 0 && (
                <div className="card small">
                    <div className="muted">{t("otherCurrencies")}</div>
                    {totals.others.map(([c, v]) => (
                        <div key={c} className="row between">
                            <span>{c}</span>
                            <span><span className="in">+{money(v.in, c, locale)}</span> · <span className="out">−{money(v.out, c, locale)}</span></span>
                        </div>
                    ))}
                </div>
            )}

            {totals.chart.length > 0 && (
                <section className="card">
                    <h3>{t("byCategory")} ({main})</h3>
                    <div style={{ width: "100%", height: Math.max(140, totals.chart.length * 34) }}>
                        <ResponsiveContainer>
                            <BarChart data={totals.chart} layout="vertical" margin={{ left: 8, right: 16 }}>
                                <XAxis type="number" hide />
                                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12 }} />
                                <Tooltip formatter={(v: number) => money(v, main, locale)} />
                                <Bar dataKey="value" fill="#0f766e" radius={[0, 6, 6, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </section>
            )}

            <section className="card">
                <h3>{t("transactions")}</h3>
                {loading ? <p className="muted">…</p> : txs.length === 0 ? <p className="muted">{t("empty")}</p> : (
                    <ul className="txs">
                        {txs.map((x) => (
                            <li key={x.id}>
                                <div className="tx-row" onClick={() => setOpen(open === x.id ? null : x.id)}>
                                    <div>
                                        <div className="tx-title">
                                            {x.merchant ?? cat(x.category)}
                                            <span className="badge">{SOURCE_ICON[x.source]}</span>
                                        </div>
                                        <div className="muted small">{x.occurred_on} · {cat(x.category)}</div>
                                        {x.needs_review && <span className="warn small">⚠ {t("needsReview")}</span>}
                                        {x.possible_duplicate_of && <span className="warn small"> ⧉ {t("possibleDup")}</span>}
                                    </div>
                                    <b className={x.direction === "in" ? "in" : "out"}>
                                        {x.direction === "in" ? "+" : "−"}{money(x.amount, x.currency, locale)}
                                    </b>
                                </div>
                                {open === x.id && (
                                    <div className="tx-detail">
                                        {x.note && <p className="small">{x.note}</p>}
                                        {x.review_reasons?.length > 0 && (
                                            <ul className="small warn">{x.review_reasons.map((r) => <li key={r}>{reason(r)}</li>)}</ul>
                                        )}
                                        {items.filter((i) => i.transaction_id === x.id).map((i, k) => (
                                            <div key={k} className="item-line small">
                                                <span>{i.normalized_name}{Number(i.quantity) !== 1 ? ` ×${i.quantity}` : ""}</span>
                                                <span>{money(Number(i.line_total), x.currency, locale)}</span>
                                            </div>
                                        ))}
                                        <div className="row gap small" style={{ marginTop: 8 }}>
                                            <span className="muted">{t("category")}</span>
                                            <select value={x.category} onChange={(e) => setCategory(x.id, e.target.value)}>
                                                {allCategories.map((c) => <option key={c} value={c}>{cat(c)}</option>)}
                                            </select>
                                        </div>
                                        <button className="danger small" onClick={() => remove(x.id)}>{t("delete")}</button>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
