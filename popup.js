const $ = id => document.getElementById(id);
chrome.storage.local.get({ enabled: true, amount: 150 }, v => {
  $('enabled').checked = v.enabled;
  $('amount').value = v.amount;
});
$('enabled').onchange = e => chrome.storage.local.set({ enabled: e.target.checked });
$('amount').onchange = e => chrome.storage.local.set({ amount: +e.target.value });
$('clear').onclick = () => chrome.storage.local.set({ clearAt: Date.now() });
