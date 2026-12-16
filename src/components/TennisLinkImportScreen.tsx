import { useEffect, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { AppTheme, Team, UiStyles } from '../types';
import {
  applyTennisLinkImport,
  buildTennisLinkImportPreviews,
  parseTennisLinkText,
  type ParsedTennisLinkMatch,
  type TennisLinkImportPreview
} from '../utils/tennisLinkParser';
import { Check, ChevronDown, ChevronLeft, Upload } from './Icons';

interface TennisLinkImportScreenProps {
  activeTeam: Team;
  updateActiveTeam?: (updater: (t: Team) => Team) => void;
  onConfirmArchivedImport?: (previews: TennisLinkImportPreview[]) => void;
  archivedMode?: boolean;
  scrollMode?: 'container' | 'page';
  backLabel?: string;
  onBack: () => void;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

type ImportMode = 'screenshots' | 'text';

const COMPACT_PASSTHROUGH_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_PASSTHROUGH_BYTES = 900 * 1024;
const MAX_ENCODED_BASE64_CHARS = 1_500_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read file'));
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

async function prepareImagePayload(
  file: File
): Promise<{ imageBase64: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }> {
  const rawMime = (file.type || '').toLowerCase();

  // Keep already-compact PNG/JPEG/WebP screenshots untouched so OCR receives crisp lossless text
  if (COMPACT_PASSTHROUGH_TYPES.has(rawMime) && file.size <= MAX_PASSTHROUGH_BYTES) {
    const dataUrl = await readFileAsDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx > 0) {
      return {
        imageBase64: dataUrl.slice(commaIdx + 1),
        mimeType: rawMime as 'image/png' | 'image/jpeg' | 'image/webp'
      };
    }
  }

  // Re-encode PNGs, HEIC, and large phone screenshots to crisp, compact JPEG so mobile uploads stay fast and small
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1800;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing unavailable'));
          return;
        }
        // Fill white behind any transparent PNG pixels before JPEG encoding
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let outUrl = canvas.toDataURL('image/jpeg', 0.86);
        let commaIdx = outUrl.indexOf(',');
        if (commaIdx > 0 && outUrl.length - commaIdx - 1 > MAX_ENCODED_BASE64_CHARS) {
          outUrl = canvas.toDataURL('image/jpeg', 0.74);
          commaIdx = outUrl.indexOf(',');
        }
        if (commaIdx < 0) {
          reject(new Error('Could not encode screenshot'));
          return;
        }
        resolve({
          imageBase64: outUrl.slice(commaIdx + 1),
          mimeType: 'image/jpeg'
        });
      };
      img.onerror = () => reject(new Error('Unsupported screenshot image format'));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function postTennisLinkScreenshot(
  requestBody: string,
  idToken: string
): Promise<Response> {
  const maxAttempts = 3;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetch('/api/parse-tennislink', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: requestBody
      });
      if (
        (res.status === 502 || res.status === 503 || res.status === 504) &&
        attempt < maxAttempts - 1
      ) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Could not reach the screenshot scanner.');
}

function formatScoreTone(
  result: '' | 'W' | 'L' | 'T',
  scoreSummary: string,
  isDarkMode: boolean
): { label: string; className: string } {
  const suffix = scoreSummary ? ` ${scoreSummary}` : '';
  if (result === 'W') {
    return {
      label: `W${suffix}`,
      className: isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
    };
  }
  if (result === 'L') {
    return {
      label: `L${suffix}`,
      className: isDarkMode ? 'text-rose-400' : 'text-rose-700'
    };
  }
  if (result === 'T') {
    return {
      label: `T${suffix}`,
      className: isDarkMode ? 'text-amber-400' : 'text-amber-700'
    };
  }
  return {
    label: scoreSummary || 'No score',
    className: isDarkMode ? 'text-slate-400' : 'text-slate-500'
  };
}

