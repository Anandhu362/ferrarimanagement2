// frontend/src/components/shared/PremiumCalendar.jsx
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * PremiumCalendar - A high-end fintech-style date picker dropdown.
 * @param {Array} selectedDates - Array of ISO format date strings (['YYYY-MM-DD', ...]).
 * @param {string|Array} selectedDate - Single date string ('YYYY-MM-DD') or array.
 * @param {function} onDateSelect - Callback function(dateStringOrArray).
 * @param {function} onSelectDate - Callback function(dateString).
 * @param {boolean} isOpen - Controls visibility.
 * @param {function} onClose - Closes the dropdown.
 * @param {string} accentColor - 'dark' | 'rose' | 'emerald' | 'brand'
 * @param {node} children - Optional custom UI (like Download buttons) to render at the bottom.
 */
export default function PremiumCalendar({ 
  selectedDates = [], 
  selectedDate = null,
  onDateSelect, 
  onSelectDate,
  isOpen = true, 
  onClose, 
  accentColor = 'dark',
  children 
}) {
  const [viewDate, setViewDate] = useState(new Date());
  // 'date' (days grid), 'month' (12 months grid), 'year' (decade grid)
  const [viewMode, setViewMode] = useState('date');
  const [coords, setCoords] = useState(null);
  const anchorRef = useRef(null);
  const calendarRef = useRef(null);

  // Normalize both selectedDates and selectedDate into a unified Array of strings
  const normalizedDates = useMemo(() => {
    const list = [];
    if (Array.isArray(selectedDates)) {
      list.push(...selectedDates);
    } else if (typeof selectedDates === 'string' && selectedDates.trim()) {
      list.push(selectedDates.trim());
    }

    if (Array.isArray(selectedDate)) {
      list.push(...selectedDate);
    } else if (typeof selectedDate === 'string' && selectedDate.trim()) {
      list.push(selectedDate.trim());
    }
    return [...new Set(list.filter(Boolean))];
  }, [selectedDates, selectedDate]);

  // Extract the first date as a primitive string to prevent referential equality loops
  const firstSelectedDate = normalizedDates.length > 0 ? normalizedDates[0] : null;

  // Sync viewDate and reset view mode when the calendar opens
  useEffect(() => {
    if (isOpen) {
      if (firstSelectedDate) {
        const parsed = new Date(firstSelectedDate);
        if (!isNaN(parsed.getTime())) {
          setViewDate(parsed);
        }
      } else {
        setViewDate(new Date());
      }
      setViewMode('date'); 
    }
  }, [isOpen, firstSelectedDate]);

  // Compute viewport-safe fixed coordinates relative to the trigger container so the calendar
  // opens directly anchored to its trigger button without flying in from the top or clipping.
  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const parent = anchorRef.current?.parentElement;
      if (!parent) return;

      // Measure the trigger button inside the parent if present, otherwise the parent itself
      const triggerEl = parent.querySelector('button') || parent;
      const rect = triggerEl.getBoundingClientRect();
      const calWidth = 304;
      const calHeight = calendarRef.current?.offsetHeight || 340;
      const margin = 12;

      // Align right edge if trigger is on the right half of the viewport, otherwise left edge
      let left = rect.left + calWidth > window.innerWidth - margin
        ? rect.right - calWidth
        : rect.left;
      left = Math.max(margin, Math.min(left, window.innerWidth - calWidth - margin));

      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const spaceAbove = rect.top - margin;

      let top;
      if (spaceBelow >= calHeight || spaceBelow >= spaceAbove) {
        top = rect.bottom + 8;
        if (top + calHeight > window.innerHeight - margin) {
          top = Math.max(margin, window.innerHeight - calHeight - margin);
        }
      } else {
        top = Math.max(margin, rect.top - calHeight - 8);
      }

      setCoords({ top, left });
    };

    updatePosition();
    const rafId = requestAnimationFrame(updatePosition);

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, viewMode]);

  if (!isOpen) return <span ref={anchorRef} className="hidden" aria-hidden="true" />;

  const currentYear = viewDate.getFullYear();
  const currentMonth = viewDate.getMonth();

  // Dynamic Header Label
  const getHeaderLabel = () => {
    if (viewMode === 'date') return viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    if (viewMode === 'month') return currentYear.toString();
    if (viewMode === 'year') {
      const start = Math.floor(currentYear / 12) * 12;
      return `${start} - ${start + 11}`;
    }
  };

  // Header Click Handler (Zoom out)
  const handleHeaderClick = (e) => {
    e.stopPropagation();
    if (viewMode === 'date') setViewMode('year'); // Fast jump to years
    else if (viewMode === 'month') setViewMode('year');
    else setViewMode('date'); // Reset if clicked again
  };

  // Navigation Handlers based on View Mode
  const handlePrev = (e) => {
    e.stopPropagation();
    const d = new Date(viewDate);
    if (viewMode === 'date') d.setMonth(d.getMonth() - 1);
    else if (viewMode === 'month') d.setFullYear(d.getFullYear() - 1);
    else if (viewMode === 'year') d.setFullYear(d.getFullYear() - 12);
    setViewDate(d);
  };

  const handleNext = (e) => {
    e.stopPropagation();
    const d = new Date(viewDate);
    if (viewMode === 'date') d.setMonth(d.getMonth() + 1);
    else if (viewMode === 'month') d.setFullYear(d.getFullYear() + 1);
    else if (viewMode === 'year') d.setFullYear(d.getFullYear() + 12);
    setViewDate(d);
  };

  // Selection Handlers for Fast Zoom-in
  const handleYearSelect = (e, year) => {
    e.stopPropagation();
    const d = new Date(viewDate);
    d.setFullYear(year);
    setViewDate(d);
    setViewMode('month'); // Drop down to month view
  };

  const handleMonthSelect = (e, monthIndex) => {
    e.stopPropagation();
    const d = new Date(viewDate);
    d.setMonth(monthIndex);
    setViewDate(d);
    setViewMode('date'); // Drop down to day view
  };

  const handleDaySelect = (e, day) => {
    e.stopPropagation();
    const m = String(currentMonth + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    const dateString = `${currentYear}-${m}-${d}`;
    
    let newSelectedDates;

    if (e.ctrlKey || e.metaKey) {
      if (normalizedDates.includes(dateString)) {
        newSelectedDates = normalizedDates.filter(date => date !== dateString);
      } else {
        newSelectedDates = [...normalizedDates, dateString];
      }
    } else {
      newSelectedDates = [dateString];
    }
    
    if (typeof onSelectDate === 'function') {
      onSelectDate(dateString);
    }

    if (typeof onDateSelect === 'function') {
      // If consumer specifically provided `selectedDate` (singular) and not `selectedDates`,
      // pass dateString so singular consumers get the date value directly
      if (selectedDate !== null && selectedDate !== undefined && (!selectedDates || selectedDates.length === 0)) {
        onDateSelect(dateString, newSelectedDates);
      } else {
        onDateSelect(newSelectedDates, dateString);
      }
    }
  };

  // Setup for Days Grid
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const emptyDays = Array.from({ length: firstDayOfMonth }, (_, i) => i);
  const todayStr = new Date().toISOString().split('T')[0];

  // Setup for Years Grid (12-year window)
  const startYear = Math.floor(currentYear / 12) * 12;
  const years = Array.from({length: 12}, (_, i) => startYear + i);
  
  // Setup for Months Grid
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Style selector for active day
  const getSelectedDayClasses = () => {
    switch (accentColor) {
      case 'rose':
        return 'bg-rose-600 text-white font-bold shadow-lg shadow-rose-600/30 ring-2 ring-rose-600 ring-offset-2 scale-105';
      case 'emerald':
        return 'bg-emerald-600 text-white font-bold shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-600 ring-offset-2 scale-105';
      case 'brand':
        return 'bg-[#5F558C] text-white font-bold shadow-lg shadow-[#2B2640]/25 ring-2 ring-[#5F558C] ring-offset-2 scale-105';
      case 'dark':
      default:
        return 'bg-slate-900 text-white font-bold shadow-lg shadow-slate-900/25 ring-2 ring-slate-900 ring-offset-2 scale-105';
    }
  };

  const calendarOverlay = (
    <>
      {/* Invisible Backdrop */}
      <div 
        className="fixed inset-0 z-[9990] bg-transparent" 
        onClick={onClose}
      ></div>
      
      {/* Portal Calendar Box (anchored directly to trigger, zero fly-in from top) */}
      <div
        ref={calendarRef}
        style={
          coords
            ? { top: `${coords.top}px`, left: `${coords.left}px`, opacity: 1 }
            : { top: '0px', left: '0px', opacity: 0, pointerEvents: 'none' }
        }
        className="fixed p-5 bg-white rounded-[1.5rem] shadow-[0_24px_60px_rgba(15,23,42,0.22)] border border-slate-200/80 z-[9999] w-[304px] transition-opacity duration-150"
      >
        
        {/* Navigation Header */}
        <div className="flex justify-between items-center mb-5">
          <button 
            type="button" 
            onClick={handlePrev}
            className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-500 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <button 
            type="button"
            onClick={handleHeaderClick}
            className="text-[15px] font-bold text-slate-900 tracking-tight hover:text-brand-light transition-colors px-3 py-1 rounded-lg hover:bg-slate-50"
          >
            {getHeaderLabel()}
          </button>

          <button 
            type="button" 
            onClick={handleNext}
            className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-slate-100 text-slate-500 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        {/* ======================= */}
        {/* VIEW: YEARS GRID        */}
        {/* ======================= */}
        {viewMode === 'year' && (
          <div className="grid grid-cols-3 gap-2 mt-2">
            {years.map(y => {
              const isCurrentYear = y === currentYear;
              return (
                <button 
                  type="button" 
                  key={y}
                  onClick={(e) => handleYearSelect(e, y)} 
                  className={`py-3 text-sm font-semibold rounded-xl transition-all ${
                    isCurrentYear 
                      ? accentColor === 'rose'
                        ? 'bg-rose-600 text-white shadow-md'
                        : 'bg-slate-900 text-white shadow-md' 
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {y}
                </button>
              );
            })}
          </div>
        )}

        {/* ======================= */}
        {/* VIEW: MONTHS GRID       */}
        {/* ======================= */}
        {viewMode === 'month' && (
          <div className="grid grid-cols-3 gap-2 mt-2">
            {shortMonths.map((m, i) => {
              const isCurrentMonth = i === currentMonth;
              return (
                <button 
                  type="button" 
                  key={m}
                  onClick={(e) => handleMonthSelect(e, i)} 
                  className={`py-3 text-sm font-semibold rounded-xl transition-all ${
                    isCurrentMonth 
                      ? accentColor === 'rose'
                        ? 'bg-rose-600 text-white shadow-md'
                        : 'bg-slate-900 text-white shadow-md' 
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        )}

        {/* ======================= */}
        {/* VIEW: DAYS GRID (Default)*/}
        {/* ======================= */}
        {viewMode === 'date' && (
          <>
            <div className="grid grid-cols-7 gap-1 mb-2">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
                <div key={day} className="text-[10px] font-bold text-slate-400 text-center uppercase tracking-wider">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {emptyDays.map((_, i) => (
                <div key={`empty-${i}`} className="w-9 h-9"></div>
              ))}

              {days.map((day) => {
                const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const isSelected = normalizedDates.includes(dateStr);
                const isToday = todayStr === dateStr;

                return (
                  <button
                    type="button" 
                    key={day}
                    onClick={(e) => handleDaySelect(e, day)}
                    className={`w-9 h-9 flex items-center justify-center rounded-full text-xs transition-all duration-150 ${
                      isSelected 
                        ? getSelectedDayClasses()
                        : isToday 
                          ? 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100 font-bold ring-1 ring-emerald-200'
                          : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Footer Actions */}
        {children ? (
          children
        ) : (
          normalizedDates.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-50 flex justify-center">
              <button 
                type="button" 
                onClick={(e) => { 
                  e.stopPropagation(); 
                  if (typeof onDateSelect === 'function') onDateSelect([]); 
                  if (typeof onSelectDate === 'function') onSelectDate(null);
                  onClose && onClose(); 
                }}
                className="text-[11px] font-bold text-rose-500 hover:text-rose-600 uppercase tracking-widest transition-colors"
              >
                Clear Filter
              </button>
            </div>
          )
        )}
      </div>
    </>
  );

  return (
    <>
      <span ref={anchorRef} className="hidden" aria-hidden="true" />
      {typeof document !== 'undefined' ? createPortal(calendarOverlay, document.body) : calendarOverlay}
    </>
  );
}