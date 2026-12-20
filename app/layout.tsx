import type { Metadata, Viewport } from "next";
import RegistrarSW from "@/components/RegistrarSW";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agenda de Montagem",
  description: "Minha agenda de montagens IguanaFix",
  appleWebApp: { capable: true, title: "Agenda", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f766e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <RegistrarSW />
        {children}
      </body>
    </html>
  );
}
