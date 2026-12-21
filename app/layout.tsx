import type { Metadata, Viewport } from "next";
import { Barlow, Chakra_Petch } from "next/font/google";
import "@xyflow/react/dist/style.css";
import "./globals.css";
import Shell from "@/components/ui/Shell";

const display = Chakra_Petch({ subsets: ["latin"], weight: ["300", "400", "500", "600"], variable: "--font-display" });
const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "KUZUSHI · Esquemas de BJJ",
  description: "Tus instruccionales de jiu-jitsu convertidos en esquemas: guardia, pasajes y derribos.",
};

export const viewport: Viewport = { themeColor: "#020a12", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
