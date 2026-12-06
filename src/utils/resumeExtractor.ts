import fs from 'fs/promises';
import path from 'path';
import mammoth from 'mammoth';
import {
  RESUME_MAX_SIZE_BYTES,
  RESUME_STORAGE_DIR,
  isPdfBuffer,
} from './resumeUpload';

export class ResumeExtractionError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 422) {
    super(message);
    this.name = 'ResumeExtractionError';
    this.statusCode = statusCode;
  }
}

type SupportedResumeFormat = 'pdf' | 'docx';

const MAX_RESUME_CONTEXT_CHARS = 25000;

const isDocxBuffer = (buffer: Buffer): boolean => {
  // DOCX files are ZIP archives starting with PK\x03\x04 and containing word/document.xml
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    return false;
  }

  return buffer.includes(Buffer.from('word/document.xml'));
};

const detectResumeFormat = (buffer: Buffer): SupportedResumeFormat => {
  if (isPdfBuffer(buffer)) {
    return 'pdf';
  }
  if (isDocxBuffer(buffer)) {
    return 'docx';
  }
  throw new ResumeExtractionError(
    'Unsupported resume file format. Please upload a valid PDF or DOCX document.',
    415
  );
};

const isWithinResumeStorage = (filePath: string): boolean => {
  const resolvedStorageDir = path.resolve(RESUME_STORAGE_DIR) + path.sep;
  const resolvedFilePath = path.resolve(filePath);
  return resolvedFilePath.startsWith(resolvedStorageDir);
};

const normalizeExtractedText = (rawText: string): string => {
  const cleaned = rawText
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length > MAX_RESUME_CONTEXT_CHARS) {
    return cleaned.slice(0, MAX_RESUME_CONTEXT_CHARS).trim();
  }

  return cleaned;
};

const extractTextFromPdf = async (buffer: Buffer): Promise<string> => {
  // Use require for CommonJS compatibility with TypeScript 4.4
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PDFParse } = require('pdf-parse') as {
    PDFParse: new (options: { data: Buffer }) => {
      getText: () => Promise<{ text?: string }>;
      destroy: () => Promise<void>;
    };
  };

  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result?.text || '';
  } catch (error: any) {
    const message = String(error?.message || '').toLowerCase();
    const name = String(error?.name || '').toLowerCase();

    if (name.includes('password') || message.includes('password') || message.includes('encrypted')) {
      throw new ResumeExtractionError(
        'Your resume PDF is password-protected. Please upload an unlocked PDF or DOCX file.',
        422
      );
    }

    throw new ResumeExtractionError(
      'Unable to read your resume PDF. The file may be corrupted or unsupported.',
      422
    );
  } finally {
    await parser.destroy().catch(() => undefined);
  }
};

const extractTextFromDocx = async (buffer: Buffer): Promise<string> => {
  try {
    const result = await mammoth.extractRawText({ buffer });
    return result?.value || '';
  } catch {
    throw new ResumeExtractionError(
      'Unable to read your resume DOCX file. The file may be corrupted or unsupported.',
      422
    );
  }
};

export const extractResumeTextFromFile = async (
  storagePath: string
): Promise<string> => {
  if (!storagePath || !isWithinResumeStorage(storagePath)) {
    throw new ResumeExtractionError(
      'Your uploaded resume could not be located. Please re-upload it in your profile.',
      404
    );
  }

  let buffer: Buffer;
  try {
    const stats = await fs.stat(storagePath);
    if (!stats.isFile() || stats.size === 0) {
      throw new ResumeExtractionError(
        'Your uploaded resume file is empty. Please upload a valid resume in your profile.',
        422
      );
    }
    if (stats.size > RESUME_MAX_SIZE_BYTES) {
      throw new ResumeExtractionError(
        'Your uploaded resume exceeds the 5 MB size limit.',
        413
      );
    }
    buffer = await fs.readFile(storagePath);
  } catch (error) {
    if (error instanceof ResumeExtractionError) {
      throw error;
    }
    throw new ResumeExtractionError(
      'Your uploaded resume file could not be retrieved. Please re-upload it in your profile.',
      404
    );
  }

  const format = detectResumeFormat(buffer);
  const rawText =
    format === 'pdf'
      ? await extractTextFromPdf(buffer)
      : await extractTextFromDocx(buffer);

  const normalizedText = normalizeExtractedText(rawText);
  if (!normalizedText) {
    throw new ResumeExtractionError(
      'No readable text could be extracted from your resume. Please upload a text-based PDF or DOCX file.',
      422
    );
  }

  return normalizedText;
};
