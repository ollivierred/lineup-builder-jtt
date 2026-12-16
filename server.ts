import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { extractBearerToken, verifyFirebaseIdToken } from './server/firebaseIdToken.ts';
import { parseTennisLinkScreenshotOcr } from './server/tennisLinkOcr.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const isProd = process.env.NODE_ENV === 'production';

let firebaseProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
if (!firebaseProjectId) {
  try {
    const rawCfg = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsedCfg = JSON.parse(rawCfg) as { projectId?: unknown };
    if (typeof parsedCfg.projectId === 'string') {
      firebaseProjectId = parsedCfg.projectId.trim();
    }
  } catch {
    firebaseProjectId = '';
  }
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 40;

function matchesImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

const rateLimitStore = new Map<string, number[]>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (rateLimitStore.size > 500) {
    for (const [key, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((t) => t > windowStart);
      if (fresh.length === 0) rateLimitStore.delete(key);
      else rateLimitStore.set(key, fresh);
    }
  }

  const existing = (rateLimitStore.get(ip) || []).filter((t) => t > windowStart);
  if (existing.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitStore.set(ip, existing);
    return false;
  }
  existing.push(now);
  rateLimitStore.set(ip, existing);
  return true;
}

interface RawParsedCourt {
  format?: unknown;
  courtLabel?: unknown;
  ourPlayers?: unknown;
  courtWinnerSide?: unknown;
  ourScore?: unknown;
  oppScore?: unknown;
  winningTeamScore?: unknown;
}

interface RawParsedMatch {
  date?: unknown;
  homeTeam?: unknown;
  awayTeam?: unknown;
  ourTeamSide?: unknown;
  opponent?: unknown;
  ourTotalGames?: unknown;
  oppTotalGames?: unknown;
  courts?: unknown;
}

function cleanStr(val: unknown, maxLen = 120): string {
  return typeof val === 'string' ? val.replace(/\s+/g, ' ').trim().slice(0, maxLen) : '';
}

function cleanDigits(val: unknown): string {
  const s = typeof val === 'number' ? String(Math.max(0, Math.round(val))) : String(val ?? '');
  return s.replace(/[^0-9]/g, '').slice(0, 3);
}

function normalizeCourtFormat(raw: unknown): 'Doubles' | 'Singles' | 'Mixed' {
  const lower = cleanStr(raw, 40).toLowerCase();
  if (lower.includes('single')) return 'Singles';
  if (lower.includes('mixed') || lower === 'mx') return 'Mixed';
  return 'Doubles';
}

function normalizeCourtLabel(raw: unknown, format: 'Doubles' | 'Singles' | 'Mixed'): string {
  const cleaned = cleanStr(raw, 50)
    .replace(/^#\s*(\d+)/, '#$1')
    .replace(/\s+-\s+Scoring Format.*$/i, '')
    .trim();
  if (!cleaned) return format;
  return cleaned;
}

function parseSingleSetScore(scoreStr: string): [number, number] | null {
  const m = scoreStr.trim().match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})$/);
  if (!m) return null;
  return [parseInt(m[1], 10), parseInt(m[2], 10)];
}

