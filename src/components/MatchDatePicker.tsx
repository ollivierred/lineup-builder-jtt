import { useEffect, useRef, useState } from 'react';
import { DATE_MONTHS_FULL } from '../constants';
import type { AppTheme, BtnPropsFn } from '../types';
import { formatMatchDateValue, parseMatchDateValue } from '../utils/dateUtils';
import { useDialogFocus } from '../utils/uiHelpers';
import { Calendar, ChevronLeft, ChevronRight } from './Icons';

interface MatchDatePickerProps {
  value: string;
  onChange: (nextDate: string, applyAll: boolean) => void;
  teamCount?: number;
  inputSurface: string;
  cardSurface: string;
  isDarkMode: boolean;
  theme: AppTheme;
  btnProps: BtnPropsFn;
}

function DatePickerDialogFrame({
  onClose,
  cardSurface,
  children
}: {
  onClose: () => void;
  cardSurface: string;
  children: React.ReactNode;
}) {
  const dialogRef = useDialogFocus(onClose);
  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Choose match date"
      className={`absolute left-0 top-full mt-2 z-30 w-[min(296px,calc(100vw-3rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border shadow-xl p-3 space-y-2.5 outline-none ${cardSurface}`}
    >
      {children}
    </div>
  );
}

export function MatchDatePicker({
  value,
  onChange,
  teamCount = 1,
  inputSurface,
  cardSurface,
  isDarkMode,
  theme,
  btnProps
}: MatchDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [applyAll, setApplyAll] = useState(false);
  const [viewDate, setViewDate] = useState<Date>(() => parseMatchDateValue(value) || new Date());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isOpen]);

  const toggleOpen = () => {
    if (!isOpen) {
      setViewDate(parseMatchDateValue(value) || new Date());
      setApplyAll(false);
    }
    setIsOpen((o) => !o);
  };

  const selectedDate = parseMatchDateValue(value);
  const today = new Date();
  const viewYear = viewDate.getFullYear();
  const viewMonth = viewDate.getMonth();
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const shiftMonth = (delta: number) => {
    setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const selectDay = (day: number) => {
    const chosen = new Date(viewYear, viewMonth, day);
    onChange(formatMatchDateValue(chosen), applyAll);
    setIsOpen(false);
  };

  const subtle = isDarkMode ? 'text-slate-400' : 'text-slate-600';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label="Select match date"
        className={`mt-1.5 h-[44px] w-full rounded-xl border px-3 text-sm font-semibold flex items-center justify-between gap-2 text-left transition ${inputSurface}`}
      >
        <span className={`truncate ${value ? '' : `${subtle} font-medium`}`}>
          {value || 'Sun, Nov 22'}
        </span>
        <Calendar className={`w-4 h-4 shrink-0 ${subtle}`} />
      </button>

      {isOpen && (
        <DatePickerDialogFrame onClose={() => setIsOpen(false)} cardSurface={cardSurface}>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              {...btnProps('secondary', 'icon')}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-sm font-extrabold">
              {DATE_MONTHS_FULL[viewMonth]} {viewYear}
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              {...btnProps('secondary', 'icon')}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
              <div key={d} className={`py-1 text-xs font-bold uppercase ${subtle}`}>
                {d}
              </div>
            ))}
            {cells.map((day, idx) => {
              if (!day) return <div key={`empty-${idx}`} />;
              const isSelected =
                selectedDate &&
                selectedDate.getFullYear() === viewYear &&
                selectedDate.getMonth() === viewMonth &&
                selectedDate.getDate() === day;
              const isToday =
                today.getFullYear() === viewYear &&
                today.getMonth() === viewMonth &&
                today.getDate() === day;
              const cellDate = new Date(viewYear, viewMonth, day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => selectDay(day)}
                  aria-label={formatMatchDateValue(cellDate)}
                  aria-pressed={Boolean(isSelected)}
                  aria-current={isToday ? 'date' : undefined}
                  className={`h-9 w-full rounded-xl text-sm flex items-center justify-center transition ${
                    isSelected
                      ? 'font-extrabold shadow-sm'
                      : isToday
                        ? `font-extrabold ring-1 ring-slate-400/70 ${isDarkMode ? 'hover:bg-slate-800 text-slate-100' : 'hover:bg-slate-100 text-slate-900'}`
                        : `font-semibold ${isDarkMode ? 'hover:bg-slate-800 text-slate-200' : 'hover:bg-slate-100 text-slate-700'}`
                  }`}
                  style={
                    isSelected
                      ? isDarkMode
                        ? { backgroundColor: theme.accent400, color: theme.accentText }
                        : { backgroundColor: theme.dark900, color: theme.accent400 }
                      : undefined
                  }
                >
                  {day}
                </button>
              );
            })}
          </div>

          {teamCount > 1 && (
            <div className={`pt-2 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
              <button
                type="button"
                role="switch"
                aria-checked={applyAll}
                onClick={() => setApplyAll((v) => !v)}
                className={`w-full px-2 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left transition ${
                  isDarkMode ? 'hover:bg-slate-800/80' : 'hover:bg-slate-100/80'
                }`}
              >
                <span className="text-xs font-bold">Apply to all {teamCount} teams</span>
                <span
                  className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                    applyAll ? '' : isDarkMode ? 'bg-slate-700' : 'bg-slate-300'
                  }`}
                  style={
                    applyAll
                      ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                      : undefined
                  }
                >
                  <span
                    className={`w-4 h-4 rounded-full shadow-sm transition-transform ${
                      applyAll ? 'translate-x-4' : 'translate-x-0'
                    }`}
                    style={{
                      backgroundColor: applyAll
                        ? isDarkMode
                          ? theme.dark950
                          : theme.accent400
                        : '#FFFFFF'
                    }}
                  />
                </span>
              </button>
            </div>
          )}

          <div className={`flex items-center justify-between gap-2 pt-2 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
            <div>
              {value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('', applyAll);
                    setIsOpen(false);
                  }}
                  {...btnProps('secondary', 'sm')}
                >
                  Clear
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onChange(formatMatchDateValue(new Date()), applyAll);
                setIsOpen(false);
              }}
              {...btnProps('primary', 'sm')}
            >
              Today
            </button>
          </div>
        </DatePickerDialogFrame>
      )}
    </div>
  );
}
