import express from 'express';
import cors from 'cors';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Helper function to translate a single chunk of text
async function translateChunk(text, from = 'auto', to = 'bn') {
  if (!text || !text.trim()) return '';
  
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&dj=1&sl=${from}&tl=${to}&q=${encodeURIComponent(text)}`;
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      timeout: 10000
    });

    if (response.data && response.data.sentences) {
      return response.data.sentences.map(s => s.trans || '').join('');
    }
    
    // Fallback: If dj=1 format is not returned, try the array fallback format
    if (Array.isArray(response.data) && response.data[0]) {
      return response.data[0].map(s => s[0] || '').join('');
    }

    throw new Error('Unexpected translation response format');
  } catch (error) {
    console.error('Translation chunk error:', error.message);
    throw error;
  }
}

// Helper to split text into manageable chunks (< 3000 chars) preserving paragraphs
function chunkText(text, maxLength = 3000) {
  const paragraphs = text.split('\n');
  const chunks = [];
  let currentChunk = '';

  for (const paragraph of paragraphs) {
    if ((currentChunk + '\n' + paragraph).length > maxLength) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
      }
      
      if (paragraph.length > maxLength) {
        // If a single paragraph is too long, split by sentences
        const sentences = paragraph.match(/[^.!?।]+[.!?।]*\s*/g) || [paragraph];
        currentChunk = '';
        for (const sentence of sentences) {
          if ((currentChunk + sentence).length > maxLength) {
            if (currentChunk) chunks.push(currentChunk.trim());
            currentChunk = sentence;
          } else {
            currentChunk += sentence;
          }
        }
      } else {
        currentChunk = paragraph;
      }
    } else {
      currentChunk = currentChunk ? currentChunk + '\n' + paragraph : paragraph;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

// POST endpoint for translation
app.post('/api/translate', async (req, res) => {
  const { text, from = 'auto', to = 'bn' } = req.body;

  if (!text) {
    return res.status(400).json({ error: 'Text field is required' });
  }

  try {
    const chunks = chunkText(text);
    console.log(`Translating text of length ${text.length} in ${chunks.length} chunks to '${to}'...`);
    
    const translatedChunks = [];
    // Process sequentially or in small batches to avoid rate limits
    for (const chunk of chunks) {
      const translated = await translateChunk(chunk, from, to);
      translatedChunks.push(translated);
      // Small delay between requests to be nice to Google
      await new Promise(resolve => setTimeout(resolve, 300));
    }

    const fullTranslation = translatedChunks.join('\n\n');
    res.json({ translation: fullTranslation });
  } catch (error) {
    console.error('API Translation error:', error.message);
    res.status(500).json({ 
      error: 'Translation failed', 
      details: error.message,
      fallback: text // Return original text as fallback
    });
  }
});

// Serve frontend static build in production
const isProd = process.env.NODE_ENV === 'production';
if (isProd) {
  const distPath = path.join(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.send('PDF Reader Translation API is running in Development mode. Start Vite for the frontend.');
  });
}

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
