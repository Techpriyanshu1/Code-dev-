let count = 0;
const btn = document.getElementById('counterBtn');
const statusEl = document.getElementById('status');

if (btn && statusEl) {
  console.log('Code Dev HTML/JS preview initialized');
  btn.addEventListener('click', () => {
    count += 1;
    btn.textContent = `Clicks: ${count}`;
    statusEl.textContent = `Last clicked at ${new Date().toLocaleTimeString()}`;
    console.log('Button clicked:', count);
  });
}
