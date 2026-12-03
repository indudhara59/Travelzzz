import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

export const metadata = {
  title: 'Travelzzz · Live trip planner',
  description: 'Plan a trip from anywhere to anywhere: live trains and buses, driving, walking, weather, a day plan at your destination, and your live location on a 3D map.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Travelzzz', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon-192.png', apple: '/icon-180.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#0f3b2e',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Young+Serif&family=Figtree:wght@400;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
