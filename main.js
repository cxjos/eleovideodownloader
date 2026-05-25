const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const Store = require('electron-store');

const store = new Store({
  defaults: {
    ytDlpPath: '',
    ffmpegPath: '',
    downloadPath: app.getPath('downloads')
  }
});

let mainWindow = null;

function detectTool(toolName) {
  const paths = (process.env.PATH || '').split(path.delimiter);
  const exts = process.platform === 'win32'
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';')
    : [''];

  for (const dir of paths) {
    for (const ext of exts) {
      const fullPath = path.join(dir, toolName + ext);
      try {
        if (fs.existsSync(fullPath)) {
          return fullPath;
        }
      } catch (_) {}
    }
  }
  return null;
}

function detectTools() {
  return {
    ytDlp: store.get('ytDlpPath') || detectTool('yt-dlp') || null,
    ffmpeg: store.get('ffmpegPath') || detectTool('ffmpeg') || null
  };
}

function getYtDlpPath() {
  return store.get('ytDlpPath') || detectTool('yt-dlp') || 'yt-dlp';
}

function getFfmpegPath() {
  const custom = store.get('ffmpegPath');
  if (custom) return custom;
  const detected = detectTool('ffmpeg');
  return detected || 'ffmpeg';
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 720,
    minWidth: 680,
    minHeight: 560,
    title: 'Video Downloader',
    backgroundColor: '#0d0d0d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.setMenuBarVisibility(false);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

ipcMain.handle('tools:detect', () => {
  return detectTools();
});

ipcMain.handle('settings:get', (_, key) => {
  if (key) return store.get(key);
  return store.store;
});

ipcMain.handle('settings:save', (_, key, value) => {
  store.set(key, value);
  return true;
});

ipcMain.handle('dialog:select-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:select-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Executables', extensions: ['*'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:select-video', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Video Files', extensions: ['mkv', 'mp4', 'avi', 'mov', 'webm', 'flv', 'wmv', 'm4v'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('path:validate', (_, filePath) => {
  try {
    return fs.existsSync(filePath);
  } catch (_) {
    return false;
  }
});

function parseFormats(raw) {
  if (!raw) return [];
  const lines = raw.split('\n');
  const formats = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) continue;
    const id = parts[0];
    const rest = parts.slice(1).join(' ');
    const resolutionMatch = rest.match(/(\d{3,4}p|\d{3,4}x\d{3,4})/);
    const resolution = resolutionMatch ? resolutionMatch[1] : '';
    formats.push({ id, resolution, description: trimmed });
  }
  return formats;
}

ipcMain.handle('video:get-info', async (_, url) => {
  return new Promise((resolve, reject) => {
    const ytdlp = getYtDlpPath();
    const proc = spawn(ytdlp, [
      '--dump-json',
      '--no-playlist',
      '--no-warnings',
      '--format-sort', 'res,codec:av1:m3u8',
      url
    ], { timeout: 30000 });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => { stdout += data.toString(); });
    proc.stderr.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      if (code !== 0 || !stdout.trim()) {
        const cleanStderr = stderr.split('\n')
          .filter(l => l.trim() && !l.includes('WARNING'))
          .join('\n') || 'yt-dlp failed to fetch video info';
        return reject(new Error(cleanStderr));
      }
      try {
        const info = JSON.parse(stdout.trim());
        const result = {
          title: info.title || 'Unknown',
          duration: info.duration || 0,
          thumbnail: info.thumbnail || '',
          uploader: info.uploader || '',
          formats: info.formats ? info.formats
            .filter(f => f.format_id && (f.resolution || f.tbr))
            .map(f => ({ id: f.format_id, resolution: f.resolution || '', tbr: f.tbr || 0, ext: f.ext || '', filesize: f.filesize || 0, note: f.format_note || '' }))
            : []
        };
        resolve(result);
      } catch (e) {
        reject(new Error('Failed to parse video info: ' + e.message));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to run yt-dlp: ${err.message}`));
    });
  });
});

ipcMain.handle('video:list-formats', async (_, url) => {
  return new Promise((resolve, reject) => {
    const ytdlp = getYtDlpPath();
    const proc = spawn(ytdlp, [
      '--list-formats',
      '--no-playlist',
      '--no-warnings',
      url
    ], { timeout: 30000 });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => { stdout += data.toString(); });
    proc.stderr.on('data', (data) => { stderr += data.toString(); });

    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(stderr || 'Failed to list formats'));
      }
      const formats = parseFormats(stdout);
      resolve(formats);
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to run yt-dlp: ${err.message}`));
    });
  });
});

