import { Request, Response } from 'express';
import { InterviewSessionModel } from '../models/InterviewSessionModel';
import { UserModel } from '../models/UserModel';
import { v4 as uuidv4 } from 'uuid';
import Groq from 'groq-sdk';
import { normalizeInterviewConfig } from '../utils';

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

class SessionController {
  // Create a new interview session
  public async createSession(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        res.status(401).json({ error: 'Authorization required' });
        return;
      }

      const config = normalizeInterviewConfig(req.body);
      const { interviewFocus, technology, role, keyFocusArea, difficulty, numberOfQuestions } = config;

      if (!interviewFocus || !technology) {
        res.status(400).json({ error: 'interviewFocus and technology are required' });
        return;
      }

      const sessionId = uuidv4();

      const session = new InterviewSessionModel({
        sessionId,
        userId,
        role,
        keyFocusArea,
        interviewFocus,
        technology,
        difficulty: difficulty || 'Intermediate',
        totalQuestions: numberOfQuestions,
        status: 'active',
        questionsAnswers: []
      });

      await session.save();

      res.status(201).json({
        success: true,
        sessionId: session.sessionId,
        message: 'Interview session created'
      });
    } catch (error) {
      console.error('Error creating session:', error);
      res.status(500).json({ error: 'Failed to create interview session' });
    }
  }

  // Get a single session by ID
  public async getSession(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        res.status(401).json({ error: 'Authorization required' });
        return;
      }

      const { id } = req.params;

      const session = await InterviewSessionModel.findOne({ sessionId: id });

      if (!session) {
        res.status(404).json({ error: 'Interview session not found' });
        return;
      }

      if (session.userId !== userId) {
        res.status(403).json({ error: 'You can only access your own interview sessions' });
        return;
      }

      res.json({
        success: true,
        data: session
      });
    } catch (error) {
      console.error('Error retrieving session:', error);
      res.status(500).json({ error: 'Failed to retrieve interview session' });
    }
  }

  // Get all sessions for a user
  public async getUserSessions(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        res.status(401).json({ error: 'Authorization required' });
        return;
      }

      const { userId: routeUserId } = req.params;

      if (routeUserId !== userId) {
        res.status(403).json({ error: 'You can only access your own interview history' });
        return;
      }

      const sessions = await InterviewSessionModel.find({ userId: routeUserId }).sort({ createdAt: -1 });

      res.json({
        success: true,
        data: sessions
      });
    } catch (error) {
      console.error('Error retrieving user sessions:', error);
      res.status(500).json({ error: 'Failed to retrieve interview history' });
    }
  }

  // Delete a single interview session
  public async deleteSession(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        res.status(401).json({ error: 'Authorization required' });
        return;
      }

      const { id } = req.params;
      const session = await InterviewSessionModel.findOne({ sessionId: id });

      if (!session) {
        res.status(404).json({ error: 'Interview session not found' });
        return;
      }

      if (session.userId !== userId) {
        res.status(403).json({ error: 'You can only delete your own interview sessions' });
        return;
      }

      await InterviewSessionModel.deleteOne({ sessionId: id, userId });

      res.json({
        success: true,
        message: 'Interview session deleted'
      });
    } catch (error) {
      console.error('Error deleting session:', error);
      res.status(500).json({ error: 'Failed to delete interview session' });
    }
  }

  // Complete an interview session and generate feedback
  public async completeSession(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.uid;
      if (!userId) {
        res.status(401).json({ error: 'Authorization required' });
        return;
      }

      const { id } = req.params;
      const { questionsAnswers, messages } = req.body;

      const session = await InterviewSessionModel.findOne({ sessionId: id });

      if (!session) {
        res.status(404).json({ error: 'Interview session not found' });
        return;
      }

      if (session.userId !== userId) {
        res.status(403).json({ error: 'You can only complete your own interview sessions' });
        return;
      }

      if (session.status === 'completed' && typeof session.overallScore === 'number') {
        res.status(400).json({ error: 'Interview already completed' });
        return;
      }

      // Update questions and answers if provided
      if (questionsAnswers && Array.isArray(questionsAnswers)) {
        session.questionsAnswers = questionsAnswers;
      }
      if (messages && Array.isArray(messages)) {
        session.messages = messages;
      }

      // Generate feedback using Groq
      const feedbackPrompt = this.buildFeedbackPrompt(
        session.interviewFocus || session.role || '',
        session.technology || session.keyFocusArea || '',
        session.difficulty,
        session.questionsAnswers
      );

      try {
        const feedbackCompletion = await groq.chat.completions.create({
          messages: [
            {
              role: 'user',
              content: feedbackPrompt
            }
          ],
          model: 'openai/gpt-oss-120b'
        });

        const feedbackText = feedbackCompletion.choices[0]?.message?.content || '';
        const { score: parsedScore, scores, summary, strengths, weaknesses, questionFeedback } = this.parseFeedback(feedbackText);

        const computedScores = scores || {
          technical: parsedScore / 10,
          communication: parsedScore / 10,
          problemSolving: parsedScore / 10,
          confidence: parsedScore / 10,
          systemDesign: parsedScore / 10
        };

        // Ensure overall score is the average of all 5 fields
        const calculatedOverall = Math.round(
          ((computedScores.technical + computedScores.communication + computedScores.problemSolving + computedScores.confidence + computedScores.systemDesign) / 5) * 10
        );

        session.overallScore = calculatedOverall;
        session.scores = computedScores;
        session.summary = summary;
        session.strengths = strengths;
        session.weaknesses = weaknesses;

        if (questionFeedback && Array.isArray(questionFeedback)) {
          session.questionsAnswers.forEach((qa, idx) => {
            const qf = questionFeedback[idx];
            if (qf) {
              qa.score = qf.score;
              qa.summary = qf.summary;
              qa.feedback = qf.detailedFeedback;
            }
          });
        }
      } catch (groqError) {
        console.error('Error generating feedback:', groqError);
        // Continue without AI feedback - use basic scoring
        const basicScore = this.calculateBasicScore(session.questionsAnswers);
        session.overallScore = basicScore;
        session.scores = {
          technical: basicScore / 10,
          communication: basicScore / 10,
          problemSolving: basicScore / 10,
          confidence: basicScore / 10,
          systemDesign: basicScore / 10
        };
        session.summary = `Interview completed with ${session.questionsAnswers.length} questions answered.`;
        session.strengths = ['Completed interview'];
        session.weaknesses = [];

        session.questionsAnswers.forEach((qa) => {
          const answerLength = (qa.answer || '').split(' ').length;
          const score = Math.min(10, Math.max(4, Math.round((answerLength / 20) * 10)));
          qa.score = score;
          qa.summary = 'Basic length-based score';
          qa.feedback = qa.answer ? 'Your answer was recorded. Detailed AI feedback is unavailable at this time.' : 'No answer provided.';
        });
      }

      session.status = 'completed';
      session.completedAt = new Date();
      await session.save();

      // Update User Streak
      if (!session.userId.startsWith('guest-')) {
        try {
          const completedSessions = await InterviewSessionModel.find({
            userId: session.userId,
            status: 'completed'
          });

          if (completedSessions.length > 0) {
            const dates = completedSessions
              .filter((s: any) => s.completedAt || s.createdAt)
              .map((s: any) => {
                const d = new Date(s.completedAt || s.createdAt);
                return d.toISOString().split('T')[0];
              });

            const uniqueDates = [...new Set(dates)].sort((a, b) => b.localeCompare(a));

            let currentStreak = 0;
            if (uniqueDates.length > 0) {
              const todayStr = new Date().toISOString().split('T')[0];
              const yesterdayDate = new Date();
              yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
              const yesterdayStr = yesterdayDate.toISOString().split('T')[0];

              let expectedDateStr = todayStr;

              if (uniqueDates[0] === todayStr) {
                currentStreak = 1;
                expectedDateStr = yesterdayStr;
              } else if (uniqueDates[0] === yesterdayStr) {
                currentStreak = 1;
                const dObj = new Date(yesterdayStr);
                dObj.setUTCDate(dObj.getUTCDate() - 1);
                expectedDateStr = dObj.toISOString().split('T')[0];
              }

              if (currentStreak > 0) {
                for (let i = 1; i < uniqueDates.length; i++) {
                  if (uniqueDates[i] === expectedDateStr) {
                    currentStreak++;
                    const dObj = new Date(expectedDateStr);
                    dObj.setUTCDate(dObj.getUTCDate() - 1);
                    expectedDateStr = dObj.toISOString().split('T')[0];
                  } else {
                    break;
                  }
                }
              }
            }

            const user = await UserModel.findOne({ userId: session.userId });
            if (user) {
              user.currentStreak = currentStreak;
              if (currentStreak > (user.longestStreak || 0)) {
                user.longestStreak = currentStreak;
              }
              user.totalInterviews = completedSessions.length;
              await user.save();
            }
          }
        } catch (streakError) {
          console.error('Error updating user streak:', streakError);
        }
      }

      res.json({
        success: true,
        message: 'Interview completed successfully',
        sessionId: session.sessionId,
        score: session.overallScore
      });
    } catch (error) {
      console.error('Error completing session:', error);
      res.status(500).json({ error: 'Failed to complete interview session' });
    }
  }

  // Helper: Build feedback prompt for Groq
  private buildFeedbackPrompt(
    interviewFocus: string,
    technology: string,
    difficulty: string,
    questionsAnswers: any[]
  ): string {
    const qa = questionsAnswers
      .map(
        (qa, idx) =>
          `Q${idx + 1}: ${qa.question}\nA${idx + 1}: ${qa.answer}`
      )
      .join('\n\n');

    return `You are an expert technical interviewer evaluating an interview transcript.

Interview Details:
- Interview Focus: ${interviewFocus}
- Technology: ${technology}
The selected interview focus and technology represent the candidate's chosen technical area. Generate feedback specifically for these topics.
- Difficulty Level: ${difficulty}

Interview Transcript:
${qa}

Please evaluate this interview and provide feedback in the following JSON format:
{
  "score": <number 0-100, average of the 5 scores below multiplied by 10>,
  "scores": {
    "technical": <number 0-10, evaluate based on technical accuracy>,
    "communication": <number 0-10, evaluate based on clarity>,
    "problemSolving": <number 0-10, evaluate based on approach>,
    "confidence": <number 0-10, evaluate based on tone>,
    "systemDesign": <number 0-10, evaluate based on architecture>
  },
  "summary": "<one paragraph summary>",
  "strengths": ["<strength 1>", "<strength 2>", ...],
  "weaknesses": ["<weakness 1>", "<weakness 2>", ...],
  "questionFeedback": [
    {
      "score": <number 0-10, uniquely evaluate THIS specific answer's quality>,
      "summary": "<short summary of THIS specific answer>",
      "detailedFeedback": "<detailed constructive feedback for THIS specific answer>"
    }
  ]
}

Ensure the questionFeedback array contains one object for each question-answer pair in the exact order they were asked. IMPORTANT: Do NOT give every question the exact same score. Evaluate each answer individually on its own merit.
Provide ONLY the JSON response, no additional text.`;
  }

  // Helper: Parse feedback JSON from Groq response
  private parseFeedback(feedbackText: string): any {
    try {
      // Try to extract JSON from the response
      const jsonMatch = feedbackText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      console.error('Error parsing feedback JSON:', error);
    }

    // Fallback if parsing fails
    return {
      score: 75,
      scores: {
        technical: 7.5,
        communication: 7.5,
        problemSolving: 7.5,
        confidence: 7.5,
        systemDesign: 7.5
      },
      summary: feedbackText || 'Interview completed',
      strengths: ['Answered all questions'],
      weaknesses: [],
      questionFeedback: []
    };
  }

  // Helper: Calculate basic score if AI feedback fails
  private calculateBasicScore(questionsAnswers: any[]): number {
    if (!questionsAnswers.length) return 0;

    let totalScore = 0;
    let count = 0;

    questionsAnswers.forEach((qa) => {
      // Rough heuristic: longer answers tend to be more thoughtful
      const answerLength = (qa.answer || '').split(' ').length;
      const score = Math.min(100, Math.max(40, (answerLength / 20) * 100));
      totalScore += score;
      count++;
    });

    return Math.round(totalScore / count);
  }
}

export default new SessionController();
