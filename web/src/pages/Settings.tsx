import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import Flag from "../components/Flag";
import Sheet from "../components/Sheet";
import { SUPABASE_URL, supabase } from "../lib/supabase";
import { LANGS, useT, type Lang } from "../lib/i18n";
import { CURRENCIES, useSettings } from "../lib/settings";
import { clearDemoData, enablePush, friendlyError, pushIsOn, sendDemoEmail, seedDemoData } from "../lib/util";

function appsScript(endpoint: string, token: string) {
    return `// Billow — Gmail auto-import (paste into script.google.com, run setup() once)
const ENDPOINT = '${endpoint}';
const TOKEN = '${token}';
const DONE = 'strukpintar-done';
// Only emails that look like payments / transfers / orders, newer than 2 days, not yet processed.
const QUERY = 'newer_than:2d -label:' + DONE + ' (결제 OR 승인 OR 입금 OR 출금 OR 이체 OR 주문 OR 영수증 OR receipt OR invoice OR payment OR order OR pembayaran OR transfer OR tagihan OR struk)';

function checkMail() {
  const label = GmailApp.getUserLabelByName(DONE) || GmailApp.createLabel(DONE);
  const threads = GmailApp.search(QUERY, 0, 20);
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (m) {
      UrlFetchApp.fetch(ENDPOINT, {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({
          token: TOKEN,
          source: 'email',
          external_id: m.getId(),
          from: m.getFrom(),
          subject: m.getSubject(),
          text: m.getPlainBody().slice(0, 15000)
        })
      });
    });
    thread.addLabel(label);
  });
}

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkMail').timeBased().everyMinutes(1).create();
  checkMail();
}
`;
}

const GMAIL_STEPS: Record<Lang, string[]> = {
    id: [
        "Buka script.google.com → New project.",
        "Hapus isi editor, tempel kode di bawah, simpan.",
        "Pilih fungsi setup → Run → izinkan akses Gmail.",
        "Selesai. Tiap 1 menit email transaksi baru dicek, dicatat, dan HP-mu dapat notifikasi.",
    ],
    ko: [
        "script.google.com → 새 프로젝트를 엽니다.",
        "기존 코드를 지우고 아래 코드를 붙여넣고 저장합니다.",
        "함수 setup 선택 → 실행 → Gmail 접근 허용.",
        "끝. 1분마다 새 결제 메일을 확인해서 기록하고 휴대폰에 알림을 보냅니다.",
    ],
    en: [
        "Open script.google.com → New project.",
        "Replace the editor content with the code below and save.",
        "Select the setup function → Run → allow Gmail access.",
        "Done. Every minute new payment emails are checked, recorded, and your phone gets a notification.",
    ],
};

const SMS_STEPS: Record<Lang, string[]> = {
    id: [
        "iPhone: app Shortcuts → Automation → Message → 'Message contains' isi kata seperti 승인 / 출금 / 입금 → Run Immediately.",
        "Aksi: Get Contents of URL → URL di bawah → Method POST → Request Body JSON: token = token-mu, source = sms, text = Shortcut Input (isi pesan).",
        "Android: pakai app penerus SMS ke webhook (mis. 'SMS to URL Forwarder'), kirim POST JSON yang sama.",
    ],
    ko: [
        "아이폰: 단축어 앱 → 자동화 → 메시지 → '메시지에 포함' 승인 / 출금 / 입금 → 즉시 실행.",
        "동작: URL 콘텐츠 가져오기 → 아래 URL → 방법 POST → 요청 본문 JSON: token = 내 토큰, source = sms, text = 단축어 입력(메시지 내용).",
        "안드로이드: 문자를 웹훅으로 전달하는 앱(예: 'SMS to URL Forwarder')으로 같은 JSON을 POST 합니다.",
    ],
    en: [
        "iPhone: Shortcuts app → Automation → Message → 'Message contains' 승인 / 출금 / 입금 → Run Immediately.",
        "Action: Get Contents of URL → the URL below → Method POST → JSON body: token = your token, source = sms, text = Shortcut Input (message content).",
        "Android: use an SMS-to-webhook forwarder app (e.g. 'SMS to URL Forwarder') to POST the same JSON.",
    ],
};

