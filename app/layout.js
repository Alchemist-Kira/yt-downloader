import './globals.css';

export const metadata = {
  title: 'VisionDownloader - Premium YouTube Bot',
  description: 'Download any YouTube video or audio in high quality, 4K, and 60FPS using client-side muxing.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
