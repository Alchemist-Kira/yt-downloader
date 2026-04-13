import { Innertube, Platform } from 'youtubei.js';
import vm from 'node:vm';

class YoutubeEngine {
  constructor() {
    this.innertube = null;
    this.initPromise = null;
  }

  async getInstance() {
    if (this.innertube) return this.innertube;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._init();
    return this.initPromise;
  }

  async _init() {
    // Allow youtubei.js to run its player JS in a sandboxed VM
    Platform.shim.eval = (code, env) =>
      vm.runInNewContext(code, {
        ...env,
        Object, Array, String, Number, Boolean,
        parseInt, parseFloat, decodeURIComponent, encodeURIComponent,
        Math, RegExp, JSON, Date,
        undefined, NaN, Infinity, isNaN, isFinite,
        Error, TypeError, RangeError, URIError, SyntaxError,
        Promise, Symbol, Uint8Array, ArrayBuffer, Map, Set,
        Proxy, Reflect, Intl,
      });

    this.innertube = await Innertube.create({ retrieve_player: true });
    return this.innertube;
  }

  async getInfo(videoId) {
    const yt = await this.getInstance();

    // Primary: ANDROID client (highest quality, no signature issues)
    for (const client of ['ANDROID', 'TVHTML5', 'WEB']) {
      try {
        const res = await yt.actions.execute('/player', { videoId, client });
        if (res.data?.streamingData) {
          return {
            basic_info: res.data.videoDetails,
            streaming_data: res.data.streamingData,
            client: client === 'TVHTML5' ? 'TV' : client,
          };
        }
      } catch (e) {
        console.warn(`Client ${client} failed:`, e.message);
      }
    }

    throw new Error('All client methods failed. YouTube may be blocking this video.');
  }

  /**
   * Streams a URL through the server using the correct identity headers.
   * This mimics the exact same client that extracted the URL.
   */
  async stream(url, range, clientType) {
    const yt = await this.getInstance();
    const ctx = yt.session.context.client;

    // Build headers that match the client that obtained the URL
    const isTv = clientType === 'TV' || clientType === 'TVHTML5';
    const isAndroid = clientType === 'ANDROID';

    const userAgent = isTv
      ? 'Mozilla/5.0 (SMART-TV; Linux; Tizen 5.5) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/3.1 Chrome/82.0.4101.35 Safari/537.36'
      : isAndroid
        ? 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip'
        : ctx.userAgent || 'Mozilla/5.0';

    const headers = {
      'User-Agent': userAgent,
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'identity',
      'Origin': 'https://www.youtube.com',
      'Referer': 'https://www.youtube.com/',
    };

    // Add visitor context when available
    if (ctx.visitorData) headers['X-Goog-Visitor-Id'] = ctx.visitorData;

    if (range) headers['Range'] = range;

    const response = await fetch(url, { headers });
    return response;
  }
}

const engine = new YoutubeEngine();
export default engine;
