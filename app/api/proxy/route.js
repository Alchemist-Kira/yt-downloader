import { NextResponse } from 'next/server';
import youtube from '../../../lib/youtube';

export const maxDuration = 60;

export async function POST(request) {
  try {
    const { url, client } = await request.json();
    const range = request.headers.get('Range');

    if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 });

    // First attempt with the extracted URL
    let response = await youtube.stream(url, range, client);

    // YouTube sometimes returns 403 on the first hit but accepts with alr=yes (ALP redirect bypass)
    if (response.status === 403) {
      const retryUrl = url.includes('?') ? `${url}&alr=yes&cpn=samplecpn` : `${url}?alr=yes&cpn=samplecpn`;
      response = await youtube.stream(retryUrl, range, client);
    }

    if (!response.ok && response.status !== 206) {
      const body = await response.text().catch(() => '');
      console.error(`YouTube Proxy Error (${response.status}):`, body.slice(0, 200));
      return NextResponse.json(
        { error: `Stream rejected by YouTube (${response.status}). Try a different quality.` },
        { status: 502 }
      );
    }

    const keep = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag'];
    const resHeaders = new Headers();
    keep.forEach(h => {
      const v = response.headers.get(h);
      if (v) resHeaders.set(h, v);
    });
    resHeaders.set('access-control-allow-origin', '*');

    return new Response(response.body, {
      status: response.status,
      headers: resHeaders,
    });

  } catch (err) {
    console.error('Proxy error:', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: 'Use POST' }, { status: 405 });
}
