import type { Metadata } from 'next';
import { NavigationMotion } from '@/ui/common';
import '@/styles/globals.css';
import '@/styles/motion.css';
import '@/styles/seasons.css';
import { SkyProvider } from '@/features/island/Lighting';
import { Voyage } from '@/ui/Voyage';

export const metadata: Metadata = {
  title: '拍拍岛 SnapIsle',
  description: '拍下现实里喜欢的事物，放进你的 3D 小岛，和同样喜欢它的人产生连接。',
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
        <SkyProvider>
          <Voyage />
          <NavigationMotion>{children}</NavigationMotion>
        </SkyProvider>
      </body>
    </html>
  );
}
