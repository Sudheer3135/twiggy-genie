import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/anek-latin";
import "@/src/frontend/styles/globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Tell Genie what you can eat, how much you want to spend and when you need it.",
};
export const viewport: Viewport = { themeColor: "#fbf5e9", viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
