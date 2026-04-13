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
    this.initPromise = this._init().catch(e => {
      this.initPromise = null;
      throw e;
    });
    return this.initPromise;
  }

  async _init() {
    // Allow youtubei.js to execute player challenge JS in a safe sandbox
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

    this.innertube = await Innertube.create({
      retrieve_player: true,
      generate_session_locally: true,
    });

    return this.innertube;
  }

  async getInfo(videoId) {
    const yt = await this.getInstance();

    // Client priority order — IOS & TV embedded bypass datacenter IP blocks best
    const clients = ['IOS', 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', 'TVHTML5', 'ANDROID', 'WEB'];

    for (const client of clients) {
      try {
        console.log(`Trying client: ${client}`);
        const info = await yt.getBasicInfo(videoId, client);

        const sd = info.streaming_data;
        if (!sd || (!sd.adaptive_formats?.length && !sd.formats?.length)) {
          console.warn(`${client}: no streaming data`);
          continue;
        }

        return {
          basic_info: info.basic_info,
          streaming_data: sd,
          client,
        };
      } catch (e) {
        console.warn(`${client} failed:`, e.message);
      }
    }

    throw new Error(
      'All client methods failed. YouTube is blocking requests from this server IP. Try again in a few seconds.'
    );
  }

  async stream(streamUrl, range, clientType) {
    const yt = await this.getInstance();
    const ctx = yt.session.context.client;

    const UA = {
      IOS: 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)',
      TVHTML5_SIMPLY_EMBEDDED_PLAYER: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 5.5) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/3.1 Chrome/82.0.4101.35 Safari/537.36',
      TVHTML5: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 5.5) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/3.1 Chrome/82.0.4101.35 Safari/537.36',
      ANDROID: 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip',
      WEB: ctx.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    };

    const userAgent = UA[clientType] || UA.WEB;

    const headers = {
      'User-Agent': userAgent,
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'identity',
      'Origin': 'https://www.youtube.com',
      'Referer': 'https://www.youtube.com/',
    };

    if (ctx.visitorData) headers['X-Goog-Visitor-Id'] = ctx.visitorData;
    if (range) headers['Range'] = range;

    let response = await fetch(streamUrl, { headers });

    // alr=yes bypass for 403 (YouTube "assisted loading redirect")
    if (response.status === 403) {
      const sep = streamUrl.includes('?') ? '&' : '?';
      const retryUrl = `${streamUrl}${sep}alr=yes`;
      response = await fetch(retryUrl, { headers });
    }

    return response;
  }
}

const engine = new YoutubeEngine();
export default engine;
