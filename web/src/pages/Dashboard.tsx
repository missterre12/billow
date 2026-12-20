import { useEffect, useMemo, useRef, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase, type Tx } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { useSettings } from "../lib/settings";
import { Link } from "react-router-dom";
import Icon, { type IconName } from "../components/Icon";
import Sheet from "../components/Sheet";
import { currentMonth, money, monthRange, seedDemoData, shiftMonth } from "../lib/util";

interface PriceRow { normalized_name: string; store: string | null; purchased_on: string | null; unit_price: number | null; currency: string; }

interface ItemRow { transaction_id: string; normalized_name: string; quantity: number; line_total: number; }

const SOURCE_ICON: Record<string, IconName> = { receipt: "receipt", email: "mail", sms: "phone", manual: "pencil" };

export default function Dashboard({ refreshKey }: { refreshKey: number }) {
    const { t, cat, reason, locale } = useT();
    const { settings, allCategories } = useSettings();
    const main = settings?.default_currency ?? "KRW";
    const [month, setMonth] = useState(currentMonth());
    const [txs, setTxs] = useState<Tx[]>([]);
    const [items, setItems] = useState<ItemRow[]>([]);
    const [open, setOpen] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [confirmId, setConfirmId] = useState<string | null>(null);
    const [prices, setPrices] = useState<PriceRow[]>([]);

    const loadedMonth = useRef<string | null>(null);
    async function load() {
        // Background refreshes of the same month keep the current list on screen (no skeleton flicker).
        if (loadedMonth.current !== month) setLoading(true);
        supabase.from("price_history").select("*").order("purchased_on", { ascending: true }).limit(1000)
            .then(({ data }) => setPrices(((data ?? []) as PriceRow[]).map((r) => ({ ...r, unit_price: r.unit_price === null ? null : Number(r.unit_price) }))));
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
        loadedMonth.current = month;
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

    // Products whose latest price is higher than the one before (same currency), biggest rise first.
    const priceUps = useMemo(() => {
        const map = new Map<string, PriceRow[]>();
        for (const r of prices) {
            if (!r.unit_price || r.unit_price <= 0) continue;
            const k = `${r.normalized_name}|${r.currency}`;
            map.set(k, [...(map.get(k) ?? []), r]);
        }
        return [...map.values()]
            .filter((l) => l.length > 1)
            .map((l) => {
                const a = l[l.length - 2], b = l[l.length - 1];
                return { name: b.normalized_name, currency: b.currency, from: a.unit_price!, to: b.unit_price!, store: b.store, pct: ((b.unit_price! - a.unit_price!) / a.unit_price!) * 100 };
            })
            .filter((x) => x.pct >= 1)
            .sort((x, y) => y.pct - x.pct)
            .slice(0, 2);
    }, [prices]);

    async function remove(id: string) {
        setConfirmId(null);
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
                <button className="ghost" onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="chevL" /></button>
                <strong>{month}</strong>
                <button className="ghost" onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="chevR" /></button>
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

            {priceUps.length > 0 && (
                <section className="card">
                    <h3 className="h-icon"><Icon name="trendUp" size={18} /> {t("priceUps")}</h3>
                    {priceUps.map((p) => (
                        <div key={p.name} className="row between small item-line">
                            <span>{p.name}{p.store ? ` · ${p.store}` : ""}</span>
                            <span className="out">{money(p.from, p.currency, locale)} → {money(p.to, p.currency, locale)} <Icon name="trendUp" size={14} />{p.pct.toFixed(0)}%</span>
                        </div>
                    ))}
                </section>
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
                {loading ? <><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></> : txs.length === 0 ? (
                    <div className="onboard">
                        <b>{t("tagline")}</b>
                        <p className="muted small">{t("empty")}</p>
                        <Link to="/scan"><button className="primary" style={{ width: "100%" }}><Icon name="camera" /> {t("scanFirst")}</button></Link>
                        <button className="ghost" onClick={async () => { await seedDemoData(); load(); }}>{t("loadDemo")}</button>
                    </div>
                ) : (
                    <ul className="txs">
                        {txs.map((x) => (
                            <li key={x.id}>
                                <div className="tx-row" onClick={() => setOpen(open === x.id ? null : x.id)}>
                                    <div>
                                        <div className="tx-title">
                                            {x.merchant ?? cat(x.category)}
                                            <span className="badge"><Icon name={SOURCE_ICON[x.source]} size={14} /></span>
                                        </div>
                                        <div className="muted small">{x.occurred_on} · {cat(x.category)}</div>
                                        {x.needs_review && <span className="warn small"><Icon name="alert" size={14} /> {t("needsReview")}</span>}
                                        {x.possible_duplicate_of && <span className="warn small"> <Icon name="duplicate" size={14} /> {t("possibleDup")}</span>}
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
                                        <button className="danger small" onClick={() => setConfirmId(x.id)}>{t("delete")}</button>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <Sheet open={!!confirmId} onClose={() => setConfirmId(null)} title={t("confirmDelete")}>
                <div className="menu">
                    <button className="danger" onClick={() => confirmId && remove(confirmId)}><Icon name="trash" /> {t("delete")}</button>
                    <button className="ghost" onClick={() => setConfirmId(null)}>{t("cancel")}</button>
                </div>
            </Sheet>
        </div>
    );
}
