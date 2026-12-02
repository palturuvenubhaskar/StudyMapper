import Tesseract from 'tesseract.js';
import { extractTextWithMirage, isMirageSupported } from './mirageService';

export const extractTextFromImage = async (imageFile, onProgress, { preferMirage = false } = {}) => {
  if (preferMirage && isMirageSupported()) {
    try {
      const mirageText = await extractTextWithMirage(imageFile, onProgress);
      if (mirageText && mirageText.trim().length > 0) {
        return mirageText;
      }
    } catch (err) {
      console.warn('Mirage local OCR failed, falling back to Tesseract:', err);
    }
  }

  try {
    const result = await Tesseract.recognize(
      imageFile,
      'eng',
      {
        logger: (m) => {
          if (onProgress && m.status === 'recognizing text') {
            onProgress(Math.round(m.progress * 100));
          }
        },
      }
    );
    const text = result.data?.text || '';
    if (text.trim().length > 0) {
      return text;
    }
  } catch (error) {
    console.warn('Tesseract OCR error, trying Mirage fallback:', error);
  }

  if (!preferMirage && isMirageSupported()) {
    try {
      const mirageText = await extractTextWithMirage(imageFile, onProgress);
      if (mirageText && mirageText.trim().length > 0) {
        return mirageText;
      }
    } catch (err) {
      console.error('Mirage OCR fallback failed:', err);
    }
  }

  throw new Error('Failed to extract text from image. Please try a clearer image.');
};