export function TennisLinkImportScreen({
  activeTeam,
  updateActiveTeam,
  onConfirmArchivedImport,
  archivedMode = false,
  scrollMode = 'container',
  backLabel = 'Matches',
  onBack,
  showToast,
  isDarkMode,
  theme,
  ui
}: TennisLinkImportScreenProps) {
  const {
    cardSurface,
    mutedSurface,
    inputSurface,
    subtleText,
    dividerClass,
    segmentedTrack,
    segmentedTabProps,
    btnProps
  } = ui;

  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const rowMetaTone = subtleText;

  const [mode, setMode] = useState<ImportMode>('screenshots');
  const [pastedText, setPastedText] = useState('');
  const [previews, setPreviews] = useState<TennisLinkImportPreview[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSignedIn, setIsSignedIn] = useState<boolean | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    Promise.all([import('../firebase'), import('firebase/auth')])
      .then(([fb, authMod]) => {
        if (!active) return;
        setIsSignedIn(Boolean(fb.auth.currentUser));
        unsubscribe = authMod.onAuthStateChanged(fb.auth, (user) => {
          if (active) setIsSignedIn(Boolean(user));
        });
      })
      .catch(() => {
        if (active) setIsSignedIn(false);
      });
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const handleSignInForScreenshots = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      const fb = await import('../firebase');
      await fb.signInWithGoogle();
      setIsSignedIn(true);
      showToast('Signed in — ready to scan screenshots');
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setErrorMsg('Could not complete Google sign-in. You can also use the Paste Text tab offline.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const selectedCount = previews.filter((p) => p.selected).length;

  const mergeNewParsedMatches = (incoming: ParsedTennisLinkMatch[]) => {
    const built = buildTennisLinkImportPreviews(incoming, activeTeam);
    setPreviews((prev) => {
      if (prev.length === 0) return built;
      const existingKeys = new Set(prev.map((p) => `${p.isoDateKey}|${p.opponent.toLowerCase()}`));
      const fresh = built.filter((b) => !existingKeys.has(`${b.isoDateKey}|${b.opponent.toLowerCase()}`));
      return [...prev, ...fresh].sort((a, b) => b.sortTimestamp - a.sortTimestamp);
    });
  };

  const processScreenshotFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;

    setIsReading(true);
    setErrorMsg(null);
    const parsedBatch: ParsedTennisLinkMatch[] = [];
    const failedMessages: string[] = [];
    const knownRosterNames = new Set(activeTeam.players.map((p) => p.name));

    try {
      const fb = await import('../firebase');
      const currentUser = fb.auth.currentUser;
      if (!currentUser) {
        setIsSignedIn(false);
        setErrorMsg('Please sign in with Google to scan screenshots, or switch to the Paste Text tab.');
        return;
      }
      let idToken = await currentUser.getIdToken();

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        setProgressLabel(
          fileList.length === 1
            ? 'Reading scorecard screenshot...'
            : `Reading screenshot ${i + 1} of ${fileList.length}...`
        );

        try {
          const payload = await prepareImagePayload(file);
          const requestBody = JSON.stringify({
            imageBase64: payload.imageBase64,
            mimeType: payload.mimeType,
            teamName: activeTeam.name,
            rosterNames: Array.from(knownRosterNames)
          });

          let response = await postTennisLinkScreenshot(requestBody, idToken);

          if (response.status === 401 && fb.auth.currentUser) {
            idToken = await fb.auth.currentUser.getIdToken(true);
            response = await postTennisLinkScreenshot(requestBody, idToken);
          }

          const data = (await response.json().catch(() => ({}))) as {
            match?: ParsedTennisLinkMatch;
            error?: string;
          };

          if (!response.ok || !data.match) {
            failedMessages.push(data.error || file.name);
            continue;
          }

          if (activeTeam.players.length === 0) {
            for (const c of data.match.courts || []) {
              for (const name of c.ourPlayers || []) {
                const clean = String(name || '').trim();
                if (clean) knownRosterNames.add(clean);
              }
            }
          }

          parsedBatch.push({
            ...data.match,
            sourceLabel: file.name
          });
        } catch (err) {
          const rawMsg = err instanceof Error ? err.message : '';
          const isNetworkErr =
            /failed to fetch|load failed|networkerror/i.test(rawMsg) || err instanceof TypeError;
          failedMessages.push(
            isNetworkErr
              ? 'Could not connect to the screenshot scanner. Check your connection and try again, or use the Paste Text tab.'
              : rawMsg || file.name
          );
        }
      }

      if (parsedBatch.length > 0) {
        mergeNewParsedMatches(parsedBatch);
      }

      if (failedMessages.length > 0) {
        if (parsedBatch.length === 0) {
          setErrorMsg(
            failedMessages.length === 1
              ? failedMessages[0]
              : `Could not read ${failedMessages.length} screenshots. Make sure the full TennisLink scorecard table is visible.`
          );
        } else {
          setErrorMsg(
            `Read ${parsedBatch.length} of ${fileList.length} screenshots. ${failedMessages.length} could not be parsed.`
          );
        }
      }
    } finally {
      setIsReading(false);
      setProgressLabel('');
    }
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    await processScreenshotFiles(fileList);
  };

  const handleDropFiles = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isReading) return;
    const files = Array.from(e.dataTransfer.files || []).filter(
      (f) => !f.type || f.type.startsWith('image/')
    );
    if (files.length === 0) {
      setErrorMsg('Please drop image screenshot files (PNG, JPG, or WebP).');
      return;
    }
    await processScreenshotFiles(files);
  };

  const handleParseText = () => {
    setErrorMsg(null);
    const trimmed = pastedText.trim();
    if (!trimmed) {
      setErrorMsg('Paste a TennisLink scorecard first.');
      return;
    }

    const rosterNames = activeTeam.players.map((p) => p.name);
    const parsed = parseTennisLinkText(trimmed, activeTeam.name, rosterNames);
    if (parsed.length === 0) {
      setErrorMsg(
        'Could not find a TennisLink scorecard in that text. Include the team header and court rows.'
      );
      return;
    }

    mergeNewParsedMatches(parsed);
    setPastedText('');
  };

  const togglePreviewSelected = (previewId: string) => {
    setPreviews((prev) =>
      prev.map((p) => (p.previewId === previewId ? { ...p, selected: !p.selected } : p))
    );
  };

  const mapUnmatchedPlayer = (previewId: string, rawName: string, playerId: string) => {
    const matchedPlayer = activeTeam.players.find((p) => p.id === playerId) || null;
    setPreviews((prev) =>
      prev.map((p) => {
        if (p.previewId !== previewId) return p;
        const nextSlots = p.slots.map((slot) =>
          slot.rawName === rawName
            ? {
                ...slot,
                playerId: matchedPlayer ? matchedPlayer.id : null,
                matchedName: matchedPlayer ? matchedPlayer.name : null
              }
            : slot
        );
        const remainingUnmatched = Array.from(
          new Set(nextSlots.filter((s) => !s.playerId).map((s) => s.rawName))
        );
        return { ...p, slots: nextSlots, unmatchedNames: remainingUnmatched };
      })
    );
  };

  const handleConfirmImport = () => {
    if (selectedCount === 0) return;

    if (onConfirmArchivedImport) {
      onConfirmArchivedImport(previews);
      onBack();
      return;
    }

    if (!updateActiveTeam) return;

    let summary = { updatedCount: 0, addedCount: 0 };
    updateActiveTeam((team) => {
      const res = applyTennisLinkImport(team, previews);
      summary = { updatedCount: res.updatedCount, addedCount: res.addedCount };
      return res.team;
    });

    const parts: string[] = [];
    if (summary.updatedCount > 0) {
      parts.push(`updated ${summary.updatedCount}`);
    }
    if (summary.addedCount > 0) {
      parts.push(`added ${summary.addedCount}`);
    }
    showToast(
      parts.length > 0 ? `TennisLink import: ${parts.join(', ')}` : 'Match history updated'
    );
    onBack();
  };

  const isPageScroll = scrollMode === 'page';

  return (
    <div className={isPageScroll ? 'flex flex-col' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
      {/* Header */}
      <div
        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 border-b ${
          isPageScroll
            ? 'sticky top-[calc(3.5rem+env(safe-area-inset-top))] lg:top-0 phone-landscape:top-0 z-20 rounded-t-2xl backdrop-blur-md'
            : ''
        } ${
          isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <button
          type="button"
          onClick={onBack}
          className={`min-h-[36px] px-1.5 -ml-1.5 inline-flex items-center gap-1 text-xs font-bold transition ${rowMetaTone}`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{backLabel}</span>
        </button>
        <div className="min-w-0 text-center">
          <div className="text-sm font-extrabold truncate">Import TennisLink</div>
          <div className={`text-[11px] font-medium truncate ${rowMetaTone}`}>{activeTeam.name}</div>
        </div>
        {previews.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setPreviews([]);
              setErrorMsg(null);
            }}
            className={`min-h-[36px] px-1.5 -mr-1.5 text-xs font-bold ${rowMetaTone}`}
          >
            Clear
          </button>
        ) : (
          <div className="w-12 shrink-0" />
        )}
      </div>

      {/* Body */}
      <div
        className={
          isPageScroll
            ? 'px-3.5 py-4 space-y-4'
            : 'flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-4 space-y-4'
        }
      >
        {/* Input Mode Switcher */}
        <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 ${segmentedTrack}`}>
          <button
            type="button"
            onClick={() => {
              setMode('screenshots');
              setErrorMsg(null);
            }}
            {...segmentedTabProps(mode === 'screenshots', 'py-2 text-xs font-extrabold')}
          >
            Screenshots
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('text');
              setErrorMsg(null);
            }}
            {...segmentedTabProps(mode === 'text', 'py-2 text-xs font-extrabold')}
          >
            Paste Text
          </button>
        </div>

        {/* Upload / Paste Card */}
        {mode === 'screenshots' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isReading) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDropFiles}
            className={`rounded-2xl p-4 space-y-3 transition ${groupCardBg} ${
              isDragging ? 'ring-2 ring-offset-1' : ''
            }`}
            style={
              isDragging
                ? { borderColor: isDarkMode ? theme.accent400 : theme.dark900 }
                : undefined
            }
          >
            <div className="space-y-1">
              <div className="text-sm font-bold">Import into {activeTeam.name}</div>
              <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                Select or drop one or more USTA TennisLink scorecards. Court scores and team totals
                are automatically adjusted for this team.
              </p>
            </div>

            {isSignedIn === false ? (
              <div className={`rounded-xl p-3 border space-y-2.5 ${mutedSurface} ${dividerClass}`}>
                <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                  Sign in with Google to scan TennisLink screenshots, or use the{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('text');
                      setErrorMsg(null);
                    }}
                    className="underline font-bold"
                  >
                    Paste Text
                  </button>{' '}
                  tab anytime without signing in.
                </p>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void handleSignInForScreenshots()}
                  {...btnProps('primary', 'md', 'w-full disabled:opacity-50')}
                >
                  {isSigningIn ? 'Signing in...' : 'Sign in with Google to Scan'}
                </button>
              </div>
            ) : (
              <label
                {...btnProps(
                  'primary',
                  'md',
                  `w-full cursor-pointer select-none ${
                    isReading ? 'opacity-50 pointer-events-none' : ''
                  }`
                )}
              >
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isReading}
                  onChange={handleFilesSelected}
                  className="sr-only"
                />
                <Upload className="w-4 h-4" />
                <span>
                  {isReading
                    ? progressLabel || 'Reading screenshots...'
                    : previews.length > 0
                      ? 'Add More Screenshots'
                      : 'Choose Screenshots'}
                </span>
              </label>
            )}
          </div>
        ) : (
          <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
            <div className="space-y-1">
              <div className="text-sm font-bold">Paste TennisLink Scorecard</div>
              <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                Copy and paste one or more match scorecards directly from TennisLink.
              </p>
            </div>

            <textarea
              rows={5}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Paste match header, court results, and total team score..."
              className={`w-full p-3 rounded-xl border text-xs leading-relaxed resize-y ${inputSurface}`}
            />

            <button
              type="button"
              disabled={!pastedText.trim()}
              onClick={handleParseText}
              {...btnProps('primary', 'md', 'w-full disabled:opacity-50')}
            >
              Read Scorecard Text
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-semibold border ${
              isDarkMode
                ? 'bg-rose-950/40 border-rose-800/70 text-rose-300'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {errorMsg}
          </div>
        )}

        {/* Parsed Matches Review */}
        {previews.length > 0 && (
          <div className="space-y-2.5">
            <div className="px-1 flex items-center justify-between">
              <span className={`text-xs font-bold ${rowMetaTone}`}>
                Ready to Import ({selectedCount} of {previews.length})
              </span>
              <span className={`text-[11px] font-medium ${rowMetaTone}`}>Tap to toggle</span>
            </div>

            <div className="space-y-3">
              {previews.map((item) => {
                const res = formatScoreTone(item.result, item.scoreSummary, isDarkMode);

                // Group slots by court for compact display
                const courtRows: Array<{
                  court: string;
                  players: string[];
                  score: string;
                }> = [];
                const courtIdxMap = new Map<string, number>();

                item.slots.forEach((slot) => {
                  const key = `${slot.court}|${slot.ourScore}-${slot.oppScore}`;
                  const label = slot.matchedName || slot.rawName;
                  const scoreStr =
                    slot.ourScore && slot.oppScore ? `${slot.ourScore}-${slot.oppScore}` : '—';
                  const existingIdx = courtIdxMap.get(key);
                  if (existingIdx !== undefined) {
                    courtRows[existingIdx].players.push(label);
                  } else {
                    courtIdxMap.set(key, courtRows.length);
                    courtRows.push({
                      court: slot.court || slot.format,
                      players: [label],
                      score: scoreStr
                    });
                  }
                });

                return (
                  <div
                    key={item.previewId}
                    className={`rounded-2xl overflow-hidden transition ${groupCardBg} ${
                      item.selected ? '' : 'opacity-55'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => togglePreviewSelected(item.previewId)}
                      className="w-full px-4 py-3.5 flex items-start gap-3 text-left"
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                          item.selected
                            ? 'border-transparent'
                            : isDarkMode
                              ? 'border-slate-600 bg-slate-900'
                              : 'border-slate-300 bg-white'
                        }`}
                        style={
                          item.selected
                            ? isDarkMode
                              ? { backgroundColor: theme.accent400, color: theme.accentText }
                              : { backgroundColor: theme.dark900, color: theme.accent400 }
                            : undefined
                        }
                      >
                        {item.selected && <Check className="w-3.5 h-3.5" />}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="text-sm font-extrabold truncate">vs {item.opponent}</div>
                          <span className={`text-xs font-extrabold tabular-nums shrink-0 ${res.className}`}>
                            {res.label}
                          </span>
                        </div>
                        <div className={`text-xs mt-0.5 ${rowMetaTone}`}>
                          {item.date} · {item.homeAway} ·{' '}
                          <span
                            className={
                              item.mode === 'update'
                                ? isDarkMode
                                  ? 'text-sky-400 font-semibold'
                                  : 'text-sky-700 font-semibold'
                                : isDarkMode
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-emerald-700 font-semibold'
                            }
                          >
                            {item.mode === 'update' ? 'Updates existing match' : 'Adds new match'}
                          </span>
                        </div>
                      </div>
                    </button>

                    {courtRows.length > 0 && (
                      <div className={`border-t divide-y ${dividerClass}`}>
                        {courtRows.map((row, idx) => (
                          <div
                            key={`${item.previewId}-c-${idx}`}
                            className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-bold">{row.court}</span>
                              <span className={`ml-1.5 ${rowMetaTone}`}>{row.players.join(' / ')}</span>
                            </div>
                            <span className="font-extrabold tabular-nums shrink-0">{row.score}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Optional inline mapping if a name from TennisLink did not match the roster */}
                    {item.unmatchedNames.length > 0 && (
                      <div className={`border-t px-4 py-3 space-y-2 ${dividerClass} ${mutedSurface}`}>
                        {archivedMode && activeTeam.players.length === 0 ? (
                          <div className={`text-[11px] font-semibold ${rowMetaTone}`}>
                            {item.unmatchedNames.length}{' '}
                            {item.unmatchedNames.length === 1 ? 'player' : 'players'} will be added
                            to this archived season&apos;s stats automatically.
                          </div>
                        ) : (
                          <>
                            <div
                              className={`text-[11px] font-bold ${
                                archivedMode
                                  ? isDarkMode
                                    ? 'text-sky-400'
                                    : 'text-sky-700'
                                  : isDarkMode
                                    ? 'text-amber-400'
                                    : 'text-amber-700'
                              }`}
                            >
                              {archivedMode
                                ? 'New players (auto-added unless mapped)'
                                : `Match ${item.unmatchedNames.length === 1 ? 'player' : 'players'} to roster`}
                            </div>
                            {item.unmatchedNames.map((rawName) => (
                              <div key={rawName} className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold truncate">{rawName}</span>
                                <div className="relative w-40 shrink-0">
                                  <select
                                    aria-label={`Map ${rawName} to roster player`}
                                    value=""
                                    onChange={(e) =>
                                      mapUnmatchedPlayer(item.previewId, rawName, e.target.value)
                                    }
                                    className={`appearance-none h-8 w-full pl-2.5 pr-6 rounded-lg border text-xs font-semibold ${inputSurface}`}
                                  >
                                    <option value="">
                                      {archivedMode ? 'Add as new player' : 'Skip player'}
                                    </option>
                                    {activeTeam.players.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                                </div>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer Save Bar */}
      {previews.length > 0 && (
        <div
          className={`px-3.5 pt-2.5 border-t flex items-center gap-2 shrink-0 ${
            isPageScroll
              ? 'sticky bottom-0 z-20 pb-3 rounded-b-2xl backdrop-blur-md'
              : 'pb-[calc(0.75rem+max(0.75rem,env(safe-area-inset-bottom)))]'
          } ${
            isDarkMode ? 'border-slate-800 bg-slate-900/95' : 'border-slate-200/80 bg-white/95'
          }`}
        >
          <button type="button" onClick={onBack} {...btnProps('secondary', 'md', 'flex-1')}>
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={handleConfirmImport}
            {...btnProps('primary', 'md', 'flex-[2] disabled:opacity-50')}
          >
            Import {selectedCount} {selectedCount === 1 ? 'Match' : 'Matches'}
          </button>
        </div>
      )}
    </div>
  );
}
