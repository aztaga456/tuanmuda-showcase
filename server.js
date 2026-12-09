const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'items.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, '[]', 'utf8');
}

function readItems() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeItems(items) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(items, null, 2), 'utf8');
}

function normalizeUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function removeUploadedFile(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const filePath = path.join(UPLOAD_DIR, path.basename(imageUrl));
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Hanya file gambar yang diperbolehkan.'));
    }
  },
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

app.get('/admin', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/api/items', (_req, res) => {
  res.json(readItems());
});

app.post('/api/items', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Gambar wajib diupload.' });
  }
  const link = normalizeUrl(req.body.link);
  if (!link) {
    removeUploadedFile(`/uploads/${req.file.filename}`);
    return res.status(400).json({ error: 'Link produk wajib diisi.' });
  }

  const items = readItems();
  const newItem = {
    id: crypto.randomUUID(),
    imageUrl: `/uploads/${req.file.filename}`,
    link,
    createdAt: new Date().toISOString(),
  };
  items.unshift(newItem);
  writeItems(items);
  res.status(201).json(newItem);
});

app.put('/api/items/:id', upload.single('image'), (req, res) => {
  const items = readItems();
  const idx = items.findIndex((item) => item.id === req.params.id);
  if (idx === -1) {
    if (req.file) removeUploadedFile(`/uploads/${req.file.filename}`);
    return res.status(404).json({ error: 'Item tidak ditemukan.' });
  }

  const link = req.body.link !== undefined ? normalizeUrl(req.body.link) : items[idx].link;
  if (!link) {
    if (req.file) removeUploadedFile(`/uploads/${req.file.filename}`);
    return res.status(400).json({ error: 'Link produk tidak boleh kosong.' });
  }

  if (req.file) {
    removeUploadedFile(items[idx].imageUrl);
    items[idx].imageUrl = `/uploads/${req.file.filename}`;
  }
  items[idx].link = link;
  writeItems(items);
  res.json(items[idx]);
});

app.delete('/api/items/:id', (req, res) => {
  const items = readItems();
  const idx = items.findIndex((item) => item.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Item tidak ditemukan.' });
  }

  const [removed] = items.splice(idx, 1);
  removeUploadedFile(removed.imageUrl);
  writeItems(items);
  res.json({ deleted: true, id: req.params.id });
});

app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || 'Terjadi kesalahan.' });
});

app.listen(PORT, () => {
  console.log(`Showcase berjalan di http://localhost:${PORT}`);
  console.log(`Admin panel di http://localhost:${PORT}/admin`);
});
