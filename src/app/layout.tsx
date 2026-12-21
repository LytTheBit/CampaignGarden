import type { Metadata } from "next";
import "./globals.css";
import NavProgress from "@/components/NavProgress";

const siteName = process.env.NEXT_PUBLIC_SITE_NAME ?? "Campaign Wiki";

export const metadata: Metadata = {
  title: { default: siteName, template: `%s · ${siteName}` },
  description: "Wiki della campagna: mondo, personaggi, luoghi e storia.",
};

// Runs before first paint so the saved theme never flashes the wrong colours.
const themeScript = `
try {
  var t = localStorage.getItem("theme");
  if (t !== "light" && t !== "dark") {
    t = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.documentElement.dataset.theme = t;
} catch (e) { document.documentElement.dataset.theme = "dark"; }
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,400;0,500;0,700;1,400&family=IM+Fell+English:ital@0;1&display=swap"
        />
      </head>
      <body>
        <NavProgress />
        {children}
      </body>
    </html>
  );
}
