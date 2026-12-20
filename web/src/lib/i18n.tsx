import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "id" | "ko" | "en";
export const DEFAULT_LANG: Lang = "ko";
export const LANGS: { code: Lang; label: string }[] = [
    { code: "ko", label: "한국어" },
    { code: "id", label: "Bahasa Indonesia" },
    { code: "en", label: "English" },
];

type Entry = Record<Lang, string>;

const dict = {
    appName: { id: "Billow", ko: "빌로우", en: "Billow" },
    tagline: { id: "Semua uangmu, tercatat sendiri.", ko: "내 돈의 흐름, 알아서 기록.", en: "Your money flow, recorded for you." },
    navHome: { id: "Beranda", ko: "홈", en: "Home" },
    navScan: { id: "Scan", ko: "스캔", en: "Scan" },
    navAdd: { id: "Catat", ko: "입력", en: "Add" },
    navPrices: { id: "Harga", ko: "가격", en: "Prices" },
    navAsk: { id: "Tanya", ko: "질문", en: "Ask" },
    navSettings: { id: "Atur", ko: "설정", en: "Settings" },
    moneyIn: { id: "Uang masuk", ko: "들어온 돈", en: "Money in" },
    moneyOut: { id: "Uang keluar", ko: "나간 돈", en: "Money out" },
    net: { id: "Sisa", ko: "남은 돈", en: "Net" },
    otherCurrencies: { id: "Mata uang lain (tidak dikonversi)", ko: "다른 통화 (환산 안 함)", en: "Other currencies (not converted)" },
    byCategory: { id: "Pengeluaran per kategori", ko: "카테고리별 지출", en: "Spending by category" },
    transactions: { id: "Transaksi", ko: "거래 내역", en: "Transactions" },
    empty: { id: "Belum ada catatan. Coba scan struk.", ko: "아직 기록이 없어요. 영수증을 스캔해 보세요.", en: "Nothing yet. Scan a receipt to start." },
    needsReview: { id: "Cek lagi", ko: "확인 필요", en: "Check this" },
    possibleDup: { id: "Mungkin dobel", ko: "중복 가능성", en: "Possible duplicate" },
    delete: { id: "Hapus", ko: "삭제", en: "Delete" },
    confirmDelete: { id: "Hapus transaksi ini?", ko: "이 거래를 삭제할까요?", en: "Delete this transaction?" },
    category: { id: "Kategori", ko: "카테고리", en: "Category" },
    scanTitle: { id: "Scan struk / tagihan", ko: "영수증 · 고지서 스캔", en: "Scan a receipt or bill" },
    takePhoto: { id: "Ambil foto", ko: "사진 찍기", en: "Take photo" },
    pickGallery: { id: "Pilih dari galeri", ko: "갤러리에서 선택", en: "Choose from gallery" },
    reading: { id: "AI sedang membaca…", ko: "AI가 읽는 중…", en: "AI is reading…" },
    store: { id: "Toko", ko: "가게", en: "Store" },
    date: { id: "Tanggal", ko: "날짜", en: "Date" },
    total: { id: "Total", ko: "합계", en: "Total" },
    currency: { id: "Mata uang", ko: "통화", en: "Currency" },
    itemsSum: { id: "Jumlah barang", ko: "품목 합계", en: "Items add up to" },
    items: { id: "Barang", ko: "품목", en: "Items" },
    foundOnReceipt: { id: "Ditemukan di struk", ko: "영수증에서 찾은 문구", en: "Found on the receipt" },
    save: { id: "Simpan", ko: "저장", en: "Save" },
    saved: { id: "Tersimpan", ko: "저장했어요", en: "Saved" },
    retake: { id: "Foto lain", ko: "다시 찍기", en: "Try another" },
    seconds: { id: "dtk", ko: "초", en: "s" },
    addTitle: { id: "Ketik catatan / tempel email atau SMS", ko: "한 줄 입력 · 이메일/문자 붙여넣기", en: "Type a note or paste an email / SMS" },
    addHint: {
        id: "Contoh: gaji part-time 800rb tgl 10 / tempel seluruh email pesanan Coupang",
        ko: "예: 알바 월급 80만원 10일 입금 / 쿠팡 주문 메일 전체 붙여넣기",
        en: "e.g. part-time pay 800,000 on the 10th / paste a whole Coupang order email",
    },
    sourceManual: { id: "Catatan", ko: "직접 입력", en: "Note" },
    sourceEmail: { id: "Email", ko: "이메일", en: "Email" },
    sourceSms: { id: "SMS", ko: "문자", en: "SMS" },
    analyze: { id: "Analisis dengan AI", ko: "AI로 분석", en: "Analyze" },
    notFinancial: { id: "Sepertinya tidak ada transaksi uang di teks ini.", ko: "돈 거래가 없는 내용 같아요.", en: "No money transaction found in this text." },
    saveAll: { id: "Simpan semua", ko: "모두 저장", en: "Save all" },
    pricesTitle: { id: "Riwayat harga", ko: "가격 기록", en: "Price history" },
    pricesHint: {
        id: "Beli barang yang sama lebih dari sekali untuk membandingkan harga per toko dan tanggal.",
        ko: "같은 상품을 여러 번 사면 가게별·날짜별 가격을 비교해 줘요.",
        en: "Buy the same product more than once to compare prices by store and date.",
    },
    search: { id: "Cari barang", ko: "상품 검색", en: "Search products" },
    cheapest: { id: "Termurah", ko: "가장 쌈", en: "Cheapest" },
    latest: { id: "Terakhir", ko: "최근", en: "Latest" },
    change: { id: "vs sebelumnya", ko: "직전 대비", en: "vs previous" },
    askTitle: { id: "Tanya soal uangmu", ko: "내 돈에 대해 물어보기", en: "Ask about your money" },
    askPlaceholder: { id: "Bulan ini habis berapa buat jajan?", ko: "이번 달 간식에 얼마 썼어?", en: "How much did I spend on snacks this month?" },
    ask: { id: "Tanya", ko: "질문하기", en: "Ask" },
    thinking: { id: "Menghitung…", ko: "계산 중…", en: "Thinking…" },
    in: { id: "Masuk", ko: "입금", en: "In" },
    out: { id: "Keluar", ko: "지출", en: "Out" },
    reasons: { id: "Perlu dicek", ko: "확인할 점", en: "Please check" },
    settingsTitle: { id: "Pengaturan", ko: "설정", en: "Settings" },
    language: { id: "Bahasa", ko: "언어", en: "Language" },
    defaultCurrency: { id: "Mata uang utama", ko: "기본 통화", en: "Main currency" },
    customCategories: { id: "Kategori buatanmu", ko: "내 카테고리", en: "Your categories" },
    addCategory: { id: "Tambah", ko: "추가", en: "Add" },
    categoryName: { id: "Nama kategori", ko: "카테고리 이름", en: "Category name" },
    notifications: { id: "Notifikasi", ko: "알림", en: "Notifications" },
    enableNotif: { id: "Aktifkan notifikasi di HP ini", ko: "이 기기에서 알림 켜기", en: "Turn on notifications on this device" },
    notifOn: { id: "Notifikasi aktif", ko: "알림 켜짐", en: "Notifications on" },
    notifIosHint: {
        id: "iPhone: buka app ini dari ikon Home Screen (Share → Add to Home Screen) dulu, baru aktifkan.",
        ko: "아이폰: 먼저 공유 → 홈 화면에 추가 후, 홈 화면 아이콘으로 열어서 켜 주세요.",
        en: "iPhone: first Share → Add to Home Screen, open the app from that icon, then turn this on.",
    },
    testNotif: { id: "Tes notifikasi", ko: "알림 테스트", en: "Test notification" },
    autoImport: { id: "Impor otomatis email & SMS", ko: "이메일·문자 자동 가져오기", en: "Auto-import email & SMS" },
    autoImportHint: {
        id: "Token rahasia ini menghubungkan Gmail / SMS ke akunmu. Jangan dibagikan.",
        ko: "이 비밀 토큰이 Gmail·문자를 내 계정에 연결해요. 공유하지 마세요.",
        en: "This secret token links your Gmail / SMS to your account. Don't share it.",
    },
    copy: { id: "Salin", ko: "복사", en: "Copy" },
    copied: { id: "Tersalin", ko: "복사됨", en: "Copied" },
    gmailSteps: { id: "Gmail (Google Apps Script)", ko: "Gmail (Google Apps Script)", en: "Gmail (Google Apps Script)" },
    smsSteps: { id: "SMS", ko: "문자(SMS)", en: "SMS" },
    newTx: { id: "Transaksi baru otomatis", ko: "자동으로 새 거래 기록", en: "New transaction recorded" },
    scanFirst: { id: "Scan struk pertamamu", ko: "첫 영수증 스캔하기", en: "Scan your first receipt" },
    loadDemo: { id: "Isi data contoh", ko: "샘플 데이터 채우기", en: "Load sample data" },
    clearDemo: { id: "Hapus data contoh", ko: "샘플 데이터 삭제", en: "Remove sample data" },
    demoTitle: { id: "Data contoh", ko: "샘플 데이터", en: "Sample data" },
    demoHint: { id: "Untuk mencoba atau demo. Bisa dihapus kapan saja.", ko: "체험·시연용이에요. 언제든 지울 수 있어요.", en: "For trying out or demos. Remove any time." },
    sendDemoEmail: { id: "Kirim email contoh (simulasi)", ko: "샘플 이메일 보내기 (시뮬레이션)", en: "Send sample email (simulated)" },
    demoEmailHint: {
        id: "Mengirim email contoh lewat alur impor yang asli (AI baca, catat, notifikasi), tanpa perlu Gmail.",
        ko: "실제 가져오기 흐름(AI 분석 → 기록 → 알림)으로 샘플 이메일을 보내요. Gmail 연결은 필요 없어요.",
        en: "Sends a sample email through the real import flow (AI parse, record, notify). No Gmail needed.",
    },
    demoNotFinancial: { id: "Email contoh tidak dikenali sebagai transaksi, coba lagi.", ko: "거래로 인식되지 않았어요. 다시 시도해 주세요.", en: "Not recognized as a transaction. Try again." },
    demoDone: { id: "Selesai", ko: "완료", en: "Done" },
    priceUps: { id: "Harga naik terakhir", ko: "최근 오른 가격", en: "Recent price increases" },
    retry: { id: "Coba lagi", ko: "다시 시도", en: "Try again" },
    viewHome: { id: "Lihat di Beranda", ko: "홈에서 보기", en: "View on Home" },
    errNetwork: { id: "Koneksi bermasalah. Cek internet lalu coba lagi.", ko: "연결에 문제가 있어요. 인터넷을 확인하고 다시 시도해 주세요.", en: "Connection problem. Check your internet and try again." },
    errBusy: { id: "AI sedang sibuk (kuota habis sementara). Tunggu sebentar lalu coba lagi.", ko: "AI가 바빠요(일시적 한도 초과). 잠시 후 다시 시도해 주세요.", en: "The AI is busy (temporary quota limit). Wait a moment and try again." },
    errNotReceipt: { id: "Gambar tidak terbaca sebagai struk. Coba foto lebih terang dan lurus.", ko: "영수증으로 읽히지 않았어요. 밝고 똑바로 다시 찍어 주세요.", en: "Couldn't read this as a receipt. Try a brighter, straighter photo." },
    errGeneric: { id: "Terjadi kesalahan. Coba lagi sebentar lagi.", ko: "문제가 생겼어요. 잠시 후 다시 시도해 주세요.", en: "Something went wrong. Please try again shortly." },
    addMenuTitle: { id: "Catat transaksi", ko: "거래 기록하기", en: "Add a transaction" },
    addPhoto: { id: "Foto struk / tagihan", ko: "영수증·고지서 사진", en: "Photo of receipt / bill" },
    addType: { id: "Ketik satu kalimat", ko: "한 줄로 입력", en: "Type a note" },
    addPaste: { id: "Tempel email / SMS", ko: "이메일·문자 붙여넣기", en: "Paste an email / SMS" },
    cancel: { id: "Batal", ko: "취소", en: "Cancel" },
    askEmptyHint: { id: "Pilih salah satu pertanyaan atau tulis sendiri.", ko: "아래 질문을 고르거나 직접 입력해 보세요.", en: "Pick a question below or write your own." },
    errLimit: { id: "Terlalu banyak permintaan. Tunggu beberapa menit lalu coba lagi.", ko: "요청이 너무 많아요. 몇 분 뒤에 다시 시도해 주세요.", en: "Too many requests. Wait a few minutes and try again." },
    rotateToken: { id: "Buat token baru", ko: "새 토큰 만들기", en: "Generate new token" },
    rotateTitle: { id: "Buat token baru?", ko: "새 토큰을 만들까요?", en: "Generate a new token?" },
    rotateWarn: {
        id: "Token lama langsung tidak berlaku. Perbarui token di script Gmail dan Shortcut SMS-mu, kalau tidak impor otomatis berhenti.",
        ko: "기존 토큰은 즉시 사라져요. Gmail 스크립트와 문자 단축어의 토큰도 바꿔 주세요. 아니면 자동 가져오기가 멈춰요.",
        en: "The old token stops working immediately. Update the token in your Gmail script and SMS shortcut, or auto-import will stop.",
    },
    stageUpload: { id: "Mengunggah foto…", ko: "사진 올리는 중…", en: "Uploading photo…" },
    stageRead: { id: "AI membaca barang…", ko: "AI가 품목을 읽는 중…", en: "AI is reading items…" },
    stageCheck: { id: "Memeriksa total…", ko: "합계 확인 중…", en: "Checking the total…" },
} satisfies Record<string, Entry>;

