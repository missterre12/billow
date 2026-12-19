import { useEffect, useRef, useState } from "react";
import { callFn } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { friendlyError } from "../lib/util";
import Icon from "../components/Icon";

const SUGGESTIONS = {
    id: ["Bulan ini habis berapa buat jajan?", "Bulan ini lebih boros di mana dibanding bulan lalu?", "Barang apa yang harganya naik?", "Ringkas uang masuk dan keluar bulan ini"],
    ko: ["이번 달 간식에 얼마 썼어?", "지난달보다 어디서 더 썼어?", "가격이 오른 상품은 뭐야?", "이번 달 수입과 지출 요약해 줘"],
    en: ["How much on snacks this month?", "Where did I spend more than last month?", "Which products got more expensive?", "Summarize this month's money in and out"],
};

interface Msg { role: "user" | "ai"; text: string; }

export default function Ask() {
    const { t, lang } = useT();
    const [q, setQ] = useState("");
    const [messages, setMessages] = useState<Msg[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lastQ, setLastQ] = useState("");
    const end = useRef<HTMLDivElement>(null);

    useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy, error]);

    async function ask(question: string, addBubble = true) {
        const text = question.trim();
        if (!text || busy) return;
        setQ(""); setLastQ(text); setBusy(true); setError(null);
        if (addBubble) setMessages((m) => [...m, { role: "user", text }]);
        try {
            const r = await callFn<{ answer: string }>("ask", { question: text });
            setMessages((m) => [...m, { role: "ai", text: r.answer }]);
        } catch (e) { setError(friendlyError(e, t)); }
        finally { setBusy(false); }
    }

    return (
        <div className="page chat-page">
            <h2>{t("askTitle")}</h2>
            <div className="chat">
                {messages.length === 0 && (
                    <>
                        <p className="muted small">{t("askEmptyHint")}</p>
                        <div className="chips">
                            {SUGGESTIONS[lang].map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}
                        </div>
                    </>
                )}
                {messages.map((m, i) => <div key={i} className={"bubble " + m.role}>{m.text}</div>)}
                {busy && <div className="bubble ai muted">{t("thinking")}</div>}
                {error && (
                    <div className="error">
                        <p style={{ margin: "0 0 8px" }}>{error}</p>
                        <button className="ghost small" onClick={() => ask(lastQ, false)}>{t("retry")}</button>
                    </div>
                )}
                <div ref={end} />
            </div>
            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
                <input value={q} placeholder={t("askPlaceholder")} onChange={(e) => setQ(e.target.value)} />
                <button className="primary" type="submit" disabled={busy || !q.trim()} aria-label={t("ask")}>
                    <Icon name="send" size={18} />
                </button>
            </form>
        </div>
    );
}
