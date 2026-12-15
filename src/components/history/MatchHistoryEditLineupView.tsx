import type { Dispatch, SetStateAction } from 'react';
import type { AppTheme, Player, Team, UiStyles } from '../../types';
import { ChevronDown, ChevronLeft, Plus, X } from '../Icons';
import { COURT_PRESETS, formatShortTag, normalizeFormat } from './matchHistoryHelpers';

export interface HistoryDraftSlot {
  key: string;
  playerId: string;
  format: 'Doubles' | 'Singles' | 'Mixed';
  court: string;
  ourScore: string;
  oppScore: string;
}

export interface MatchHistoryEditLineupViewProps {
  activeTeam: Team;
  playerMap: Map<string, Player>;
  draftSlots: HistoryDraftSlot[];
  draftAvailableIds: string[];
  customCourtKeys: Record<string, boolean>;
  setCustomCourtKeys: Dispatch<SetStateAction<Record<string, boolean>>>;
  onClearSlots: () => void;
  togglePrimaryPlayerFormat: (playerId: string, format: 'Doubles' | 'Singles' | 'Mixed') => void;
  addExtraSlotForPlayer: (playerId: string) => void;
  removeSlotByKey: (slotKey: string) => void;
  updateSlotFormat: (slotKey: string, nextFormat: 'Doubles' | 'Singles' | 'Mixed') => void;
  updateSlotCourt: (slotKey: string, court: string) => void;
  updateSlotScore: (slotKey: string, side: 'ourScore' | 'oppScore', val: string) => void;
  toggleAvailableNotPlayed: (playerId: string) => void;
  onCancel: () => void;
  onSave: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  rowMetaTone: string;
}

