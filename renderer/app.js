const DOM = {
  urlInput: document.getElementById('urlInput'),
  fetchBtn: document.getElementById('fetchBtn'),
  videoCard: document.getElementById('videoCard'),
  videoThumb: document.getElementById('videoThumb'),
  videoTitle: document.getElementById('videoTitle'),
  videoUploader: document.getElementById('videoUploader'),
  videoDuration: document.getElementById('videoDuration'),
  formatSelect: document.getElementById('formatSelect'),
  qualitySelect: document.getElementById('qualitySelect'),
  toggleGroup: document.querySelector('.toggle-group'),
  downloadPath: document.getElementById('downloadPath'),
  browsePathBtn: document.getElementById('browsePathBtn'),
  progressSection: document.getElementById('progressSection'),
  progressBarFill: document.getElementById('progressBarFill'),
  progressText: document.getElementById('progressText'),
  downloadBtn: document.getElementById('downloadBtn'),
  ytDlpStatus: document.getElementById('ytDlpStatus'),
  ffmpegStatus: document.getElementById('ffmpegStatus'),
  dirStatus: document.getElementById('dirStatus'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsOverlay: document.getElementById('settingsOverlay'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  ytDlpPathInput: document.getElementById('ytDlpPathInput'),
  ytDlpPathHint: document.getElementById('ytDlpPathHint'),
  ffmpegPathInput: document.getElementById('ffmpegPathInput'),
  ffmpegPathHint: document.getElementById('ffmpegPathHint'),
  defaultDownloadPath: document.getElementById('defaultDownloadPath'),
  browseYtDlpBtn: document.getElementById('browseYtDlpBtn'),
  browseFfmpegBtn: document.getElementById('browseFfmpegBtn'),
  browseDefaultPathBtn: document.getElementById('browseDefaultPathBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn')
};

let videoFormats = [];
let downloadType = 'video';
let isDownloading = false;

const api = window.electronAPI;

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '--';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function setFooterStatus(el, ok) {
  el.className = 'status-indicator ' + (ok ? 'status-ok' : 'status-missing');
}

async function checkTools() {
  try {
    const tools = await api.detectTools();
    setFooterStatus(DOM.ytDlpStatus, !!tools.ytDlp);
    setFooterStatus(DOM.ffmpegStatus, !!tools.ffmpeg);
    if (tools.ytDlp) DOM.ytDlpPathHint.textContent = 'Detected: ' + tools.ytDlp;
    if (tools.ffmpeg) DOM.ffmpegPathHint.textContent = 'Detected: ' + tools.ffmpeg;
  } catch (_) {
    setFooterStatus(DOM.ytDlpStatus, false);
    setFooterStatus(DOM.ffmpegStatus, false);
  }
}

async function loadSettings() {
  try {
    const settings = await api.getSettings();
    if (settings.ytDlpPath) DOM.ytDlpPathInput.value = settings.ytDlpPath;
    if (settings.ffmpegPath) DOM.ffmpegPathInput.value = settings.ffmpegPath;
    const downloadPath = settings.downloadPath || '';
    DOM.downloadPath.value = downloadPath;
    DOM.defaultDownloadPath.value = downloadPath;
    await validateDownloadPath(downloadPath);
  } catch (_) {}
}

async function validateDownloadPath(dirPath) {
  if (!dirPath) {
    setFooterStatus(DOM.dirStatus, false);
    return;
  }
  try {
    const valid = await api.validatePath(dirPath);
    setFooterStatus(DOM.dirStatus, valid);
  } catch (_) {
    setFooterStatus(DOM.dirStatus, false);
  }
}

function updateDownloadBtnState() {
  const hasUrl = DOM.urlInput.value.trim().length > 0;
  DOM.downloadBtn.disabled = !hasUrl || isDownloading;
}

function populateQualitySelect() {
  DOM.qualitySelect.innerHTML = '<option value="">Auto (best)</option>';

  if (downloadType === 'audio') {
    const audioFormats = videoFormats.filter(f => f.tbr && !f.resolution);
    const seenBitrates = new Set();
    const sorted = audioFormats.sort((a, b) => (b.tbr || 0) - (a.tbr || 0));
    sorted.forEach(f => {
      const br = Math.round(f.tbr);
      const label = `${br} kbps`;
      if (!seenBitrates.has(label)) {
        seenBitrates.add(label);
        const option = document.createElement('option');
        option.value = f.id;
        option.textContent = label;
        DOM.qualitySelect.appendChild(option);
      }
    });
    if (audioFormats.length === 0) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'Best audio (auto)';
      DOM.qualitySelect.appendChild(option);
    }
    return;
  }

  const resFormats = videoFormats.filter(f => f.resolution);
  const seenResolutions = new Set();
  const sorted = resFormats.sort((a, b) => {
    const resA = parseInt(a.resolution) || 0;
    const resB = parseInt(b.resolution) || 0;
    return resB - resA;
  });
  sorted.forEach(f => {
    const resStr = String(f.resolution);
    if (!seenResolutions.has(resStr)) {
      seenResolutions.add(resStr);
      const option = document.createElement('option');
      option.value = resStr;
      option.textContent = resStr;
      DOM.qualitySelect.appendChild(option);
    }
  });
}

function populateFormatSelects(formats) {
  videoFormats = formats || [];
  DOM.formatSelect.innerHTML = '<option value="">Best quality (auto)</option>';

  const resFormats = videoFormats.filter(f => f.resolution);
  const seenResolutions = new Set();

  const sorted = resFormats.sort((a, b) => {
    const resA = parseInt(a.resolution) || 0;
    const resB = parseInt(b.resolution) || 0;
    return resB - resA;
  });

  sorted.forEach(f => {
    const resStr = String(f.resolution);
    if (!seenResolutions.has(resStr)) {
      seenResolutions.add(resStr);
      const option = document.createElement('option');
      option.value = f.id;
      option.textContent = f.resolution + (f.note ? ` (${f.note})` : '');
      DOM.formatSelect.appendChild(option);
    }
  });

  populateQualitySelect();
}

async function fetchVideoInfo() {
  const url = DOM.urlInput.value.trim();
  if (!url) return;

  DOM.fetchBtn.disabled = true;
  DOM.fetchBtn.textContent = 'Loading...';
  DOM.videoCard.classList.add('hidden');

  try {
    const info = await api.getVideoInfo(url);
    DOM.videoTitle.textContent = info.title || 'Unknown';
    DOM.videoUploader.textContent = info.uploader || '';
    DOM.videoDuration.textContent = formatDuration(info.duration);
    DOM.videoThumb.src = info.thumbnail || '';
    DOM.videoThumb.style.display = info.thumbnail ? '' : 'none';
    DOM.videoCard.classList.remove('hidden');
    populateFormatSelects(info.formats);
    updateDownloadBtnState();
  } catch (err) {
    DOM.videoTitle.textContent = 'Error';
    DOM.videoUploader.textContent = err.message;
    DOM.videoDuration.textContent = '';
    DOM.videoThumb.src = '';
    DOM.videoThumb.style.display = 'none';
    DOM.videoCard.classList.remove('hidden');
  } finally {
    DOM.fetchBtn.disabled = false;
    DOM.fetchBtn.textContent = 'Fetch Info';
  }
}

function getOutputExt() {
  switch (downloadType) {
    case 'audio': return 'mp3';
    case 'gif': return 'gif';
    default: return 'mp4';
  }
}

async function startDownload() {
  const url = DOM.urlInput.value.trim();
  if (!url || isDownloading) return;

  const outputPath = DOM.downloadPath.value.trim();
  if (!outputPath) {
    DOM.progressText.textContent = 'Select a download path first';
    return;
  }

  isDownloading = true;
  DOM.downloadBtn.disabled = true;
  DOM.downloadBtn.textContent = 'Downloading...';
  DOM.progressSection.classList.remove('hidden');
  DOM.progressBarFill.style.width = '0%';
  DOM.progressText.textContent = '0%';

  const formatId = DOM.qualitySelect.value || DOM.formatSelect.value || '';

  try {
    await api.downloadVideo({
      url,
      formatId,
      downloadType,
      outputPath
    });
  } catch (err) {
    DOM.progressText.textContent = 'Error: ' + err.message;
    setTimeout(() => {
      DOM.progressSection.classList.add('hidden');
    }, 4000);
  } finally {
    isDownloading = false;
    DOM.downloadBtn.disabled = false;
    DOM.downloadBtn.textContent = 'Download';
  }
}

function setupToggleButtons() {
  DOM.toggleGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-btn');
    if (!btn) return;
    document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    downloadType = btn.dataset.type;
    populateQualitySelect();
  });
}

