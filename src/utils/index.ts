import { Request, Response, NextFunction } from 'express';

export type InterviewType = 'topic' | 'resume';

export interface NormalizedInterviewConfig {
  interviewType: InterviewType;
  interviewFocus: string;
  technology: string;
  role: string;
  keyFocusArea: string;
  difficulty: string;
  numberOfQuestions: number;
  isQuestionCountValid: boolean;
  userId?: string;
}

const DEFAULT_TOPIC_QUESTIONS = 3;
const DEFAULT_RESUME_QUESTIONS = 3;
export const MIN_NUMBER_OF_QUESTIONS = 1;
export const MAX_NUMBER_OF_QUESTIONS = 10;

const parseNumberOfQuestions = (
  value: any,
  defaultCount: number
): { count: number; isValid: boolean } => {
  if (value === undefined || value === null || value === '') {
    return { count: defaultCount, isValid: true };
  }

  const parsedValue = typeof value === 'number' ? value : Number(String(value).trim());

  if (
    !Number.isInteger(parsedValue) ||
    parsedValue < MIN_NUMBER_OF_QUESTIONS ||
    parsedValue > MAX_NUMBER_OF_QUESTIONS
  ) {
    return { count: defaultCount, isValid: false };
  }

  return { count: parsedValue, isValid: true };
};

export const normalizeInterviewConfig = (body: any = {}): NormalizedInterviewConfig => {
  const interviewType: InterviewType = body.interviewType === 'resume' ? 'resume' : 'topic';
  const defaultCount =
    interviewType === 'resume' ? DEFAULT_RESUME_QUESTIONS : DEFAULT_TOPIC_QUESTIONS;
  const { count, isValid } = parseNumberOfQuestions(body.numberOfQuestions, defaultCount);

  const interviewFocus = String(body.interviewFocus ?? body.jobRole ?? body.role ?? '').trim();
  const technology = String(body.technology ?? body.keyFocus ?? body.keyFocusArea ?? '').trim();

  return {
    interviewType,
    interviewFocus,
    technology,
    role: interviewFocus,
    keyFocusArea: technology,
    difficulty: String(body.difficulty ?? 'Intermediate').trim() || 'Intermediate',
    numberOfQuestions: count,
    isQuestionCountValid: isValid,
    userId: body.userId,
  };
};

export const logRequest = (req: Request, res: Response, next: NextFunction) => {
  console.log(`${req.method} ${req.url}`);
  next();
};

export const formatResponse = (data: any) => {
  return {
    success: true,
    data,
  };
};