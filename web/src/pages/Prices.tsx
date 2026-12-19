import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useT } from "../lib/i18n";
import Icon from "../components/Icon";
import { money } from "../lib/util";

interface Row { normalized_name: string; store: string | null; purchased_on: string | null; unit_price: number | null; currency: string; }

export default function Prices() {
    const { t, locale } = useT();
    const [rows, setRows] = useState<Row[]>([]);
    const [q, setQ] = useState("");

    useEffect(() => {
        supabase.from("price_history").select("*").order("purchased_on", { ascending: true }).limit(3000)
            .then(({ data }) => setRows(((data ?? []) as Row[]).map((r) => ({ ...r, unit_price: r.unit_price === null ? null : Number(r.unit_price) }))));
    }, []);

    const products = useMemo(() => {
        // Group by product + currency (prices in different currencies are not compared).
        const map = new Map<string, Row[]>();
        for (const r of rows) {
            if (!r.unit_price || r.unit_price <= 0) continue;
            const key = `${r.normalized_name}|${r.currency}`;
            map.set(key, [...(map.get(key) ?? []), r]);
        }
        return [...map.entries()]
            .filter(([key]) => key.toLowerCase().includes(q.toLowerCase()))
            .map(([key, list]) => {
                const latest = list[list.length - 1];
                const prev = list.length > 1 ? list[list.length - 2] : null;
                const cheapest = list.reduce((a, b) => (b.unit_price! < a.unit_price! ? b : a));
                const change = prev ? ((latest.unit_price! - prev.unit_price!) / prev.unit_price!) * 100 : null;
                return { key, name: latest.normalized_name, currency: latest.currency, list, latest, cheapest, change };
            })
            .sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
    }, [rows, q]);

    return (
        <div className="page">
            <h2>{t("pricesTitle")}</h2>
            <p className="muted small">{t("pricesHint")}</p>
            <input placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
            {products.map((p) => (
                <section key={p.key} className="card">
                    <div className="row between">
                        <b>{p.name}</b>
                        {p.change !== null && Math.abs(p.change) >= 0.5 && (
                            <span className={p.change > 0 ? "out small" : "in small"}>
                                {t("change")} <Icon name={p.change > 0 ? "trendUp" : "trendDown"} size={14} />{Math.abs(p.change).toFixed(0)}%
                            </span>
                        )}
                    </div>
                    <div className="small">
                        {t("latest")}: {money(p.latest.unit_price!, p.currency, locale)} · {p.latest.store ?? "?"} · {p.latest.purchased_on}
                    </div>
                    {p.list.length > 1 && (
                        <div className="small in">{t("cheapest")}: {money(p.cheapest.unit_price!, p.currency, locale)} · {p.cheapest.store ?? "?"}</div>
                    )}
                    {p.list.length > 1 && (
                        <div className="history small muted">
                            {p.list.map((r, i) => <span key={i}>{r.purchased_on?.slice(5)} {money(r.unit_price!, p.currency, locale)}</span>)}
                        </div>
                    )}
                </section>
            ))}
        </div>
    );
}
