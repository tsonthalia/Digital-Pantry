import type { Metadata, Viewport } from "next";
import { MobileAppGuard } from "@/components/MobileAppGuard";
import "./globals.css";

export const metadata: Metadata = {
  title: "Digital Pantry",
  description:
    "Mobile-first tracker for your pantry, fridge, and freezer with dynamic expiration rules.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Pantry",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#FAF9F6",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-[#FAF9F6] text-stone-900 antialiased selection:bg-emerald-100">
        <MobileAppGuard />
        {children}
      </body>
    </html>
  );
}