export type Key = keyof typeof dict;

const reasonText: Record<string, Entry> = {
    total_missing: { id: "Total tidak ditemukan", ko: "합계를 찾지 못했어요", en: "Total not found" },
    total_not_found_in_text: { id: "Total tidak cocok dengan tulisan di struk", ko: "합계 금액이 영수증 글자와 일치하지 않아요", en: "Total doesn't match the printed text" },
    items_sum_mismatch: { id: "Jumlah barang beda dengan total", ko: "품목 합계와 총액이 달라요", en: "Items don't add up to the total" },
    date_missing: { id: "Tanggal tidak ada, dipakai hari ini", ko: "날짜가 없어 오늘로 넣었어요", en: "No date found, used today" },
    date_too_old: { id: "Tanggalnya lebih dari setahun lalu, cek lagi", ko: "날짜가 1년도 더 지났어요. 다시 확인해 주세요", en: "Date is over a year ago, please check" },
    date_in_future: { id: "Tanggalnya di masa depan", ko: "날짜가 미래예요", en: "Date is in the future" },
    amount_missing: { id: "Jumlah uang tidak ditemukan", ko: "금액을 찾지 못했어요", en: "Amount not found" },
    amount_not_found_in_text: { id: "Jumlahnya tidak tertulis persis di teks", ko: "금액이 원문에 그대로 있지 않아요", en: "Amount isn't written that way in the text" },
};

