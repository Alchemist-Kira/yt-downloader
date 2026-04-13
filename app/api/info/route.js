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
    const sd = info.streaming_data || {};

    const allFormats = [
      ...(sd.adaptiveFormats || sd.adaptive_formats || []),
      ...(sd.formats || []),
    ];

    const formats = allFormats
      .map(f => {
        const mime = f.mimeType || f.mime_type || '';
        const hasVideo = mime.startsWith('video/');
        const hasAudio = mime.startsWith('audio/') || (!hasVideo && (mime.includes('mp4a') || mime.includes('opus')));

        return {
          itag: f.itag,
          quality: f.qualityLabel || f.quality_label || null,
          audioBitrate: f.audioBitrate || f.audio_bitrate || null,
          container: mime.includes('mp4') ? 'mp4' : mime.includes('webm') ? 'webm' : 'unknown',
          hasVideo,
          hasAudio,
          contentLength: Number(f.contentLength || f.content_length || 0) || null,
          mimeType: mime,
          url: f.url || '',
          bitrate: f.bitrate || 0,
        };
      })
      .filter(f => f.url); // only include formats with a valid URL

    const details = info.basic_info || {};
    const thumbs = details.thumbnail?.thumbnails || details.thumbnail || [];
    const thumbnail = Array.isArray(thumbs)
      ? (thumbs[thumbs.length - 1]?.url || '')
      : (thumbs.url || '');

    return NextResponse.json({
      title: details.title || 'Untitled',
      thumbnail,
      duration: parseInt(details.lengthSeconds || details.duration) || 0,
      author: details.author?.name || details.author || 'Unknown',
      formats,
      client: info.client,
    });

  } catch (err) {
    console.error('Info route error:', err);
    return NextResponse.json({ error: 'Failed: ' + err.message }, { status: 500 });
  }
}

function extractVideoId(url) {
  const patterns = [
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:[?&]v=)([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}
