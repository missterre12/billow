import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import Icon, { type IconName } from "./components/Icon";
import Sheet from "./components/Sheet";
import { ensureSession, supabase, type Tx } from "./lib/supabase";
import { LangProvider, useT } from "./lib/i18n";
import { SettingsProvider } from "./lib/settings";
import { chime, money } from "./lib/util";
import Dashboard from "./pages/Dashboard";
import Scan from "./pages/Scan";
import AddText from "./pages/AddText";
import Prices from "./pages/Prices";
import Ask from "./pages/Ask";
import Settings from "./pages/Settings";
import "./styles.css";

function Shell() {
    const { t, locale } = useT();
    const [toast, setToast] = useState<{ icon: IconName; text: string } | null>(null);
    const [refreshKey, setRefreshKey] = useState(0);
    const [menu, setMenu] = useState(false);
    const navigate = useNavigate();
    const go = (to: string) => { setMenu(false); navigate(to); };

    // Live: when email/SMS import saves a transaction, show a banner + play a sound while the app is open.
    useEffect(() => {
        const ch = supabase.channel("tx-inserts")
            .on("postgres_changes", { event: "INSERT", schema: "public", table: "transactions" }, (payload) => {
                const x = payload.new as Tx;
                if (x.source !== "email" && x.source !== "sms") return;
                chime();
                const sign = x.direction === "in" ? "+" : "−";
                setToast({ icon: x.source === "email" ? "mail" : "phone", text: `${t("newTx")}: ${sign}${money(Number(x.amount), x.currency, locale)}${x.merchant ? ` · ${x.merchant}` : ""}` });
                setRefreshKey((k) => k + 1);
                setTimeout(() => setToast(null), 6000);
            })
            .subscribe();
        return () => { supabase.removeChannel(ch); };
    }, [t, locale]);

    // Auto-refresh every 3s (only while the tab is visible) so new imports show up without a manual reload.
    useEffect(() => {
        const id = setInterval(() => { if (document.visibilityState === "visible") setRefreshKey((k) => k + 1); }, 3000);
        return () => clearInterval(id);
    }, []);

    return (
        <>
            {toast && <div className="toast" onClick={() => setToast(null)}><Icon name={toast.icon} size={18} /> {toast.text}</div>}
            <main>
                <Routes>
                    <Route path="/" element={<Dashboard refreshKey={refreshKey} />} />
                    <Route path="/scan" element={<Scan />} />
                    <Route path="/add" element={<AddText />} />
                    <Route path="/prices" element={<Prices />} />
                    <Route path="/ask" element={<Ask />} />
                    <Route path="/settings" element={<Settings />} />
                </Routes>
            </main>
            <nav>
                <NavLink to="/" end><Icon name="home" /><span>{t("navHome")}</span></NavLink>
                <NavLink to="/prices"><Icon name="tag" /><span>{t("navPrices")}</span></NavLink>
                <button className="fab" aria-label={t("addMenuTitle")} onClick={() => setMenu(true)}><Icon name="plus" size={26} strokeWidth={2.4} /></button>
                <NavLink to="/ask"><Icon name="chat" /><span>{t("navAsk")}</span></NavLink>
                <NavLink to="/settings"><Icon name="settings" /><span>{t("navSettings")}</span></NavLink>
            </nav>
            <Sheet open={menu} onClose={() => setMenu(false)} title={t("addMenuTitle")}>
                <div className="menu">
                    <button onClick={() => go("/scan")}><Icon name="camera" /> {t("addPhoto")}</button>
                    <button onClick={() => go("/add")}><Icon name="pencil" /> {t("addType")}</button>
                    <button onClick={() => go("/add?src=email")}><Icon name="mail" /> {t("addPaste")}</button>
                    <button className="ghost" onClick={() => setMenu(false)}>{t("cancel")}</button>
                </div>
            </Sheet>
        </>
    );
}

function App() {
    const { t, lang } = useT();
    const [ready, setReady] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        ensureSession(lang).then(() => setReady(true)).catch((e) => setError(e.message ?? String(e)));
    }, []);

    return (
        <div className="app">
            <header><h1><img className="logo" src="/icon.svg" alt="" /> {t("appName")}</h1></header>
            {error ? <p className="error page">{error}</p> : !ready ? (
                <div className="splash"><img src="/icon-192.png" alt="" /><b>{t("appName")}</b><span className="muted">{t("tagline")}</span></div>
            ) : (
                <SettingsProvider><Shell /></SettingsProvider>
            )}
        </div>
    );
}

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <LangProvider>
            <BrowserRouter>
                <App />
            </BrowserRouter>
        </LangProvider>
    </StrictMode>,
);
