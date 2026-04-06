document.getElementById('version').textContent = `v${window.api.version}`;

const urlInput = document.getElementById('url');
const speedInput = document.getElementById('speed');
const refreshIntervalInput = document.getElementById('refreshInterval');
const zoomInput = document.getElementById('zoom');
const cycleCheckbox = document.getElementById('cycle');
const startBtn = document.getElementById('start');
const errorDiv = document.getElementById('error');

function showError(msg) {
  errorDiv.textContent = msg;
  errorDiv.classList.add('visible');
}

function clearError() {
  errorDiv.textContent = '';
  errorDiv.classList.remove('visible');
}

function setLoading(loading) {
  startBtn.disabled = loading;
  startBtn.textContent = loading ? 'Checking URL…' : 'Start';
}

startBtn.addEventListener('click', async () => {
  clearError();

  const url = urlInput.value.trim();
  const speed = speedInput.value.trim();
  const refreshInterval = refreshIntervalInput.value.trim();
  const zoom = zoomInput.value.trim();
  const cycle = cycleCheckbox.checked;

  if (!url) {
    showError('Please enter a URL.');
    urlInput.focus();
    return;
  }

  const speedNum = parseFloat(speed);
  if (!speed || !isFinite(speedNum) || speedNum < 1) {
    showError('Please enter a valid speed (minimum 1 px/s).');
    speedInput.focus();
    return;
  }

  const refreshIntervalNum = parseFloat(refreshInterval);
  if (!refreshInterval || !isFinite(refreshIntervalNum) || refreshIntervalNum < 1) {
    showError('Please enter a valid refresh interval (minimum 1 min).');
    refreshIntervalInput.focus();
    return;
  }

  const zoomNum = parseFloat(zoom);
  if (!zoom || !isFinite(zoomNum) || zoomNum < 10 || zoomNum > 500) {
    showError('Please enter a valid zoom percentage (10–500).');
    zoomInput.focus();
    return;
  }

  setLoading(true);

  const result = await window.api.validateAndStart({ url, speed: speedNum, cycle, refreshInterval: refreshIntervalNum, zoom: zoomNum });

  setLoading(false);

  if (!result.ok) {
    showError(result.error);
  }
  // On success, main hides this window — no action needed here
});

// Allow submitting with Enter key from any field
[urlInput, speedInput, refreshIntervalInput, zoomInput].forEach((el) => {
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startBtn.click();
  });
});
