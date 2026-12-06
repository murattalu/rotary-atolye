const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const questions = require('./questions.json');

const PORT = process.env.PORT || 3000;
// Sunucu (sunum) ekranının şifresi. Render'da HOST_PASSWORD ortam değişkeni olarak ayarlayın.
const HOST_PASSWORD = process.env.HOST_PASSWORD || 'rotary2026';
const TOTAL = questions.length;
const MAX_TOTAL = TOTAL * 4; // 10 soru x 4 puan = 40

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/sunucu', (req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));
app.get('/saglik', (req, res) => res.send('ok'));

/* ---------- Oturum durumu (bellekte) ---------- */
let session = null;

function cleanOrigin(o) {
  return /^https?:\/\/[^\s/]+$/.test(String(o || '')) ? String(o) : '';
}

async function createSession(origin) {
  const code = String(Math.floor(1000 + Math.random() * 9000));
  const joinUrl = `${origin}/?kod=${code}`;
  const qr = await QRCode.toDataURL(joinUrl, {
    margin: 1,
    width: 640,
    color: { dark: '#17458F', light: '#FFFFFF' },
  });
  session = {
    code,
    origin,
    joinUrl,
    qr,
    hostToken: crypto.randomBytes(16).toString('hex'),
    phase: 'lobby', // lobby | question | reveal | finished
    qIndex: -1,
    players: new Map(),
  };
}

function publicQuestion(i) {
  if (i < 0 || i >= TOTAL) return null;
  const q = questions[i];
  // Puanlar burada YOK: katılımcıya yalnızca metin ve harf gider.
  return { index: i, total: TOTAL, text: q.text, options: q.options.map(o => ({ key: o.key, text: o.text })) };
}

function scoreOf(i, key) {
  const o = questions[i].options.find(x => x.key === key);
  return o ? o.score : 0;
}

function distribution(i) {
  const counts = {};
  questions[i].options.forEach(o => (counts[o.key] = 0));
  let answered = 0;
  for (const p of session.players.values()) {
    const a = p.answers[i];
    if (a) { counts[a]++; answered++; }
  }
  return { counts, answered };
}

function computeResults() {
  let included = 0;
  let total = 0;
  const perQ = questions.map(() => ({ sum: 0, n: 0 }));
  for (const p of session.players.values()) {
    let sum = 0;
    p.answers.forEach((a, i) => {
      if (a) { const s = scoreOf(i, a); perQ[i].sum += s; perQ[i].n++; sum += s; }
    });
    if (p.answers.every(Boolean)) { included++; total += sum; }
  }
  const index = included ? (total / (included * MAX_TOTAL)) * 100 : null;
  return {
    included,
    participants: session.players.size,
    index: index === null ? null : Math.round(index * 10) / 10,
    perQuestion: perQ.map((x, i) => ({
      index: i,
      text: questions[i].text,
      mean: x.n ? Math.round((x.sum / x.n) * 100) / 100 : null,
      n: x.n,
    })),
  };
}

function hostView() {
  const s = session;
  const answeredNow = s.qIndex >= 0 && s.phase !== 'lobby' && s.phase !== 'finished'
    ? [...s.players.values()].filter(p => p.answers[s.qIndex]).length : 0;
  return {
    role: 'host',
    code: s.code,
    joinUrl: s.joinUrl,
    qr: s.qr,
    phase: s.phase,
    qIndex: s.qIndex,
    total: TOTAL,
    question: publicQuestion(s.qIndex),
    players: [...s.players.values()].map(p => ({
      name: p.name,
      connected: !!p.socketId,
      answered: s.qIndex >= 0 ? !!p.answers[s.qIndex] : false,
    })),
    answeredCount: answeredNow,
    dist: s.phase === 'reveal' ? distribution(s.qIndex) : null,
    results: s.phase === 'finished' ? computeResults() : null,
  };
}

function playerView(p) {
  const s = session;
  const showQ = s.phase === 'question' || s.phase === 'reveal';
  return {
    role: 'player',
    name: p.name,
    phase: s.phase,
    qIndex: s.qIndex,
    total: TOTAL,
    question: showQ ? publicQuestion(s.qIndex) : null,
    myAnswer: showQ ? p.answers[s.qIndex] : null,
    dist: s.phase === 'reveal' ? distribution(s.qIndex) : null,
    playerCount: s.players.size,
  };
}

function pushState() {
  if (!session) return;
  io.to('host').emit('state', hostView());
  for (const p of session.players.values()) {
    if (p.socketId) io.to(p.socketId).emit('state', playerView(p));
  }
}

/* ---------- CSV ---------- */
function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvRow(arr) { return arr.map(csvCell).join(';'); }
const BOM = '\uFEFF'; // Excel'de Türkçe karakterler için

function responsesCsv() {
  const head = ['Takma ad'];
  for (let i = 1; i <= TOTAL; i++) head.push(`S${i} seçenek`, `S${i} puan`);
  head.push('Toplam puan', 'Tüm sorular yanıtlandı mı');
  const rows = [csvRow(head)];
  for (const p of session.players.values()) {
    const r = [p.name];
    let sum = 0;
    p.answers.forEach((a, i) => {
      const s = a ? scoreOf(i, a) : '';
      if (a) sum += s;
      r.push(a || '', s);
    });
    r.push(sum, p.answers.every(Boolean) ? 'Evet' : 'Hayır');
    rows.push(csvRow(r));
  }
  return BOM + rows.join('\r\n');
}

