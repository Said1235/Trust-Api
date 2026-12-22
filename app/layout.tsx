import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Trust API: review findings with literal evidence", template: "%s | Trust API" },
  description: "A REST API over the ReviewGuard Intelligent Contract on GenLayer Studio. Every finding comes with the exact words that raised it.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