// Token + Gmail/SMS setup is hidden for now (demo uses the "send sample email" button). Set to true to show it again.
const SHOW_AUTO_IMPORT = false;

export default function Settings() {
    const { t, lang, setLang } = useT();
    const { settings, custom, update, reload } = useSettings();
    const [newCat, setNewCat] = useState("");
    const [newKind, setNewKind] = useState<"out" | "in">("out");
    const [notif, setNotif] = useState<string | null>(null);
    const [copied, setCopied] = useState<string | null>(null);
    const endpoint = `${SUPABASE_URL}/functions/v1/ingest`;

    useEffect(() => { pushIsOn().then((on) => on && setNotif("on")); }, []);

    async function changeLang(l: Lang) {
        setLang(l);
        await update({ lang: l });
    }

    async function addCategory() {
        const name = newCat.trim();
        if (!name) return;
        await supabase.from("categories").insert({ name, kind: newKind });
        setNewCat("");
        reload();
    }

    async function removeCategory(id: string) {
        await supabase.from("categories").delete().eq("id", id);
        reload();
    }

    async function turnOnNotif() {
        const r = await enablePush();
        setNotif(r === "granted" ? "on" : r);
    }

    async function testNotif() {
        if (!settings) return;
        await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: settings.ingest_token, test: true }),
        });
    }

    function copy(text: string, what: string) {
        navigator.clipboard.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(null), 1500); });
    }

    const [rotateOpen, setRotateOpen] = useState(false);
    async function rotateToken() {
        const fresh = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
        await update({ ingest_token: fresh });
        setRotateOpen(false);
    }
    const [demoMsg, setDemoMsg] = useState<string | null>(null);
    async function runDemo(fn: () => Promise<void>) {
        setDemoMsg("…");
        try { await fn(); setDemoMsg(t("demoDone")); } catch (e) { setDemoMsg(friendlyError(e, t)); }
    }

    async function runDemoEmail() {
        if (!settings) return;
        setDemoMsg("…");
        try {
            const st = await sendDemoEmail(settings.ingest_token, lang);
            setDemoMsg(st === "saved" ? t("demoDone") : st === "not_financial" ? t("demoNotFinancial") : st);
        } catch (e) { setDemoMsg(friendlyError(e, t)); }
    }

    const token = settings?.ingest_token ?? "…";
    const smsBody = `{"token":"${token}","source":"sms","text":"<message>"}`;

    return (
        <div className="page">
            <h2>{t("settingsTitle")}</h2>

            <section className="card">
                <div className="small muted" style={{ marginBottom: 6 }}>{t("language")}</div>
                <div className="langs">
                    {LANGS.map((l) => (
                        <button key={l.code} className={lang === l.code ? "on" : ""} onClick={() => changeLang(l.code)}>
                            <Flag lang={l.code} /> <span>{l.label}</span>
                        </button>
                    ))}
                </div>
                <div className="kv"><span>{t("defaultCurrency")}</span>
                    <select value={settings?.default_currency ?? "KRW"} onChange={(e) => update({ default_currency: e.target.value })}>
                        {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                </div>
            </section>

            <section className="card">
                <h3 className="h-icon"><Icon name="flask" size={18} /> {t("demoTitle")}</h3>
                <p className="muted small">{t("demoHint")}</p>
                <div className="row gap">
                    <button className="primary" onClick={() => runDemo(seedDemoData)}>{t("loadDemo")}</button>
                    <button className="ghost" onClick={() => runDemo(clearDemoData)}>{t("clearDemo")}</button>
                </div>
                <div style={{ marginTop: 10 }}>
                    <button className="primary" onClick={runDemoEmail} disabled={!settings}><Icon name="mail" size={16} /> {t("sendDemoEmail")}</button>
                    <p className="muted small">{t("demoEmailHint")}</p>
                </div>
                {demoMsg && <p className="small muted">{demoMsg}</p>}
            </section>

            <section className="card">
                <h3>{t("customCategories")}</h3>
                {custom.map((c) => (
                    <div key={c.id} className="row between small item-line">
                        <span><Icon name={c.kind === "in" ? "arrowDown" : "arrowUp"} size={14} className={"icon " + (c.kind === "in" ? "in" : "out")} /> {c.name}</span>
                        <button className="ghost small" onClick={() => removeCategory(c.id)} aria-label={t("delete")}><Icon name="close" size={14} /></button>
                    </div>
                ))}
                <div className="row gap" style={{ marginTop: 8 }}>
                    <input placeholder={t("categoryName")} value={newCat} onChange={(e) => setNewCat(e.target.value)} />
                    <select style={{ width: 100 }} value={newKind} onChange={(e) => setNewKind(e.target.value as "in" | "out")}>
                        <option value="out">{t("out")}</option>
                        <option value="in">{t("in")}</option>
                    </select>
                    <button className="primary" onClick={addCategory}>{t("addCategory")}</button>
                </div>
            </section>

            <section className="card">
                <h3 className="h-icon"><Icon name="bell" size={18} /> {t("notifications")}</h3>
                {notif === "on" ? <p className="ok small"><Icon name="check" size={14} /> {t("notifOn")}</p> : (
                    <button className="primary" onClick={turnOnNotif}>{t("enableNotif")}</button>
                )}
                {notif && notif !== "on" && <p className="warn small">{notif}</p>}
                <p className="muted small">{t("notifIosHint")}</p>
                {notif === "on" && <button className="ghost small" onClick={testNotif}>{t("testNotif")}</button>}
            </section>

            {SHOW_AUTO_IMPORT && <section className="card">
                <h3 className="h-icon"><Icon name="bolt" size={18} /> {t("autoImport")}</h3>
                <p className="muted small">{t("autoImportHint")}</p>
                <div className="row gap small">
                    <code className="token">{token}</code>
                    <button className="ghost small" onClick={() => copy(token, "token")}>{copied === "token" ? t("copied") : t("copy")}</button>
                </div>
                <button className="ghost small" style={{ marginTop: 8 }} onClick={() => setRotateOpen(true)}>{t("rotateToken")}</button>

                <h3 className="h-icon" style={{ marginTop: 14 }}><Icon name="mail" size={18} /> {t("gmailSteps")}</h3>
                <ol className="small steps">{GMAIL_STEPS[lang].map((s) => <li key={s}>{s}</li>)}</ol>
                <pre className="code">{appsScript(endpoint, token)}</pre>
                <button className="ghost small" onClick={() => copy(appsScript(endpoint, token), "script")}>
                    {copied === "script" ? t("copied") : t("copy")}
                </button>

                <h3 className="h-icon" style={{ marginTop: 14 }}><Icon name="phone" size={18} /> {t("smsSteps")}</h3>
                <ol className="small steps">{SMS_STEPS[lang].map((s) => <li key={s}>{s}</li>)}</ol>
                <div className="small">URL:</div>
                <div className="row gap small">
                    <code className="token">{endpoint}</code>
                    <button className="ghost small" onClick={() => copy(endpoint, "url")}>{copied === "url" ? t("copied") : t("copy")}</button>
                </div>
                <div className="small" style={{ marginTop: 6 }}>JSON:</div>
                <code className="token small">{smsBody}</code>
            </section>}
            <Sheet open={rotateOpen} onClose={() => setRotateOpen(false)} title={t("rotateTitle")}>
                <p className="muted small">{t("rotateWarn")}</p>
                <div className="menu">
                    <button className="danger" onClick={rotateToken}>{t("rotateToken")}</button>
                    <button className="ghost" onClick={() => setRotateOpen(false)}>{t("cancel")}</button>
                </div>
            </Sheet>
        </div>
    );
}
