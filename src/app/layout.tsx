import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flood Relief Dispatch — PS 02",
  description:
    "Autonomous emergency response and supply chain logistics swarm: flood relief dispatch dashboard prototype.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
