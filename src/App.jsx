import React, { useState, useEffect, useRef } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { 
  Upload, 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  Globe, 
  Download, 
  Sun, 
  Moon, 
  Eye, 
  EyeOff, 
  Check, 
  Copy, 
  RotateCcw, 
  Loader2, 
  Sparkles,
  FileText,
  BookOpen,
  Volume2,
  VolumeX
} from 'lucide-react';

// Configure PDF.js Worker using CDN (dynamically matches the imported version)
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

// Supported Languages
const LANGUAGES = {
  'bn': 'Bengali (বাংলা)',
  'en': 'English',
  'es': 'Spanish (Español)',
  'fr': 'French (Français)',
  'de': 'German (Deutsch)',
  'hi': 'Hindi (हिन्दी)',
  'ar': 'Arabic (العربية)',
  'zh': 'Chinese (中文)',
  'ja': 'Japanese (日本語)',
  'ru': 'Russian (Русский)'
};

export default function App() {
  // App Settings & Theme
  const [theme, setTheme] = useState('dark');
  const [targetLang, setTargetLang] = useState('bn');
  const [activeTab, setActiveTab] = useState('live'); // 'live' or 'doc'

  // Document Upload States
  const [file, setFile] = useState(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [zoom, setZoom] = useState(1.2);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Live Selection Translation States
  const [selectedText, setSelectedText] = useState('');
  const [translatedSelection, setTranslatedSelection] = useState('');
  const [selectionTranslating, setSelectionTranslating] = useState(false);

  // Page & Document Translations Cache
  // Format: { [pageNum]: { paragraphs: [...], items: [...], status: 'idle' | 'loading' | 'done', error?: string } }
  const [pageTranslations, setPageTranslations] = useState({});
  const [overlayMode, setOverlayMode] = useState(false);
  const [hoveredParagraphId, setHoveredParagraphId] = useState(null);
  
  // Bulk Exporter States
  const [bulkTranslating, setBulkTranslating] = useState(false);
  const [exportingText, setExportingText] = useState(false);
  const [exportingPDF, setExportingPDF] = useState(false);
  const [copiedTextId, setCopiedTextId] = useState(null);
  const [speakingParaId, setSpeakingParaId] = useState(null);
  const [speakingMode, setSpeakingMode] = useState(null); // 'page' | 'book' | 'single' | null
  const [showSoundMenu, setShowSoundMenu] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);

  const canvasRef = useRef(null);
  const renderTaskRef = useRef(null);
  const soundMenuRef = useRef(null);
  const isAutoPageFlipRef = useRef(false);

  // Apply Theme class to document root
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
    } else {
      root.classList.remove('light');
    }
  }, [theme]);

  // Handle Drag & Drop Events
  const [dragActive, setDragActive] = useState(false);
  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.type === 'application/pdf') {
        loadPDFFile(droppedFile);
      } else {
        setError('শুধুমাত্র PDF ফাইল আপলোড করা যাবে।');
      }
    }
  };

  const loadPDFFile = (selectedFile) => {
    setFile(selectedFile);
    setPdfDoc(null);
    setTotalPages(0);
    setPageNum(1);
    setPageTranslations({});
    setSelectedText('');
    setTranslatedSelection('');
    setOverlayMode(false);
    setError(null);
  };

  // FileReader & PDF.js Loader
  useEffect(() => {
    if (!file) return;

    const loadPDF = async () => {
      setLoading(true);
      setError(null);
      try {
        const fileReader = new FileReader();
        fileReader.onload = async () => {
          const typedarray = new Uint8Array(fileReader.result);
          try {
            const loadingTask = pdfjsLib.getDocument({ data: typedarray });
            const pdf = await loadingTask.promise;
            setPdfDoc(pdf);
            setTotalPages(pdf.numPages);
            setLoading(false);
          } catch (err) {
            console.error("PDF.js load error:", err);
            setError("PDF ফাইলটি লোড করতে সমস্যা হয়েছে। ফাইলটি নষ্ট বা লক করা হতে পারে।");
            setLoading(false);
          }
        };
        fileReader.readAsArrayBuffer(file);
      } catch (err) {
        console.error("FileReader error:", err);
        setError("ফাইলটি রিড করতে ব্যর্থ হয়েছে।");
        setLoading(false);
      }
    };

    loadPDF();
  }, [file]);

  // Extract paragraphs & layout coordinates from PDF page
  const extractPageParagraphs = async (pdf, pageNo) => {
    const page = await pdf.getPage(pageNo);
    const textContent = await page.getTextContent();
    const viewport = page.getViewport({ scale: 1.0 });

    // Map each item with coordinates scaled to 1.0 scale
    let items = textContent.items.map(item => {
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const scaleX = item.transform[0];
      const scaleY = item.transform[3];
      const fontSize = Math.sqrt(scaleX * scaleX + item.transform[1] * item.transform[1]);

      return {
        str: item.str,
        x,
        y,
        width: item.width,
        height: item.height,
        fontSize,
        transform: item.transform
      };
    });

    // If no text items are found, the page is likely a scanned PDF image!
    if (items.length === 0) {
      console.log("Scanned PDF detected. Running OCR...");
      setOcrLoading(true);
      setOcrProgress(0);
      try {
        if (!window.Tesseract) {
          throw new Error("Tesseract.js লাইব্রেরি লোড হয়নি। অনুগ্রহ করে ইন্টারনেট কানেকশন চেক করুন।");
        }

        // Create canvas for OCR
        const canvas = document.createElement('canvas');
        const ocrScale = 2.0; // Higher scale = better accuracy
        const ocrViewport = page.getViewport({ scale: ocrScale });
        canvas.width = ocrViewport.width;
        canvas.height = ocrViewport.height;
        const context = canvas.getContext('2d');

        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: context, viewport: ocrViewport }).promise;

        const result = await window.Tesseract.recognize(
          canvas,
          'eng+ben', // Support both English and Bengali
          {
            logger: m => {
              if (m.status === 'recognizing text') {
                setOcrProgress(Math.round(m.progress * 100));
              }
            }
          }
        );

        const tesseractParagraphs = result.data.paragraphs || [];
        
        // Compile paragraphs in our format
        const compiledParagraphs = tesseractParagraphs
          .map((para, idx) => {
            const text = para.text.trim();
            if (!text || text.length < 2) return null; // Filter noise

            return {
              id: `${pageNo}-p-${idx}`,
              text,
              translated: null,
              bbox: {
                x: para.bbox.x0 / ocrScale,
                y: para.bbox.y0 / ocrScale,
                width: (para.bbox.x1 - para.bbox.x0) / ocrScale,
                height: (para.bbox.y1 - para.bbox.y0) / ocrScale
              },
              avgFontSize: 11 // Default font size for OCR blocks
            };
          })
          .filter(Boolean);

        // Map items from words to support search/selection
        const tesseractWords = result.data.words || [];
        items = tesseractWords.map(word => ({
          str: word.text,
          x: word.bbox.x0 / ocrScale,
          y: word.bbox.y1 / ocrScale, 
          width: (word.bbox.x1 - word.bbox.x0) / ocrScale,
          height: (word.bbox.y1 - word.bbox.y0) / ocrScale,
          fontSize: (word.bbox.y1 - word.bbox.y0) / ocrScale
        }));

        setOcrLoading(false);
        return {
          paragraphs: compiledParagraphs,
          items
        };
      } catch (err) {
        console.error("OCR extraction failed:", err);
        setOcrLoading(false);
        throw new Error("স্ক্যান করা লেখা এক্সট্র্যাক্ট করতে ব্যর্থ হয়েছে। " + err.message);
      }
    }

    // 1. Group items into initial horizontal bands (same y coordinate with 5px tolerance)
    const bands = [];
    const lineThreshold = 5; // pixels

    items.forEach(item => {
      let band = bands.find(b => Math.abs(b.y - item.y) < lineThreshold);
      if (!band) {
        band = { y: item.y, items: [] };
        bands.push(band);
      }
      band.items.push(item);
    });

    // 2. Sort items within each horizontal band by x, and split them if there are large gaps (multi-columns)
    const finalLines = [];
    bands.forEach(band => {
      band.items.sort((a, b) => a.x - b.x);
      
      let currentLineItems = [];
      for (let i = 0; i < band.items.length; i++) {
        const item = band.items[i];
        if (currentLineItems.length > 0) {
          const lastItem = currentLineItems[currentLineItems.length - 1];
          const gap = item.x - (lastItem.x + lastItem.width);
          // Split if the gap is larger than 3.0 times the font size or 30pt (typical space between columns)
          const gapThreshold = Math.max(lastItem.fontSize * 3.0, 30);
          if (gap > gapThreshold) {
            finalLines.push({
              y: band.y,
              items: currentLineItems,
              minX: Math.min(...currentLineItems.map(i => i.x)),
              maxX: Math.max(...currentLineItems.map(i => i.x + i.width))
            });
            currentLineItems = [];
          }
        }
        currentLineItems.push(item);
      }
      if (currentLineItems.length > 0) {
        finalLines.push({
          y: band.y,
          items: currentLineItems,
          minX: Math.min(...currentLineItems.map(i => i.x)),
          maxX: Math.max(...currentLineItems.map(i => i.x + i.width))
        });
      }
    });

    // Sort finalLines first vertically from top to bottom, then horizontally from left to right
    finalLines.sort((a, b) => {
      if (Math.abs(a.y - b.y) < lineThreshold) {
        return a.minX - b.minX;
      }
      return a.y - b.y;
    });

    // 3. Group lines into paragraphs based on vertical spacing AND horizontal column alignment
    const paragraphsList = [];
    const paragraphYThreshold = 25; // pixels
    const paragraphXThreshold = 50; // pixels (tolerance for column alignment)

    finalLines.forEach(line => {
      const lineText = line.items.map(item => item.str).join(' ').trim();
      if (!lineText) return;

      // Find an existing paragraph to append to
      // The matching paragraph should have its last line:
      // 1. vertically close (line.y - lastLine.y < paragraphYThreshold)
      // 2. horizontally aligned (Math.abs(line.minX - lastLine.minX) < paragraphXThreshold)
      let foundParaIdx = -1;
      for (let i = paragraphsList.length - 1; i >= 0; i--) {
        const paraLinesList = paragraphsList[i];
        const lastLineInPara = paraLinesList[paraLinesList.length - 1];
        
        const verticalDiff = line.y - lastLineInPara.y;
        const horizontalDiff = Math.abs(line.minX - lastLineInPara.minX);
        
        if (verticalDiff > 0 && verticalDiff < paragraphYThreshold && horizontalDiff < paragraphXThreshold) {
          foundParaIdx = i;
          break;
        }
      }

      if (foundParaIdx !== -1) {
        paragraphsList[foundParaIdx].push(line);
      } else {
        paragraphsList.push([line]);
      }
    });

    // 4. Compile paragraph metadata with precise line bounding boxes
    const compiledParagraphs = paragraphsList.map((paraLines, idx) => {
      const paraItems = paraLines.flatMap(line => line.items);
      const text = paraItems.map(item => item.str).join(' ').trim();
      
      const minX = Math.min(...paraItems.map(i => i.x));
      const minY = Math.min(...paraItems.map(i => i.y - i.fontSize));
      const maxX = Math.max(...paraItems.map(i => i.x + i.width));
      const maxY = Math.max(...paraItems.map(i => i.y));

      // Calculate individual line bounding boxes scaled to scale 1.0
      const lineBboxes = paraLines.map(line => {
        const lineMinX = Math.min(...line.items.map(i => i.x));
        const lineMinY = Math.min(...line.items.map(i => i.y - i.fontSize));
        const lineMaxX = Math.max(...line.items.map(i => i.x + i.width));
        const lineMaxY = Math.max(...line.items.map(i => i.y));
        return {
          x: lineMinX,
          y: lineMinY,
          width: lineMaxX - lineMinX,
          height: Math.max((lineMaxY - lineMinY), 8)
        };
      });

      return {
        id: `${pageNo}-p-${idx}`,
        text,
        translated: null,
        bbox: {
          x: minX,
          y: minY,
          width: maxX - minX,
          height: Math.max((maxY - minY), 12)
        },
        lines: lineBboxes,
        avgFontSize: paraItems.reduce((acc, curr) => acc + curr.fontSize, 0) / paraItems.length
      };
    });

    return {
      paragraphs: compiledParagraphs,
      items
    };
  };

  // Render PDF to Canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    const renderPage = async () => {
      try {
        // Cancel active render
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: zoom });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        setViewportSize({ width: viewport.width, height: viewport.height });

        const renderContext = {
          canvasContext: context,
          viewport: viewport
        };

        const renderTask = page.render(renderContext);
        renderTaskRef.current = renderTask;

        await renderTask.promise;
        renderTaskRef.current = null;

        // If this page data hasn't been extracted, extract it
        if (!pageTranslations[pageNum]) {
          setPageTranslations(prev => ({
            ...prev,
            [pageNum]: { paragraphs: [], items: [], status: 'loading' }
          }));

          try {
            const extracted = await extractPageParagraphs(pdfDoc, pageNum);
            setPageTranslations(prev => ({
              ...prev,
              [pageNum]: { 
                paragraphs: extracted.paragraphs, 
                items: extracted.items, 
                status: 'idle' 
              }
            }));
          } catch (err) {
            console.error("Text extraction failed:", err);
            setPageTranslations(prev => ({
              ...prev,
              [pageNum]: { 
                paragraphs: [], 
                items: [], 
                status: 'idle',
                error: err.message || 'লেখা এক্সট্র্যাক্ট করা যায়নি।'
              }
            }));
          }
        }
      } catch (error) {
        if (error.name !== 'RenderingCancelledException') {
          console.error('Page rendering failed:', error);
        }
      }
    };

    renderPage();
  }, [pdfDoc, pageNum, zoom]);

  // Translate page API helper
  const translatePageData = async (pageNumber, paragraphs) => {
    if (!paragraphs || paragraphs.length === 0) return;

    try {
      const texts = paragraphs.map(p => p.text);
      const response = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: texts.join('\n\n'),
          from: 'auto',
          to: targetLang
        })
      });

      if (!response.ok) throw new Error('CORS or translation failure');
      const data = await response.json();
      
      const translatedText = data.translation;
      const translatedParas = translatedText.split(/\n\n+/);

      const updatedParagraphs = paragraphs.map((para, idx) => {
        let translation = translatedParas[idx] || para.text;
        
        // Count mismatch fallback
        if (translatedParas.length !== paragraphs.length) {
          const lines = translatedText.split('\n').filter(Boolean);
          if (lines.length === paragraphs.length) {
            translation = lines[idx];
          }
        }

        return {
          ...para,
          translated: translation
        };
      });

      return updatedParagraphs;
    } catch (err) {
      console.error(`Page ${pageNumber} translation failed:`, err);
      throw err;
    }
  };

  // Translate active page
  const handleTranslatePage = async () => {
    const currentData = pageTranslations[pageNum];
    if (!currentData || currentData.status === 'loading' || currentData.status === 'done') return;

    setPageTranslations(prev => ({
      ...prev,
      [pageNum]: { ...prev[pageNum], status: 'loading' }
    }));

    try {
      const translatedParas = await translatePageData(pageNum, currentData.paragraphs);
      setPageTranslations(prev => ({
        ...prev,
        [pageNum]: { 
          ...prev[pageNum], 
          paragraphs: translatedParas, 
          status: 'done' 
        }
      }));
    } catch (err) {
      setPageTranslations(prev => ({
        ...prev,
        [pageNum]: { 
          ...prev[pageNum], 
          status: 'idle',
          error: 'অনুবাদ ব্যর্থ হয়েছে। আবার চেষ্টা করুন।' 
        }
      }));
    }
  };

  // Translate all pages (Full Document)
  const handleTranslateFullDocument = async () => {
    if (!pdfDoc || bulkTranslating) return;
    setBulkTranslating(true);

    try {
      // Keep a local mutable copy of translations to avoid React state closure stale variables
      const updatedTranslations = { ...pageTranslations };

      for (let p = 1; p <= totalPages; p++) {
        let pageData = updatedTranslations[p];
        
        // Extract if not extracted
        if (!pageData || !pageData.paragraphs || pageData.paragraphs.length === 0) {
          const extracted = await extractPageParagraphs(pdfDoc, p);
          pageData = { 
            paragraphs: extracted.paragraphs, 
            items: extracted.items, 
            status: 'idle' 
          };
          updatedTranslations[p] = pageData;
          setPageTranslations(prev => ({ ...prev, [p]: pageData }));
        }

        // Translate if not translated
        if (pageData.status !== 'done') {
          setPageTranslations(prev => ({
            ...prev,
            [p]: { ...prev[p], status: 'loading' }
          }));

          try {
            const translatedParas = await translatePageData(p, pageData.paragraphs);
            const finalizedPageData = { 
              ...pageData, 
              paragraphs: translatedParas, 
              status: 'done' 
            };
            updatedTranslations[p] = finalizedPageData;
            setPageTranslations(prev => ({
              ...prev,
              [p]: finalizedPageData
            }));
          } catch (err) {
            const failedPageData = { 
              ...pageData, 
              status: 'idle', 
              error: 'অনুবাদ ব্যর্থ হয়েছে।' 
            };
            updatedTranslations[p] = failedPageData;
            setPageTranslations(prev => ({
              ...prev,
              [p]: failedPageData
            }));
          }
        }
        
        // Tiny pause to be nice to API rate limiters
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      // Auto-trigger translated PDF download once bulk translation is complete
      await handleDownloadPDF(updatedTranslations);
    } catch (err) {
      console.error("Bulk translation error:", err);
    } finally {
      setBulkTranslating(false);
    }
  };

  // Trigger page translation when Overlay Mode is turned on and page is idle
  useEffect(() => {
    if (overlayMode && pdfDoc && pageTranslations[pageNum]) {
      const currentData = pageTranslations[pageNum];
      if (currentData.status === 'idle') {
        handleTranslatePage();
      }
    }
  }, [overlayMode, pageNum, pageTranslations, pdfDoc]);

  // Debounced listener for custom text selections
  useEffect(() => {
    const handleSelectionChange = () => {
      const selection = window.getSelection();
      const text = selection.toString().trim();
      if (text) {
        setSelectedText(text);
      }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  // API Call for Live Selection Translation
  useEffect(() => {
    if (!selectedText) {
      setTranslatedSelection('');
      return;
    }

    setSelectionTranslating(true);
    const delay = setTimeout(async () => {
      try {
        const response = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: selectedText,
            from: 'auto',
            to: targetLang
          })
        });

        if (response.ok) {
          const data = await response.json();
          setTranslatedSelection(data.translation);
        } else {
          setTranslatedSelection('অনুবাদ করা যায়নি।');
        }
      } catch (err) {
        console.error(err);
        setTranslatedSelection('নেটওয়ার্ক ত্রুটি।');
      } finally {
        setSelectionTranslating(false);
      }
    }, 500); // 500ms debounce

    return () => clearTimeout(delay);
  }, [selectedText, targetLang]);

  // Download translated Text
  const handleDownloadText = () => {
    setExportingText(true);
    try {
      let content = `PDF ক্যানভাস অনুবাদ - ${file.name}\n`;
      content += `অনুবাদ ভাষা: ${LANGUAGES[targetLang]}\n`;
      content += `=========================================\n\n`;

      for (let p = 1; p <= totalPages; p++) {
        content += `--- পৃষ্ঠা ${p} (Page ${p}) ---\n\n`;
        const pageTrans = pageTranslations[p];
        if (pageTrans && pageTrans.status === 'done' && pageTrans.paragraphs) {
          pageTrans.paragraphs.forEach(para => {
            content += `${para.translated || para.text}\n\n`;
          });
        } else {
          content += `[এই পৃষ্ঠাটি এখনও অনুবাদ করা হয়নি]\n\n`;
        }
      }

      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${file.name.replace('.pdf', '')}_translated_${targetLang}.txt`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
    } finally {
      setExportingText(false);
    }
  };

  // Download translated PDF using canvas-only drawing for exact layout preservation
  const handleDownloadPDF = async (overrideTranslations = null) => {
    const translationsToUse = overrideTranslations || pageTranslations;
    setExportingPDF(true);
    try {
      // First page dimensions to initialize PDF in points
      const firstPage = await pdfDoc.getPage(1);
      const firstViewport = firstPage.getViewport({ scale: 1.0 });
      
      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'pt',
        format: [firstViewport.width, firstViewport.height]
      });

      // Create a single canvas outside the loop and reuse it to conserve memory
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      for (let p = 1; p <= totalPages; p++) {
        let page = await pdfDoc.getPage(p);
        const originalViewport = page.getViewport({ scale: 1.0 });
        
        // Dynamically adjust scale & quality based on total pages to prevent Out of Memory crashes
        const exportScale = totalPages > 20 ? 1.0 : (totalPages > 8 ? 1.3 : 1.7);
        const quality = totalPages > 20 ? 0.75 : (totalPages > 8 ? 0.80 : 0.85);
        
        const viewport = page.getViewport({ scale: exportScale });

        // Resizing the canvas resets its size and clears memory
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        // Draw white background to avoid black JPEG outputs (especially if PDF has transparent background)
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);

        // Render PDF page on canvas
        await page.render({ canvasContext: context, viewport }).promise;

        // Render absolute-positioned translation blocks on top
        const pageTrans = translationsToUse[p];
        if (pageTrans && pageTrans.status === 'done' && pageTrans.paragraphs) {
          pageTrans.paragraphs.forEach(para => {
            const left = para.bbox.x * exportScale;
            const top = para.bbox.y * exportScale;
            const width = para.bbox.width * exportScale;
            const height = para.bbox.height * exportScale;

            // Draw white background to mask original text lines precisely (keeps background drawings outside text intact)
            if (para.lines && para.lines.length > 0) {
              para.lines.forEach(line => {
                context.fillStyle = '#ffffff';
                context.fillRect(
                  line.x * exportScale,
                  line.y * exportScale,
                  line.width * exportScale,
                  line.height * exportScale
                );
              });
            } else {
              context.fillStyle = '#ffffff';
              context.fillRect(left, top, width, height);
            }

            // Draw text onto canvas
            const text = para.translated || para.text;
            const fontSize = Math.max(para.avgFontSize * exportScale * 0.95, 9 * exportScale);
            const lineHeight = 1.35;
            
            // Set font family, weighting, and style
            context.font = `${fontSize}px 'Noto Sans Bengali', Arial, sans-serif`;
            context.fillStyle = '#000000';
            context.textBaseline = 'top';
            context.textAlign = 'left';

            // Wrap and draw lines
            const words = text.split(' ');
            let lines = [];
            let currentLine = '';
            
            for (let n = 0; n < words.length; n++) {
              let testLine = currentLine ? currentLine + ' ' + words[n] : words[n];
              let metrics = context.measureText(testLine);
              if (metrics.width > width && currentLine !== '') {
                lines.push(currentLine);
                currentLine = words[n];
              } else {
                currentLine = testLine;
              }
            }
            if (currentLine) {
              lines.push(currentLine);
            }

            // Calculate total text height to center it vertically
            const totalTextHeight = lines.length * fontSize * lineHeight;
            let startY = top;
            if (totalTextHeight < height) {
              startY = top + (height - totalTextHeight) / 2;
            }

            // Draw each line
            for (let i = 0; i < lines.length; i++) {
              const lineY = startY + i * fontSize * lineHeight;
              // Prevent drawing outside the box
              if (lineY + fontSize > top + height) break;
              
              // Measure actual text line width
              const lineMetrics = context.measureText(lines[i]);
              const lineWidth = Math.min(lineMetrics.width + 4, width);
              
              // Mask background precisely under this translated line to ensure readability
              context.fillStyle = '#ffffff';
              context.fillRect(left - 2, lineY, lineWidth, fontSize * lineHeight);
              
              // Draw the translated line text
              context.fillStyle = '#000000';
              context.fillText(lines[i], left, lineY);
            }
          });
        }

        let imgData = canvas.toDataURL('image/jpeg', quality);

        if (p > 1) {
          pdf.addPage([originalViewport.width, originalViewport.height], 'p');
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, originalViewport.width, originalViewport.height, undefined, 'FAST');
        
        // Clean up resources immediately to free up memory
        imgData = null;
        if (page.cleanup) {
          page.cleanup();
        }
        page = null;
      }

      // Clear internal reference to canvas
      canvas.width = 0;
      canvas.height = 0;

      pdf.save(`${file.name.replace('.pdf', '')}_translated_${targetLang}.pdf`);
    } catch (error) {
      console.error('Failed to export PDF:', error);
      alert('পিডিএফ এক্সপোর্ট করা যায়নি। ব্রাউজারের প্রিন্ট অপশন বা টেক্সট ডাউনলোড ব্যবহার করুন।');
    } finally {
      setExportingPDF(false);
    }
  };

  // Copy helper
  const handleCopyText = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedTextId(id);
    setTimeout(() => setCopiedTextId(null), 2000);
  };

  // TTS State variables
  const [ttsQueue, setTtsQueue] = useState([]);
  const [ttsIndex, setTtsIndex] = useState(-1);

  const stopTTS = () => {
    window.speechSynthesis.cancel();
    setSpeakingParaId(null);
    setSpeakingMode(null);
    setTtsQueue([]);
    setTtsIndex(-1);
  };

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (soundMenuRef.current && !soundMenuRef.current.contains(event.target)) {
        setShowSoundMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Play next item in TTS queue
  useEffect(() => {
    if (ttsIndex >= 0 && ttsIndex < ttsQueue.length) {
      const item = ttsQueue[ttsIndex];
      
      // Auto page flip for book reading mode
      if (item.page && item.page !== pageNum) {
        isAutoPageFlipRef.current = true;
        setPageNum(item.page);
      }

      setSpeakingParaId(item.id);
      
      const utterance = new SpeechSynthesisUtterance(item.text);
      
      // Set language
      if (targetLang === 'bn') {
        utterance.lang = 'bn-BD';
      } else if (targetLang === 'en') {
        utterance.lang = 'en-US';
      } else {
        utterance.lang = targetLang;
      }

      // Voice selection - extremely robust matching
      const voices = window.speechSynthesis.getVoices();
      let matchingVoice = voices.find(v => v.lang === utterance.lang);
      if (!matchingVoice) {
        matchingVoice = voices.find(v => v.lang.startsWith(targetLang) || v.lang.replace('_', '-').startsWith(targetLang));
      }
      if (!matchingVoice) {
        const langNames = {
          'bn': ['bengali', 'bangla'],
          'en': ['english', 'en-'],
          'es': ['spanish', 'es-'],
          'fr': ['french', 'fr-'],
          'de': ['german', 'de-']
        };
        const queries = langNames[targetLang] || [];
        matchingVoice = voices.find(v => 
          queries.some(q => v.name.toLowerCase().includes(q))
        );
      }
      
      if (matchingVoice) {
        utterance.voice = matchingVoice;
      }

      utterance.onend = () => {
        setTtsIndex(prev => prev + 1);
      };

      utterance.onerror = (e) => {
        console.error("SpeechSynthesis error:", e);
        setTtsIndex(prev => prev + 1); // skip to next
      };

      window.speechSynthesis.speak(utterance);
    } else if (ttsIndex >= ttsQueue.length && ttsQueue.length > 0) {
      // Done playing
      setSpeakingParaId(null);
      setSpeakingMode(null);
      setTtsQueue([]);
      setTtsIndex(-1);
    }
  }, [ttsIndex, ttsQueue, targetLang]);

  // Stop speaking when user changes page, tab, or language
  useEffect(() => {
    if (isAutoPageFlipRef.current) {
      // It was an automatic page flip, so don't stop the speech!
      // Reset the ref for the next flip
      isAutoPageFlipRef.current = false;
      return;
    }

    stopTTS();
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [pageNum, activeTab, targetLang]);

  const handleSpeakText = (text, id) => {
    if (speakingParaId === id) {
      stopTTS();
      return;
    }

    stopTTS();
    setSpeakingMode('single');

    // Create queue with a single item
    setTtsQueue([{ id, text }]);
    // Use setTimeout to ensure previous speak was fully cancelled and state cleaned up
    setTimeout(() => {
      setTtsIndex(0);
    }, 100);
  };

  const handleSpeakPage = () => {
    if (speakingMode === 'page' || speakingMode === 'book') {
      stopTTS();
      return;
    }

    const pageData = getActivePageTranslation();
    if (!pageData || pageData.status !== 'done' || !pageData.paragraphs) return;

    // Create queue of paragraphs for sequential speaking
    const queue = pageData.paragraphs.map(p => ({
      id: p.id,
      text: p.translated || p.text,
      page: pageNum
    }));

    if (queue.length === 0) return;

    stopTTS();
    setSpeakingMode('page');
    setTtsQueue(queue);
    // Use setTimeout to ensure previous speak was fully cancelled and state cleaned up
    setTimeout(() => {
      setTtsIndex(0);
    }, 100);
  };

  const handleSpeakFullBook = () => {
    if (speakingMode === 'book') {
      stopTTS();
      return;
    }

    // Build a queue from all translated pages
    const fullQueue = [];
    for (let p = 1; p <= totalPages; p++) {
      const pageData = pageTranslations[p];
      if (pageData && pageData.status === 'done' && pageData.paragraphs) {
        pageData.paragraphs.forEach(para => {
          fullQueue.push({
            id: para.id,
            text: para.translated || para.text,
            page: p
          });
        });
      }
    }

    if (fullQueue.length === 0) {
      alert("কোনো অনূদিত পৃষ্ঠা পাওয়া যায়নি। অনুগ্রহ করে প্রথমে পৃষ্ঠা অনুবাদ করুন।");
      return;
    }

    stopTTS();
    setSpeakingMode('book');
    setTtsQueue(fullQueue);
    setTimeout(() => {
      setTtsIndex(0);
    }, 100);
  };

  // Render Status
  const getTranslatedPagesCount = () => {
    return Object.values(pageTranslations).filter(p => p.status === 'done').length;
  };

  const getActivePageTranslation = () => {
    return pageTranslations[pageNum];
  };

  return (
    <div className="app-container">
      {/* Top Header Controls */}
      <header className="app-header">
        <div className="header-brand">
          <span className="brand-icon">📚</span>
          <div className="brand-text">
            <h1>PDF ক্যানভাস অনুবাদক</h1>
            <p>PDF Canvas Reader with Live Translation</p>
          </div>
        </div>

        {file && (
          <div className="viewer-controls">
            <button 
              className="control-btn" 
              onClick={() => setPageNum(p => Math.max(1, p - 1))}
              disabled={pageNum <= 1}
              title="পূর্ববর্তী পৃষ্ঠা"
            >
              <ChevronLeft size={20} />
            </button>
            <span className="page-indicator">
              {pageNum} / {totalPages}
            </span>
            <button 
              className="control-btn" 
              onClick={() => setPageNum(p => Math.min(totalPages, p + 1))}
              disabled={pageNum >= totalPages}
              title="পরবর্তী পৃষ্ঠা"
            >
              <ChevronRight size={20} />
            </button>

            <span className="control-divider"></span>

            <button 
              className="control-btn" 
              onClick={() => setZoom(z => Math.max(0.6, z - 0.15))}
              title="জুম আউট"
            >
              <ZoomOut size={18} />
            </button>
            <span className="page-indicator" style={{ minWidth: '55px' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button 
              className="control-btn" 
              onClick={() => setZoom(z => Math.min(2.5, z + 0.15))}
              title="জুম ইন"
            >
              <ZoomIn size={18} />
            </button>

            <span className="control-divider"></span>

            <button 
              className={`control-btn ${overlayMode ? 'active' : ''}`} 
              onClick={() => setOverlayMode(!overlayMode)}
              title={overlayMode ? "মূল পিডিএফ দেখুন" : "অনুবাদিত ক্যানভাস দেখুন"}
            >
              {overlayMode ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>

            <span className="control-divider"></span>

            <div ref={soundMenuRef} className="sound-dropdown-container">
              <button 
                className={`control-btn ${speakingMode === 'page' || speakingMode === 'book' ? 'active' : ''}`} 
                onClick={() => setShowSoundMenu(!showSoundMenu)}
                title="পড়ার কন্ট্রোল ও ভয়েস অপশন"
              >
                {speakingMode === 'page' || speakingMode === 'book' ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>

              {showSoundMenu && (
                <div className="sound-dropdown-menu">
                  <div className="sound-dropdown-header">
                    🔊 পড়ার কন্ট্রোল
                  </div>
                  
                  <button 
                    className="sound-dropdown-item" 
                    onClick={() => {
                      handleSpeakPage();
                      setShowSoundMenu(false);
                    }}
                    disabled={!getActivePageTranslation() || getActivePageTranslation().status !== 'done'}
                  >
                    <span>📄 এই পৃষ্ঠাটি পড়ুন</span>
                  </button>

                  <button 
                    className="sound-dropdown-item" 
                    onClick={() => {
                      handleSpeakFullBook();
                      setShowSoundMenu(false);
                    }}
                  >
                    <span>📚 সম্পূর্ণ বই পড়ুন</span>
                  </button>
                  
                  <div className="sound-dropdown-divider"></div>
                  
                  <div className="sound-dropdown-lang">
                    🗣️ পড়ার ভাষা: <b>{LANGUAGES[targetLang]}</b>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="header-actions">
          {file && (
            <button 
              className="sidebar-btn" 
              style={{ minWidth: 'auto', padding: '8px 12px' }}
              onClick={() => loadPDFFile(null)}
              title="নতুন পিডিএফ ফাইল আপলোড করুন"
            >
              <RotateCcw size={16} />
              <span>রিসেট</span>
            </button>
          )}

          <button 
            className="theme-toggle" 
            onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? 'লাইট থিম' : 'ডার্ক থিম'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="app-workspace">
        {!file ? (
          /* Splash Upload Zone */
          <div className="upload-container">
            <div 
              className={`upload-card ${dragActive ? 'drag-active' : ''}`}
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
            >
              <div className="upload-icon-container">
                <Upload size={36} />
              </div>
              <h2>পিডিএফ ফাইল ড্রপ করুন</h2>
              <p>অথবা ফাইল ব্রাউজ করে লোড করুন (অরিজিনাল লেআউট ও অনুবাদ প্যানেল সহ)</p>
              
              <input 
                type="file" 
                id="pdf-upload-input" 
                accept="application/pdf" 
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    loadPDFFile(e.target.files[0]);
                  }
                }}
                style={{ display: 'none' }}
              />
              <button 
                className="upload-btn"
                onClick={() => document.getElementById('pdf-upload-input').click()}
              >
                ফাইল নির্বাচন করুন
              </button>
              {error && (
                <div style={{ color: 'var(--accent)', marginTop: '20px', fontSize: '0.9rem', fontWeight: 500 }}>
                  ⚠️ {error}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Main Workspace Panels */
          <>
            {/* Left Viewer Panel */}
            <div className="pdf-viewport">
              {loading || ocrLoading ? (
                <div className="loading-overlay">
                  <div className="spinner"></div>
                  <p style={{ textAlign: 'center', marginTop: '10px' }}>
                    {ocrLoading 
                      ? `স্ক্যান করা পিডিএফ সনাক্ত হয়েছে। লেখা এক্সট্র্যাক্ট (OCR) করা হচ্ছে... ${ocrProgress}%` 
                      : 'পিডিএফ ফাইল প্রসেস করা হচ্ছে...'}
                  </p>
                </div>
              ) : (
                <div 
                  className="pdf-page-container" 
                  style={{ 
                    width: `${viewportSize.width}px`, 
                    height: `${viewportSize.height}px` 
                  }}
                >
                  <canvas ref={canvasRef} className="pdf-canvas" />

                  {/* Standard text selection layer (Transparent spans) */}
                  {getActivePageTranslation() && getActivePageTranslation().items && (
                    <div className="pdf-text-layer" style={{ width: `${viewportSize.width}px`, height: `${viewportSize.height}px` }}>
                      {getActivePageTranslation().items.map((item, idx) => {
                        const left = item.x * zoom;
                        const top = (item.y - item.fontSize) * zoom;
                        const w = item.width * zoom;
                        const h = item.fontSize * zoom;
                        
                        return (
                          <span
                            key={idx}
                            style={{
                              left: `${left}px`,
                              top: `${top}px`,
                              width: `${w}px`,
                              height: `${h}px`,
                              fontSize: `${item.fontSize * zoom}px`,
                              fontFamily: 'sans-serif',
                              position: 'absolute',
                              color: 'transparent'
                            }}
                          >
                            {item.str}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Canvas Layout Overlay Translators */}
                  {overlayMode && getActivePageTranslation() && getActivePageTranslation().paragraphs && (
                    <div className="pdf-translation-overlay-layer" style={{ width: `${viewportSize.width}px`, height: `${viewportSize.height}px` }}>
                      {getActivePageTranslation().status === 'loading' ? (
                        <div style={{
                          position: 'absolute',
                          top: 0, left: 0, right: 0, bottom: 0,
                          background: 'rgba(0,0,0,0.4)',
                          backdropFilter: 'blur(3px)',
                          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                          color: '#fff', fontSize: '0.9rem', zIndex: 30
                        }}>
                          <Loader2 className="spinner" style={{ marginBottom: '10px' }} />
                          অনুবাদ লোড হচ্ছে...
                        </div>
                      ) : (
                        getActivePageTranslation().paragraphs.map((para) => {
                          const left = para.bbox.x * zoom;
                          const top = para.bbox.y * zoom;
                          const w = para.bbox.width * zoom;
                          const h = para.bbox.height * zoom;
                          
                          const isHighlighted = hoveredParagraphId === para.id || speakingParaId === para.id;
                          
                          return (
                            <div
                              key={para.id}
                              className={`translation-overlay-block ${isHighlighted ? 'highlighted' : ''}`}
                              style={{
                                left: `${left}px`,
                                top: `${top}px`,
                                width: `${w}px`,
                                height: `${h}px`,
                                fontSize: `${Math.max(para.avgFontSize * zoom * 0.85, 9)}px`
                              }}
                              onMouseEnter={() => setHoveredParagraphId(para.id)}
                              onMouseLeave={() => setHoveredParagraphId(null)}
                              onClick={() => {
                                const sideEl = document.getElementById(`side-para-${para.id}`);
                                if (sideEl) {
                                  sideEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                }
                              }}
                              title="ক্লিক করে সাইড প্যানেলে দেখুন"
                            >
                              <div className="translation-overlay-text">
                                {para.translated || para.text}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Sidebar Translation Panel */}
            <div className="sidebar-panel">
              {/* Target Language & Status Header */}
              <div className="sidebar-header" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', borderBottom: '1px solid var(--border-color)' }}>
                {/* Title */}
                <div className="sidebar-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Globe size={18} style={{ color: 'var(--primary)' }} />
                    অনুবাদ ও কন্ট্রোল প্যানেল
                  </h2>
                </div>

                {/* Configuration: Language & View Mode */}
                <div className="config-row" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <div className="lang-selector-container" style={{ flex: 1.2, height: '38px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>ভাষা:</span>
                    <select 
                      value={targetLang} 
                      onChange={(e) => {
                        setTargetLang(e.target.value);
                        setPageTranslations({}); // Reset cache so it re-translates in new language
                        setTranslatedSelection('');
                      }} 
                      className="lang-select"
                      style={{ width: '100%', fontSize: '0.85rem' }}
                    >
                      {Object.entries(LANGUAGES).map(([code, name]) => (
                        <option key={code} value={code}>{name}</option>
                      ))}
                    </select>
                  </div>

                  <button 
                    className={`sidebar-btn ${overlayMode ? 'primary-btn' : ''}`}
                    style={{ flex: 0.8, height: '38px', padding: '0 8px', fontSize: '0.8rem' }}
                    onClick={() => setOverlayMode(!overlayMode)}
                    title={overlayMode ? "মূল পিডিএফ দেখুন" : "অনুবাদিত পিডিএফ দেখুন"}
                  >
                    {overlayMode ? <BookOpen size={15} /> : <Eye size={15} />}
                    <span>{overlayMode ? "অনূদিত ভিউ" : "মূল ভিউ"}</span>
                  </button>
                </div>

                {/* Translation Actions & Voice Read */}
                <div className="sidebar-actions" style={{ display: 'flex', gap: '8px' }}>
                  {getActivePageTranslation() && getActivePageTranslation().status === 'done' ? (
                    <button 
                      className={`sidebar-btn ${speakingMode === 'page' ? 'active' : ''}`}
                      onClick={handleSpeakPage}
                      style={{ 
                        flex: 1.2,
                        height: '38px',
                        background: speakingMode === 'page' ? 'var(--accent-grad)' : 'var(--success-grad)', 
                        color: '#fff',
                        border: 'none',
                        boxShadow: '0 4px 10px var(--primary-glow)',
                        fontSize: '0.8rem'
                      }}
                    >
                      {speakingMode === 'page' ? <VolumeX size={15} /> : <Volume2 size={15} />}
                      <span>{speakingMode === 'page' ? 'রিড থামান' : 'পৃষ্ঠা রিড করুন'}</span>
                    </button>
                  ) : (
                    <button 
                      className="sidebar-btn primary-btn"
                      onClick={handleTranslatePage}
                      disabled={
                        !getActivePageTranslation() || 
                        getActivePageTranslation().status === 'loading'
                      }
                      style={{ flex: 1.2, height: '38px', fontSize: '0.8rem' }}
                    >
                      {getActivePageTranslation() && getActivePageTranslation().status === 'loading' ? (
                        <>
                          <Loader2 size={15} className="spinner" />
                          অনুবাদ হচ্ছে...
                        </>
                      ) : (
                        <>
                          <Sparkles size={15} />
                          পৃষ্ঠা অনুবাদ করুন
                        </>
                      )}
                    </button>
                  )}

                  <button 
                    className="sidebar-btn"
                    onClick={handleTranslateFullDocument}
                    disabled={bulkTranslating}
                    style={{ flex: 0.8, height: '38px', fontSize: '0.8rem' }}
                  >
                    {bulkTranslating ? (
                      <>
                        <Loader2 size={15} className="spinner" />
                        অনুবাদ হচ্ছে...
                      </>
                    ) : (
                      <>
                        <BookOpen size={15} />
                        সব পৃষ্ঠা অনুবাদ
                      </>
                    )}
                  </button>
                </div>

                {/* Progress bar */}
                <div className="progress-bar-container" style={{ padding: '8px 12px', background: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  <div className="progress-label" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '4px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    <span>অনুবাদ প্রগতি (Progress)</span>
                    <span>{getTranslatedPagesCount()} / {totalPages} পৃষ্ঠা অনূদিত</span>
                  </div>
                  <div className="progress-track" style={{ height: '4px', background: 'rgba(255, 255, 255, 0.05)', borderRadius: '2px', overflow: 'hidden' }}>
                    <div 
                      className="progress-fill" 
                      style={{ height: '100%', width: `${(getTranslatedPagesCount() / totalPages) * 100}%`, background: 'var(--primary-grad)', borderRadius: '2px', transition: 'width 0.3s ease' }}
                    ></div>
                  </div>
                </div>

                {/* Download Actions */}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button 
                    className="sidebar-btn" 
                    style={{ flex: 1, height: '38px', fontSize: '0.8rem' }}
                    onClick={handleDownloadText}
                    disabled={getTranslatedPagesCount() === 0 || exportingText}
                  >
                    {exportingText ? <Loader2 size={15} className="spinner" /> : <FileText size={15} />}
                    <span>ডাউনলোড (Text)</span>
                  </button>
                  <button 
                    className="sidebar-btn" 
                    style={{ flex: 1, height: '38px', fontSize: '0.8rem', background: getTranslatedPagesCount() > 0 ? 'var(--primary-grad)' : 'var(--bg-card)', color: getTranslatedPagesCount() > 0 ? '#fff' : 'var(--text-main)', border: getTranslatedPagesCount() > 0 ? 'none' : '1px solid var(--border-color)' }}
                    onClick={handleDownloadPDF}
                    disabled={getTranslatedPagesCount() === 0 || exportingPDF}
                  >
                    {exportingPDF ? <Loader2 size={15} className="spinner" /> : <Download size={15} />}
                    <span>ডাউনলোড (PDF)</span>
                  </button>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="sidebar-tabs">
                <button 
                  className={`tab-btn ${activeTab === 'live' ? 'active' : ''}`}
                  onClick={() => setActiveTab('live')}
                >
                  লাইভ সিলেকশন
                </button>
                <button 
                  className={`tab-btn ${activeTab === 'doc' ? 'active' : ''}`}
                  onClick={() => setActiveTab('doc')}
                >
                  ভার্চুয়াল রিডিং ভিউ
                </button>
              </div>

              {/* Sidebar Content Body */}
              <div className="sidebar-body">
                {activeTab === 'live' ? (
                  /* TAB 1: Live Selection translation content */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div className={`selection-box ${selectedText ? 'active' : ''}`}>
                      <div className="box-title">
                        <span>🔍 সিলেক্টেড টেক্সট</span>
                      </div>
                      
                      {selectedText ? (
                        <div className="text-comparison">
                          <div className="text-block-orig">{selectedText}</div>
                          <div className="text-block-trans">
                            {selectionTranslating ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)' }}>
                                <Loader2 size={14} className="spinner" />
                                অনুবাদ করা হচ্ছে...
                              </div>
                            ) : (
                              translatedSelection || "অনুবাদ প্রস্তুত হচ্ছে..."
                            )}
                          </div>
                          
                          {!selectionTranslating && translatedSelection && (
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                              <button 
                                className="sidebar-btn" 
                                style={{ minWidth: 'auto', padding: '4px 8px', fontSize: '0.75rem' }}
                                onClick={() => handleSpeakText(translatedSelection, 'selection')}
                                title="শুনুন"
                              >
                                {speakingParaId === 'selection' ? <VolumeX size={12} /> : <Volume2 size={12} />}
                                <span>{speakingParaId === 'selection' ? 'থামুন' : 'শুনুন'}</span>
                              </button>
                              <button 
                                className="sidebar-btn" 
                                style={{ minWidth: 'auto', padding: '4px 8px', fontSize: '0.75rem' }}
                                onClick={() => handleCopyText(translatedSelection, 'selection')}
                              >
                                {copiedTextId === 'selection' ? <Check size={12} /> : <Copy size={12} />}
                                <span>{copiedTextId === 'selection' ? 'কপি হয়েছে' : 'কপি করুন'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '10px 0' }}>
                          পিডিএফ থেকে যেকোনো লাইনের লেখা মাউস দিয়ে সিলেক্ট করুন, সাথে সাথে তার অনুবাদ এখানে দেখতে পাবেন।
                        </p>
                      )}
                    </div>

                    <div className="selection-box">
                      <div className="box-title">
                        <span>💡 শর্টকাট টিপস</span>
                      </div>
                      <ul style={{ color: 'var(--text-muted)', fontSize: '0.85rem', paddingLeft: '16px', lineHeight: '1.6' }}>
                        <li>পিডিএফ এর মূল লেআউটে অনুবাদ দেখতে ওপরের হেডার থেকে <b>চোখ আইকনে (<Eye size={14} style={{ display: 'inline', verticalAlign: 'middle' }} />)</b> ক্লিক করুন।</li>
                        <li>সম্পূর্ণ ডকুমেন্ট বা সিঙ্গেল পেজ অনুবাদ করতে ওপরের বাটন ব্যবহার করুন।</li>
                        <li>ডাউনলোড প্যানেল ব্যবহার করতে <b>ভার্চুয়াল রিডিং ভিউ</b> ট্যাবে যান।</li>
                      </ul>
                    </div>
                  </div>
                ) : (
                  /* TAB 2: Full Document Reader Panel */
                  <div className="doc-translation-container">
                    {/* Page Reader */}
                    <div className="translated-page-scroll">
                      <div className="box-title" style={{ margin: '8px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <span>📖 অনুবাদ প্যানেল (পৃষ্ঠা {pageNum})</span>
                        {getActivePageTranslation() && getActivePageTranslation().status === 'done' && (
                          <button
                            className="sidebar-btn"
                            style={{ minWidth: 'auto', padding: '2px 8px', fontSize: '0.7rem' }}
                            onClick={handleSpeakPage}
                            title="সম্পূর্ণ পৃষ্ঠা শুনুন"
                          >
                            {speakingParaId === 'page' ? <VolumeX size={12} /> : <Volume2 size={12} />}
                            <span>{speakingParaId === 'page' ? 'পৃষ্ঠা থামুন' : 'পৃষ্ঠা শুনুন'}</span>
                          </button>
                        )}
                      </div>

                      {getActivePageTranslation() && getActivePageTranslation().status === 'done' && getActivePageTranslation().paragraphs ? (
                        getActivePageTranslation().paragraphs.map((para, idx) => {
                          const isHighlighted = hoveredParagraphId === para.id || speakingParaId === para.id;
                          
                          return (
                            <div 
                              key={para.id} 
                              id={`side-para-${para.id}`}
                              className={`translated-paragraph-item ${isHighlighted ? 'highlighted' : ''}`}
                              onMouseEnter={() => setHoveredParagraphId(para.id)}
                              onMouseLeave={() => setHoveredParagraphId(null)}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                <span className="translated-paragraph-num">অনুচ্ছেদ {idx + 1}</span>
                                <div style={{ display: 'flex', gap: '4px' }}>
                                  <button 
                                    className="control-btn" 
                                    style={{ width: '24px', height: '24px' }}
                                    onClick={() => handleSpeakText(para.translated || para.text, para.id)}
                                    title="শুনুন"
                                  >
                                    {speakingParaId === para.id ? <VolumeX size={12} style={{ color: 'var(--accent)' }} /> : <Volume2 size={12} />}
                                  </button>
                                  <button 
                                    className="control-btn" 
                                    style={{ width: '24px', height: '24px' }}
                                    onClick={() => handleCopyText(para.translated || para.text, para.id)}
                                    title="কপি করুন"
                                  >
                                    {copiedTextId === para.id ? <Check size={12} style={{ color: 'var(--success)' }} /> : <Copy size={12} />}
                                  </button>
                                </div>
                              </div>
                              <p className="translated-paragraph-text">{para.translated || para.text}</p>
                            </div>
                          );
                        })
                      ) : getActivePageTranslation() && getActivePageTranslation().status === 'loading' ? (
                        <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                          <Loader2 className="spinner" style={{ margin: '0 auto 12px' }} />
                          পৃষ্ঠার লেখা অনুবাদ করা হচ্ছে...
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '40px 20px', border: '1px dashed var(--border-color)', borderRadius: '12px', color: 'var(--text-muted)' }}>
                          <p style={{ fontSize: '0.9rem', marginBottom: '14px' }}>এই পৃষ্ঠাটি এখনও অনুবাদ করা হয়নি।</p>
                          <button 
                            className="upload-btn" 
                            style={{ padding: '8px 18px', fontSize: '0.85rem' }}
                            onClick={handleTranslatePage}
                          >
                            অনুবাদ শুরু করুন
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {/* Hidden compilation layout for multi-page translated PDF Download */}
      {file && (
        <div id="pdf-print-container" style={{ display: 'none' }}>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(pNumber => {
            const pageTrans = pageTranslations[pNumber];
            return (
              <div 
                key={pNumber} 
                className="print-page" 
                style={{ 
                  width: '210mm', 
                  height: '297mm', 
                  padding: '20mm', 
                  boxSizing: 'border-box',
                  backgroundColor: '#ffffff',
                  color: '#000000',
                  position: 'relative'
                }}
              >
                <div style={{ borderBottom: '1px solid #ccc', paddingBottom: '10px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between' }}>
                  <h2 style={{ fontSize: '1.25rem', margin: 0 }}>{file.name} - পৃষ্ঠা {pNumber}</h2>
                  <span style={{ fontSize: '0.85rem', color: '#666' }}>অনূদিত সংস্করণ ({LANGUAGES[targetLang]})</span>
                </div>
                
                {pageTrans && pageTrans.status === 'done' && pageTrans.paragraphs ? (
                  pageTrans.paragraphs.map((para, idx) => (
                    <p 
                      key={idx} 
                      className="print-paragraph" 
                      style={{ 
                        marginBottom: '14px', 
                        fontSize: '1rem', 
                        lineHeight: '1.6', 
                        textAlign: 'justify' 
                      }}
                    >
                      {para.translated}
                    </p>
                  ))
                ) : (
                  <p style={{ fontStyle: 'italic', color: '#666', marginTop: '40px' }}>
                    [এই পৃষ্ঠাটি অনূদিত ফাইলে অন্তর্ভুক্ত করা হয়নি - অনুবাদের অনুরোধ করা হয়নি]
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
