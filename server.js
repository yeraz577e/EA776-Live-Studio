const express = require('express');
const path = require('path');
const { TikTokLiveConnection, WebcastEvent } = require('tiktok-live-connector');

const USERNAME = (process.env.TIKTOK_USERNAME || '').replace('@', '');
const SIGN_API_KEY = process.env.SIGN_API_KEY || undefined;
const app = express();
const clients = new Set();

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/health', (req, res) => res.send('ok'));
app.get('/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  clients.add(res);
  req.on('close', () => clients.delete(res));
});
setInterval(() => clients.forEach(c => c.write(': ping\n\n')), 20000);

const send = obj => clients.forEach(c => c.write('data: ' + JSON.stringify(obj) + '\n\n'));
const pic = u => {
  if (!u) return undefined;
  const p = u.profilePictureUrl || u.profilePicture;
  if (typeof p === 'string') return p;
  const list = p && (p.urls || p.url || p.urlList);
  return Array.isArray(list) ? list[0] : undefined;
};
const name = u => (u && (u.nickname || u.uniqueId)) || 'izləyici';

function start() {
  if (!USERNAME) { console.log('TIKTOK_USERNAME təyin edilməyib'); return; }
  const conn = new TikTokLiveConnection(USERNAME, { enableExtendedGiftInfo: true, signApiKey: SIGN_API_KEY });
  const retry = () => setTimeout(start, 15000);

  conn.on(WebcastEvent.LIKE, d => send({ t: 'like', n: name(d.user), c: d.likeCount || 1, p: pic(d.user) }));
  conn.on(WebcastEvent.CHAT, d => send({ t: 'chat', n: name(d.user), m: d.comment }));
  conn.on(WebcastEvent.GIFT, d => {
    const info = d.giftDetails || d.extendedGiftInfo || {};
    const streakable = (info.giftType === 1 || info.type === 1);
    if (streakable && d.repeatEnd === false) return; // seriya hələ bitməyib
    const each = info.diamondCount || info.diamond_count || 1;
    const count = d.repeatCount || 1;
    send({ t: 'gift', n: name(d.user), g: (info.giftName || info.name || 'hədiyyə') + (count > 1 ? ' x' + count : ''), c: each * count, p: pic(d.user) });
  });
  conn.on(WebcastEvent.DISCONNECTED, () => { console.log('Bağlantı kəsildi'); retry(); });
  conn.on(WebcastEvent.ERROR, e => console.log('Xəta:', e && e.message));

  conn.connect()
    .then(s => console.log('TikTok-a qoşuldu, otaq:', s.roomId))
    .catch(e => { console.log('Qoşulmadı (yayım açıq deyil?):', e && e.message); retry(); });
}
start();

app.listen(process.env.PORT || 3000, () => console.log('Server işləyir'));