function sanitizeParsedMatch(raw: RawParsedMatch) {
  const homeTeam = cleanStr(raw.homeTeam, 120).replace(/\*+$/, '').trim();
  const awayTeam = cleanStr(raw.awayTeam, 120).replace(/\*+$/, '').trim();
  const ourTeamSide: 'home' | 'away' =
    raw.ourTeamSide === 'away' ? 'away' : 'home';
  const opponent =
    cleanStr(raw.opponent, 120).replace(/\*+$/, '').trim() ||
    (ourTeamSide === 'home' ? awayTeam : homeTeam) ||
    'Opponent';

  const date = cleanStr(raw.date, 30);

  const rawCourts = Array.isArray(raw.courts) ? (raw.courts as RawParsedCourt[]).slice(0, 20) : [];
  const courts = rawCourts
    .map((c) => {
      const format = normalizeCourtFormat(c.format || c.courtLabel);
      const courtLabel = normalizeCourtLabel(c.courtLabel, format);
      const ourPlayers = Array.isArray(c.ourPlayers)
        ? c.ourPlayers
            .map((p) => cleanStr(p, 80))
            .filter(Boolean)
            .slice(0, 4)
        : [];

      let ourScore = cleanDigits(c.ourScore);
      let oppScore = cleanDigits(c.oppScore);

      // Cross-verify against TennisLink's "Winning Team Score" convention
      const winnerSide =
        c.courtWinnerSide === 'home' || c.courtWinnerSide === 'away'
          ? c.courtWinnerSide
          : 'unknown';
      const winningPair = parseSingleSetScore(cleanStr(c.winningTeamScore, 30));

      if (winningPair && winnerSide !== 'unknown') {
        const hi = Math.max(winningPair[0], winningPair[1]);
        const lo = Math.min(winningPair[0], winningPair[1]);
        if (winnerSide === ourTeamSide) {
          ourScore = String(hi);
          oppScore = String(lo);
        } else {
          ourScore = String(lo);
          oppScore = String(hi);
        }
      } else if (ourScore && oppScore && winnerSide !== 'unknown') {
        const a = parseInt(ourScore, 10);
        const b = parseInt(oppScore, 10);
        if (!Number.isNaN(a) && !Number.isNaN(b) && a !== b) {
          const hi = Math.max(a, b);
          const lo = Math.min(a, b);
          if (winnerSide === ourTeamSide) {
            ourScore = String(hi);
            oppScore = String(lo);
          } else {
            ourScore = String(lo);
            oppScore = String(hi);
          }
        }
      }

      return {
        format,
        courtLabel,
        ourPlayers,
        ourScore,
        oppScore
      };
    })
    .filter((c) => c.ourPlayers.length > 0 || c.ourScore || c.oppScore);

  let ourTotalGames = cleanDigits(raw.ourTotalGames);
  let oppTotalGames = cleanDigits(raw.oppTotalGames);

  if (courts.length > 0) {
    let ourSum = 0;
    let oppSum = 0;
    let counted = 0;
    for (const c of courts) {
      const o = parseInt(c.ourScore, 10);
      const a = parseInt(c.oppScore, 10);
      if (!Number.isNaN(o) && !Number.isNaN(a)) {
        ourSum += o;
        oppSum += a;
        counted += 1;
      }
    }
    if (counted === courts.length) {
      // Every court has a verified score — sum is exact and guards against cropped Total Team Score rows
      ourTotalGames = String(ourSum);
      oppTotalGames = String(oppSum);
    } else if (counted > 0) {
      if (!ourTotalGames) ourTotalGames = String(ourSum);
      if (!oppTotalGames) oppTotalGames = String(oppSum);
    }
  }

  return {
    date,
    homeTeam,
    awayTeam,
    ourTeamSide,
    opponent,
    ourTotalGames,
    oppTotalGames,
    courts
  };
}

