import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "flying-suicat",
  description: "Play flying-suicat, choose suicat or evan, and climb the verified global Top 100.",
  icons: {
    icon: "/characters/bearded-cat.png",
    shortcut: "/characters/bearded-cat.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
