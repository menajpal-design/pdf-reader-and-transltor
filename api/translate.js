import axios from 'axios';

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

export default async function handler(req, res) {
  // Add CORS headers
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  // Handle Options preflight request
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { text, from = 'auto', to = 'bn' } = req.body;

  if (!text) {
    return res.status(400).json({ error: 'Text field is required' });
  }

  try {
    const chunks = chunkText(text);
    const translatedChunks = [];
    
    for (const chunk of chunks) {
      const translated = await translateChunk(chunk, from, to);
      translatedChunks.push(translated);
      await new Promise(resolve => setTimeout(resolve, 300));
    }

    const fullTranslation = translatedChunks.join('\n\n');
    res.status(200).json({ translation: fullTranslation });
  } catch (error) {
    console.error('Vercel API Translation error:', error.message);
    res.status(500).json({ 
      error: 'Translation failed', 
      details: error.message,
      fallback: text
    });
  }
}
