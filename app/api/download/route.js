import { NextResponse } from 'next/server';
import { Innertube, Platform } from 'youtubei.js';
import vm from 'node:vm';

// Re-implement the robust eval shim
Platform.shim.eval = (code, env) => {
  return vm.runInNewContext(code, {
    ...env,
    Object, Array, String, Number, Boolean,
    parseInt, parseFloat, decodeURIComponent, encodeURIComponent,
    Math, RegExp, JSON, Date,
    undefined, NaN, Infinity, isNaN, isFinite,
    Error, TypeError, RangeError, URIError, SyntaxError,
    Promise, Symbol, Uint8Array, ArrayBuffer, Map, Set,
    Proxy, Reflect, Intl,
    console // useful for debugging internal failures
  });
};

let innertubeInstance = null;
async function getInnertube() {
  if (!innertubeInstance) {
    innertubeInstance = await Innertube.create({ retrieve_player: true });
  }
  return innertubeInstance;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const videoId = searchParams.get('videoId');
  const itag = parseInt(searchParams.get('itag'));

  if (!videoId || !itag) {
    return NextResponse.json({ error: 'videoId and itag are required' }, { status: 400 });
  }

  try {
    const yt = await getInnertube();
    const info = await yt.getInfo(videoId);
    
    // info.download returns a ReadableStream
    const stream = await info.download({
      itag: itag,
      type: 'video+audio' // This will be ignored if itag is provided
    });

    // Return the readable stream directly
    return new Response(stream, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Transfer-Encoding': 'chunked',
        'Access-Control-Allow-Origin': '*',
      }
    });
  } catch (error) {
    console.error('Download route error:', error);
    return NextResponse.json({ error: 'Download failed: ' + error.message }, { status: 500 });
  }
}
