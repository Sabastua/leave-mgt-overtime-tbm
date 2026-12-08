"use client";

import { motion } from "motion/react";
import type { LeaveType, LeaveRequest } from "@/lib/leave/types";

export type RadialStackedCardProps = {
  leaveType: LeaveType;
  entitled: number;
  baseEntitled?: number;
  carriedForward?: number;
  approved: number;
  pending: number;
  remaining: number;
  activeLeaveRequest?: LeaveRequest | null;
  upcomingLeaveRequest?: LeaveRequest | null;
  categoryIndex?: number;
  isSelected?: boolean;
  onSelectType?: (typeCode: string) => void;
};

export function LeaveRadialStackedCard({
  leaveType,
  entitled,
  carriedForward = 0,
  pending,
  remaining,
  isSelected = false,
  onSelectType,
}: RadialStackedCardProps) {
  const remainingPercent =
    entitled > 0
      ? Math.max(0, Math.min(100, Math.round((remaining / entitled) * 100)))
      : 0;

  return (
    <button
      type="button"
      onClick={() => onSelectType?.(leaveType.code)}
      className={`w-full text-left bg-surface-container-low p-4 rounded-xl flex items-center gap-3.5 transition-all duration-150 border cursor-pointer ${
        isSelected
          ? "border-primary ring-2 ring-primary/20 bg-surface-container-lowest shadow-sm"
          : "border-surface-container-high hover:border-outline-variant hover:bg-surface-container-lowest"
      }`}
    >
      {/* Compact Circular Progress Ring (Uniform Primary Green) */}
      <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
          <path
            className="text-surface-container-high"
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
          />
          <motion.path
            className="text-primary"
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            initial={{ strokeDasharray: "0, 100" }}
            animate={{ strokeDasharray: `${remainingPercent}, 100` }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <span className="absolute text-xs font-bold text-on-surface tabular-nums">
          {remaining}
        </span>
      </div>

      {/* Compact Metric Details */}
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-on-surface truncate">
          {leaveType.name}
        </div>
        <div className="text-xs text-[#3D4A3F] tabular-nums mt-0.5">
          <strong className="font-semibold text-on-surface">{remaining}</strong> of {entitled} days left
        </div>
        {(pending > 0 || carriedForward > 0) && (
          <div className="text-xs mt-0.5 font-medium text-[#3D4A3F]">
            {pending > 0 ? (
              <span className="text-[#92400E]">{pending}d pending</span>
            ) : (
              <span className="text-primary">+{carriedForward}d carried over</span>
            )}
          </div>
        )}
      </div>
    </button>
  );
}
