import { useRef, useState } from "react";
import { callFn, type ReceiptDraft } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { CURRENCIES, useSettings } from "../lib/settings";
import Icon from "../components/Icon";
import { Link } from "react-router-dom";
import { friendlyError, imageToBase64, money, saveReceipt } from "../lib/util";

export default function Scan() {
    const { t, cat, reason, locale } = useT();
    const { allCategories } = useSettings();
    const camera = useRef<HTMLInputElement>(null);
    const gallery = useRef<HTMLInputElement>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [draft, setDraft] = useState<ReceiptDraft | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);
    const startedAt = useRef(0);
    const [aiSeconds, setAiSeconds] = useState<number | null>(null);
    const [stage, setStage] = useState<"stageUpload" | "stageRead" | "stageCheck">("stageUpload");
    const lastFile = useRef<File | undefined>(undefined);

    async function onFile(f: File | undefined) {
        if (!f) return;
        lastFile.current = f;
        setError(null); setDraft(null); setSavedMsg(null);
        startedAt.current = performance.now();
        setPreview(URL.createObjectURL(f));
        setBusy(true);
        setStage("stageUpload");
        const timers = [setTimeout(() => setStage("stageRead"), 1200), setTimeout(() => setStage("stageCheck"), 6000)];
        try {
            const img = await imageToBase64(f);
            const d = await callFn<ReceiptDraft>("scan-receipt", { image: img.base64, mimeType: img.mimeType });
            setAiSeconds((performance.now() - startedAt.current) / 1000);
            setDraft(d);
        } catch (e) {
            setError(friendlyError(e, t));
        } finally {
            timers.forEach(clearTimeout);
            setBusy(false);
        }
    }

    function updateItem(i: number, patch: Partial<ReceiptDraft["items"][number]>) {
        if (!draft) return;
        const items = draft.items.map((it, k) => (k === i ? { ...it, ...patch } : it));
        setDraft({ ...draft, items, items_sum: Math.round(items.reduce((s, it) => s + it.line_total, 0) * 100) / 100 });
    }

    async function onSave() {
        if (!draft) return;
        setBusy(true);
        try {
            const ms = performance.now() - startedAt.current;
            await saveReceipt(draft, Math.round(ms));
            setSavedMsg(`${t("saved")} · ${(ms / 1000).toFixed(1)} ${t("seconds")}`);
            setDraft(null); setPreview(null);
        } catch (e) {
            setError(friendlyError(e, t));
        } finally {
            setBusy(false);
        }
    }

    const num = (v: string) => Number(v.replace(/[^\d.-]/g, "")) || 0;
    const mismatch = draft ? Math.abs(draft.items_sum - draft.total) > (draft.total >= 1000 ? 10 : 0.05) : false;

    return (
        <div className="page">
            <h2>{t("scanTitle")}</h2>
            {/* camera forces the camera on Android; the gallery input has no capture so the file picker opens */}
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden
                onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={gallery} type="file" accept="image/*" hidden
                onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            {!draft && (
                <div className="pick">
                    <button className="primary big" disabled={busy} onClick={() => camera.current?.click()}>
                        <Icon name="camera" size={22} /> {busy ? t("reading") : t("takePhoto")}
                    </button>
                    <button className="ghost big" disabled={busy} onClick={() => gallery.current?.click()}>
                        <Icon name="image" size={22} /> {t("pickGallery")}
                    </button>
                </div>
            )}
            {busy && !draft && <p className="stage">{t(stage)}</p>}
            {savedMsg && <p className="ok"><Icon name="check" size={16} /> {savedMsg} · <Link to="/">{t("viewHome")}</Link></p>}
            {error && (
                <div className="error">
                    <p style={{ margin: "0 0 8px" }}>{error}</p>
                    {lastFile.current && <button className="ghost small" onClick={() => onFile(lastFile.current)}>{t("retry")}</button>}
                </div>
            )}
            {preview && <img className="preview" src={preview} alt="" />}

            {draft && (
                <section className="card">
                    {aiSeconds !== null && <p className="muted small">AI {aiSeconds.toFixed(1)} {t("seconds")}</p>}
                    <div className="kv"><span>{t("store")}</span>
                        <input value={draft.store ?? ""} onChange={(e) => setDraft({ ...draft, store: e.target.value })} /></div>
                    <div className="kv"><span>{t("date")}</span>
                        <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></div>
                    <div className="kv"><span>{t("currency")}</span>
                        <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>
                            {[...new Set([draft.currency, ...CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
                        </select></div>
                    <div className="kv"><span>{t("total")}</span>
                        <input inputMode="decimal" value={draft.total}
                            onChange={(e) => setDraft({ ...draft, total: num(e.target.value) })} /></div>
                    {draft.total_quote && <p className="quote small">{t("foundOnReceipt")}: “{draft.total_quote}”</p>}

                    {draft.review_reasons.length > 0 && (
                        <div className="warnbox">
                            <b className="h-icon"><Icon name="alert" size={16} /> {t("reasons")}</b>
                            <ul>{draft.review_reasons.map((r) => <li key={r}>{reason(r)}</li>)}</ul>
                        </div>
                    )}

                    <h3>{t("items")} ({draft.items.length})</h3>
                    {draft.items.map((it, i) => (
                        <div key={i} className="item-edit">
                            <div className="muted small">{it.raw_name}</div>
                            <div className="row">
                                <input value={it.normalized_name} onChange={(e) => updateItem(i, { normalized_name: e.target.value })} />
                                <input className="amount" inputMode="decimal" value={it.line_total}
                                    onChange={(e) => updateItem(i, { line_total: num(e.target.value) })} />
                            </div>
                            <select className="small" value={it.category} onChange={(e) => updateItem(i, { category: e.target.value })}>
                                {allCategories.map((c) => <option key={c} value={c}>{cat(c)}</option>)}
                            </select>
                        </div>
                    ))}
                    <div className={"kv " + (mismatch ? "warn" : "ok")}>
                        <span>{t("itemsSum")}</span><b>{money(draft.items_sum, draft.currency, locale)}</b>
                    </div>

                    <div className="row gap">
                        <button className="primary" disabled={busy} onClick={onSave}>{t("save")}</button>
                        <button className="ghost" disabled={busy} onClick={() => { setDraft(null); setPreview(null); }}>{t("retake")}</button>
                    </div>
                </section>
            )}
        </div>
    );
}
