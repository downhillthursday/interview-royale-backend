# Interview Royale Backend

This is the backend service for **Interview Buddy** (also known as Mock Interview AI). It provides the core API for managing mock interviews, handling AI integrations, processing file uploads, and securely interacting with the database.

## 🚀 Tech Stack

- **Runtime**: [Node.js](https://nodejs.org/) & [TypeScript](https://www.typescriptlang.org/)
- **Framework**: [Express.js](https://expressjs.com/)
- **Database**: [MongoDB](https://www.mongodb.com/) (via [Mongoose](https://mongoosejs.com/))
- **Authentication**: [Firebase Admin SDK](https://firebase.google.com/docs/admin/setup)
- **AI Integration**: [Groq SDK](https://console.groq.com/docs/quickstart) for fast LLM inference
- **File Uploads**: [Multer](https://github.com/expressjs/multer)
- **Security & Utilities**: `helmet`, `cors`, `express-rate-limit`, `dotenv`, `uuid`

## 📂 Project Structure

- `src/` - Application source code.
  - `controllers/` - Request handlers (e.g., sessions, interviews).
  - `models/` - Mongoose database schemas.
  - `server.ts` - Main entry point to bootstrap the Express app.
- `uploads/` / `private_uploads/` - Local storage directories for uploaded files (e.g. resumes).

## 🛠️ Getting Started

### Prerequisites

- **Node.js** (v16+ recommended)
- **npm** (or your preferred package manager)
- **MongoDB** (Local instance or MongoDB Atlas URI)

### Installation

1. **Clone the repository** (or navigate to the backend directory):
   ```bash
   cd interview-royale-backend
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Environment Setup**:
   Create a `.env` file in the root directory and configure your environment variables:
   ```env
   PORT=3000
   MONGODB_URI=your_mongodb_connection_string
   GROQ_API_KEY=your_groq_api_key
   # Add Firebase Admin SDK credentials if required
   ```

### Development

To start the development server with hot-reloading (`ts-node-dev`):
```bash
npm run dev
```

### Build for Production

To compile the TypeScript code into JavaScript:
```bash
npm run build
```

To start the production server:
```bash
npm run start
```

## 🔌 API Endpoints

The backend exposes a REST API with the following key routes (all prefixed with `/api` unless otherwise noted):

- **Health Check**: `/api/health`
- **Interviews**: `/api/interview` (GET, POST)
- **Interview Results**: `/api/results` (GET, POST)
- **Sessions**: `/api/session`
- **User Management**: `/api/users`
- **Resumes**: `/api/resume`
- **Bug Reports**: `/api/bug-report`

## ✨ Core Features

- **Session & Interview Management**: Endpoints to create, update, and manage mock interview sessions.
- **AI-Powered Feedback**: Integrates with Groq for real-time, high-performance AI responses and feedback generation.
- **Secure File Handling**: Uses Multer to safely process and store user uploads (like resumes or audio).
- **Robust Security**: Protected with `helmet` for HTTP headers, `cors` for cross-origin requests, and rate limiting to prevent abuse.