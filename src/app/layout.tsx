import type { Metadata } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["500", "600"] });

export const metadata: Metadata = {
  title: { default: "Gold Innovation", template: "%s · Gold Innovation" },
  description: "Panel administrativo de mano de obra y mayoristas de Gold Innovation (demo).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-CO" className={`${inter.variable} ${cormorant.variable} h-full antialiased`}>
      <body className="min-h-full bg-fondo print:bg-white">
        <div className="flex min-h-screen flex-col lg:flex-row">
          <div className="contents print:hidden">
            <Sidebar />
          </div>
          <main className="mx-auto flex w-full max-w-[1200px] min-w-0 flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10 print:max-w-none print:p-0">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
