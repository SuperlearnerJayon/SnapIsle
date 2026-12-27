import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getStore } from '@/server/db';
import { findUser, sessionCookie } from '@/server/session';
import { Login, SessionSync } from './Login';
import { NavigationMotion } from '@/ui/common';
import '@/styles/globals.css';
import '@/styles/motion.css';
import '@/styles/seasons.css';
import '@/styles/lantern.css';
import { SkyProvider } from '@/features/island/Lighting';
import { Voyage } from '@/ui/Voyage';

export const metadata: Metadata = {
  title: '拍拍岛 SnapIsle',
  description: '拍下现实里喜欢的事物，放进你的 3D 小岛，和同样喜欢它的人产生连接。',
  icons: { icon: '/favicon.svg' },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const token = (await cookies()).get(sessionCookie)?.value;
  const signedIn = token && findUser(getStore(), token);
  return (
    <html lang="zh-CN">
      <body>
        <SessionSync />
        <SkyProvider>
          {signedIn ? <>
            <Voyage />
            <NavigationMotion>{children}</NavigationMotion>
          </> : <Login />}
        </SkyProvider>
      </body>
    </html>
  );
}
