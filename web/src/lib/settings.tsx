import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase, type Settings } from "./supabase";
import { BUILTIN_CATEGORIES } from "./i18n";

export const CURRENCIES = ["KRW", "IDR", "USD", "JPY", "CNY", "EUR", "SGD", "MYR", "VND", "THB", "PHP", "GBP", "AUD"];

export interface CustomCategory { id: string; name: string; kind: "in" | "out"; }

interface Ctx {
    settings: Settings | null;
    custom: CustomCategory[];
    allCategories: string[];
    reload: () => Promise<void>;
    update: (patch: Partial<Settings>) => Promise<void>;
}

const SettingsContext = createContext<Ctx>({
    settings: null, custom: [], allCategories: Object.keys(BUILTIN_CATEGORIES),
    reload: async () => { }, update: async () => { },
});

export function SettingsProvider({ children }: { children: ReactNode }) {
    const [settings, setSettings] = useState<Settings | null>(null);
    const [custom, setCustom] = useState<CustomCategory[]>([]);

    const reload = useCallback(async () => {
        const [{ data: s }, { data: c }] = await Promise.all([
            supabase.from("user_settings").select("lang,default_currency,ingest_token").maybeSingle(),
            supabase.from("categories").select("id,name,kind").order("created_at"),
        ]);
        setSettings(s as Settings | null);
        setCustom((c ?? []) as CustomCategory[]);
    }, []);

    useEffect(() => { reload(); }, [reload]);

    const update = async (patch: Partial<Settings>) => {
        const { data: u } = await supabase.auth.getUser();
        if (!u.user) return;
        await supabase.from("user_settings").update(patch).eq("user_id", u.user.id);
        await reload();
    };

    const allCategories = [...Object.keys(BUILTIN_CATEGORIES), ...custom.map((c) => c.name)];
    return (
        <SettingsContext.Provider value={{ settings, custom, allCategories, reload, update }}>
            {children}
        </SettingsContext.Provider>
    );
}

export const useSettings = () => useContext(SettingsContext);
