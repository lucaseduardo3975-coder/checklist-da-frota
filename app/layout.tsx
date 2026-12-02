import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {title:'Checklist da Frota',description:'Checklist diário da frota. Painel administrativo e aplicativo para motoristas.',manifest:'/manifest.webmanifest',icons:{icon:'/favicon.svg',apple:'/icon-192.png'}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}