export function MatchHistoryEditLineupView({
  activeTeam,
  playerMap,
  draftSlots,
  draftAvailableIds,
  customCourtKeys,
  setCustomCourtKeys,
  onClearSlots,
  togglePrimaryPlayerFormat,
  addExtraSlotForPlayer,
  removeSlotByKey,
  updateSlotFormat,
  updateSlotCourt,
  updateSlotScore,
  toggleAvailableNotPlayed,
  onCancel,
  onSave,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  rowMetaTone
}: MatchHistoryEditLineupViewProps) {
  const { mutedSurface, inputSurface, dividerClass, btnProps } = ui;

  const playedPlayerIds = new Set(draftSlots.map((s) => s.playerId));
  const satOutAvailCount = activeTeam.players.filter(
    (p) => !playedPlayerIds.has(p.id) && draftAvailableIds.includes(p.id)
  ).length;
  const unlistedSlots = draftSlots.filter((s) => !playerMap.has(s.playerId));

  return (
    <div className="flex flex-col">
      <div
        className={`sticky top-[calc(3.5rem+env(safe-area-inset-top))] lg:top-0 phone-landscape:top-0 z-20 rounded-t-2xl backdrop-blur-md px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 border-b ${
          isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <button
          type="button"
          onClick={onCancel}
          className={`min-h-[36px] px-1.5 -ml-1.5 inline-flex items-center gap-1 text-xs font-bold transition ${rowMetaTone}`}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Match</span>
        </button>
        <div className="min-w-0 text-center">
          <div className="text-sm font-extrabold truncate">Lineup &amp; Courts</div>
          <div className={`text-[11px] font-medium tabular-nums ${rowMetaTone}`}>
            {playedPlayerIds.size} played · {draftSlots.length}{' '}
            {draftSlots.length === 1 ? 'slot' : 'slots'}
            {satOutAvailCount > 0 ? ` · ${satOutAvailCount} sat out` : ''}
          </div>
        </div>
        {draftSlots.length > 0 ? (
          <button
            type="button"
            onClick={onClearSlots}
            className={`min-h-[36px] px-1.5 -mr-1.5 text-xs font-bold ${rowMetaTone}`}
          >
            Clear
          </button>
        ) : (
          <div className="w-12 shrink-0" />
        )}
      </div>

      <div className="px-3.5 py-3.5 space-y-3.5">
        <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
          {activeTeam.players.length === 0 ? (
            <div className={`p-6 text-center text-xs ${rowMetaTone}`}>
              No players on this team roster yet.
            </div>
          ) : (
            <div className={`divide-y ${dividerClass}`}>
              {activeTeam.players.map((player) => {
                const pSlots = draftSlots.filter((s) => s.playerId === player.id);
                const isPlayed = pSlots.length > 0;
                const isAvailSatOut = !isPlayed && draftAvailableIds.includes(player.id);

                return (
                  <div key={player.id} className="px-3.5 py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-sm font-bold truncate">{player.name}</span>
                        {pSlots.length > 1 && (
                          <span className={`text-xs font-semibold tabular-nums shrink-0 ${rowMetaTone}`}>
                            · {pSlots.length} slots
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {(['Doubles', 'Singles', 'Mixed'] as const).map((fmt) => {
                          const active = pSlots.some((s) => s.format === fmt);
                          return (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => togglePrimaryPlayerFormat(player.id, fmt)}
                              aria-pressed={active}
                              className={`min-w-[36px] h-9 px-2 rounded-lg text-xs font-extrabold transition border ${
                                active
                                  ? 'border-transparent'
                                  : isDarkMode
                                    ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                              style={
                                active
                                  ? isDarkMode
                                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                                  : undefined
                              }
                            >
                              {formatShortTag(fmt)}
                            </button>
                          );
                        })}
                        {isPlayed && (
                          <button
                            type="button"
                            onClick={() => addExtraSlotForPlayer(player.id)}
                            aria-label={`Add another court slot for ${player.name}`}
                            className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center transition ${
                              isDarkMode
                                ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isPlayed ? (
                      <div className="space-y-1.5">
                        {pSlots.map((slot, sIdx) => {
                          const presets = COURT_PRESETS[slot.format];
                          const isCustom = Boolean(customCourtKeys[slot.key]);
                          const selectVal = isCustom
                            ? '__custom__'
                            : presets.includes(slot.court)
                              ? slot.court
                              : '';

                          return (
                            <div
                              key={slot.key}
                              className={`rounded-xl p-2 space-y-1.5 ${mutedSurface}`}
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <div className="relative shrink-0">
                                  <select
                                    aria-label={`Format for ${player.name} slot ${sIdx + 1}`}
                                    value={slot.format}
                                    onChange={(e) =>
                                      updateSlotFormat(slot.key, normalizeFormat(e.target.value))
                                    }
                                    className={`appearance-none h-9 pl-2.5 pr-6 rounded-lg border text-xs font-bold ${inputSurface}`}
                                  >
                                    <option value="Doubles">Doubles</option>
                                    <option value="Singles">Singles</option>
                                    <option value="Mixed">Mixed</option>
                                  </select>
                                  <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                                </div>

                                {!isCustom ? (
                                  <div className="relative flex-1 min-w-[120px]">
                                    <select
                                      aria-label={`Court label for ${player.name} slot ${sIdx + 1}`}
                                      value={selectVal}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        if (v === '__custom__') {
                                          setCustomCourtKeys((prev) => ({ ...prev, [slot.key]: true }));
                                        } else {
                                          updateSlotCourt(slot.key, v);
                                        }
                                      }}
                                      className={`appearance-none h-9 w-full pl-2.5 pr-6 rounded-lg border text-xs font-semibold ${inputSurface}`}
                                    >
                                      <option value="">Any court</option>
                                      {presets.map((preset) => (
                                        <option key={preset} value={preset}>
                                          {preset}
                                        </option>
                                      ))}
                                      <option value="__custom__">Custom label...</option>
                                    </select>
                                    <ChevronDown className="w-3 h-3 text-slate-500 pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1 flex-1 min-w-[125px]">
                                    <input
                                      type="text"
                                      value={slot.court}
                                      onChange={(e) => updateSlotCourt(slot.key, e.target.value)}
                                      placeholder="Court label"
                                      aria-label={`Custom court label for ${player.name}`}
                                      className={`h-9 flex-1 min-w-0 px-2.5 rounded-lg border text-xs font-semibold ${inputSurface}`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCustomCourtKeys((prev) => {
                                          const next = { ...prev };
                                          delete next[slot.key];
                                          return next;
                                        });
                                        updateSlotCourt(slot.key, '');
                                      }}
                                      className={`text-xs font-bold px-1.5 ${rowMetaTone}`}
                                    >
                                      List
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => removeSlotByKey(slot.key)}
                                  aria-label={`Remove slot for ${player.name}`}
                                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                                    isDarkMode
                                      ? 'text-slate-400 hover:bg-slate-800 hover:text-rose-400'
                                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-rose-600'
                                  }`}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {/* Per-slot Court Score */}
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <span className={`text-[11px] font-semibold ${rowMetaTone}`}>
                                  Court score
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={slot.ourScore}
                                    onChange={(e) => updateSlotScore(slot.key, 'ourScore', e.target.value)}
                                    placeholder="Us"
                                    aria-label={`Our score for ${player.name}`}
                                    className={`w-12 h-8 px-2 rounded-lg border text-center text-xs font-bold tabular-nums ${inputSurface}`}
                                  />
                                  <span className={`text-xs font-bold ${rowMetaTone}`}>–</span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={slot.oppScore}
                                    onChange={(e) => updateSlotScore(slot.key, 'oppScore', e.target.value)}
                                    placeholder="Opp"
                                    aria-label={`Opponent score for ${player.name}`}
                                    className={`w-12 h-8 px-2 rounded-lg border text-center text-xs font-bold tabular-nums ${inputSurface}`}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs ${rowMetaTone}`}>
                          {isAvailSatOut ? 'Available · sat out' : 'Did not play'}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleAvailableNotPlayed(player.id)}
                          className={`text-xs font-bold transition ${
                            isAvailSatOut
                              ? isDarkMode
                                ? 'text-amber-400'
                                : 'text-amber-700'
                              : rowMetaTone
                          }`}
                        >
                          {isAvailSatOut ? 'Mark Absent' : 'Mark Available'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {unlistedSlots.length > 0 && (
          <div className={`rounded-2xl p-3.5 space-y-2 ${groupCardBg}`}>
            <div className={`text-xs font-semibold ${rowMetaTone}`}>
              Former roster entries ({unlistedSlots.length})
            </div>
            <div className="space-y-1.5">
              {unlistedSlots.map((slot) => (
                <div
                  key={slot.key}
                  className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${mutedSurface}`}
                >
                  <span className="truncate font-semibold">
                    Former player · {slot.format}
                    {slot.court ? ` (${slot.court})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSlotByKey(slot.key)}
                    className="text-rose-500 font-bold shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div
        className={`px-3.5 pt-2.5 pb-[calc(0.75rem+max(0.75rem,env(safe-area-inset-bottom)))] border-t flex items-center gap-2 shrink-0 ${
          isDarkMode ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <button type="button" onClick={onCancel} {...btnProps('secondary', 'md', 'flex-1')}>
          Cancel
        </button>
        <button type="button" onClick={onSave} {...btnProps('primary', 'md', 'flex-[2]')}>
          Save Lineup
        </button>
      </div>
    </div>
  );
}
