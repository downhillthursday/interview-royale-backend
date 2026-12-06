import express from 'express';
import cors from 'cors';
import { json } from 'body-parser';
import path from 'path';
import fs from 'fs';
import helmet from 'helmet';
import { setInterviewRoutes } from './routes/interviewRoutes';
import { setResultsRoutes } from './routes/resultsRoutes';
import { setSessionRoutes } from './routes/sessionRoutes';
import { setBugReportRoutes } from './routes/bugReportRoutes';
import { setResumeRoutes } from './routes/resumeRoutes';
import { setHealthRoutes } from './routes/healthRoutes';
import userRoutes from './routes/userRoutes';
import errorHandler from './middleware/errorHandler';

const app = express();
const uploadsPath = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}

app.disable('x-powered-by');
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const configuredOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const defaultOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  'http://localhost:5000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5000',
];
const allowedOriginsSet = new Set([...defaultOrigins, ...configuredOrigins]);

const isOriginAllowed = (origin: string): boolean => {
  const normalized = origin.replace(/\/+$/, '');
  if (allowedOriginsSet.has(normalized)) return true;
  // Allow any localhost and 127.0.0.1 port for local development
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized);
};

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin || isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-user-id'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use('/uploads', express.static(uploadsPath));
app.use(json({ limit: '1mb' }));

app.get('/', (_, res) => {
  res.send('Interview Royale Backend Running');
});

const apiRouter = express.Router();
setHealthRoutes(apiRouter);
setInterviewRoutes(apiRouter);
setResultsRoutes(apiRouter);
setSessionRoutes(apiRouter);
setBugReportRoutes(apiRouter);
setResumeRoutes(apiRouter);

app.use('/api', apiRouter);
app.use('/api/users', userRoutes);
app.use(errorHandler);

export default app;