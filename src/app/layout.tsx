import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import { headers } from "next/headers";
import {
  IBM_Plex_Mono,
  Newsreader,
  Noto_Sans_KR,
  Roboto,
} from "next/font/google";
import { OG_IMAGE_ALT, OG_IMAGE_PATH, SITE_NAME, SITE_URL } from "@/lib/seo";
import {
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  THEME_STORAGE_KEY,
} from "@/lib/theme";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-display",
});

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--font-body",
});

const notoSansKr = Noto_Sans_KR({
  subsets: ["latin"],
  preload: false,
  display: "swap",
  variable: "--font-noto-sans-kr",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-mono",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: THEME_COLOR_LIGHT,
};

export const metadata: Metadata = {
  alternates: {
    types: {
      "application/rss+xml": [
        { url: "/ai/rss.xml", title: "Pulse · AI RSS Feed" },
        { url: "/compute/rss.xml", title: "Pulse · Compute RSS Feed" },
      ],
    },
  },
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
  description:
    "Signal-first tracker for official AI & Compute releases, SDK updates, and Gemini-evaluated industry signals.",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    title: "Pulse — Real-time AI & Compute Release Tracker",
    description:
      "Signal-first tracker for official AI & Compute releases, SDK updates, and Gemini-evaluated industry signals.",
    images: [
      {
        url: OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: OG_IMAGE_ALT,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Pulse — Real-time AI & Compute Release Tracker",
    description:
      "Signal-first tracker for official AI & Compute releases, SDK updates, and Gemini-evaluated industry signals.",
    images: [OG_IMAGE_PATH],
  },
  icons: {
    icon: [
      { url: "/pulse.svg?v=9", type: "image/svg+xml", sizes: "any" },
      {
        url: "/favicon-light.png?v=9",
        media: "(prefers-color-scheme: light)",
        type: "image/png",
        sizes: "192x192",
      },
      {
        url: "/favicon-dark.png?v=9",
        media: "(prefers-color-scheme: dark)",
        type: "image/png",
        sizes: "192x192",
      },
      { url: "/favicon.ico?v=9", sizes: "any" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=9", sizes: "180x180", type: "image/png" }],
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute("content",d?"${THEME_COLOR_DARK}":"${THEME_COLOR_LIGHT}");}}catch(e){}})();`;

const ROOT_STYLE = {
  "--app-font":
    'var(--font-body), var(--font-noto-sans-kr), ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif',
  "--heading-font":
    'var(--font-display), var(--font-noto-sans-kr), Georgia, "Times New Roman", serif',
  scrollPaddingTop: "var(--stroke-top)",
} as CSSProperties;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const locale = requestHeaders.get("x-locale") === "ko" ? "ko" : "en";
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  return (
    <html
      lang={locale}
      className={`${newsreader.variable} ${roboto.variable} ${notoSansKr.variable} ${ibmPlexMono.variable}`}
      style={ROOT_STYLE}
      suppressHydrationWarning
    >
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased selection:bg-tone-info-bg selection:text-tone-info-fg">
        {children}
      </body>
    </html>
  );
}
