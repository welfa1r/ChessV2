import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chess 2 · Ajedrez a 4",
  description: "Ajedrez para 4 jugadores en línea",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
