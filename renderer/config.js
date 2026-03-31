const urlInput = document.getElementById('url');
const speedInput = document.getElementById('speed');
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

  setLoading(true);

  const result = await window.api.validateAndStart({ url, speed: speedNum, cycle });

  setLoading(false);

  if (!result.ok) {
    showError(result.error);
  }
  // On success, main hides this window — no action needed here
});

// Allow submitting with Enter key from any field
[urlInput, speedInput].forEach((el) => {
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startBtn.click();
  });
});
