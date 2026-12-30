import type { Metadata } from "next";
import { Inter, Mulish } from "next/font/google";
import { Suspense } from "react";
import { FooterWave } from "@/components/footer-wave";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { TestBanner } from "@/components/test-banner";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mulish = Mulish({ variable: "--font-mulish", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Réservation | Ferme Les Biolles", template: "%s | Ferme Les Biolles" },
  description: "Réservez en ligne vos activités à la Ferme Les Biolles : visites, balades, ateliers et anniversaires.",
};

/**
 * Frame shared by every page.
 *
 * Args :
 * children (ReactNode): content of the page.
 *
 * Return :
 * The HTML document (JSX.Element)
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr-CH" className={`${inter.variable} ${mulish.variable} antialiased`}>
      <body className="flex min-h-screen flex-col font-sans">
        <Suspense fallback={null}>
          <TestBanner />
        </Suspense>
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <FooterWave />
        <SiteFooter />
      </body>
    </html>
  );
}
