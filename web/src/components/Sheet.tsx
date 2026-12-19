import type { ReactNode } from "react";

/** Simple bottom sheet; tapping the dimmed backdrop closes it. */
export default function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
    if (!open) return null;
    return (
        <div className="sheet-backdrop" onClick={onClose}>
            <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                <div className="sheet-grip" />
                {title && <h3>{title}</h3>}
                {children}
            </div>
        </div>
    );
}
