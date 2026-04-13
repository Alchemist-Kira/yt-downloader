/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep youtubei.js server-side only (it uses Node.js APIs)
  serverExternalPackages: ['youtubei.js'],

  async headers() {
    return [
      {
        // Required for ffmpeg.wasm SharedArrayBuffer support
        source: '/(.*)',
        headers: [
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
