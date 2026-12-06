import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppTheme, UiStyles } from '../types';
import {
  DriveAuthError,
  GOOGLE_SHEET_MIME,
  downloadDriveRosterCsv,
  formatDriveModifiedDate,
  listDriveRosterFiles,
  type DriveRosterFile
} from '../utils/googleDrive';
import { FileSpreadsheet, GoogleDrive, GoogleG, RefreshCw, Search, X } from './Icons';

interface GoogleDriveImportPanelProps {
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  onImportCsvText: (csvText: string, sourceName?: string) => boolean;
  onClose: () => void;
  showToast: (msg: string) => void;
}

const loadFirebaseAuth = () => import('../firebase');

export function GoogleDriveImportPanel({
  isDarkMode,
  theme,
  ui,
  onImportCsvText,
  onClose,
  showToast
}: GoogleDriveImportPanelProps) {
  const { cardSurface, inputSurface, subtleText, btnProps } = ui;
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isCheckingToken, setIsCheckingToken] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [importingFileId, setImportingFileId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [files, setFiles] = useState<DriveRosterFile[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadFiles = useCallback(async (token: string, query: string) => {
    setIsLoadingFiles(true);
    setErrorMsg('');
    try {
      const results = await listDriveRosterFiles(token, query);
      setFiles(results);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        const { clearWorkspaceAccessToken } = await loadFirebaseAuth();
        clearWorkspaceAccessToken();
        setAccessToken(null);
        setFiles([]);
        setErrorMsg('Session expired — sign in with Google again to browse Drive.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load Google Drive files.');
      }
    } finally {
      setIsLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadFirebaseAuth()
      .then(({ getWorkspaceAccessToken }) => {
        if (!active) return;
        const existing = getWorkspaceAccessToken();
        setAccessToken(existing);
        setIsCheckingToken(false);
        if (existing) {
          void loadFiles(existing, '');
        }
      })
      .catch(() => {
        if (active) setIsCheckingToken(false);
      });
    return () => {
      active = false;
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [loadFiles]);

  const handleConnectDrive = async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    setErrorMsg('');
    try {
      const { connectGoogleDrive } = await loadFirebaseAuth();
      const token = await connectGoogleDrive();
      setAccessToken(token);
      await loadFiles(token, searchQuery);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setErrorMsg('Popup blocked — allow popups in your browser and try again.');
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not connect to Google Drive. Please try again.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSearchChange = (nextVal: string) => {
    setSearchQuery(nextVal);
    if (!accessToken) return;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      void loadFiles(accessToken, nextVal);
    }, 320);
  };

  const handleSelectFile = async (file: DriveRosterFile) => {
    if (!accessToken || importingFileId) return;
    setImportingFileId(file.id);
    setErrorMsg('');
    try {
      const csvText = await downloadDriveRosterCsv(accessToken, file);
      const imported = onImportCsvText(csvText, file.name);
      if (imported) {
        onClose();
      }
    } catch (err) {
      if (err instanceof DriveAuthError) {
        const { clearWorkspaceAccessToken } = await loadFirebaseAuth();
        clearWorkspaceAccessToken();
        setAccessToken(null);
        setFiles([]);
        setErrorMsg('Session expired — sign in with Google again to import from Drive.');
      } else {
        const msg = err instanceof Error ? err.message : `Could not import ${file.name}`;
        setErrorMsg(msg);
        showToast(msg);
      }
    } finally {
      setImportingFileId(null);
    }
  };

  const rowHover = isDarkMode ? 'hover:bg-slate-800/80' : 'hover:bg-slate-50';
  const rowDivide = isDarkMode ? 'divide-slate-800/80' : 'divide-slate-100';

  return (
    <div
      className={`rounded-2xl border-2 p-3 space-y-2.5 shrink-0 shadow-sm ${cardSurface}`}
      style={{ borderColor: isDarkMode ? theme.accent400 : theme.dark900 }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          <GoogleDrive className="w-4 h-4 shrink-0" />
          <span className="text-xs font-extrabold truncate">Import from Google Drive</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Google Drive import"
          className={`p-1 rounded-lg transition ${subtleText}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {isCheckingToken ? (
        <div className={`py-4 text-center text-xs font-semibold ${subtleText}`}>
          Checking Google Drive connection…
        </div>
      ) : !accessToken ? (
        <div className="space-y-2.5">
          <p className={`text-xs leading-relaxed ${subtleText}`}>
            Import a roster directly from a Google Sheet or CSV file in your Google Drive (read-only access).
          </p>
          {errorMsg && (
            <p className="text-xs font-semibold text-rose-500 leading-snug">{errorMsg}</p>
          )}
          <button
            type="button"
            onClick={() => void handleConnectDrive()}
            disabled={isConnecting}
            className="w-full min-h-[40px] px-4 py-2 rounded-full bg-white hover:bg-slate-50 active:scale-[0.99] text-[#1f1f1f] border border-[#747775]/45 shadow-xs text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition disabled:opacity-60"
          >
            <GoogleG className="w-4 h-4 shrink-0" />
            <span>{isConnecting ? 'Connecting…' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className={`w-3.5 h-3.5 pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 ${subtleText}`}
              />
              <input
                type="search"
                aria-label="Search Google Drive sheets and CSV files"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
                    void loadFiles(accessToken, searchQuery);
                  }
                }}
                placeholder="Search Sheets or CSVs…"
                className={`w-full pl-8 pr-3 py-1.5 rounded-xl border text-base sm:text-xs font-medium ${inputSurface}`}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadFiles(accessToken, searchQuery)}
              disabled={isLoadingFiles}
              aria-label="Refresh Drive files"
              title="Refresh Drive files"
              {...btnProps('secondary', 'icon')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs font-semibold text-rose-500 leading-snug">{errorMsg}</p>
          )}

          <div
            className={`max-h-52 overflow-y-auto overscroll-contain rounded-xl border divide-y ${
              isDarkMode ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200/90 bg-white'
            } ${rowDivide}`}
          >
            {isLoadingFiles ? (
              <div className={`py-5 text-center text-xs font-semibold ${subtleText}`}>
                Loading Google Sheets &amp; CSV files…
              </div>
            ) : files.length === 0 ? (
              <div className={`py-5 px-3 text-center text-xs leading-relaxed ${subtleText}`}>
                {searchQuery.trim()
                  ? `No Google Sheets or CSV files matching "${searchQuery.trim()}".`
                  : 'No Google Sheets or CSV files found in your Google Drive.'}
              </div>
            ) : (
              files.map((file) => {
                const isSheet = file.mimeType === GOOGLE_SHEET_MIME;
                const isImporting = importingFileId === file.id;
                const modified = formatDriveModifiedDate(file.modifiedTime);
                return (
                  <button
                    key={file.id}
                    type="button"
                    disabled={Boolean(importingFileId)}
                    onClick={() => void handleSelectFile(file)}
                    className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition disabled:opacity-60 ${rowHover}`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <FileSpreadsheet
                        className={`w-4 h-4 shrink-0 ${
                          isSheet
                            ? isDarkMode
                              ? 'text-emerald-400'
                              : 'text-emerald-600'
                            : isDarkMode
                              ? 'text-sky-400'
                              : 'text-sky-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{file.name}</div>
                        <div className={`text-[11px] font-medium truncate ${subtleText}`}>
                          {isSheet ? 'Google Sheet' : 'CSV'}
                          {modified ? ` · ${modified}` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-extrabold shrink-0 px-2 py-0.5 rounded-md ${
                        isDarkMode
                          ? 'bg-slate-800 text-slate-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isImporting ? 'Importing…' : 'Import'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
