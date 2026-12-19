import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
    plugins: [
        react(),
        VitePWA({
            registerType: "autoUpdate",
            strategies: "injectManifest",
            srcDir: "src",
            filename: "sw.ts",
            injectManifest: { globPatterns: ["**/*.{js,css,html,png,svg}"] },
            includeAssets: ["icon.svg", "apple-touch-icon.png"],
            manifest: {
                name: "StrukPintar · 영수증 똑똑이",
                short_name: "StrukPintar",
                description: "Scan receipts and money emails, see where your money goes.",
                theme_color: "#0f766e",
                background_color: "#f6f7f9",
                display: "standalone",
                start_url: "/",
                icons: [
                    { src: "icon-192.png", sizes: "192x192", type: "image/png" },
                    { src: "icon-512.png", sizes: "512x512", type: "image/png" },
                    { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
                ],
            },
        }),
    ],
});
