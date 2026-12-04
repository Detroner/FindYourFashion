const express = require('express');
const multer = require('multer');

const app = express();
const PORT = 3000;
const FASTAPI_URL = 'http://localhost:8000/segment';
const SERPAPI_API_KEY = process.env.SERPAPI_API_KEY;

const TARGET_STORES = [
  { name: 'Myntra', domains: ['myntra.com'] },
  { name: 'AJIO', domains: ['ajio.com'] },
  { name: 'Amazon Fashion', domains: ['amazon.in'] },
  { name: 'Flipkart Fashion', domains: ['flipkart.com'] },
  { name: 'Nykaa Fashion', domains: ['nykaafashion.com', 'nykaa.com'] },
  { name: 'Tata CLiQ Luxury', domains: ['luxury.tatacliq.com'] },
  { name: 'Tata CLiQ Fashion', domains: ['tatacliq.com'] },
  { name: 'Meesho', domains: ['meesho.com'] },
  { name: 'Snapdeal', domains: ['snapdeal.com'] },
  { name: 'Bewakoof', domains: ['bewakoof.com'] },
  { name: 'The Souled Store', domains: ['thesouledstore.com'] },
  { name: 'Bonkers Corner', domains: ['bonkerscorner.com'] },
  { name: 'Urban Monkey', domains: ['urbanmonkey.com'] },
  { name: 'Snitch', domains: ['snitch.co.in', 'snitch.com'] },
  { name: 'Freakins', domains: ['freakins.com'] },
  { name: 'Veirdo', domains: ['veirdo.in', 'veirdo.com'] },
  { name: 'Bluorng', domains: ['bluorng.com'] },
  { name: 'Jaywalking', domains: ['jaywalking.in'] },
  { name: 'Almost Gods', domains: ['almostgods.com'] },
  { name: 'Huemn', domains: ['huemn.in'] },
  { name: 'Superkicks', domains: ['superkicks.in'] },
  { name: 'VegNonVeg', domains: ['vegnonveg.com'] },
  { name: 'Farak', domains: ['farak.in', 'shopfarak.com'] },
  { name: 'Fabindia', domains: ['fabindia.com'] },
  { name: 'Koovs', domains: ['koovs.com'] },
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed.'));
  },
});

app.use(express.static('public'));
app.use(express.json({ limit: '15mb' }));

function getHostname(rawUrl) {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function matchTargetStore(rawUrl) {
  const hostname = getHostname(rawUrl);
  if (!hostname) return null;

  return TARGET_STORES.find((store) =>
    store.domains.some((d) => hostname === d || hostname.endsWith(`.${d}`))
  );
}

app.post('/api/segment', upload.single('image'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please upload an image.' });
  }

  try {
    const formData = new FormData();
    const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
    formData.append('file', blob, req.file.originalname);

    const response = await fetch(FASTAPI_URL, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Segmentation service error: ${response.status}`);
    }

    const { pieces } = await response.json();
    const originalImage = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

    res.json({ originalImage, pieces });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Segmentation failed. Make sure FastAPI is running on port 8000.' });
  }
});

app.post('/api/search', async (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'No image provided.' });
  if (!SERPAPI_API_KEY) {
    return res.status(500).json({ error: 'Missing SERPAPI_API_KEY environment variable.' });
  }

  try {
    // 1. Upload cropped piece to SerpApi Image API (max 500 KB)
    const mimeMatch = image.match(/^data:(image\/\w+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const ext = mimeType.split('/')[1] || 'jpg';
    const base64Data = image.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Data, 'base64');

    const uploadForm = new FormData();
    uploadForm.append('image', new Blob([imageBuffer], { type: mimeType }), `piece.${ext}`);
    uploadForm.append('api_key', SERPAPI_API_KEY);

    const uploadRes = await fetch('https://serpapi.com/image', {
      method: 'POST',
      body: uploadForm,
    });

    const uploadData = await uploadRes.json();
    if (!uploadRes.ok || !uploadData.image_id) {
      throw new Error(uploadData.error || `SerpApi image upload error: ${uploadRes.status}`);
    }

    // 2. Query Google Lens with the returned image_id
    const params = new URLSearchParams({
      engine: 'google_lens',
      image_id: uploadData.image_id,
      type: 'all',
      country: 'in',
      hl: 'en',
      api_key: SERPAPI_API_KEY,
    });

    const lensRes = await fetch(`https://serpapi.com/search?${params.toString()}`);
    const lensData = await lensRes.json();

    if (!lensRes.ok || lensData.error) {
      throw new Error(lensData.error || `SerpApi Google Lens error: ${lensRes.status}`);
    }

    // 3. Filter strictly to TARGET_STORES and deduplicate
    const candidates = [
      ...(lensData.visual_matches || []).map((item) => ({
        url: item.link,
        title: item.title || '',
        price: item.price?.value || null,
        thumbnail: item.thumbnail || null,
      })),
      ...(lensData.exact_matches || []).map((item) => ({
        url: item.link,
        title: item.title || '',
        price: item.price?.value || null,
        thumbnail: item.thumbnail || null,
      })),
    ];

    const seen = new Set();
    const matches = [];

    for (const item of candidates) {
      if (!item.url || seen.has(item.url)) continue;

      const store = matchTargetStore(item.url);
      if (!store) continue;

      seen.add(item.url);
      matches.push({
        store: store.name,
        title: item.title || `View on ${store.name}`,
        link: item.url,
        price: item.price,
        thumbnail: item.thumbnail,
        isTargetStore: true,
      });
    }

    const bestGuess =
      lensData.related_content?.[0]?.query ||
      lensData.visual_matches?.[0]?.title ||
      '';

    res.json({
      matches,
      bestGuess,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Image search failed.' });
  }
});

app.listen(PORT, () => {
  console.log(`FindYourFashion running at http://localhost:${PORT}`);
});