function summaryCsv() {
  const res = computeResults();
  const rows = [csvRow(['Soru no', 'Soru', 'A', 'B', 'C', 'D', 'E', 'Yanıtlayan', 'Ortalama puan (0-4)'])];
  questions.forEach((q, i) => {
    const d = distribution(i);
    rows.push(csvRow([i + 1, q.text, d.counts.A, d.counts.B, d.counts.C, d.counts.D, d.counts.E, d.answered, res.perQuestion[i].mean ?? '']));
  });
  rows.push('');
  rows.push(csvRow(['Toplam katılımcı', res.participants]));
  rows.push(csvRow(['Endekse dahil (10 soruyu da yanıtlayan)', res.included]));
  rows.push(csvRow(['Topluluk endeksi (0-100)', res.index ?? '']));
  rows.push(csvRow(['Formül', 'toplam puan / (katılımcı x 40) x 100; hız puanı dahil değildir']));
  return BOM + rows.join('\r\n');
}

/* ---------- Socket olayları ---------- */
io.on('connection', socket => {
  const isHost = () => socket.data.isHost && session;

  // Sunucu girişi: şifre ile ya da (sayfa yenilenirse) kayıtlı jetonla
  socket.on('host:auth', async (data, cb) => {
    try {
      const { password, hostToken, origin } = data || {};
      const resume = session && hostToken && hostToken === session.hostToken;
      if (!resume) {
        if (password !== HOST_PASSWORD) return cb({ error: 'Şifre yanlış.' });
        const o = cleanOrigin(origin);
        if (!o) return cb({ error: 'Adres okunamadı, sayfayı yenileyin.' });
        await createSession(o);
      }
      socket.data.isHost = true;
      socket.join('host');
      cb({ ok: true, hostToken: session.hostToken });
      pushState();
    } catch (e) {
      cb({ error: 'Beklenmeyen bir hata oluştu.' });
    }
  });

  socket.on('host:start', () => {
    if (!isHost() || session.phase !== 'lobby' || session.players.size === 0) return;
    session.phase = 'question';
    session.qIndex = 0;
    pushState();
  });

  socket.on('host:reveal', () => {
    if (!isHost() || session.phase !== 'question') return;
    session.phase = 'reveal';
    pushState();
  });

  socket.on('host:next', () => {
    if (!isHost() || session.phase !== 'reveal') return;
    if (session.qIndex + 1 < TOTAL) {
      session.qIndex++;
      session.phase = 'question';
    } else {
      session.phase = 'finished';
    }
    pushState();
  });

  socket.on('host:new', async (_d, cb) => {
    if (!isHost()) return;
    const origin = session.origin;
    io.emit('session-ended');
    await createSession(origin);
    socket.data.isHost = true;
    socket.join('host');
    if (cb) cb({ ok: true, hostToken: session.hostToken });
    pushState();
  });

  socket.on('host:export', (type, cb) => {
    if (!isHost() || typeof cb !== 'function') return;
    cb({
      filename: type === 'summary' ? 'atolye-ozet.csv' : 'atolye-yanitlar.csv',
      csv: type === 'summary' ? summaryCsv() : responsesCsv(),
    });
  });

  // Katılımcı
  socket.on('player:join', (data, cb) => {
    const { code, name, token } = data || {};
    if (!session) return cb({ error: 'Şu anda açık bir oturum yok.', reset: true });
    if (String(code || '').trim() !== session.code) return cb({ error: 'Katılım kodu yanlış.', reset: !!token });

    // Aynı cihaz geri dönüyorsa kaldığı yerden devam eder
    if (token && session.players.has(token)) {
      const p = session.players.get(token);
      p.socketId = socket.id;
      socket.data.playerId = p.id;
      cb({ ok: true, token: p.id, name: p.name });
      pushState();
      return;
    }
    if (token && !String(name || '').trim()) return cb({ error: 'Oturum bulunamadı.', reset: true });

    const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!clean) return cb({ error: 'Bir takma ad yazın.' });
    const key = clean.toLocaleLowerCase('tr');
    for (const p of session.players.values()) {
      if (p.name.toLocaleLowerCase('tr') === key) return cb({ error: 'Bu takma ad alınmış, başka bir tane deneyin.' });
    }
    const id = crypto.randomBytes(12).toString('hex');
    const player = { id, name: clean, answers: Array(TOTAL).fill(null), socketId: socket.id };
    session.players.set(id, player);
    socket.data.playerId = id;
    cb({ ok: true, token: id, name: clean });
    pushState();
  });

  socket.on('player:answer', (data, cb) => {
    if (!session || session.phase !== 'question') return;
    const p = session.players.get(socket.data.playerId);
    if (!p) return;
    const key = data && data.key;
    if (!questions[session.qIndex].options.some(o => o.key === key)) return;
    if (p.answers[session.qIndex]) return; // soru başına tek yanıt
    p.answers[session.qIndex] = key;
    io.to('host').emit('state', hostView());
    socket.emit('state', playerView(p));
    if (typeof cb === 'function') cb({ ok: true });
  });

  socket.on('disconnect', () => {
    if (!session || !socket.data.playerId) return;
    const p = session.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.socketId = null;
      io.to('host').emit('state', hostView());
    }
  });
});

server.listen(PORT, () => console.log(`Atölye uygulaması ${PORT} portunda çalışıyor`));
