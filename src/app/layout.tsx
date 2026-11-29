import type { Metadata, Viewport } from "next";
import { Geist, Gochi_Hand } from "next/font/google";
import { SiteSession } from "@/components/site-session";
import { AudioPlayer } from "@/components/audio-player";
import { ShoppingCart } from "@/components/shopping-cart";
import { AdminModeProvider } from "@/components/admin-mode";
import { Garden } from "@/components/garden";
import { getAdminSession } from "@/lib/supabase/admin";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-body", display: "swap" });
/** Handwriting for the scraps of sketch paper, like the producing count. */
const hand = Gochi_Hand({ weight: "400", subsets: ["latin"], variable: "--font-hand", display: "swap" });

export const viewport: Viewport = { themeColor: "#e8365f" };

export const metadata: Metadata = {
  title: "ziova",
  applicationName: "ziova",
  icons: {
    icon: { url: "/icon?v=2", type: "image/png", sizes: "32x32" },
    shortcut: "/icon?v=2",
    apple: "/icon.png?v=2",
  },
  description: "Explore the Beat Vault and Loop Kit by ziova. Beats are $24.99 USD. DM @yearofziova on Instagram for inquiries.",
};

export default async function RootLayout({
  children,
  auth,
}: Readonly<{ children: React.ReactNode; auth?: React.ReactNode }>) {
  const admin = await getAdminSession();
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${hand.variable}`}>
      <body><SiteSession><AdminModeProvider isAdmin={Boolean(admin)}><Garden /><ShoppingCart><AudioPlayer>{children}{auth}</AudioPlayer></ShoppingCart></AdminModeProvider></SiteSession></body>
    </html>
  );
}
