import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import Icon from "../components/Icon";
import { callFn, type TextTxDraft } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { CURRENCIES, useSettings } from "../lib/settings";
import { friendlyError, money, saveTextTx } from "../lib/util";

type Src = "manual" | "email" | "sms";

export default function AddText() {
    const [params] = useSearchParams();
    const { t, cat, reason, locale } = useT();
    const { allCategories } = useSettings();
    const [text, setText] = useState("");
    const [source, setSource] = useState<Src>(() => (params.get("src") === "email" ? "email" : "manual"));
    const [drafts, setDrafts] = useState<TextTxDraft[] | null>(null);
    const [notFinancial, setNotFinancial] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    async function analyze() {
        setBusy(true); setError(null); setDrafts(null); setSavedMsg(null); setNotFinancial(false);
        try {
            const r = await callFn<{ is_financial: boolean; transactions: TextTxDraft[] }>("parse-text", { text, source });
            setDrafts(r.transactions);
            setNotFinancial(!r.is_financial || r.transactions.length === 0);
        } catch (e) { setError(friendlyError(e, t)); }
        finally { setBusy(false); }
    }

    async function saveAll() {
        if (!drafts) return;
        setBusy(true);
        try {
            for (const d of drafts) await saveTextTx(d);
            setSavedMsg(`${t("saved")} (${drafts.length})`);
            setDrafts(null); setText("");
        } catch (e) { setError(friendlyError(e, t)); }
        finally { setBusy(false); }
    }

    const patch = (i: number, p: Partial<TextTxDraft>) => setDrafts(drafts!.map((x, k) => (k === i ? { ...x, ...p } : x)));

    return (
        <div className="page">
            <h2>{t("addTitle")}</h2>
            <div className="seg">
                {(["manual", "email", "sms"] as Src[]).map((s) => (
                    <button key={s} className={source === s ? "on" : ""} onClick={() => setSource(s)}>
                        <Icon name={s === "manual" ? "pencil" : s === "email" ? "mail" : "phone"} size={16} /> {s === "manual" ? t("sourceManual") : s === "email" ? t("sourceEmail") : t("sourceSms")}
                    </button>
                ))}
            </div>
            <textarea rows={source === "manual" ? 3 : 10} value={text} placeholder={t("addHint")}
                onChange={(e) => setText(e.target.value)} />
            <button className="primary" disabled={busy || !text.trim()} onClick={analyze}>
                {busy ? t("reading") : t("analyze")}
            </button>
            {error && (
                <div className="error">
                    <p style={{ margin: "0 0 8px" }}>{error}</p>
                    <button className="ghost small" onClick={analyze}>{t("retry")}</button>
                </div>
            )}
            {savedMsg && <p className="ok"><Icon name="check" size={16} /> {savedMsg}</p>}
            {notFinancial && <p className="muted">{t("notFinancial")}</p>}

            {drafts && drafts.length > 0 && (
                <section className="card">
                    {drafts.map((d, i) => (
                        <div key={i} className="draft">
                            <div className="row between">
                                <div>
                                    <b>{d.merchant ?? cat(d.category)}</b>
                                    <div className="muted small">{d.date} · {cat(d.category)}</div>
                                    {d.note && <div className="small">{d.note}</div>}
                                    {d.amount_quote && <div className="quote small">“{d.amount_quote}”</div>}
                                    {d.review_reasons.map((r) => <div key={r} className="warn small"><Icon name="alert" size={14} /> {reason(r)}</div>)}
                                </div>
                                <b className={d.direction === "in" ? "in" : "out"}>
                                    {d.direction === "in" ? "+" : "−"}{money(d.amount, d.currency, locale)}
                                </b>
                            </div>
                            <div className="grid2 small">
                                <input type="date" value={d.date} onChange={(e) => patch(i, { date: e.target.value })} />
                                <input inputMode="decimal" value={d.amount}
                                    onChange={(e) => patch(i, { amount: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} />
                                <select value={d.direction} onChange={(e) => patch(i, { direction: e.target.value as "in" | "out" })}>
                                    <option value="out">{t("out")}</option>
                                    <option value="in">{t("in")}</option>
                                </select>
                                <select value={d.currency} onChange={(e) => patch(i, { currency: e.target.value })}>
                                    {[...new Set([d.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
                                </select>
                                <select className="span2" value={d.category} onChange={(e) => patch(i, { category: e.target.value })}>
                                    {allCategories.map((c) => <option key={c} value={c}>{cat(c)}</option>)}
                                </select>
                            </div>
                        </div>
                    ))}
                    <button className="primary" disabled={busy} onClick={saveAll}>{t("saveAll")}</button>
                </section>
            )}
        </div>
    );
}
