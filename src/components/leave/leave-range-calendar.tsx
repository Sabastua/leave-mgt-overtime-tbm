"use client";

import { useMemo, useState } from "react";
import { getKenyanHolidays } from "@/lib/leave/holidays";
import type { LeaveRequest } from "@/lib/leave/types";
import type { AllowedUser } from "@/lib/auth/allowed-users";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

function toIsoDate(year: number, monthZeroBased: number, day: number): string {
  return `${year}-${String(monthZeroBased + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

type Props = {
  startDate: string;
  endDate: string;
  onChangeRange: (start: string, end: string) => void;
  existingRequests: LeaveRequest[];
  teamMembers: AllowedUser[];
  currentUserEmail: string;
};

export function LeaveRangeCalendar({
  startDate,
  endDate,
  onChangeRange,
  existingRequests,
  teamMembers,
  currentUserEmail,
}: Props) {
  const initialDate = useMemo(() => {
    const [y, m] = startDate.split("-").map(Number);
    return y && m ? { year: y, month: m - 1 } : { year: new Date().getFullYear(), month: new Date().getMonth() };
  }, [startDate]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [selectingEnd, setSelectingEnd] = useState(false);

  // Sync view month when external preset jumps to another month
  const [prevStart, setPrevStart] = useState(startDate);
  if (startDate !== prevStart) {
    setPrevStart(startDate);
    const [y, m] = startDate.split("-").map(Number);
    if (y && m && (y !== viewYear || m - 1 !== viewMonth)) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }

  const holidays = useMemo(() => getKenyanHolidays(viewYear), [viewYear]);

  const memberNameMap = useMemo(
    () => new Map(teamMembers.map((m) => [m.email.toLowerCase(), m.full_name || m.email])),
    [teamMembers]
  );

  // Map YYYY-MM-DD -> list of teammate names away (approved or pending)
  const teammatesAwayByDate = useMemo(() => {
    const map = new Map<string, string[]>();
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const monthStart = `${monthPrefix}-01`;
    const monthEnd = toIsoDate(viewYear, viewMonth, daysInMonth);

    for (const req of existingRequests) {
      if (req.status !== "approved" && req.status !== "pending") continue;
      if (req.user_email.toLowerCase() === currentUserEmail.toLowerCase()) continue;
      if (req.end_date < monthStart || req.start_date > monthEnd) continue;

      const name = memberNameMap.get(req.user_email.toLowerCase()) || req.user_email;
      const startDay = req.start_date > monthStart ? Number(req.start_date.slice(8, 10)) : 1;
      const endDay = req.end_date < monthEnd ? Number(req.end_date.slice(8, 10)) : daysInMonth;

      for (let d = startDay; d <= endDay; d++) {
        const iso = toIsoDate(viewYear, viewMonth, d);
        const list = map.get(iso) || [];
        if (!list.includes(name)) list.push(name);
        map.set(iso, list);
      }
    }
    return map;
  }, [existingRequests, viewYear, viewMonth, currentUserEmail, memberNameMap]);

  // Teammates away during the currently selected [startDate, endDate]
  const teammatesAwayInSelectedRange = useMemo(() => {
    if (!startDate || !endDate) return [];
    const names = new Set<string>();
    for (const req of existingRequests) {
      if (req.status !== "approved" && req.status !== "pending") continue;
      if (req.user_email.toLowerCase() === currentUserEmail.toLowerCase()) continue;
      if (req.start_date <= endDate && req.end_date >= startDate) {
        names.add(memberNameMap.get(req.user_email.toLowerCase()) || req.user_email);
      }
    }
    return Array.from(names);
  }, [existingRequests, startDate, endDate, currentUserEmail, memberNameMap]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  // Monday-first offset: Mon=0 .. Sun=6
  const firstDayOfWeek = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;

  function goPrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleDayClick(iso: string) {
    if (!selectingEnd) {
      onChangeRange(iso, iso);
      setSelectingEnd(true);
    } else {
      if (iso < startDate) {
        onChangeRange(iso, startDate);
      } else {
        onChangeRange(startDate, iso);
      }
      setSelectingEnd(false);
    }
  }

  return (
    <div className="rounded-xl border border-surface-container-high bg-surface p-4">
      {/* Month Header */}
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={goPrevMonth}
          aria-label="Previous month"
          className="rounded-lg p-1.5 text-[#3D4A3F] hover:bg-surface-container transition cursor-pointer"
        >
          <ChevronLeftIcon className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold text-on-surface">{monthLabel}</div>
        <button
          type="button"
          onClick={goNextMonth}
          aria-label="Next month"
          className="rounded-lg p-1.5 text-[#3D4A3F] hover:bg-surface-container transition cursor-pointer"
        >
          <ChevronRightIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Weekday Headers (Mon - Sun) */}
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-[#3D4A3F] mb-1.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, idx) => (
          <div key={day} className={idx >= 5 ? "text-[#6D7B6E]" : ""}>
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Days */}
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstDayOfWeek }, (_, i) => (
          <div key={`empty-${i}`} className="h-9" />
        ))}

        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const iso = toIsoDate(viewYear, viewMonth, day);
          const dayOfWeek = new Date(viewYear, viewMonth, day).getDay();
          const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
          const holidayName = holidays.get(iso);
          const awayNames = teammatesAwayByDate.get(iso) || [];

          const isStart = iso === startDate;
          const isEnd = iso === endDate;
          const isInRange = startDate && endDate && iso > startDate && iso < endDate;

          const tooltipParts: string[] = [];
          if (holidayName) tooltipParts.push(`Public Holiday: ${holidayName}`);
          if (awayNames.length > 0) tooltipParts.push(`Away: ${awayNames.join(", ")}`);

          return (
            <button
              key={iso}
              type="button"
              onClick={() => handleDayClick(iso)}
              title={tooltipParts.join(" | ") || undefined}
              className={`relative h-9 rounded-lg text-xs font-medium tabular-nums transition flex flex-col items-center justify-center cursor-pointer ${
                isStart || isEnd
                  ? "bg-primary text-on-primary font-semibold shadow-2xs"
                  : isInRange
                  ? isWeekend
                    ? "bg-[#C4ECD0]/50 text-[#3D4A3F]"
                    : "bg-[#C4ECD0] text-[#003317] font-semibold"
                  : holidayName
                  ? "bg-[#FEF3C7]/70 text-[#92400E] hover:bg-[#FEF3C7]"
                  : isWeekend
                  ? "bg-surface-container-low text-[#3D4A3F]/75 hover:bg-surface-container"
                  : "text-on-surface hover:bg-surface-container"
              }`}
            >
              <span>{day}</span>
              {(holidayName || awayNames.length > 0) && (
                <span className="flex items-center gap-0.5 absolute bottom-1">
                  {holidayName && (
                    <span
                      className={`h-1 w-1 rounded-full ${
                        isStart || isEnd ? "bg-white" : "bg-[#D97706]"
                      }`}
                    />
                  )}
                  {awayNames.length > 0 && (
                    <span
                      className={`h-1 w-1 rounded-full ${
                        isStart || isEnd ? "bg-white" : "bg-[#00668A]"
                      }`}
                    />
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Range & Legend */}
      <div className="mt-3 pt-3 border-t border-surface-container-high flex flex-col gap-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-on-surface">
            {startDate === endDate
              ? formatShortDate(startDate)
              : `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`}
          </span>
          <span className="text-[#3D4A3F]">
            {selectingEnd ? "Click an end date" : "Click a date to start"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#3D4A3F]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-surface-container-high" />
            Weekend
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#D97706]" />
            Public Holiday
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#00668A]" />
            Teammate Away
          </span>
        </div>

        {teammatesAwayInSelectedRange.length > 0 && (
          <div className="rounded-lg bg-[#E0F2FE]/60 border border-[#BAE6FD] px-3 py-2 text-xs text-[#004C69]">
            <span className="font-semibold">Team overlap:</span>{" "}
            {teammatesAwayInSelectedRange.join(", ")}{" "}
            {teammatesAwayInSelectedRange.length === 1 ? "is" : "are"} also away during these dates.
          </div>
        )}
      </div>
    </div>
  );
}
