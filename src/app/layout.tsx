import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import "./globals.css";

import { ThemeProvider } from "@/lib/theme/theme-provider";

const geistSans = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geist-sans",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "Investment Tracker",
  description: "Control mobile-first de inversiones en USD.",
};

const themeInitScript = `(function(){try{var k="it-theme";var s=window.localStorage.getItem(k);var m=(s==="light"||s==="dark"||s==="system")?s:"system";var d=m==="dark"||(m==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var t=d?"dark":"light";document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
