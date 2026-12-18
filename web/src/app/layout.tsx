// layout.tsx: the frame around every page: fonts, theme, page title.
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { RegisterServiceWorker } from "@/components/pwa";
import { getTheme } from "@/lib/theme";
import "./globals.css";

// next/font downloads these at build time and serves them from our own site:
// no request to Google from visitors' browsers.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"], weight: ["600", "700"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["500", "700"] });

export const metadata: Metadata = {
  title: { default: "Scoreline", template: "%s · Scoreline" },
  description: "Football match probabilities from a statistical model, with an open track record.",
  applicationName: "Scoreline",
  // iPhone: open full-screen from the home screen, with a dark status bar over the app.
  appleWebApp: { capable: true, title: "Scoreline", statusBarStyle: "default" },
};

// The browser bar colour on phones follows the theme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F8FB" },
    { media: "(prefers-color-scheme: dark)", color: "#071710" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = await getTheme();
  return (
    <html lang="en" data-theme={theme} className={`${inter.variable} ${grotesk.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