export const BUILTIN_CATEGORIES: Record<string, Entry> = {
    groceries: { id: "Belanja dapur", ko: "장보기", en: "Groceries" },
    snacks_drinks: { id: "Jajan & minuman", ko: "간식·음료", en: "Snacks & drinks" },
    eating_out: { id: "Makan di luar", ko: "외식", en: "Eating out" },
    household: { id: "Kebutuhan rumah", ko: "생활용품", en: "Household" },
    transport: { id: "Transportasi", ko: "교통", en: "Transport" },
    utilities_bills: { id: "Listrik/air/gas", ko: "공과금", en: "Utilities" },
    rent_housing: { id: "Sewa & 관리비", ko: "주거·관리비", en: "Rent & housing" },
    phone_internet: { id: "Pulsa & internet", ko: "통신", en: "Phone & internet" },
    subscriptions: { id: "Langganan", ko: "구독", en: "Subscriptions" },
    health: { id: "Kesehatan", ko: "건강", en: "Health" },
    education: { id: "Pendidikan", ko: "교육", en: "Education" },
    shopping: { id: "Belanja", ko: "쇼핑", en: "Shopping" },
    income_salary: { id: "Gaji", ko: "월급", en: "Salary" },
    income_other: { id: "Pemasukan lain", ko: "기타 수입", en: "Other income" },
    transfer: { id: "Transfer", ko: "이체", en: "Transfer" },
    other: { id: "Lainnya", ko: "기타", en: "Other" },
};

