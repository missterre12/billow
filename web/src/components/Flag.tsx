import type { Lang } from "../lib/i18n";

/** Small inline SVG flags (KR / ID / US), so they look the same on every device. */
export default function Flag({ lang, size = 22 }: { lang: Lang; size?: number }) {
    const w = size * 1.5;
    return (
        <svg width={w} height={size} viewBox="0 0 36 24" aria-hidden="true" style={{ borderRadius: 3, flex: "none", boxShadow: "0 0 0 1px rgba(0,0,0,.12)" }}>
            {lang === "ko" && (
                <>
                    <rect width="36" height="24" fill="#fff" />
                    <path d="M12 12a6 6 0 0 1 12 0z" fill="#cd2e3a" />
                    <path d="M12 12a6 6 0 0 0 12 0z" fill="#0047a0" />
                    <circle cx="15" cy="12" r="3" fill="#cd2e3a" />
                    <circle cx="21" cy="12" r="3" fill="#0047a0" />
                    <g stroke="#000" strokeWidth="1.3">
                        <path d="M4 4.5l3.5-2M3 6.5l3.5-2M5 2.5l3.5-2" transform="translate(0 1.5)" />
                        <path d="M28.5 2.5l3.5 2M27.5 4.5l3.5 2M29.5 .5l3.5 2" transform="translate(0 1.5)" />
                        <path d="M4 18.5l3.5 2M3 16.5l3.5 2M5 20.5l3.5 2" transform="translate(0 -.5)" />
                        <path d="M28.5 20.5l3.5-2M27.5 18.5l3.5-2M29.5 22.5l3.5-2" transform="translate(0 -.5)" />
                    </g>
                </>
            )}
            {lang === "id" && (
                <>
                    <rect width="36" height="12" fill="#e70011" />
                    <rect y="12" width="36" height="12" fill="#fff" />
                </>
            )}
            {lang === "en" && (
                <>
                    <rect width="36" height="24" fill="#fff" />
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} y={i * 2 * (24 / 13)} width="36" height={24 / 13} fill="#b22234" />)}
                    <rect width="16" height={24 * 7 / 13} fill="#3c3b6e" />
                </>
            )}
        </svg>
    );
}
