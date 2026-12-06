import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Minh Quang AI Data Analyst Agent — DA301 Đề 01",
  description:
    "Hệ thống AI Data Analyst Agent 4 Custom Skills & 4 chốt HITL cho Công ty bán lẻ công nghệ Minh Quang",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