const TENNISLINK_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    date: {
      type: Type.STRING,
      description: 'Match date played in YYYY-MM-DD format (prefer Date Match Played, else Date Scheduled).'
    },
    homeTeam: {
      type: Type.STRING,
      description: 'Home team name (the team marked with * in the table column header, or first team before Vs.), without the *.'
    },
    awayTeam: {
      type: Type.STRING,
      description: 'Away team name (the team without * in the table column header, or second team after Vs.).'
    },
    ourTeamSide: {
      type: Type.STRING,
      enum: ['home', 'away'],
      description: 'Whether our target team is the home team or away team on this scorecard.'
    },
    opponent: {
      type: Type.STRING,
      description: 'The opposing team name (not our team).'
    },
    ourTotalGames: {
      type: Type.STRING,
      description: 'Total games won by our team from the Total Team Score Games row (digits only).'
    },
    oppTotalGames: {
      type: Type.STRING,
      description: 'Total games won by the opponent team from the Total Team Score Games row (digits only).'
    },
    courts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          format: {
            type: Type.STRING,
            enum: ['Doubles', 'Singles', 'Mixed']
          },
          courtLabel: {
            type: Type.STRING,
            description: 'Normalized court label such as #1 Singles, #2 Singles, #1 Doubles, #2 Doubles, #1 Mixed.'
          },
          ourPlayers: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Full player names from OUR team column only for this court.'
          },
          courtWinnerSide: {
            type: Type.STRING,
            enum: ['home', 'away', 'unknown'],
            description: 'Which team is named in the Winner column on the left side of this court row.'
          },
          winningTeamScore: {
            type: Type.STRING,
            description: 'Exact score printed in the Winning Team Score column, e.g. 8-7 or 8-3.'
          },
          ourScore: {
            type: Type.STRING,
            description: 'Games won by OUR team on this court (digits only). Remember TennisLink lists the winning team score first, so flip if opponent won.'
          },
          oppScore: {
            type: Type.STRING,
            description: 'Games won by the OPPONENT team on this court (digits only).'
          }
        },
        required: ['format', 'courtLabel', 'ourPlayers', 'courtWinnerSide', 'ourScore', 'oppScore']
      }
    }
  },
  required: ['date', 'homeTeam', 'awayTeam', 'ourTeamSide', 'opponent', 'ourTotalGames', 'oppTotalGames', 'courts']
};

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Standard browser security headers (iframe-compatible: no X-Frame-Options)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        isProd
          ? "script-src 'self' https://apis.google.com https://www.gstatic.com"
          : "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https://*.googleusercontent.com",
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
        "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
        "worker-src 'self' blob:",
        "manifest-src 'self'"
      ].join('; ')
    );
    next();
  });

  // Server-side TennisLink scorecard screenshot parser (Gemini multimodal + OCR fallback)
  app.post(
    '/api/parse-tennislink',
    express.json({ limit: '10mb' }),
    async (req: Request, res: Response) => {
      const idToken = extractBearerToken(req.headers.authorization);
      if (!idToken) {
        res.status(401).json({
          error: 'Please sign in with Google to scan TennisLink screenshots.',
          code: 'AUTH_REQUIRED'
        });
        return;
      }

      if (!firebaseProjectId) {
        res.status(503).json({ error: 'Authentication verification is unavailable.' });
        return;
      }

      let verifiedUid = '';
      try {
        const decoded = await verifyFirebaseIdToken(idToken, firebaseProjectId);
        if (!decoded.emailVerified) {
          res.status(403).json({
            error: 'Please sign in with a verified Google account to scan TennisLink screenshots.',
            code: 'EMAIL_NOT_VERIFIED'
          });
          return;
        }
        verifiedUid = decoded.uid;
      } catch {
        res.status(401).json({
          error: 'Your sign-in session expired. Please sign in with Google and try again.',
          code: 'AUTH_REQUIRED'
        });
        return;
      }

      const rateLimitKey = verifiedUid || req.ip || req.socket.remoteAddress || 'unknown';
      if (!checkRateLimit(rateLimitKey)) {
        res.status(429).json({ error: 'Too many scorecard uploads right now. Please wait a few minutes and try again.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
      if (!body) {
        res.status(400).json({ error: 'Invalid request payload.' });
        return;
      }

      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image format. Please upload a PNG, JPG, or WebP screenshot.' });
        return;
      }

      const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.replace(/\s+/g, '') : '';
      if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
        res.status(400).json({ error: 'Invalid image data.' });
        return;
      }

      const approxBytes = Math.floor((rawBase64.length * 3) / 4);
      if (approxBytes > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'Screenshot file is too large (max 6 MB).' });
        return;
      }

      const imgBuffer = Buffer.from(rawBase64, 'base64');
      if (imgBuffer.length === 0 || imgBuffer.length > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'Screenshot file is too large (max 6 MB).' });
        return;
      }
      if (!matchesImageMagicBytes(imgBuffer, mimeType)) {
        res.status(400).json({ error: 'File contents do not match a valid PNG, JPG, or WebP image.' });
        return;
      }

      const teamName = cleanStr(body.teamName, 120);
      const rosterNames = Array.isArray(body.rosterNames)
        ? body.rosterNames
            .filter((n): n is string => typeof n === 'string')
            .map((n) => cleanStr(n, 80))
            .filter(Boolean)
            .slice(0, 100)
        : [];

      const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
      let parsedMatch: ReturnType<typeof sanitizeParsedMatch> | null = null;

      if (apiKey) {
        const prompt = [
          'Extract the USTA TennisLink Junior Team Tennis match scorecard from this screenshot.',
          teamName
            ? `Our active team name in the app is: "${teamName}". Note that TennisLink may include a facility or club prefix before the team name.`
            : 'Identify our team from the roster names below.',
          rosterNames.length > 0
            ? `Known players on our team roster: ${rosterNames.join(', ')}. Use these to confirm which column is our team and to preserve accurate spelling.`
            : '',
          'Rules:',
          '1. Home vs Away & Our Team: In the table header, the team name with an asterisk (*) is the Home team; the other is Away. Strip any trailing * from team names. If one team shows a numeric Team ID (e.g., [Team ID:4043530441]) while the other is masked ([Team ID:******]), the team with the visible numeric Team ID is our team unless teamName clearly matches the other team.',
          '2. Date: Use "Date Match Played" if shown, otherwise "Date Scheduled", formatted strictly as YYYY-MM-DD.',
          '3. Courts: Read every court section (# 1 Singles, # 2 Singles, # 1 Doubles, # 2 Doubles, # 1 Mixed, etc.). Normalize labels to "#1 Singles", "#2 Doubles", etc.',
          '4. Players: Put ONLY our team players for each court into ourPlayers (1 for singles, 2 for doubles/mixed). NEVER include opponent player names.',
          '5. CRITICAL SCORE RULE: The TennisLink column is "Winning Team Score", which ALWAYS puts the winner\'s games first (e.g., "8 - 7"). Check the "Winner" column on the left of each row to set courtWinnerSide ("home" or "away"). If our team won that court, ourScore is the higher number and oppScore is the lower number. If the opponent won that court, ourScore is the LOWER number and oppScore is the HIGHER number.',
          '6. Total Team Score: Read the "Games" row under "Total Team Score:" for ourTotalGames and oppTotalGames, and verify it equals the sum of ourScore and oppScore across all courts.'
        ]
          .filter(Boolean)
          .join('\n');

        try {
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [
              {
                inlineData: {
                  mimeType,
                  data: rawBase64
                }
              },
              { text: prompt }
            ],
            config: {
              responseMimeType: 'application/json',
              responseSchema: TENNISLINK_RESPONSE_SCHEMA
            }
          });

          const text = (response.text || '').trim();
          if (text) {
            const parsed = JSON.parse(text) as RawParsedMatch;
            const sanitized = sanitizeParsedMatch(parsed);
            if (sanitized.courts.length > 0 || sanitized.opponent) {
              parsedMatch = sanitized;
            }
          }
        } catch (err) {
          console.error('Gemini scorecard parse fallback to OCR:', err instanceof Error ? err.message : 'unknown');
        }
      }

      if (!parsedMatch) {
        try {
          const ocrRaw = await parseTennisLinkScreenshotOcr(imgBuffer, teamName, rosterNames);
          const sanitized = sanitizeParsedMatch(ocrRaw);
          if (sanitized.courts.length > 0 || (sanitized.homeTeam && sanitized.awayTeam)) {
            parsedMatch = sanitized;
          }
        } catch (err) {
          console.error('TennisLink OCR parse error:', err instanceof Error ? err.message : 'unknown');
        }
      }

      if (!parsedMatch) {
        res.status(422).json({
          error: 'Could not read TennisLink scorecard details from this screenshot. Make sure the full match table is visible.'
        });
        return;
      }

      res.json({ match: parsedMatch });
    }
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Ensure malformed JSON or oversized payloads on /api return clean JSON instead of HTML/connection drops
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status === 413) {
      res.status(413).json({ error: 'Screenshot file is too large. Please try a smaller screenshot.' });
      return;
    }
    if (status === 400) {
      res.status(400).json({ error: 'Invalid upload request.' });
      return;
    }
    console.error('API route error:', err instanceof Error ? err.message : 'unknown');
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: 'Server error while processing screenshot. Please try again.'
    });
  });

  let vite: Awaited<ReturnType<typeof import('vite')['createServer']>> | null = null;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa'
    });
    const activeVite = vite;
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await activeVite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          /transport\.connect\s*\(\s*createHMRHandler\s*\(\s*handleMessage\s*\)\s*\)\s*;?/g,
          '/* HMR WebSocket disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(activeVite.middlewares);
  } else {
    // Long-term caching for hashed Vite assets; revalidate HTML and service worker
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        dotfiles: 'ignore',
        immutable: true,
        maxAge: '1y'
      })
    );

    app.use(
      express.static(distDir, {
        dotfiles: 'ignore',
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('version.json')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
        }
      })
    );

    app.get(['/rsvp', '/rsvp/'], (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'rsvp', 'index.html'));
    });

    app.use((_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  // Keep alive longer than Cloud Run / reverse-proxy idle timeouts to prevent 5s TCP FIN race conditions
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 90_000;
  let listenAttempts = 0;
  const MAX_LISTEN_RETRIES = 8;
  const LISTEN_RETRY_DELAY_MS = 350;

  const startListening = () => {
    server.listen(PORT, HOST);
  };

  server.on('listening', () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenAttempts < MAX_LISTEN_RETRIES) {
      listenAttempts += 1;
      console.warn(
        `Port ${PORT} busy during restart (attempt ${listenAttempts}/${MAX_LISTEN_RETRIES}); retrying...`
      );
      setTimeout(() => {
        startListening();
      }, LISTEN_RETRY_DELAY_MS);
      return;
    }
    console.error(`Server failed to listen on ${HOST}:${PORT}:`, err.message);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExitTimer = setTimeout(() => process.exit(0), 2000);
    forceExitTimer.unref();

    server.close(async () => {
      try {
        if (vite) await vite.close();
      } catch {
        // Ignore Vite shutdown errors
      } finally {
        clearTimeout(forceExitTimer);
        process.exit(0);
      }
    });
    server.closeAllConnections?.();
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  startListening();
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
