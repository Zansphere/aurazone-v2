import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/context/Providers";
import { ToastProvider } from "@/components/ui/ToastProvider";

export const metadata: Metadata = {
  title: { template: "%s | AuraZone", default: "AuraZone — Multi-Store Shopping" },
  description: "Shop fashion, home essentials, cosmetics, toys and more at AuraZone — your one-stop multi-store destination.",
  icons: {
    icon: "/aurazone-logo.svg",
    apple: "/aurazone-logo.svg",
  },
  openGraph: {
    siteName: "AuraZone",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F8F8F7",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Providers>
          {children}
          {/* {children} */}
          <ToastProvider />
        </Providers>
      </body>
    </html>
  );
}