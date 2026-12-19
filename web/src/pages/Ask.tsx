import { useState } from "react";
import { callFn } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { friendlyError } from "../lib/util";

const SUGGESTIONS = {
    id: ["Bulan ini habis berapa buat jajan?", "Bulan ini lebih boros di mana dibanding bulan lalu?", "Barang apa yang harganya naik?", "Ringkas uang masuk dan keluar bulan ini"],
    ko: ["이번 달 간식에 얼마 썼어?", "지난달보다 어디서 더 썼어?", "가격이 오른 상품은 뭐야?", "이번 달 수입과 지출 요약해 줘"],
    en: ["How much on snacks this month?", "Where did I spend more than last month?", "Which products got more expensive?", "Summarize this month's money in and out"],
};

export default function Ask() {
    const { t, lang } = useT();
    const [q, setQ] = useState("");
    const [answer, setAnswer] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function ask(question: string) {
        setQ(question); setBusy(true); setError(null); setAnswer(null);
        try {
            const r = await callFn<{ answer: string }>("ask", { question });
            setAnswer(r.answer);
        } catch (e) { setError(friendlyError(e, t)); }
        finally { setBusy(false); }
    }

    return (
        <div className="page">
            <h2>{t("askTitle")}</h2>
            <div className="chips">
                {SUGGESTIONS[lang].map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}
            </div>
            <textarea rows={2} value={q} placeholder={t("askPlaceholder")} onChange={(e) => setQ(e.target.value)} />
            <button className="primary" disabled={busy || !q.trim()} onClick={() => ask(q)}>
                {busy ? t("thinking") : t("ask")}
            </button>
            {error && (
                <div className="error">
                    <p style={{ margin: "0 0 8px" }}>{error}</p>
                    <button className="ghost small" onClick={() => ask(q)}>{t("retry")}</button>
                </div>
            )}
            {answer && <section className="card answer">{answer}</section>}
        </div>
    );
}
