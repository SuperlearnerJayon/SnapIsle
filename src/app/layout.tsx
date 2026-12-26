import type { Metadata } from 'next';
import { NavigationMotion } from '@/ui/common';
import '@/styles/globals.css';
import '@/styles/motion.css';

export const metadata: Metadata = {
  title: '拍拍岛 SnapIsle',
  description: '拍下你偏爱的现实一角，带回你的小岛，遇见同样在意它的人。',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>
        <NavigationMotion>{children}</NavigationMotion>
      </body>
    </html>
  );
}
