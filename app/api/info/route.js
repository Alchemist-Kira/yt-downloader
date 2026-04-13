import { NextResponse } from 'next/server';
import youtube from '../../../lib/youtube';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');

  if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 });

  const videoId = extractVideoId(url);
  if (!videoId) return NextResponse.json({ error: 'Invalid YouTube URL' }, { status: 400 });

  try {
    const info = await youtube.getInfo(videoId);

    const sd = info.streaming_data;
    const allFormats = [
      ...(sd.adaptive_formats || []),
      ...(sd.formats || []),
    ];

    const formats = allFormats
      .map(f => {
        const mime = f.mime_type || f.mimeType || '';
        const hasVideo = mime.startsWith('video/');
        // Audio-only: mime starts with audio/, OR it has an audio codec but no video codec
        const hasAudio = mime.startsWith('audio/') ||
          (f.audio_quality != null) ||
          (f.audio_channels != null);

        // Only include formats with a direct URL (non-encrypted)
        const streamUrl = typeof f.url === 'string' ? f.url :
          (f.decipher ? null : ''); // skip encrypted URLs

        if (!streamUrl) return null;

        return {
          itag: f.itag,
          quality: f.quality_label || f.qualityLabel || null,
          container: mime.includes('mp4') ? 'mp4' : mime.includes('webm') ? 'webm' : 'unknown',
          hasVideo,
          hasAudio,
          contentLength: Number(f.content_length || f.contentLength || 0) || null,
          mimeType: mime,
          url: streamUrl,
          bitrate: f.average_bitrate || f.bitrate || 0,
          audioBitrate: f.audio_sample_rate || null,
        };
      })
      .filter(Boolean);

    const bi = info.basic_info;
    const thumbs = bi.thumbnail || [];
    const thumbnail = Array.isArray(thumbs)
      ? (thumbs[thumbs.length - 1]?.url || '')
      : (thumbs.url || '');

    return NextResponse.json({
      title: bi.title || 'Untitled',
      thumbnail,
      duration: bi.duration || 0,
      author: bi.author || 'Unknown',
      formats,
      client: info.client,
    });

  } catch (err) {
    console.error('Info route error:', err.message);
    return NextResponse.json({ error: 'Failed: ' + err.message }, { status: 500 });
  }
}

function extractVideoId(url) {
  const patterns = [
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:[?&]v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}
