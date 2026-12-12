import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import type {
  AppState,
  AppTheme,
  HomeAway,
  MatchHistoryEntry,
  MatchHistoryPlayerEntry,
  Team,
  UiStyles
} from '../types';
import { pruneDeletedHistory, uid } from '../utils/storage';
import { computePlayerStats, computeSeasonRecord } from '../utils/teamHelpers';
import {
  Check,
  ChevronRight,
  History,
  Trash,
  Upload
} from './Icons';
import { TennisLinkImportScreen } from './TennisLinkImportScreen';
import { MatchHistoryDetailView } from './history/MatchHistoryDetailView';
import { MatchHistoryEditDetailsView } from './history/MatchHistoryEditDetailsView';
import { MatchHistoryEditLineupView } from './history/MatchHistoryEditLineupView';
import type { HistoryDraftSlot } from './history/MatchHistoryEditLineupView';
import { MatchHistoryPlayerDetailView } from './history/MatchHistoryPlayerDetailView';
import type { InlinePlayerSlotEdit } from './history/MatchHistoryPlayerDetailView';
import { MatchHistoryTrashView } from './history/MatchHistoryTrashView';
import {
  ALL_PRESET_COURTS,
  COURT_PRESETS,
  cleanScoreDigits,
  formatResultText,
  normalizeFormat
} from './history/matchHistoryHelpers';

interface MatchHistorySettingsPanelProps {
  appState: AppState;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  selectTeam: (teamId: string) => void;
  isWorkspaceOwner?: boolean;
  isViewOnlyMode: boolean;
  onUpdateMatch: (updated: MatchHistoryEntry) => void;
  onDeleteMatch: (matchId: string) => void;
  onRestoreDeletedMatch: (matchId: string) => void;
  onPermanentlyDeleteMatch: (matchId: string) => void;
  onEmptyDeletedMatches: () => void;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

type OverviewTab = 'matches' | 'stats';

type PanelScreen =
  | { type: 'overview' }
  | { type: 'detail'; matchId: string }
  | { type: 'edit-details'; matchId: string }
  | { type: 'edit-lineup'; matchId: string }
  | { type: 'player'; playerId: string }
  | { type: 'import' }
  | { type: 'trash' };

type DraftSlot = HistoryDraftSlot;

export function MatchHistorySettingsPanel({
  appState,
  activeTeam,
  updateActiveTeam,
  selectTeam,
  isWorkspaceOwner = true,
  isViewOnlyMode,
  onUpdateMatch,
  onDeleteMatch,
  onRestoreDeletedMatch,
  onPermanentlyDeleteMatch,
  onEmptyDeletedMatches,
  showToast,
  isDarkMode,
  theme,
  ui
}: MatchHistorySettingsPanelProps) {
  const canEditHistory = isWorkspaceOwner && !isViewOnlyMode;
  const {
    cardSurface,
    subtleText,
    dividerClass,
    segmentedTrack,
    segmentedTabProps,
    btnProps
  } = ui;

  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const rowMetaTone = subtleText;
  const rowInteractive = isDarkMode
    ? 'hover:bg-slate-800/60 active:bg-slate-800'
    : 'hover:bg-slate-50 active:bg-slate-100/80';

  const [overviewTab, setOverviewTab] = useState<OverviewTab>('matches');
  const [screen, setScreen] = useState<PanelScreen>({ type: 'overview' });
  const [confirmRemoveMatchId, setConfirmRemoveMatchId] = useState<string | null>(null);
  const [inlinePlayerEdit, setInlinePlayerEdit] = useState<InlinePlayerSlotEdit | null>(null);
  const [isSelectingMatches, setIsSelectingMatches] = useState(false);
  const [selectedMatchIds, setSelectedMatchIds] = useState<string[]>([]);
  const [confirmBulkRemove, setConfirmBulkRemove] = useState(false);

  // Draft state for Edit Match Details screen
  const [draftDate, setDraftDate] = useState('');
  const [draftOpponent, setDraftOpponent] = useState('');
  const [draftHomeAway, setDraftHomeAway] = useState<HomeAway>('Home');
  const [draftResult, setDraftResult] = useState<'' | 'W' | 'L' | 'T'>('');
  const [draftScore, setDraftScore] = useState('');

  // Draft state for Edit Lineup & Courts screen
  const [draftSlots, setDraftSlots] = useState<DraftSlot[]>([]);
  const [draftAvailableIds, setDraftAvailableIds] = useState<string[]>([]);
  const [customCourtKeys, setCustomCourtKeys] = useState<Record<string, boolean>>({});

  // Swipeable team carousel refs & drag state
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const didMountSliderRef = useRef(false);
  const programmaticScrollUntilRef = useRef(0);
  const scrollSettleTimerRef = useRef<number | null>(null);
  const scrollTriggeredTeamIdRef = useRef<string | null>(null);

  const [isSliderDragging, setIsSliderDragging] = useState(false);
  const [bodySwipeOffsetX, setBodySwipeOffsetX] = useState(0);
  const isTouchHoldingSliderRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  const sliderDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
    captured: boolean;
  } | null>(null);

