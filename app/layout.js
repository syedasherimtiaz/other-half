import localFont from "next/font/local";
import { SoundtrackProvider } from "@/components/SoundtrackProvider";
import "./globals.css";

const barlowCondensed = localFont({
  src: [
    { path: "./fonts/barlow-condensed-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/barlow-condensed-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-display",
  display: "swap",
});

const dmSans = localFont({
  src: [
    { path: "./fonts/dm-sans-400.woff2", weight: "400 700", style: "normal" },
  ],
  variable: "--font-sans",
  display: "swap",
});

const spaceMono = localFont({
  src: [
    { path: "./fonts/space-mono-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/space-mono-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "OTHER HALF — 4 Poses · 1 Song · 2 Of Uss",
  description:
    "A private, collaborative virtual photo booth. Capture your four poses with Last Christmas playing, and share the link so your partner can complete their half.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${dmSans.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen bg-[#EFE9E1] text-[#171615] selection:bg-[#171615] selection:text-[#F8F6F0]">
        <SoundtrackProvider>{children}</SoundtrackProvider>
      </body>
    </html>
  );
}