function setupEventListeners() {
  DOM.fetchBtn.addEventListener('click', fetchVideoInfo);

  DOM.urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') fetchVideoInfo();
  });

  DOM.urlInput.addEventListener('input', updateDownloadBtnState);

  DOM.qualitySelect.addEventListener('change', () => {
    if (DOM.qualitySelect.value) {
      DOM.formatSelect.value = '';
    }
  });

  DOM.formatSelect.addEventListener('change', () => {
    if (DOM.formatSelect.value) {
      DOM.qualitySelect.value = '';
    }
  });

  DOM.downloadBtn.addEventListener('click', startDownload);

  DOM.browsePathBtn.addEventListener('click', async () => {
    const folder = await api.selectFolder();
    if (folder) {
      DOM.downloadPath.value = folder;
      await api.saveSetting('downloadPath', folder);
      await validateDownloadPath(folder);
    }
  });

  DOM.settingsBtn.addEventListener('click', () => {
    DOM.settingsOverlay.classList.remove('hidden');
  });

  DOM.closeSettingsBtn.addEventListener('click', () => {
    DOM.settingsOverlay.classList.add('hidden');
  });

  DOM.settingsOverlay.addEventListener('click', (e) => {
    if (e.target === DOM.settingsOverlay) {
      DOM.settingsOverlay.classList.add('hidden');
    }
  });

  DOM.browseYtDlpBtn.addEventListener('click', async () => {
    const file = await api.selectFile();
    if (file) DOM.ytDlpPathInput.value = file;
  });

  DOM.browseFfmpegBtn.addEventListener('click', async () => {
    const file = await api.selectFile();
    if (file) DOM.ffmpegPathInput.value = file;
  });

  DOM.browseDefaultPathBtn.addEventListener('click', async () => {
    const folder = await api.selectFolder();
    if (folder) DOM.defaultDownloadPath.value = folder;
  });

  DOM.saveSettingsBtn.addEventListener('click', async () => {
    const ytDlpPath = DOM.ytDlpPathInput.value.trim();
    const ffmpegPath = DOM.ffmpegPathInput.value.trim();
    const defaultPath = DOM.defaultDownloadPath.value.trim();

    if (ytDlpPath) await api.saveSetting('ytDlpPath', ytDlpPath);
    if (ffmpegPath) await api.saveSetting('ffmpegPath', ffmpegPath);
    if (defaultPath) {
      await api.saveSetting('downloadPath', defaultPath);
      DOM.downloadPath.value = defaultPath;
      await validateDownloadPath(defaultPath);
    }

    DOM.settingsOverlay.classList.add('hidden');
    await checkTools();
  });

  api.onDownloadProgress((data) => {
    DOM.progressSection.classList.remove('hidden');
    DOM.progressBarFill.style.width = data.percent + '%';
    DOM.progressText.textContent = Math.round(data.percent) + '%';

    if (data.status === 'complete') {
      DOM.progressText.textContent = 'Done!';
      setTimeout(() => {
        DOM.progressSection.classList.add('hidden');
      }, 3000);
    } else if (data.status === 'error') {
      DOM.progressText.textContent = 'Failed';
    }
  });
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      DOM.settingsOverlay.classList.add('hidden');
    }
  });
}

async function init() {
  setupToggleButtons();
  setupEventListeners();
  setupKeyboardShortcuts();
  await checkTools();
  await loadSettings();
  updateDownloadBtnState();
}

document.addEventListener('DOMContentLoaded', init);
