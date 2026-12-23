import type { Metadata, Viewport } from "next";
import { Barlow, Chakra_Petch } from "next/font/google";
import "@xyflow/react/dist/style.css";
import "./globals.css";
import Shell from "@/components/ui/Shell";

const display = Chakra_Petch({ subsets: ["latin"], weight: ["300", "400", "500", "600"], variable: "--font-display" });
const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Laboratorio",
  applicationName: "Laboratorio",
  appleWebApp: { capable: true, title: "Laboratorio", statusBarStyle: "black-translucent" },
  description: "Tus instruccionales de jiu-jitsu en esquemas: guardia, pasajes y derribos.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#020c10", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
