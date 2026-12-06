import type { Metadata, Viewport } from "next";
import { FeedbackProvider } from "@/components/FeedbackContext";
import { FeedbackWidget } from "@/components/FeedbackWidget";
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
    icon: "/icon.svg",
    apple: "/icon.svg",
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
        <FeedbackProvider>
          <MobileAppGuard />
          {children}
          <FeedbackWidget />
        </FeedbackProvider>
      </body>
    </html>
  );
}