interface Ctx { lang: Lang; setLang: (l: Lang) => void; }
const LangContext = createContext<Ctx>({ lang: "ko", setLang: () => { } });

export function LangProvider({ children }: { children: ReactNode }) {
    const [lang, setLangState] = useState<Lang>(() => {
        try {
            const saved = localStorage.getItem("lang");
            return LANGS.some((l) => l.code === saved) ? (saved as Lang) : DEFAULT_LANG;
        } catch { return DEFAULT_LANG; }
    });
    useEffect(() => { document.documentElement.lang = lang; }, [lang]);
    const setLang = (l: Lang) => {
        setLangState(l);
        try { localStorage.setItem("lang", l); } catch { /* ignore */ }
    };
    return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>;
}

export function useT() {
    const { lang, setLang } = useContext(LangContext);
    const t = (k: Key) => dict[k][lang];
    const reason = (r: string) => {
        if (r.startsWith("item_math:")) {
            const name = r.slice(10);
            return { id: `${name}: harga × jumlah tidak cocok`, ko: `${name}: 단가×수량이 금액과 달라요`, en: `${name}: price × qty doesn't match` }[lang];
        }
        return reasonText[r]?.[lang] ?? r;
    };
    /** Built-in categories are translated; user-made ones show their own name. */
    const cat = (c: string) => BUILTIN_CATEGORIES[c]?.[lang] ?? c;
    const locale = lang === "ko" ? "ko-KR" : lang === "id" ? "id-ID" : "en-US";
    return { t, lang, setLang, reason, cat, locale };
}
