'use client';

import { useState, useRef } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';

export default function Home() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [videoInfo, setVideoInfo] = useState(null);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState({ speed: 0, eta: 0, received: 0, total: 0 });

  const ffmpegRef = useRef(null);

  const fmtBytes = (b) => {
    if (!b || b === 0) return '0 B';
    const k = 1024, sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(b) / Math.log(k));
    return parseFloat((b / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const fmtTime = (s) => {
    if (!s || !isFinite(s)) return '--:--';
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const getFFmpeg = async () => {
    if (ffmpegRef.current) return ffmpegRef.current;
    const ffmpeg = new FFmpeg();
    const base = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
    });
    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const fetchInfo = async () => {
    if (!url.trim()) return;
    setLoading(true); setError(''); setVideoInfo(null);
    try {
      const res = await fetch(`/api/info?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setVideoInfo(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Generic stream downloader with live metrics
  const streamDownload = async (format, label) => {
    const res = await fetch('/api/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: format.url, client: videoInfo.client }),
    });
    if (!res.ok) throw new Error(`Proxy failed for ${label}`);

    const reader = res.body.getReader();
    const total = +res.headers.get('Content-Length') || 0;
    let received = 0;
    const chunks = [];
    const t0 = Date.now();
    let lastReport = t0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;

      const now = Date.now();
      if (now - lastReport > 400) {
        const elapsed = (now - t0) / 1000;
        const speed = received / Math.max(elapsed, 0.01);
        const eta = total ? (total - received) / speed : 0;
        setMetrics({ speed, eta, received, total });
        if (total) setProgress(Math.round((received / total) * 100));
        setStatus(`Downloading ${label}... ${total ? Math.round((received / total) * 100) + '%' : ''}`);
        lastReport = now;
      }
    }

    const out = new Uint8Array(received);
    let pos = 0;
    for (const c of chunks) { out.set(c, pos); pos += c.length; }
    return out;
  };

  // Download MP3 (audio only)
  const downloadMp3 = async () => {
    const audioFmt = videoInfo.formats.find(f => f.itag === 140)
      || videoInfo.formats.find(f => f.hasAudio && !f.hasVideo)
      || videoInfo.formats.find(f => f.hasAudio);

    if (!audioFmt) { setError('No audio track found.'); return; }

    setLoading(true); setProgress(0); setStatus('Initializing...'); setError('');
    setMetrics({ speed: 0, eta: 0, received: 0, total: 0 });

    try {
      const ffmpeg = await getFFmpeg();
      const audioData = await streamDownload(audioFmt, 'Audio');
      await ffmpeg.writeFile('audio_in', audioData);

      setStatus('Converting to MP3...');
      setProgress(90);
      await ffmpeg.exec(['-i', 'audio_in', '-vn', '-ar', '44100', '-ac', '2', '-b:a', '192k', 'output.mp3']);

      const data = await ffmpeg.readFile('output.mp3');
      const blob = URL.createObjectURL(new Blob([data.buffer], { type: 'audio/mpeg' }));
      const a = document.createElement('a');
      a.href = blob;
      a.download = `${videoInfo.title.replace(/[^\w\s-]/gi, '').trim()}.mp3`;
      a.click();

      setStatus('Done!'); setProgress(100);
    } catch (e) {
      setError('MP3 failed: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  // Download MP4 (video + muxed audio)
  const downloadMp4 = async (videoFmt) => {
    const audioFmt = videoInfo.formats.find(f => f.itag === 140)
      || videoInfo.formats.find(f => f.hasAudio && !f.hasVideo)
      || videoInfo.formats.find(f => f.hasAudio);

    if (!audioFmt) { setError('No audio track found.'); return; }

    setLoading(true); setProgress(0); setStatus('Initializing...'); setError('');
    setMetrics({ speed: 0, eta: 0, received: 0, total: 0 });

    try {
      const ffmpeg = await getFFmpeg();

      const videoData = await streamDownload(videoFmt, 'Video');
      await ffmpeg.writeFile('video.mp4', videoData);

      const audioData = await streamDownload(audioFmt, 'Audio');
      await ffmpeg.writeFile('audio.m4a', audioData);

      setStatus('Merging...');
      await ffmpeg.exec([
        '-i', 'video.mp4', '-i', 'audio.m4a',
        '-c:v', 'copy', '-c:a', 'aac',
        '-map', '0:v:0', '-map', '1:a:0',
        'output.mp4',
      ]);

      const data = await ffmpeg.readFile('output.mp4');
      const blob = URL.createObjectURL(new Blob([data.buffer], { type: 'video/mp4' }));
      const a = document.createElement('a');
      a.href = blob;
      a.download = `${videoInfo.title.replace(/[^\w\s-]/gi, '').trim()}.mp4`;
      a.click();

      setStatus('Done!'); setProgress(100);
    } catch (e) {
      setError('Download failed: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  const videoFormats = videoInfo?.formats
    ?.filter(f => f.hasVideo && !f.hasAudio)
    ?.sort((a, b) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0))
    ?? [];

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="badge">
          <span className="badge-dot" />
          P.A.V.E Engine — Stable Build
        </div>
        <h1 className="logo">P.A.V.E</h1>
        <p className="tagline">Premium Automatic Video Engine</p>
      </header>

      {/* Search */}
      <div className="search-card">
        <input
          className="url-input"
          type="text"
          placeholder="Paste a YouTube link and press Enter…"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && fetchInfo()}
        />
        <button className="fetch-btn" onClick={fetchInfo} disabled={loading}>
          {loading && !videoInfo ? 'Analyzing…' : 'Fetch'}
        </button>
      </div>

      {/* Error */}
      {error && <div className="error-box">⚠ {error}</div>}

      {/* Video info */}
      {videoInfo && (
        <div className="video-grid">
          {/* Left — thumbnail + meta */}
          <div>
            <div className="thumb-wrap">
              <img src={videoInfo.thumbnail} alt="thumbnail" />
            </div>
            <div className="video-meta">
              <h2 className="video-title">{videoInfo.title}</h2>
              <span className="video-client">⚡ {videoInfo.client} mode</span>
            </div>
          </div>

          {/* Right — download options */}
          <div className="dl-panel">
            {/* MP3 */}
            <div>
              <div className="section-label">Audio Only</div>
              <button className="mp3-btn" onClick={downloadMp3} disabled={loading}>
                <div>
                  <div className="mp3-btn-label">🎵 Download MP3</div>
                  <div className="mp3-btn-sub">192 kbps • Best quality audio</div>
                </div>
                <div className="mp3-icon">↓</div>
              </button>
            </div>

            <div className="divider">Video</div>

            {/* Formats */}
            <div className="section-label">Select Resolution</div>
            <div className="format-list">
              {videoFormats.map((f, i) => (
                <button key={i} className="format-btn" onClick={() => downloadMp4(f)} disabled={loading}>
                  <div>
                    <div className="format-quality">{f.quality || 'HD'}</div>
                    <div className="format-meta">
                      {f.container?.toUpperCase()} · {fmtBytes(f.contentLength)}
                    </div>
                  </div>
                  <div className="dl-icon">↓</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Progress overlay */}
      {loading && progress > 0 && (
        <div className="overlay">
          <div className="overlay-card">
            <div className="overlay-eyebrow">Processing Stream</div>
            <div className="overlay-status">{status}</div>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>

            <div className="stats-row">
              <div className="stat-card">
                <div className="stat-label">Speed</div>
                <div className="stat-value">{fmtBytes(metrics.speed)}</div>
                <div className="stat-sub">per second</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Downloaded</div>
                <div className="stat-value" style={{ color: '#f8fafc' }}>{fmtBytes(metrics.received)}</div>
                <div className="stat-sub">of {fmtBytes(metrics.total)}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">ETA</div>
                <div className="stat-value">{fmtTime(metrics.eta)}</div>
                <div className="stat-sub">remaining</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
