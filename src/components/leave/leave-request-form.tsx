"use client";

import { useActionState, useState, useMemo, useEffect } from "react";
import { submitLeaveRequest, type ActionState } from "@/app/actions/leave";
import {
  type LeaveBalanceSummary,
  type LeaveType,
  type LeaveRequest,
} from "@/lib/leave/types";
import { calculateWorkingDaysDetailed } from "@/lib/leave/holidays";
import type { AllowedUser } from "@/lib/auth/allowed-users";
import { LeaveRangeCalendar } from "@/components/leave/leave-range-calendar";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from "@/components/ui/icons";

const initialState: ActionState = {};

function toLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type LeavePrefillPayload = {
  leaveType: string;
  startDate: string;
  endDate: string;
  handoverEmail: string;
  reason: string;
};

type Props = {
  currentUserEmail: string;
  leaveTypes: LeaveType[];
  balances: LeaveBalanceSummary[];
  teamMembers: AllowedUser[];
  existingRequests?: LeaveRequest[];
  externalSelectedType?: string | null;
  externalPrefill?: LeavePrefillPayload | null;
  onSelectType?: (typeCode: string) => void;
};

export function LeaveRequestForm({
  currentUserEmail,
  leaveTypes,
  balances,
  teamMembers,
  existingRequests = [],
  externalSelectedType,
  externalPrefill,
  onSelectType,
}: Props) {
  const [state, action, pending] = useActionState(submitLeaveRequest, initialState);

  const today = useMemo(() => toLocalIso(new Date()), []);
  const [selectedType, setSelectedType] = useState<string>(
    externalSelectedType || leaveTypes[0]?.code || "annual"
  );
  const [startDate, setStartDate] = useState<string>(today);
  const [endDate, setEndDate] = useState<string>(today);
  const [activePreset, setActivePreset] = useState<"today" | "tomorrow" | "next_week" | null>("today");
  const [selectedHandover, setSelectedHandover] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [medicalCertName, setMedicalCertName] = useState<string>("");
  const [emergencyReachable, setEmergencyReachable] = useState<boolean>(false);
  const [emergencyPhone, setEmergencyPhone] = useState<string>("");
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  // Sync external selected leave type if user clicks a balance card
  useEffect(() => {
    if (externalSelectedType) {
      const timer = setTimeout(() => setSelectedType(externalSelectedType), 0);
      return () => clearTimeout(timer);
    }
  }, [externalSelectedType]);

  // Sync external prefill when user clicks "Resubmit" on a past request
  useEffect(() => {
    if (externalPrefill) {
      const timer = setTimeout(() => {
        setSelectedType(externalPrefill.leaveType);
        setStartDate(externalPrefill.startDate);
        setEndDate(externalPrefill.endDate);
        setSelectedHandover(externalPrefill.handoverEmail);
        setReason(externalPrefill.reason);
        setActivePreset(null);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [externalPrefill]);

  // Load draft from localStorage on initial render
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const savedDraft = localStorage.getItem("safaricom_leave_draft");
        if (savedDraft) {
          const draft = JSON.parse(savedDraft);
          if (draft.selectedType) setSelectedType(draft.selectedType);
          if (draft.startDate) setStartDate(draft.startDate);
          if (draft.endDate) setEndDate(draft.endDate);
          if (draft.selectedHandover) setSelectedHandover(draft.selectedHandover);
          if (draft.reason) setReason(draft.reason);
          if (draft.startDate || draft.endDate) setActivePreset(null);
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Detailed working days and holiday breakdown
  const breakdown = useMemo(() => {
    return calculateWorkingDaysDetailed(startDate, endDate);
  }, [startDate, endDate]);

  const { workingDays, holidays } = breakdown;

  // Selected leave type balance
  const selectedBalance = balances.find((b) => b.leaveType.code === selectedType);
  const currentAvailable = selectedBalance ? selectedBalance.remaining : 0;
  const projectedRemaining = currentAvailable - workingDays;
  const exceedsBalance = selectedBalance !== undefined && workingDays > currentAvailable;
  const requiresMedicalCert = selectedType === "sick" && workingDays > 3;

  // Relief colleagues options
  const reliefOptions = teamMembers.filter(
    (m) => m.email.toLowerCase() !== currentUserEmail.toLowerCase() && m.is_active
  );

  // Live handover colleague availability & clash check
  const handoverClash = useMemo(() => {
    if (!selectedHandover || !startDate || !endDate) return null;
    const lowerHandover = selectedHandover.toLowerCase();

    const overlapping = existingRequests.find((r) => {
      if (r.user_email.toLowerCase() !== lowerHandover) return false;
      if (r.status !== "approved" && r.status !== "pending") return false;
      return r.start_date <= endDate && r.end_date >= startDate;
    });

    if (overlapping) {
      const colleague = reliefOptions.find((m) => m.email.toLowerCase() === lowerHandover);
      return {
        colleagueName: colleague?.full_name || selectedHandover,
        status: overlapping.status,
        startDate: overlapping.start_date,
        endDate: overlapping.end_date,
      };
    }
    return null;
  }, [selectedHandover, startDate, endDate, existingRequests, reliefOptions]);

  // Quick Date Presets Handlers (using local dates)
  function applySingleDayPreset() {
    setStartDate(today);
    setEndDate(today);
    setActivePreset("today");
  }

  function applyTomorrowPreset() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const tomorrow = toLocalIso(d);
    setStartDate(tomorrow);
    setEndDate(tomorrow);
    setActivePreset("tomorrow");
  }

  function applyNextWeekPreset() {
    const d = new Date();
    const day = d.getDay();
    const daysUntilNextMon = ((8 - day) % 7) || 7;
    const nextMon = new Date(d);
    nextMon.setDate(d.getDate() + daysUntilNextMon);

    const nextFri = new Date(nextMon);
    nextFri.setDate(nextMon.getDate() + 4);

    setStartDate(toLocalIso(nextMon));
    setEndDate(toLocalIso(nextFri));
    setActivePreset("next_week");
  }

  function handleCalendarRangeChange(newStart: string, newEnd: string) {
    setStartDate(newStart);
    setEndDate(newEnd);
    setActivePreset(null);
  }

  function handleSaveDraft() {
    try {
      const draft = {
        selectedType,
        startDate,
        endDate,
        selectedHandover,
        reason,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem("safaricom_leave_draft", JSON.stringify(draft));
      setDraftNotice("Draft saved to this browser");
      setTimeout(() => setDraftNotice(null), 3500);
    } catch {
      setDraftNotice("Unable to save draft locally");
    }
  }

  const selectedColleague = reliefOptions.find(
    (m) => m.email.toLowerCase() === selectedHandover.toLowerCase()
  );

  return (
    <div
      id="leave-request-form-card"
      className="bg-surface-container-low p-6 lg:p-7 rounded-xl shadow-xs border border-surface-container-high"
    >
      {/* Form Header */}
      <div className="mb-5 pb-4 border-b border-surface-container-high flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline-md text-on-surface tracking-tight">Apply for Leave</h2>
          <p className="text-sm text-[#3D4A3F]">
            Fields marked <span className="font-semibold text-on-surface">*</span> are required.
          </p>
        </div>
      </div>

      <form action={action} className="flex flex-col gap-5">
        <input type="hidden" name="start_date" value={startDate} />
        <input type="hidden" name="end_date" value={endDate} />

        {/* 1. Leave Category Selection */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="leave_type" className="text-sm font-semibold text-on-surface">
            Leave Category <span className="text-[#BA1A1A]">*</span>
          </label>
          <select
            id="leave_type"
            name="leave_type"
            required
            value={selectedType}
            onChange={(e) => {
              setSelectedType(e.target.value);
              onSelectType?.(e.target.value);
            }}
            className="w-full h-11 px-4 rounded-xl bg-surface text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary appearance-none cursor-pointer border border-surface-container-high"
          >
            {leaveTypes.map((lt) => {
              const bal = balances.find((b) => b.leaveType.code === lt.code);
              const available = bal ? bal.remaining : lt.annual_days;
              return (
                <option key={lt.code} value={lt.code}>
                  {lt.name} ({available} days left)
                </option>
              );
            })}
          </select>
        </div>

        {/* 2. Quick Date Presets & Single Range Calendar */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-on-surface">
              Leave Dates <span className="text-[#BA1A1A]">*</span>
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={applySingleDayPreset}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  activePreset === "today"
                    ? "bg-primary text-on-primary border-primary"
                    : "border-outline-variant/60 bg-surface text-on-surface hover:bg-surface-container"
                }`}
              >
                Today (1d)
              </button>
              <button
                type="button"
                onClick={applyTomorrowPreset}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  activePreset === "tomorrow"
                    ? "bg-primary text-on-primary border-primary"
                    : "border-outline-variant/60 bg-surface text-on-surface hover:bg-surface-container"
                }`}
              >
                Tomorrow (1d)
              </button>
              <button
                type="button"
                onClick={applyNextWeekPreset}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  activePreset === "next_week"
                    ? "bg-primary text-on-primary border-primary"
                    : "border-outline-variant/60 bg-surface text-on-surface hover:bg-surface-container"
                }`}
              >
                Next Week (Mon–Fri)
              </button>
            </div>
          </div>

          <LeaveRangeCalendar
            startDate={startDate}
            endDate={endDate}
            onChangeRange={handleCalendarRangeChange}
            existingRequests={existingRequests}
            teamMembers={teamMembers}
            currentUserEmail={currentUserEmail}
          />
        </div>

        {/* 3. Concise Balance Impact */}
        <div
          className={`p-3.5 rounded-xl flex items-start gap-2.5 border text-sm transition-all ${
            exceedsBalance
              ? "bg-[#FFDAD6]/50 border-[#FFB2B9] text-[#93000A]"
              : "bg-primary-container/10 border-primary/20 text-on-surface"
          }`}
        >
          {exceedsBalance ? (
            <ExclamationTriangleIcon className="h-5 w-5 text-[#BA1A1A] shrink-0 mt-0.5" />
          ) : (
            <InformationCircleIcon className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          )}
          <div>
            {exceedsBalance ? (
              <span>
                Needs <strong>{workingDays} working {workingDays === 1 ? "day" : "days"}</strong>, but you only have{" "}
                <strong>{currentAvailable} left</strong>.
              </span>
            ) : workingDays === 0 ? (
              <span>Selected dates fall only on weekends or public holidays (0 working days).</span>
            ) : (
              <span>
                Uses <strong>{workingDays} {workingDays === 1 ? "day" : "days"}</strong>. You&apos;ll have{" "}
                <strong>{projectedRemaining} left</strong>.
              </span>
            )}
            {holidays.length > 0 && (
              <div className="mt-1 text-xs text-[#3D4A3F]">
                Excludes {holidays.map((h) => h.name).join(", ")}.
              </div>
            )}
          </div>
        </div>

        {/* Conditional Rule: Medical Certificate for Sick Leave > 3 Days */}
        {requiresMedicalCert && (
          <div className="p-3.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/60 text-xs text-[#92400E] flex flex-col gap-2">
            <div className="font-semibold">
              Medical certificate required when sick leave exceeds 3 working days.
            </div>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={(e) => setMedicalCertName(e.target.files?.[0]?.name || "")}
              className="text-xs text-on-surface file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:opacity-90 cursor-pointer"
            />
            {medicalCertName && (
              <span className="text-xs font-medium text-[#003317]">
                Attached: {medicalCertName}
              </span>
            )}
          </div>
        )}

        {/* 4. Designated Relief Colleague */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="handover_email" className="text-sm font-semibold text-on-surface">
              Relief Colleague
            </label>
            <span className="text-xs font-medium text-[#3D4A3F]">Optional</span>
          </div>
          <select
            id="handover_email"
            name="handover_email"
            value={selectedHandover}
            onChange={(e) => setSelectedHandover(e.target.value)}
            className="w-full h-11 px-4 rounded-xl bg-surface text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary appearance-none cursor-pointer border border-surface-container-high"
          >
            <option value="">Select covering team member (optional)...</option>
            {reliefOptions.map((member) => (
              <option key={member.email} value={member.email}>
                {member.full_name || member.email} ({member.email})
              </option>
            ))}
          </select>

          {workingDays >= 3 && !selectedHandover && (
            <p className="text-xs text-[#3D4A3F]">
              Tip: For 3+ days away, selecting a relief colleague helps your manager approve faster.
            </p>
          )}

          {/* Live Handover Availability Feedback */}
          {selectedHandover && (
            <div className="mt-1">
              {handoverClash ? (
                <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
                  <ExclamationTriangleIcon className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Relief clash: </span>
                    <span>
                      {handoverClash.colleagueName} has {handoverClash.status} leave from{" "}
                      <strong>{handoverClash.startDate}</strong> to <strong>{handoverClash.endDate}</strong>.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-[#C4ECD0] bg-[#C4ECD0]/40 px-3 py-2 text-xs text-[#003317]">
                  <CheckCircleIcon className="h-4 w-4 text-[#00A859] shrink-0" />
                  <span>
                    <strong>{selectedColleague?.full_name || selectedHandover}</strong> is available during these dates.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. Handover Brief & Notes */}
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between items-center">
            <label htmlFor="reason" className="text-sm font-semibold text-on-surface">
              Handover Notes
            </label>
            <span className="text-xs font-medium text-[#3D4A3F]">
              {reason.length > 0 ? `${reason.length} / 300` : "Optional"}
            </span>
          </div>
          <textarea
            id="reason"
            name="reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Pending tasks or handover notes for your relief colleague..."
            className="w-full p-3.5 rounded-xl bg-surface text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary resize-none border border-surface-container-high placeholder:text-[#3D4A3F]/60"
          />
        </div>

        {/* 6. Emergency Reachability Checkbox (Unticked by default, with explicit phone number) */}
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-start gap-3">
            <input
              id="emergency"
              name="emergency_reachable"
              type="checkbox"
              checked={emergencyReachable}
              onChange={(e) => setEmergencyReachable(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
            />
            <label htmlFor="emergency" className="text-sm text-on-surface select-none cursor-pointer leading-snug">
              I can be reached on my emergency phone number while away
              {emergencyPhone.trim() ? ` (${emergencyPhone.trim()})` : ""}
            </label>
          </div>
          {emergencyReachable && (
            <input
              type="tel"
              value={emergencyPhone}
              onChange={(e) => setEmergencyPhone(e.target.value)}
              placeholder="Enter emergency phone number (e.g. +254 712 345 678)"
              className="ml-7 h-10 px-3.5 rounded-lg bg-surface text-on-surface text-sm border border-surface-container-high focus:outline-none focus:ring-2 focus:ring-primary"
            />
          )}
        </div>

        {/* Draft Notification */}
        {draftNotice && (
          <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/10 px-3.5 py-2.5 text-xs font-medium text-primary">
            <CheckCircleIcon className="h-4 w-4 shrink-0" />
            <span>{draftNotice}</span>
          </div>
        )}

        {/* Action Notifications */}
        {state.error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#FFB2B9] bg-[#FFDAD6] p-3.5 text-xs font-semibold text-[#93000A]"
          >
            <ExclamationTriangleIcon className="h-4 w-4 text-[#BA1A1A] shrink-0 mt-0.5" />
            <span>{state.error}</span>
          </div>
        )}

        {state.success && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[#A8D0B5] bg-[#C4ECD0] p-3.5 text-xs font-semibold text-[#003317]"
          >
            <CheckCircleIcon className="h-4 w-4 text-[#006D38] shrink-0" />
            <span>{state.success}</span>
          </div>
        )}

        {/* 7. Action Buttons */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="flex-1 py-3 px-4 rounded-xl border border-outline-variant text-on-surface font-semibold hover:bg-surface-container transition-all active:scale-95 text-sm cursor-pointer"
          >
            Save Draft
          </button>
          <button
            type="submit"
            disabled={pending || workingDays === 0 || exceedsBalance}
            className="flex-1 py-3 px-4 rounded-xl bg-primary text-on-primary font-semibold hover:opacity-95 transition-all shadow-sm active:scale-95 disabled:opacity-50 disabled:pointer-events-none text-sm cursor-pointer"
          >
            {pending
              ? "Submitting…"
              : `Submit Request (${workingDays}d)`}
          </button>
        </div>
      </form>
    </div>
  );
}
