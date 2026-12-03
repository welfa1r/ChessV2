import type { Metadata } from "next";
import { Cinzel } from "next/font/google";
import "./globals.css";
import BackgroundMusic from "@/components/BackgroundMusic";
import "./credits.css";

const cinzel = Cinzel({ subsets: ["latin"], weight: ["700", "900"], variable: "--font-epic" });

export const metadata: Metadata = {
  title: "Chess V2 · Ajedrez a 4",
  description: "Ajedrez para 4 jugadores en línea. Cuatro reinos. Un solo trono.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={cinzel.variable}>
      <body>
        {children}
        <BackgroundMusic />
        <footer className="credits">by Jordy, Marc, Steve, Pablo</footer>
      </body>
    </html>
  );
}