  const bodyDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startSliderScrollLeft: number;
    axis: 'x' | 'y' | null;
    lastDx: number;
    captured: boolean;
  } | null>(null);

  // Reset sub-screen and bulk selection when switching teams
  useEffect(() => {
    setScreen({ type: 'overview' });
    setConfirmRemoveMatchId(null);
    setInlinePlayerEdit(null);
    setIsSelectingMatches(false);
    setSelectedMatchIds([]);
    setConfirmBulkRemove(false);
    setBodySwipeOffsetX(0);
    bodyDragRef.current = null;
  }, [activeTeam.id]);

  const alignSliderToTeam = (teamId: string, behavior: ScrollBehavior) => {
    const container = sliderRef.current;
    const el = slideRefs.current[teamId];
    if (!container || !el || container.clientWidth === 0) return;

    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const padLeft = parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const rawLeft = container.scrollLeft + (elRect.left - containerRect.left) - padLeft;
    const targetLeft = Math.min(Math.max(0, rawLeft), maxScroll);

    programmaticScrollUntilRef.current = Date.now() + (behavior === 'smooth' ? 480 : 120);
    container.scrollTo({ left: targetLeft, behavior });
  };

  const findClosestTeamIdInSlider = (): string => {
    const container = sliderRef.current;
    if (!container || appState.teams.length === 0) return activeTeam.id;

    const containerRect = container.getBoundingClientRect();
    const padLeft = parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
    const anchorX = containerRect.left + padLeft;
    const atEnd = container.scrollLeft + container.clientWidth >= container.scrollWidth - 4;

    if (atEnd) {
      return appState.teams[appState.teams.length - 1].id;
    }

    let closestId = activeTeam.id;
    let bestDist = Infinity;
    for (const t of appState.teams) {
      const el = slideRefs.current[t.id];
      if (!el) continue;
      const dist = Math.abs(el.getBoundingClientRect().left - anchorX);
      if (dist < bestDist) {
        bestDist = dist;
        closestId = t.id;
      }
    }
    return closestId;
  };

  // Keep swipeable team slider aligned with activeTeam
  useLayoutEffect(() => {
    if (screen.type !== 'overview' || appState.teams.length <= 1) return;

    const isInitial = !didMountSliderRef.current;
    didMountSliderRef.current = true;

    if (!isInitial && scrollTriggeredTeamIdRef.current === activeTeam.id) {
      scrollTriggeredTeamIdRef.current = null;
      return;
    }

    alignSliderToTeam(activeTeam.id, isInitial ? 'auto' : 'smooth');
  }, [activeTeam.id, appState.teams.length, screen.type]);

  useEffect(() => {
    return () => {
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
      }
    };
  }, []);

  const scheduleSliderSettle = () => {
    if (scrollSettleTimerRef.current !== null) {
      window.clearTimeout(scrollSettleTimerRef.current);
    }

    scrollSettleTimerRef.current = window.setTimeout(() => {
      if (isTouchHoldingSliderRef.current || sliderDragRef.current || bodyDragRef.current?.axis === 'x') {
        return;
      }
      const closestId = findClosestTeamIdInSlider();
      if (closestId !== activeTeam.id) {
        scrollTriggeredTeamIdRef.current = closestId;
        selectTeam(closestId);
      }
    }, 100);
  };

  const handleSliderScroll = () => {
    if (
      appState.teams.length <= 1 ||
      Date.now() < programmaticScrollUntilRef.current ||
      isTouchHoldingSliderRef.current ||
      sliderDragRef.current !== null ||
      bodyDragRef.current?.axis === 'x'
    ) {
      return;
    }
    scheduleSliderSettle();
  };

  const handleSliderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (appState.teams.length <= 1) return;
    if (e.pointerType === 'touch') {
      isTouchHoldingSliderRef.current = true;
      return;
    }
    if (e.button !== 0) return;
    const container = sliderRef.current;
    if (!container) return;

    if (scrollSettleTimerRef.current !== null) {
      window.clearTimeout(scrollSettleTimerRef.current);
    }

    sliderDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: container.scrollLeft,
      moved: false,
      captured: false
    };
    setIsSliderDragging(true);
  };

  const handleSliderPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = sliderDragRef.current;
    const container = sliderRef.current;
    if (!drag || !container || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true;
      suppressNextClickRef.current = true;
      if (!drag.captured) {
        try {
          container.setPointerCapture(e.pointerId);
          drag.captured = true;
        } catch {
          // Ignore capture failures on synthetic/unsupported pointers
        }
      }
    }

    if (drag.moved) {
      container.scrollLeft = drag.startScrollLeft - dx;
    }
  };

  const finishSliderPointerDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      isTouchHoldingSliderRef.current = false;
      scheduleSliderSettle();
      return;
    }

    const drag = sliderDragRef.current;
    const container = sliderRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const wasMoved = drag.moved;
    if (drag.captured && container) {
      try {
        container.releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
    }

    sliderDragRef.current = null;
    setIsSliderDragging(false);

    if (wasMoved) {
      const currentIdx = appState.teams.findIndex((t) => t.id === activeTeam.id);
      let targetId = findClosestTeamIdInSlider();

      if (currentIdx >= 0 && Math.abs(dx) >= 36) {
        const nextIdx = dx < 0
          ? Math.min(appState.teams.length - 1, currentIdx + 1)
          : Math.max(0, currentIdx - 1);
        targetId = appState.teams[nextIdx].id;
      }

      if (targetId !== activeTeam.id) {
        selectTeam(targetId);
      } else {
        alignSliderToTeam(activeTeam.id, 'smooth');
      }

      window.requestAnimationFrame(() => {
        suppressNextClickRef.current = false;
      });
    }
  };

  const handleOverviewPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (appState.teams.length <= 1 || isSelectingMatches) return;
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    const targetNode = e.target as Node | null;
    if (targetNode && sliderRef.current?.contains(targetNode)) return;

    bodyDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startSliderScrollLeft: sliderRef.current?.scrollLeft ?? 0,
      axis: null,
      lastDx: 0,
      captured: false
    };
  };

  const handleOverviewPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = bodyDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.axis === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.2) {
        drag.axis = 'x';
        suppressNextClickRef.current = true;
        setIsSliderDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.captured = true;
        } catch {
          // Ignore pointer capture failures
        }
      } else {
        drag.axis = 'y';
        bodyDragRef.current = null;
        return;
      }
    }

    if (drag.axis === 'x') {
      drag.lastDx = dx;
      const currentIdx = appState.teams.findIndex((t) => t.id === activeTeam.id);
      const atStartEdge = currentIdx <= 0 && dx > 0;
      const atEndEdge = currentIdx >= appState.teams.length - 1 && dx < 0;
      const factor = atStartEdge || atEndEdge ? 0.25 : 0.65;
      const clamped = Math.max(-96, Math.min(96, dx * factor));
      setBodySwipeOffsetX(clamped);

      if (sliderRef.current) {
        sliderRef.current.scrollLeft = drag.startSliderScrollLeft - dx * 0.85;
      }
    }
  };

  const finishOverviewPointerDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = bodyDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const wasHorizontal = drag.axis === 'x';
    const dx = e.clientX - drag.startX;
    if (drag.captured) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
    }
    bodyDragRef.current = null;
    setBodySwipeOffsetX(0);

    if (wasHorizontal) {
      setIsSliderDragging(false);
      const currentIdx = appState.teams.findIndex((t) => t.id === activeTeam.id);
      let switched = false;

      if (currentIdx >= 0 && Math.abs(dx) >= 48) {
        const nextIdx = dx < 0
          ? Math.min(appState.teams.length - 1, currentIdx + 1)
          : Math.max(0, currentIdx - 1);
        if (nextIdx !== currentIdx) {
          switched = true;
          selectTeam(appState.teams[nextIdx].id);
        }
      }

      if (!switched) {
        alignSliderToTeam(activeTeam.id, 'smooth');
      }

      window.requestAnimationFrame(() => {
        suppressNextClickRef.current = false;
      });
    }
  };

  const handleOverviewClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
    }
  };

  const playerStats = useMemo(() => computePlayerStats(activeTeam), [activeTeam]);
  const playerMap = useMemo(() => {
    const map = new Map<string, Team['players'][number]>();
    activeTeam.players.forEach((p) => map.set(p.id, p));
    return map;
  }, [activeTeam.players]);

  const deletedMatches = activeTeam.deletedHistory || [];

  const activeMatch =
    screen.type === 'detail' || screen.type === 'edit-details' || screen.type === 'edit-lineup'
      ? activeTeam.history.find((m) => m.id === screen.matchId) || null
      : null;

  const openEditDetails = (match: MatchHistoryEntry) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    setDraftDate(match.date || '');
    setDraftOpponent(match.opponent || '');
    setDraftHomeAway(match.homeAway || 'Home');
    setDraftResult(match.result || '');
    setDraftScore(match.scoreSummary || '');
    setConfirmRemoveMatchId(null);
    setScreen({ type: 'edit-details', matchId: match.id });
  };

  const openEditLineup = (match: MatchHistoryEntry) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const nextSlots: DraftSlot[] = (match.entries || []).map((entry, idx) => ({
      key: `${entry.playerId}-${idx}-${uid('s')}`,
      playerId: entry.playerId,
      format: normalizeFormat(entry.format),
      court: entry.court || '',
      ourScore: entry.ourScore || '',
      oppScore: entry.oppScore || ''
    }));
    const nextCustom: Record<string, boolean> = {};
    nextSlots.forEach((s) => {
      if (s.court && !ALL_PRESET_COURTS.has(s.court)) {
        nextCustom[s.key] = true;
      }
    });
    const playedIds = new Set(nextSlots.map((s) => s.playerId));
    const availSet = new Set<string>(match.availablePlayerIds || []);
    playedIds.forEach((id) => availSet.add(id));

    setDraftSlots(nextSlots);
    setDraftAvailableIds(Array.from(availSet));
    setCustomCourtKeys(nextCustom);
    setConfirmRemoveMatchId(null);
    setScreen({ type: 'edit-lineup', matchId: match.id });
  };

  const handleSaveDetails = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!activeMatch || screen.type !== 'edit-details') return;

    onUpdateMatch({
      ...activeMatch,
      date: draftDate.trim() || 'Match Day',
      opponent: draftOpponent.trim() || 'Opponent',
      homeAway: draftHomeAway,
      result: draftResult,
      scoreSummary: draftScore.trim()
    });
    setScreen({ type: 'detail', matchId: activeMatch.id });
  };

  const handleSaveLineup = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!activeMatch || screen.type !== 'edit-lineup') return;

    const cleanedEntries: MatchHistoryPlayerEntry[] = draftSlots.map((s) => {
      const trimmedCourt = s.court.trim();
      const ourScore = cleanScoreDigits(s.ourScore);
      const oppScore = cleanScoreDigits(s.oppScore);
      return {
        playerId: s.playerId,
        format: s.format,
        ...(trimmedCourt ? { court: trimmedCourt } : {}),
        ...(ourScore ? { ourScore } : {}),
        ...(oppScore ? { oppScore } : {})
      };
    });
    const playedSet = new Set(cleanedEntries.map((e) => e.playerId));
    const mergedAvail = Array.from(new Set([...draftAvailableIds, ...playedSet]));

    onUpdateMatch({
      ...activeMatch,
      entries: cleanedEntries,
      availablePlayerIds: mergedAvail
    });
    setScreen({ type: 'detail', matchId: activeMatch.id });
  };

  const handleSaveInlinePlayerEdit = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    if (!inlinePlayerEdit) return;
    const targetMatch = activeTeam.history.find((m) => m.id === inlinePlayerEdit.matchId);
    if (!targetMatch) {
      setInlinePlayerEdit(null);
      return;
    }
    const nextEntries = (targetMatch.entries || []).map((entry, idx) => {
      if (idx !== inlinePlayerEdit.entryIndex) return entry;
      const court = inlinePlayerEdit.court.trim();
      const ourScore = cleanScoreDigits(inlinePlayerEdit.ourScore);
      const oppScore = cleanScoreDigits(inlinePlayerEdit.oppScore);
      return {
        playerId: entry.playerId,
        format: inlinePlayerEdit.format,
        ...(court ? { court } : {}),
        ...(ourScore ? { ourScore } : {}),
        ...(oppScore ? { oppScore } : {})
      };
    });
    onUpdateMatch({
      ...targetMatch,
      entries: nextEntries
    });
    setInlinePlayerEdit(null);
  };

  const moveMatch = (matchId: string, direction: -1 | 1) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const idx = activeTeam.history.findIndex((m) => m.id === matchId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeTeam.history.length) return;
    updateActiveTeam((t) => {
      const next = [...t.history];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...t, history: next };
    });
    showToast('Match order updated');
  };

  const exitBulkSelect = () => {
    setIsSelectingMatches(false);
    setSelectedMatchIds([]);
    setConfirmBulkRemove(false);
  };

  const toggleSelectMatch = (matchId: string) => {
    setConfirmBulkRemove(false);
    setSelectedMatchIds((prev) =>
      prev.includes(matchId) ? prev.filter((id) => id !== matchId) : [...prev, matchId]
    );
  };

  const toggleSelectAllMatches = () => {
    setConfirmBulkRemove(false);
    const allIds = activeTeam.history.map((m) => m.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedMatchIds.includes(id));
    setSelectedMatchIds(allSelected ? [] : allIds);
  };

  const handleBulkRemoveSelected = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const idSet = new Set(selectedMatchIds);
    const removedMatches = activeTeam.history.filter((m) => idSet.has(m.id));
    if (removedMatches.length === 0) {
      exitBulkSelect();
      return;
    }

    const deletedAt = new Date().toISOString();
    updateActiveTeam((t) => {
      const nextHistory = t.history.filter((m) => !idSet.has(m.id));
      const archived = removedMatches.map((m) => ({ ...m, deletedAt }));
      const nextDeleted = pruneDeletedHistory([
        ...archived,
        ...(t.deletedHistory || []).filter((d) => !idSet.has(d.id))
      ]);
      return {
        ...t,
        history: nextHistory,
        deletedHistory: nextDeleted
      };
    });

    const count = removedMatches.length;
    exitBulkSelect();
    showToast(
      `Moved ${count} ${count === 1 ? 'match' : 'matches'} to Recently Deleted`
    );
  };

  const togglePrimaryPlayerFormat = (playerId: string, fmt: 'Doubles' | 'Singles' | 'Mixed') => {
    setDraftSlots((prev) => {
      const existingForPlayer = prev.filter((s) => s.playerId === playerId);
      if (existingForPlayer.length === 1 && existingForPlayer[0].format === fmt) {
        return prev.filter((s) => s.playerId !== playerId);
      }
      if (existingForPlayer.length >= 1) {
        const firstKey = existingForPlayer[0].key;
        return prev.map((s) => {
          if (s.key !== firstKey) return s;
          const keepCourt = !s.court || COURT_PRESETS[fmt].includes(s.court) || Boolean(customCourtKeys[s.key]);
          return { ...s, format: fmt, court: keepCourt ? s.court : '' };
        });
      }
      const newKey = `${playerId}-${uid('s')}`;
      return [...prev, { key: newKey, playerId, format: fmt, court: '', ourScore: '', oppScore: '' }];
    });
    setDraftAvailableIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  };

  const addExtraSlotForPlayer = (playerId: string) => {
    const existing = draftSlots.filter((s) => s.playerId === playerId);
    const defaultFmt: 'Doubles' | 'Singles' | 'Mixed' =
      existing.length > 0 && existing[0].format === 'Doubles' ? 'Singles' : 'Doubles';
    const newKey = `${playerId}-${uid('s')}`;
    setDraftSlots((prev) => [
      ...prev,
      { key: newKey, playerId, format: defaultFmt, court: '', ourScore: '', oppScore: '' }
    ]);
    setDraftAvailableIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  };

  const removeSlotByKey = (slotKey: string) => {
    setDraftSlots((prev) => prev.filter((s) => s.key !== slotKey));
    setCustomCourtKeys((prev) => {
      if (!prev[slotKey]) return prev;
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
  };

  const updateSlotFormat = (slotKey: string, fmt: 'Doubles' | 'Singles' | 'Mixed') => {
    setDraftSlots((prev) =>
      prev.map((s) => {
        if (s.key !== slotKey) return s;
        const keepCourt = !s.court || COURT_PRESETS[fmt].includes(s.court) || Boolean(customCourtKeys[slotKey]);
        return { ...s, format: fmt, court: keepCourt ? s.court : '' };
      })
    );
  };

  const updateSlotCourt = (slotKey: string, court: string) => {
    setDraftSlots((prev) => prev.map((s) => (s.key === slotKey ? { ...s, court } : s)));
  };

  const updateSlotScore = (slotKey: string, side: 'ourScore' | 'oppScore', val: string) => {
    const clean = cleanScoreDigits(val);
    setDraftSlots((prev) => prev.map((s) => (s.key === slotKey ? { ...s, [side]: clean } : s)));
  };

  const toggleAvailableNotPlayed = (playerId: string) => {
    setDraftAvailableIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  };

  // =========================================================================
  // SCREEN: EDIT MATCH DETAILS
  // =========================================================================
  if (screen.type === 'edit-details' && activeMatch) {
    const matchIdx = activeTeam.history.findIndex((m) => m.id === activeMatch.id);
    const totalMatches = activeTeam.history.length;

    return (
      <MatchHistoryEditDetailsView
        activeMatch={activeMatch}
        matchIdx={matchIdx}
        totalMatches={totalMatches}
        draftDate={draftDate}
        setDraftDate={setDraftDate}
        draftOpponent={draftOpponent}
        setDraftOpponent={setDraftOpponent}
        draftHomeAway={draftHomeAway}
        setDraftHomeAway={setDraftHomeAway}
        draftScore={draftScore}
        setDraftScore={setDraftScore}
        draftResult={draftResult}
        setDraftResult={setDraftResult}
        moveMatch={moveMatch}
        onCancel={() => setScreen({ type: 'detail', matchId: activeMatch.id })}
        onSave={handleSaveDetails}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SCREEN: EDIT LINEUP & COURTS
  // =========================================================================
  if (screen.type === 'edit-lineup' && activeMatch) {
    return (
      <MatchHistoryEditLineupView
        activeTeam={activeTeam}
        playerMap={playerMap}
        draftSlots={draftSlots}
        draftAvailableIds={draftAvailableIds}
        customCourtKeys={customCourtKeys}
        setCustomCourtKeys={setCustomCourtKeys}
        onClearSlots={() => {
          setDraftSlots([]);
          setCustomCourtKeys({});
        }}
        togglePrimaryPlayerFormat={togglePrimaryPlayerFormat}
        addExtraSlotForPlayer={addExtraSlotForPlayer}
        removeSlotByKey={removeSlotByKey}
        updateSlotFormat={updateSlotFormat}
        updateSlotCourt={updateSlotCourt}
        updateSlotScore={updateSlotScore}
        toggleAvailableNotPlayed={toggleAvailableNotPlayed}
        onCancel={() => setScreen({ type: 'detail', matchId: activeMatch.id })}
        onSave={handleSaveLineup}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SCREEN: MATCH DETAIL (Clean read view + drill-downs to Edit or Remove)
  // =========================================================================
  if (screen.type === 'detail' && activeMatch) {
    const entries = activeMatch.entries || [];
    const playedIds = new Set(entries.map((e) => e.playerId));
    const availNotPlayed = (activeMatch.availablePlayerIds || [])
      .filter((id) => !playedIds.has(id))
      .map((id) => playerMap.get(id)?.name)
      .filter((n): n is string => Boolean(n));

    const entriesByPlayer: Array<{
      playerId: string;
      name: string;
      slots: MatchHistoryPlayerEntry[];
    }> = [];
    const seen = new Map<string, number>();
    entries.forEach((entry) => {
      const idx = seen.get(entry.playerId);
      if (idx !== undefined) {
        entriesByPlayer[idx].slots.push(entry);
      } else {
        seen.set(entry.playerId, entriesByPlayer.length);
        entriesByPlayer.push({
          playerId: entry.playerId,
          name: playerMap.get(entry.playerId)?.name || 'Former Player',
          slots: [entry]
        });
      }
    });

    return (
      <MatchHistoryDetailView
        activeMatch={activeMatch}
        entries={entries}
        playedCount={playedIds.size}
        entriesByPlayer={entriesByPlayer}
        availNotPlayed={availNotPlayed}
        isConfirmingRemove={confirmRemoveMatchId === activeMatch.id}
        onBack={() => {
          setConfirmRemoveMatchId(null);
          setScreen({ type: 'overview' });
        }}
        onEditDetails={openEditDetails}
        onEditLineup={openEditLineup}
        onRequestRemove={(matchId) => setConfirmRemoveMatchId(matchId)}
        onCancelRemove={() => setConfirmRemoveMatchId(null)}
        onConfirmRemove={(targetId) => {
          onDeleteMatch(targetId);
          setConfirmRemoveMatchId(null);
          setScreen({ type: 'overview' });
        }}
        isWorkspaceOwner={isWorkspaceOwner}
        isViewOnlyMode={isViewOnlyMode}
        showToast={showToast}
        isDarkMode={isDarkMode}
        ui={ui}
        groupCardBg={groupCardBg}
        rowInteractive={rowInteractive}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SCREEN: PLAYER MATCH LOG (Focused strictly on this player — no team drill-down)
  // =========================================================================
  if (screen.type === 'player') {
    const player = playerMap.get(screen.playerId) || null;
    if (!player) {
      setScreen({ type: 'overview' });
      return null;
    }
    const s = playerStats[player.id] || {
      totalPlayed: 0,
      doubles: 0,
      singles: 0,
      mixed: 0,
      timesOut: 0,
      gamesWon: 0
    };

    return (
      <MatchHistoryPlayerDetailView
        player={player}
        stats={s}
        history={activeTeam.history}
        inlinePlayerEdit={inlinePlayerEdit}
        setInlinePlayerEdit={setInlinePlayerEdit}
        onSaveInlinePlayerEdit={handleSaveInlinePlayerEdit}
        onBack={() => {
          setInlinePlayerEdit(null);
          setScreen({ type: 'overview' });
        }}
        isWorkspaceOwner={isWorkspaceOwner}
        isViewOnlyMode={isViewOnlyMode}
        canEditHistory={canEditHistory}
        showToast={showToast}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
        groupCardBg={groupCardBg}
        rowInteractive={rowInteractive}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SCREEN: IMPORT TENNISLINK SCORECARDS
  // =========================================================================
  if (screen.type === 'import') {
    return (
      <TennisLinkImportScreen
        activeTeam={activeTeam}
        updateActiveTeam={updateActiveTeam}
        isViewOnlyMode={isViewOnlyMode}
        onBack={() => setScreen({ type: 'overview' })}
        showToast={showToast}
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
      />
    );
  }

  // =========================================================================
  // SCREEN: RECENTLY DELETED
  // =========================================================================
  if (screen.type === 'trash') {
    return (
      <MatchHistoryTrashView
        deletedMatches={deletedMatches}
        onBack={() => setScreen({ type: 'overview' })}
        onRestoreDeletedMatch={onRestoreDeletedMatch}
        onPermanentlyDeleteMatch={onPermanentlyDeleteMatch}
        onEmptyDeletedMatches={onEmptyDeletedMatches}
        isDarkMode={isDarkMode}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  // =========================================================================
  // SCREEN: OVERVIEW (Clean swipeable team slider + uncluttered match list)
  // =========================================================================
  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        onPointerDown={handleOverviewPointerDown}
        onPointerMove={handleOverviewPointerMove}
        onPointerUp={finishOverviewPointerDrag}
        onPointerCancel={finishOverviewPointerDrag}
        onClickCapture={handleOverviewClickCapture}
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y px-3.5 pt-3.5 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] space-y-3.5 ${
          bodySwipeOffsetX !== 0 ? 'select-none' : ''
        }`}
      >
        {/* Swipeable Team Slider */}
        {appState.teams.length > 1 ? (
          <div className="space-y-2">
            <div
              ref={sliderRef}
              onScroll={handleSliderScroll}
              onPointerDown={handleSliderPointerDown}
              onPointerMove={handleSliderPointerMove}
              onPointerUp={finishSliderPointerDrag}
              onPointerCancel={finishSliderPointerDrag}
              onTouchStart={() => {
                isTouchHoldingSliderRef.current = true;
              }}
              onTouchEnd={() => {
                isTouchHoldingSliderRef.current = false;
                scheduleSliderSettle();
              }}
              onTouchCancel={() => {
                isTouchHoldingSliderRef.current = false;
                scheduleSliderSettle();
              }}
              className={`flex gap-2.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 scroll-px-3.5 py-0.5 touch-pan-x select-none ${
                isSliderDragging
                  ? 'cursor-grabbing'
                  : 'snap-x snap-mandatory cursor-grab'
              }`}
            >
              {appState.teams.map((t) => {
                const rec = computeSeasonRecord(t);
                const isSelected = t.id === activeTeam.id;
                const recLine =
                  rec.total === 0
                    ? 'No matches logged'
                    : `${rec.wins}-${rec.losses}${rec.ties > 0 ? `-${rec.ties}` : ''} · ${rec.total} ${
                        rec.total === 1 ? 'match' : 'matches'
                      }`;

                return (
                  <button
                    key={t.id}
                    ref={(el) => {
                      slideRefs.current[t.id] = el;
                    }}
                    type="button"
                    draggable={false}
                    onClick={() => selectTeam(t.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-[calc(100%-2.25rem)] shrink-0 snap-start rounded-2xl px-4 py-3.5 text-left transition ${cardSurface} ${
                      isSelected ? 'border-2 shadow-sm' : 'border opacity-60 hover:opacity-85'
                    } ${isSliderDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                    style={
                      isSelected
                        ? { borderColor: isDarkMode ? theme.accent400 : theme.dark900 }
                        : undefined
                    }
                  >
                    <div className="text-[15px] font-extrabold truncate">{t.name}</div>
                    <div className={`text-xs font-medium tabular-nums mt-0.5 ${rowMetaTone}`}>
                      {recLine}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Slide Pagination Dots */}
            <div className="flex items-center justify-center gap-1.5">
              {appState.teams.map((t) => {
                const isSelected = t.id === activeTeam.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTeam(t.id)}
                    aria-label={`Switch to ${t.name}`}
                    className="h-2 rounded-full transition-all"
                    style={{
                      width: isSelected ? '20px' : '6px',
                      backgroundColor: isSelected
                        ? isDarkMode
                          ? theme.accent400
                          : theme.dark900
                        : isDarkMode
                          ? 'rgba(148,163,184,0.35)'
                          : 'rgba(100,116,139,0.3)'
                    }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          (() => {
            const rec = computeSeasonRecord(activeTeam);
            const recLine =
              rec.total === 0
                ? 'No matches logged'
                : `${rec.wins}-${rec.losses}${rec.ties > 0 ? `-${rec.ties}` : ''} · ${rec.total} ${
                    rec.total === 1 ? 'match' : 'matches'
                  }`;
            return (
              <div className="px-1">
                <div className="text-sm font-extrabold truncate">{activeTeam.name}</div>
                <div className={`text-xs font-medium tabular-nums ${rowMetaTone}`}>{recLine}</div>
              </div>
            );
          })()
        )}

        <div
          className="space-y-3.5 will-change-transform"
          style={{
            transform: bodySwipeOffsetX ? `translateX(${bodySwipeOffsetX}px)` : undefined,
            transition: bodySwipeOffsetX ? 'none' : 'transform 180ms ease-out'
          }}
        >
        {/* Clean 2-Tab Segmented Switcher */}
        <div className={`p-1 rounded-xl grid grid-cols-2 gap-1 ${segmentedTrack}`}>
          <button
            type="button"
            onClick={() => setOverviewTab('matches')}
            {...segmentedTabProps(overviewTab === 'matches', 'py-2 text-xs font-extrabold')}
          >
            Matches
          </button>
          <button
            type="button"
            onClick={() => {
              exitBulkSelect();
              setOverviewTab('stats');
            }}
            {...segmentedTabProps(overviewTab === 'stats', 'py-2 text-xs font-extrabold')}
          >
            Player Stats
          </button>
        </div>

        {/* MATCHES LIST */}
        {overviewTab === 'matches' && (
          <>
            {activeTeam.history.length === 0 ? (
              <div className={`rounded-2xl p-6 text-center space-y-1.5 ${groupCardBg}`}>
                <History className={`w-6 h-6 mx-auto ${rowMetaTone}`} />
                <div className="text-sm font-bold">No Matches Logged</div>
                <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                  {isWorkspaceOwner
                    ? 'Logged matches will appear here for viewing, editing, or removal.'
                    : 'Logged matches will appear here for viewing.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {canEditHistory && (
                  <div className="px-1 flex items-center justify-between gap-2 min-h-[28px]">
                    {isSelectingMatches ? (
                      <>
                        <button
                          type="button"
                          onClick={toggleSelectAllMatches}
                          className="text-xs font-bold transition"
                          style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                        >
                          {selectedMatchIds.length === activeTeam.history.length
                            ? 'Deselect All'
                            : 'Select All'}
                        </button>
                        <span className={`text-xs font-semibold tabular-nums ${rowMetaTone}`}>
                          {selectedMatchIds.length} selected
                        </span>
                        <button
                          type="button"
                          onClick={exitBulkSelect}
                          className={`text-xs font-bold transition ${rowMetaTone}`}
                        >
                          Done
                        </button>
                      </>
                    ) : (
                      <>
                        <span className={`text-xs font-semibold tabular-nums ${rowMetaTone}`}>
                          {activeTeam.history.length}{' '}
                          {activeTeam.history.length === 1 ? 'match' : 'matches'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsSelectingMatches(true);
                            setSelectedMatchIds([]);
                            setConfirmBulkRemove(false);
                          }}
                          className={`text-xs font-bold transition ${rowMetaTone}`}
                        >
                          Select
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
                  {activeTeam.history.map((match) => {
                    const res = formatResultText(match.result, match.scoreSummary, isDarkMode);
                    const playedCount = new Set((match.entries || []).map((e) => e.playerId)).size;
                    const isChecked = isSelectingMatches && selectedMatchIds.includes(match.id);

                    return (
                      <button
                        key={match.id}
                        type="button"
                        onClick={() => {
                          if (isSelectingMatches) {
                            toggleSelectMatch(match.id);
                          } else {
                            setScreen({ type: 'detail', matchId: match.id });
                          }
                        }}
                        aria-pressed={isSelectingMatches ? isChecked : undefined}
                        className={`w-full min-h-[64px] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                      >
                        {isSelectingMatches && (
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                              isChecked
                                ? 'border-transparent'
                                : isDarkMode
                                  ? 'border-slate-600 bg-slate-900'
                                  : 'border-slate-300 bg-white'
                            }`}
                            style={
                              isChecked
                                ? isDarkMode
                                  ? { backgroundColor: theme.accent400, color: theme.accentText }
                                  : { backgroundColor: theme.dark900, color: theme.accent400 }
                                : undefined
                            }
                          >
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </span>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="text-[15px] font-bold truncate">
                            vs {match.opponent || 'Opponent'}
                          </div>
                          <div className={`text-xs mt-0.5 truncate tabular-nums ${rowMetaTone}`}>
                            {match.date || 'Match Day'} · {match.homeAway || 'Home'} · {playedCount} played
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-xs font-extrabold tabular-nums ${res.className}`}>
                            {res.label}
                          </span>
                          {!isSelectingMatches && <ChevronRight className={`w-4 h-4 ${rowMetaTone}`} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quiet Actions Card: Import TennisLink + Recently Deleted */}
            {!isSelectingMatches && (
              <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
                <button
                  type="button"
                  aria-disabled={!isWorkspaceOwner}
                  onClick={() => {
                    if (!isWorkspaceOwner) return showToast('Head Coach only');
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    setScreen({ type: 'import' });
                  }}
                  className={`w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition ${
                    isWorkspaceOwner ? rowInteractive : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Upload className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    <span className="text-sm font-semibold truncate">Import TennisLink</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isWorkspaceOwner ? (
                      <>
                        <span className={`text-xs font-medium ${rowMetaTone}`}>Screenshots or text</span>
                        <ChevronRight className={`w-4 h-4 ${rowMetaTone}`} />
                      </>
                    ) : (
                      <span className={`text-xs font-semibold ${rowMetaTone}`}>Head Coach</span>
                    )}
                  </div>
                </button>

                {isWorkspaceOwner && deletedMatches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setScreen({ type: 'trash' })}
                    className={`w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Trash className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                      <span className="text-sm font-semibold truncate">Recently Deleted</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`text-xs font-semibold tabular-nums ${rowMetaTone}`}>
                        {deletedMatches.length}
                      </span>
                      <ChevronRight className={`w-4 h-4 ${rowMetaTone}`} />
                    </div>
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {/* PLAYER STATS LIST */}
        {overviewTab === 'stats' && (
          <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${dividerClass}`}>
            {activeTeam.players.length === 0 ? (
              <div className={`p-6 text-center text-xs ${rowMetaTone}`}>
                No players on this team roster yet.
              </div>
            ) : (
              activeTeam.players.map((p) => {
                const s = playerStats[p.id] || {
                  totalPlayed: 0,
                  doubles: 0,
                  singles: 0,
                  mixed: 0,
                  timesOut: 0,
                  gamesWon: 0
                };
                const parts = [`${s.doubles}D`, `${s.singles}S`];
                if (s.mixed > 0) parts.push(`${s.mixed}Mx`);
                parts.push(`${s.timesOut} out`);

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setInlinePlayerEdit(null);
                      setScreen({ type: 'player', playerId: p.id });
                    }}
                    className={`w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                        {parts.join(' · ')}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-extrabold tabular-nums">
                          {s.gamesWon} games won
                        </div>
                        <div className={`text-[11px] font-medium tabular-nums ${rowMetaTone}`}>
                          {s.totalPlayed} played
                        </div>
                      </div>
                      <ChevronRight className={`w-4 h-4 ${rowMetaTone}`} />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
        </div>
      </div>

      {/* Pinned Bulk Remove Bar */}
      {overviewTab === 'matches' && isSelectingMatches && (
        <div
          className={`px-3.5 pt-2.5 pb-[calc(0.75rem+max(0.75rem,env(safe-area-inset-bottom)))] border-t shrink-0 ${
            isDarkMode ? 'border-slate-800 bg-slate-900/95' : 'border-slate-200/80 bg-white/95'
          }`}
        >
          {confirmBulkRemove ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-rose-500">
                Move {selectedMatchIds.length}{' '}
                {selectedMatchIds.length === 1 ? 'match' : 'matches'} to Recently Deleted?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmBulkRemove(false)}
                  {...btnProps('secondary', 'sm')}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBulkRemoveSelected}
                  {...btnProps('destructive', 'sm')}
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button type="button" onClick={exitBulkSelect} {...btnProps('secondary', 'md', 'flex-1')}>
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedMatchIds.length === 0}
                onClick={() => setConfirmBulkRemove(true)}
                {...btnProps('destructive', 'md', 'flex-[2] disabled:opacity-45')}
              >
                <Trash className="w-4 h-4" />
                <span>
                  Remove{selectedMatchIds.length > 0 ? ` (${selectedMatchIds.length})` : ''}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