ipcMain.handle('video:download', async (event, { url, formatId, downloadType, outputPath }) => {
  return new Promise((resolve, reject) => {
    const ytdlp = getYtDlpPath();
    const ffmpeg = getFfmpegPath();
    const outputTemplate = path.join(outputPath, '%(title)s-%(id)s.%(ext)s');

    const args = [
      '--no-playlist',
      '--no-warnings',
      '--ffmpeg-location', ffmpeg,
      '-o', outputTemplate,
    ];

    if (downloadType === 'audio') {
      args.push('-x', '--audio-format', 'mp3');
      if (formatId) args.push('-f', formatId + '+bestaudio');
      else args.push('-f', 'bestaudio');
      args.push('--audio-quality', '0');
    } else if (downloadType === 'gif') {
      if (formatId) args.push('-f', formatId);
      if (process.platform === 'win32') {
        args.push('--remux-video', 'gif');
      } else {
        args.push('--recode-video', 'gif');
      }
    } else {
      if (formatId) args.push('-f', formatId + '+bestaudio');
      else args.push('-f', 'bestvideo+bestaudio');
      args.push('--merge-output-format', 'mp4');
    }

    args.push(url);

    const proc = spawn(ytdlp, args);
    let stderr = '';

    proc.stderr.on('data', (data) => {
      const text = data.toString();
      stderr += text;
      const progressMatch = text.match(/(\d+\.?\d*)%/);
      if (progressMatch && mainWindow) {
        const percent = parseFloat(progressMatch[1]);
        mainWindow.webContents.send('video:download-progress', { percent, status: 'downloading' });
      }
    });

    proc.on('close', (code) => {
      if (mainWindow) {
        mainWindow.webContents.send('video:download-progress', { percent: 100, status: code === 0 ? 'complete' : 'error' });
      }
      if (code === 0) resolve({ success: true, outputPath });
      else reject(new Error(stderr || 'Download failed'));
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to run yt-dlp: ${err.message}`));
    });
  });
});

function parseTimeToSeconds(t) {
  const parts = t.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(t) || 0;
}

ipcMain.handle('video:trim', async (event, { videoPath, startTime, endTime, outputPath }) => {
  if (!videoPath || !fs.existsSync(videoPath)) throw new Error('Video file not found');
  const timeRegex = /^\d{1,2}:\d{2}(:\d{2})?$/;
  if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) throw new Error('Invalid time format (use mm:ss or hh:mm:ss)');
  if (parseTimeToSeconds(startTime) >= parseTimeToSeconds(endTime)) throw new Error('Start time must be before end time');
  if (!outputPath) throw new Error('Output path is required');

  return new Promise((resolve, reject) => {
    const ffmpeg = getFfmpegPath();
    const args = [
      '-ss', startTime,
      '-to', endTime,
      '-i', videoPath,
      '-c', 'copy',
      '-y',
      outputPath
    ];

    const proc = spawn(ffmpeg, args);
    let stderr = '';
    let totalDuration = 0;

    proc.stderr.on('data', (data) => {
      const text = data.toString();
      stderr += text;

      if (!totalDuration) {
        const durMatch = text.match(/Duration: (\d+):(\d+):(\d+)\.(\d+)/);
        if (durMatch) {
          totalDuration = parseInt(durMatch[1]) * 3600 + parseInt(durMatch[2]) * 60 + parseInt(durMatch[3]) + parseInt(durMatch[4]) / 100;
        }
      }

      if (totalDuration > 0 && mainWindow) {
        const timeMatch = text.match(/time=(\d+):(\d+):(\d+)\.(\d+)/);
        if (timeMatch) {
          const seekStart = parseTimeToSeconds(startTime);
          const seekEnd = parseTimeToSeconds(endTime);
          const segmentDuration = seekEnd - seekStart;
          const currentSec = parseInt(timeMatch[1]) * 3600 + parseInt(timeMatch[2]) * 60 + parseInt(timeMatch[3]) + parseInt(timeMatch[4]) / 100;
          const elapsed = Math.max(0, currentSec - seekStart);
          const percent = segmentDuration > 0 ? Math.min(Math.round((elapsed / segmentDuration) * 100), 99) : 0;
          mainWindow.webContents.send('video:trim-progress', { percent, status: 'trimming' });
        }
      }
    });

    proc.on('close', (code) => {
      if (mainWindow) {
        mainWindow.webContents.send('video:trim-progress', { percent: 100, status: code === 0 ? 'complete' : 'error' });
      }
      if (code === 0) resolve({ success: true, outputPath });
      else reject(new Error(stderr || 'Trim failed'));
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to run ffmpeg: ${err.message}`));
    });
  });
});
