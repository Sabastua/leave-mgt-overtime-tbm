"use client";

import { useState, useMemo, useEffect, useTransition } from "react";
import type { LeaveType, LeaveRequest, LeaveBalanceSummary } from "@/lib/leave/types";
import {
  parseOvertimeRecordMeta,
  type OvertimeRecord,
  type OvertimeStats,
} from "@/lib/overtime/types";
import type { AllowedUser } from "@/lib/auth/allowed-users";
import { LeaveRequestForm, type LeavePrefillPayload } from "@/components/leave/leave-request-form";
import { OvertimeRequestForm } from "@/components/overtime/overtime-request-form";
import { TeamCalendar } from "@/components/calendar/team-calendar";
import { AdminOverview } from "@/components/admin/admin-overview";
import { TeamManagement } from "@/components/team/team-management";
import { ChangePasswordModal } from "@/components/dashboard/change-password-modal";
import { LeaveRadialStackedCard } from "@/components/dashboard/leave-radial-stacked";
import { OvertimeReceiptModal } from "@/components/overtime/overtime-receipt-modal";
import { cancelLeaveRequest } from "@/app/actions/leave";
import { cancelOvertimeRequest } from "@/app/actions/overtime";
import { signOut } from "@/app/login/actions";
import { calculateWorkingDaysDetailed } from "@/lib/leave/holidays";
import {
  CalendarIcon,
  ClockIcon,
  UsersIcon,
  ChartBarIcon,
  CheckCircleIcon,
  XCircleIcon,
  MagnifyingGlassIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  UserIcon,
  KeyIcon,
  BellIcon,
  TrashIcon,
} from "@/components/ui/icons";

function formatLeaveDate(dateStr: string) {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    if (!y || !m || !d) return dateStr;
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return dateStr;
  }
}

const STATUS_BADGE: Record<string, string> = {
  pending: "bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]",
  approved: "bg-[#C4ECD0] text-[#003317] border border-[#A8D0B5]",
  rejected: "bg-[#FFDAD6] text-[#93000A] border border-[#FFB2B9]",
  cancelled: "bg-[#E2E2E2] text-[#3D4A3F] border border-[#BCCABC]",
};

type Props = {
  currentUserEmail: string;
  currentMember: AllowedUser;
  isApprover: boolean;
  teamMembers: AllowedUser[];
  leaveTypes: LeaveType[];
  allLeaveRequests: LeaveRequest[];
  allOvertimeRecords: OvertimeRecord[];
  myBalances: LeaveBalanceSummary[];
  myOvertimeStats: OvertimeStats;
  currentYear: number;
  schemaReady: boolean;
};

export function DashboardShell({
  currentUserEmail,
  currentMember,
  isApprover,
  teamMembers,
  leaveTypes,
  allLeaveRequests,
  allOvertimeRecords,
  myBalances,
  myOvertimeStats,
  currentYear,
  schemaReady,
}: Props) {
  const [activeTab, setActiveTab] = useState<
    "leave" | "overtime" | "calendar" | "admin" | "team"
  >("leave");
  const [isSigningOut, startSignOutTransition] = useTransition();
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const [selectedReceiptRecord, setSelectedReceiptRecord] = useState<OvertimeRecord | null>(null);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<string>("all");
  const [overtimeStatusFilter, setOvertimeStatusFilter] = useState<string>("all");
  const [overtimePage, setOvertimePage] = useState<number>(1);
  const [expandedLeaveId, setExpandedLeaveId] = useState<string | null>(null);
  const [expandedRecentId, setExpandedRecentId] = useState<string | null>(null);
  const [leaveSearchQuery, setLeaveSearchQuery] = useState("");
  const [prefillOvertimeClaim, setPrefillOvertimeClaim] = useState<OvertimeRecord | null>(null);
  const [selectedLeaveCategory, setSelectedLeaveCategory] = useState<string | null>(null);
  const [leavePrefill, setLeavePrefill] = useState<LeavePrefillPayload | null>(null);

  const annualDeadlineInfo = useMemo(() => {
    const annual = myBalances.find((b) => b.leaveType.code === "annual");
    if (!annual || annual.remaining <= 0) return null;
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const yearEndIso = `${currentYear}-12-31`;
    const workingDaysLeft =
      todayIso <= yearEndIso
        ? calculateWorkingDaysDetailed(todayIso, yearEndIso).workingDays
        : 0;
    return {
      remaining: annual.remaining,
      carriedForward: annual.carriedForward,
      workingDaysLeft,
    };
  }, [myBalances, currentYear]);

  const memberMap = useMemo(() => new Map(teamMembers.map((m) => [m.email.toLowerCase(), m])), [teamMembers]);
  const leaveTypeMap = useMemo(() => new Map(leaveTypes.map((t) => [t.code, t])), [leaveTypes]);

  const myLeaveRequests = useMemo(
    () => allLeaveRequests.filter((r) => r.user_email.toLowerCase() === currentUserEmail),
    [allLeaveRequests, currentUserEmail]
  );
  const filteredLeaveRequests = myLeaveRequests.filter((r) => {
    if (leaveStatusFilter !== "all" && r.status !== leaveStatusFilter) return false;
    if (leaveSearchQuery.trim()) {
      const q = leaveSearchQuery.toLowerCase();
      const type = leaveTypeMap.get(r.leave_type)?.name.toLowerCase() || "";
      const matchesType = type.includes(q) || r.leave_type.toLowerCase().includes(q);
      const matchesDates = r.start_date.includes(q) || r.end_date.includes(q);
      const matchesReason = (r.reason || "").toLowerCase().includes(q);
      const matchesRelief = (r.handover_email || "").toLowerCase().includes(q);
      return matchesType || matchesDates || matchesReason || matchesRelief;
    }
    return true;
  });
  const pendingLeaveApprovals = allLeaveRequests.filter((r) => r.status === "pending");

  const myOvertimeRecords = useMemo(
    () => allOvertimeRecords.filter((r) => r.user_email.toLowerCase() === currentUserEmail),
    [allOvertimeRecords, currentUserEmail]
  );

  const filteredOvertimeRecords = useMemo(
    () =>
      myOvertimeRecords.filter((r) => {
        if (overtimeStatusFilter !== "all" && r.status !== overtimeStatusFilter) return false;
        return true;
      }),
    [myOvertimeRecords, overtimeStatusFilter]
  );

  const approvedOvertimeCount = myOvertimeRecords.filter((r) => r.status === "approved").length;
  const pendingOvertimeCount = myOvertimeRecords.filter((r) => r.status === "pending").length;

  const OVERTIME_PAGE_SIZE = 4;
  const totalOvertimePages = Math.max(
    1,
    Math.ceil(filteredOvertimeRecords.length / OVERTIME_PAGE_SIZE)
  );
  const safeOvertimePage = Math.min(overtimePage, totalOvertimePages);
  const paginatedOvertimeRecords = filteredOvertimeRecords.slice(
    (safeOvertimePage - 1) * OVERTIME_PAGE_SIZE,
    safeOvertimePage * OVERTIME_PAGE_SIZE
  );
  const pendingOvertimeApprovals = allOvertimeRecords.filter((r) => r.status === "pending");

  // User Notification Center State
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [trashedNoticeIds, setTrashedNoticeIds] = useState<string[]>([]);

  // Load trashed notices from localStorage on client mount
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem(`leave_trashed_notices_${currentUserEmail}`);
        if (stored) {
          setTrashedNoticeIds(JSON.parse(stored));
        }
      } catch {
        // Fallback silently if localStorage is restricted
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [currentUserEmail]);

  function trashNotice(id: string) {
    setTrashedNoticeIds((prev) => {
      const updated = Array.from(new Set([...prev, id]));
      try {
        localStorage.setItem(`leave_trashed_notices_${currentUserEmail}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }

  function trashAllNotices() {
    const allIds = allStaffNotices.map((n) => n.id);
    setTrashedNoticeIds((prev) => {
      const updated = Array.from(new Set([...prev, ...allIds]));
      try {
        localStorage.setItem(`leave_trashed_notices_${currentUserEmail}`, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }

  // Active notifications sent to the user
  const leaveNotices = myLeaveRequests
    .filter((r) => (r.status === "approved" || r.status === "rejected") && r.reviewed_at)
    .map((r) => ({
      id: `leave-${r.id}`,
      type: "Leave" as const,
      status: r.status as "approved" | "rejected",
      title: `${leaveTypeMap.get(r.leave_type)?.name || r.leave_type} (${r.start_date} to ${r.end_date})`,
      detail: `${r.working_days} working day(s)`,
      reviewedBy: r.reviewed_by || "Line Manager",
      reviewedAt: r.reviewed_at || "",
      note: r.reviewer_note || (r.status === "approved" ? "Approved by manager." : "Declined by manager."),
    }));

  const overtimeNotices = myOvertimeRecords
    .filter((r) => (r.status === "approved" || r.status === "rejected") && r.reviewed_at)
    .map((r) => ({
      id: `ot-${r.id}`,
      type: "Overtime" as const,
      status: r.status as "approved" | "rejected",
      title: `Overtime on ${r.overtime_date} (${r.task_summary})`,
      detail: `${r.hours} hours • ${r.compensatory_choice.toUpperCase()}`,
      reviewedBy: r.reviewed_by || "Line Manager",
      reviewedAt: r.reviewed_at || "",
      note: r.reviewer_note || (r.status === "approved" ? "Approved by manager." : "Declined by manager."),
    }));

  const allStaffNotices = [...leaveNotices, ...overtimeNotices]
    .filter((n) => !trashedNoticeIds.includes(n.id))
    .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));

  const unreadCount = allStaffNotices.length;

  return (
    <div className="flex flex-1 flex-col">
      {/* Top Header */}
      <header className="border-b border-[#E5E7EB] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#00A859] font-bold text-white shadow-xs">
              <svg
                viewBox="0 0 32 32"
                className="h-5 w-5 text-white"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 11 C21 8.8 19 7 16 7 C12.7 7 10.5 8.8 10.5 11.5 C10.5 14.2 12.8 15.2 16 16 C19.2 16.8 21.5 17.8 21.5 20.5 C21.5 23.2 19.3 25 16 25 C12.5 25 10.5 23 10.5 20.8" />
              </svg>
            </div>
            <div>
              <span className="font-bold text-[#1A1C1C]">Leave &amp; Overtime Management</span>
              <span className="ml-2 rounded-md bg-[#C4ECD0] px-2 py-0.5 text-xs font-medium text-[#003317]">
                {currentMember.role === "approver" ? "Approver / Manager" : "Team Member"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Notification Bell Button with Animated Badge */}
            <button
              type="button"
              onClick={() => setIsNotificationCenterOpen(true)}
              className="relative flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F4F4F4] text-[#3D4A3F] transition hover:bg-[#E8E8E8] hover:border-[#BCCABC] active:scale-95 cursor-pointer"
              title={unreadCount > 0 ? `${unreadCount} notification${unreadCount > 1 ? "s" : ""} waiting` : "Notifications"}
            >
              <BellIcon className={`h-4.5 w-4.5 ${unreadCount > 0 ? "text-[#00A859]" : "text-[#3D4A3F]"}`} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#1A1C1C] ring-1 ring-black/10 shadow-xs animate-pulse">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Profile Button with Animated Notification Dot */}
            <button
              type="button"
              onClick={() => setIsProfileModalOpen(true)}
              className="relative flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F4F4F4] px-2.5 py-1.5 transition hover:bg-[#E8E8E8] hover:border-[#BCCABC] cursor-pointer"
              title="View your profile, entitlements & approver details"
            >
              <div className="relative flex h-6.5 w-6.5 items-center justify-center rounded-md bg-[#00A859] font-bold text-xs text-white">
                {(currentMember.full_name || currentUserEmail)[0].toUpperCase()}
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 px-0.5 items-center justify-center rounded-full bg-white text-[9px] font-bold text-[#1A1C1C] ring-1 ring-black/10 shadow-xs animate-bounce">
                    {unreadCount}
                  </span>
                )}
              </div>
              <div className="text-left hidden sm:block">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-semibold text-[#1A1C1C] leading-tight">
                    {currentMember.full_name || currentUserEmail}
                  </p>
                  {unreadCount > 0 && (
                    <span className="h-1.5 w-1.5 rounded-full bg-white ring-1 ring-[#6D7B6E] animate-ping" />
                  )}
                </div>
                <p className="text-[10px] text-[#3D4A3F] leading-tight">{currentUserEmail}</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setIsPasswordModalOpen(true)}
              className="rounded-lg border border-[#E5E7EB] px-2.5 py-1.5 text-xs font-medium text-[#3D4A3F] transition hover:bg-[#E8E8E8] cursor-pointer"
              title="Change your password"
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => startSignOutTransition(() => signOut())}
              disabled={isSigningOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs font-medium text-[#3D4A3F] transition hover:bg-[#E8E8E8] cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {isSigningOut && (
                <svg
                  className="h-3.5 w-3.5 animate-spin text-[#00A859]"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                  />
                </svg>
              )}
              <span>{isSigningOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="mx-auto max-w-6xl px-4">
          <nav className="-mb-px flex flex-wrap space-x-6 text-sm font-medium">
            {/* Tab 1: Leave Requests */}
            <button
              onClick={() => setActiveTab("leave")}
              className={`flex items-center gap-2 border-b-2 py-3 px-1 transition ${
                activeTab === "leave"
                  ? "border-[#00A859] text-[#00A859] font-semibold"
                  : "border-transparent text-[#3D4A3F] hover:border-[#BCCABC] hover:text-[#1A1C1C]"
              }`}
            >
              <CalendarIcon className="h-4 w-4" />
              <span>Leave Requests</span>
              {pendingLeaveApprovals.length > 0 && isApprover && (
                <span className="ml-1 rounded-md bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] px-2 py-0.5 text-[11px] font-bold">
                  {pendingLeaveApprovals.length}
                </span>
              )}
            </button>

            {/* Tab 2: Overtime Claims */}
            <button
              onClick={() => setActiveTab("overtime")}
              className={`flex items-center gap-2 border-b-2 py-3 px-1 transition ${
                activeTab === "overtime"
                  ? "border-[#00A859] text-[#00A859] font-semibold"
                  : "border-transparent text-[#3D4A3F] hover:border-[#BCCABC] hover:text-[#1A1C1C]"
              }`}
            >
              <ClockIcon className="h-4 w-4" />
              <span>Overtime Claims</span>
              {pendingOvertimeApprovals.length > 0 && isApprover && (
                <span className="ml-1 rounded-md bg-[#C4ECD0] text-[#003317] border border-[#A8D0B5] px-2 py-0.5 text-[11px] font-bold">
                  {pendingOvertimeApprovals.length}
                </span>
              )}
            </button>

            {/* Tab 3: Team Calendar */}
            <button
              onClick={() => setActiveTab("calendar")}
              className={`flex items-center gap-2 border-b-2 py-3 px-1 transition ${
                activeTab === "calendar"
                  ? "border-[#00A859] text-[#00A859] font-semibold"
                  : "border-transparent text-[#3D4A3F] hover:border-[#BCCABC] hover:text-[#1A1C1C]"
              }`}
            >
              <CalendarIcon className="h-4 w-4" />
              <span>Team Calendar</span>
            </button>

            {/* Tab 4: Admin & Analytics (Approvers only) */}
            {isApprover && (
              <button
                onClick={() => setActiveTab("admin")}
                className={`flex items-center gap-2 border-b-2 py-3 px-1 transition ${
                  activeTab === "admin"
                    ? "border-[#00A859] text-[#00A859] font-semibold"
                  : "border-transparent text-[#3D4A3F] hover:border-[#BCCABC] hover:text-[#1A1C1C]"
                }`}
              >
                <ChartBarIcon className="h-4 w-4" />
                <span>Admin &amp; Metrics</span>
                {pendingLeaveApprovals.length + pendingOvertimeApprovals.length > 0 && (
                  <span className="ml-1 rounded-md bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] px-2 py-0.5 text-xs font-semibold">
                    Pending your approval ({pendingLeaveApprovals.length + pendingOvertimeApprovals.length})
                  </span>
                )}
              </button>
            )}

            {/* Tab 5: Team Management (Approvers only) */}
            {isApprover && (
              <button
                onClick={() => setActiveTab("team")}
                className={`flex items-center gap-2 border-b-2 py-3 px-1 transition ${
                  activeTab === "team"
                    ? "border-[#00A859] text-[#00A859] font-semibold"
                    : "border-transparent text-[#3D4A3F] hover:border-[#BCCABC] hover:text-[#1A1C1C]"
                }`}
              >
                <UsersIcon className="h-4 w-4" />
                <span>Team Management</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 sm:px-6 lg:px-8 py-8">
        {!schemaReady && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Notice: Database Setup</p>
            <p className="mt-1 text-xs text-amber-800">
              Run <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">0006_secure_admin_provisioning.sql</code> in your Supabase SQL Editor.
            </p>
          </div>
        )}

        {/* TAB 1: LEAVE REQUESTS */}
        {activeTab === "leave" && (
          <div className="flex flex-col w-full gap-6">
            {/* Top Alerts Row: Year-End Expiry + Approver Pending Action */}
            {(annualDeadlineInfo || (isApprover && pendingLeaveApprovals.length + pendingOvertimeApprovals.length > 0)) && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {annualDeadlineInfo && (
                  <div className="flex-1 rounded-xl border border-[#FDE68A] bg-[#FEF3C7]/70 px-4 py-3 text-sm text-[#78350F]">
                    <span className="font-semibold">
                      {annualDeadlineInfo.remaining} annual {annualDeadlineInfo.remaining === 1 ? "day" : "days"} expire on 31 Dec
                    </span>{" "}
                    <span>
                      ({annualDeadlineInfo.workingDaysLeft} working{" "}
                      {annualDeadlineInfo.workingDaysLeft === 1 ? "day" : "days"} left this year). Plan them now.
                    </span>
                    {annualDeadlineInfo.carriedForward > 0 && (
                      <span className="ml-1.5 font-medium">
                        (Includes {annualDeadlineInfo.carriedForward} carried-over days.)
                      </span>
                    )}
                  </div>
                )}

                {isApprover && pendingLeaveApprovals.length + pendingOvertimeApprovals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("admin")}
                    className="shrink-0 rounded-xl border border-primary/30 bg-primary-container/15 px-4 py-3 text-sm font-semibold text-primary hover:bg-primary-container/25 transition cursor-pointer"
                  >
                    Pending your approval ({pendingLeaveApprovals.length + pendingOvertimeApprovals.length}) &rarr;
                  </button>
                )}
              </div>
            )}

            {/* Compact 1-Row Leave Balances Strip */}
            <section aria-label="Available leave balances">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {myBalances.map(({ leaveType, entitled, baseEntitled, carriedForward, approved, pending, remaining }) => (
                  <LeaveRadialStackedCard
                    key={leaveType.code}
                    leaveType={leaveType}
                    entitled={entitled}
                    baseEntitled={baseEntitled}
                    carriedForward={carriedForward}
                    approved={approved}
                    pending={pending}
                    remaining={remaining}
                    isSelected={selectedLeaveCategory === leaveType.code}
                    onSelectType={(code) => setSelectedLeaveCategory(code)}
                  />
                ))}
              </div>
            </section>

            {/* Main Grid: Form First (Left / Top) + Recent Activity & History (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT / TOP COLUMN: Apply for Leave Form */}
              <div className="lg:col-span-6">
                <LeaveRequestForm
                  currentUserEmail={currentUserEmail}
                  leaveTypes={leaveTypes}
                  balances={myBalances}
                  teamMembers={teamMembers}
                  existingRequests={allLeaveRequests}
                  externalSelectedType={selectedLeaveCategory}
                  externalPrefill={leavePrefill}
                  onSelectType={(code) => setSelectedLeaveCategory(code)}
                />
              </div>

              {/* RIGHT COLUMN: Interactive Recent Activity & Full Leave History */}
              <div className="lg:col-span-6 flex flex-col gap-6">
                {/* Recent Leave Activity */}
                <div className="bg-surface-container-low p-6 rounded-xl shadow-xs border border-surface-container-high">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-headline-sm text-on-surface">Recent Activity</h3>
                    <span className="text-xs bg-surface-container px-3 py-1 rounded-full text-[#3D4A3F] font-medium">
                      Last {Math.min(4, myLeaveRequests.length)} requests
                    </span>
                  </div>

                  {myLeaveRequests.length === 0 ? (
                    <p className="text-sm text-[#3D4A3F] py-4 text-center">
                      You have not submitted any leave requests yet.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {myLeaveRequests.slice(0, 4).map((r) => {
                        const type = leaveTypeMap.get(r.leave_type);
                        const handover = memberMap.get(r.handover_email?.toLowerCase() || "");
                        const isApproved = r.status === "approved";
                        const isPending = r.status === "pending";
                        const isRejected = r.status === "rejected";
                        const isExpanded = expandedRecentId === r.id;

                        return (
                          <div
                            key={r.id}
                            className="bg-surface rounded-xl border border-surface-container-high overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedRecentId(isExpanded ? null : r.id)}
                              className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-surface-container-low/50 transition cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-sm text-on-surface">
                                  {type?.name || r.leave_type} &middot; {r.working_days} {r.working_days === 1 ? "day" : "days"}
                                </div>
                                <div className="text-xs text-[#3D4A3F] mt-0.5 tabular-nums">
                                  {formatLeaveDate(r.start_date)} &ndash; {formatLeaveDate(r.end_date)}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                                    isApproved
                                      ? "bg-[#C4ECD0] text-[#003317]"
                                      : isPending
                                      ? "bg-[#FEF3C7] text-[#92400E]"
                                      : isRejected
                                      ? "bg-[#FFDAD6] text-[#93000A]"
                                      : "bg-surface-container-high text-[#3D4A3F]"
                                  }`}
                                >
                                  {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                                </span>
                                {isExpanded ? (
                                  <ChevronUpIcon className="h-4 w-4 text-[#3D4A3F]" />
                                ) : (
                                  <ChevronDownIcon className="h-4 w-4 text-[#3D4A3F]" />
                                )}
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="px-4 pb-4 pt-2 border-t border-surface-container-high bg-surface-container-low/40 text-xs text-[#3D4A3F] space-y-2.5">
                                {isRejected && r.reviewer_note && (
                                  <div className="rounded-lg bg-[#FFDAD6]/60 border border-[#FFB2B9] p-2.5 text-[#93000A]">
                                    <span className="font-semibold">Rejection reason: </span>
                                    {r.reviewer_note}
                                  </div>
                                )}
                                {!isRejected && r.reviewer_note && (
                                  <div className="rounded-lg bg-[#C4ECD0]/50 border border-[#A8D0B5] p-2.5 text-[#003317]">
                                    <span className="font-semibold">Manager note: </span>
                                    {r.reviewer_note}
                                  </div>
                                )}
                                <div className="flex flex-wrap justify-between gap-2">
                                  <span>
                                    Relief: <strong className="text-on-surface">{handover ? handover.full_name : r.handover_email || "None"}</strong>
                                  </span>
                                  <span>
                                    Reviewer: <strong className="text-on-surface">{r.reviewed_by || "Line Manager"}</strong>
                                  </span>
                                </div>
                                {r.reason && (
                                  <p className="text-on-surface bg-surface p-2.5 rounded-lg border border-surface-container-high">
                                    {r.reason}
                                  </p>
                                )}

                                <div className="flex items-center justify-end gap-2 pt-1">
                                  {isPending && (
                                    <form action={cancelLeaveRequest}>
                                      <input type="hidden" name="request_id" value={r.id} />
                                      <button
                                        type="submit"
                                        className="rounded-lg border border-[#FFB2B9] bg-[#FFDAD6]/50 px-3 py-1.5 text-xs font-semibold text-[#93000A] hover:bg-[#FFDAD6] transition cursor-pointer"
                                      >
                                        Cancel Request
                                      </button>
                                    </form>
                                  )}
                                  {(isRejected || r.status === "cancelled") && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setLeavePrefill({
                                          leaveType: r.leave_type,
                                          startDate: r.start_date,
                                          endDate: r.end_date,
                                          handoverEmail: r.handover_email || "",
                                          reason: r.reason || "",
                                        });
                                        document.getElementById("leave-request-form-card")?.scrollIntoView({ behavior: "smooth" });
                                      }}
                                      className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary hover:opacity-95 transition cursor-pointer"
                                    >
                                      Resubmit
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Full Leave History Table */}
                <section
                  id="leave-history-section"
                  className="bg-surface-container-low p-6 rounded-xl shadow-xs border border-surface-container-high"
                >
                  <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-headline-sm text-on-surface">Leave History</h2>
                      <p className="text-xs text-[#3D4A3F]">Search and filter all your requests.</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#3D4A3F]" />
                        <input
                          type="text"
                          placeholder="Search leaves…"
                          value={leaveSearchQuery}
                          onChange={(e) => setLeaveSearchQuery(e.target.value)}
                          className="rounded-lg border border-surface-container-high bg-surface py-1.5 pl-8 pr-3 text-xs text-on-surface shadow-2xs transition focus:border-primary focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center gap-1">
                        {(["all", "pending", "approved", "rejected"] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setLeaveStatusFilter(status)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition cursor-pointer ${
                              leaveStatusFilter === status
                                ? "bg-primary text-on-primary shadow-2xs"
                                : "border border-outline-variant/40 bg-surface text-[#3D4A3F] hover:bg-surface-container"
                            }`}
                          >
                            {status}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {filteredLeaveRequests.length === 0 ? (
                    <p className="py-6 text-center text-sm text-[#3D4A3F]">
                      {leaveStatusFilter === "all" && !leaveSearchQuery
                        ? "You have not submitted any leave requests yet."
                        : "No leave requests match your search or filter."}
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-surface-container-high bg-surface">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-surface-container-high text-[#3D4A3F] uppercase tracking-wider font-semibold bg-surface-container-low/60">
                            <th className="py-2.5 pr-2 pl-3 w-6"></th>
                            <th className="py-2.5 pr-3">Type</th>
                            <th className="px-2 py-2.5">Dates</th>
                            <th className="px-2 py-2.5">Days</th>
                            <th className="px-2 py-2.5">Status</th>
                            <th className="px-2 py-2.5 text-right pr-3">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-container-high">
                          {filteredLeaveRequests.map((r) => {
                            const type = leaveTypeMap.get(r.leave_type);
                            const handover = memberMap.get(r.handover_email?.toLowerCase() || "");
                            const isExpanded = expandedLeaveId === r.id;

                            return (
                              <tr key={r.id} className="group">
                                <td colSpan={6} className="p-0">
                                  <div className="hover:bg-surface-container-low/50 transition flex flex-col">
                                    <div className="flex items-center w-full px-3 py-3 gap-2">
                                      <div className="w-6 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => setExpandedLeaveId(isExpanded ? null : r.id)}
                                          className="rounded p-1 text-[#3D4A3F] hover:text-on-surface transition cursor-pointer"
                                          title={isExpanded ? "Collapse details" : "Expand details"}
                                        >
                                          {isExpanded ? (
                                            <ChevronUpIcon className="h-3.5 w-3.5" />
                                          ) : (
                                            <ChevronDownIcon className="h-3.5 w-3.5" />
                                          )}
                                        </button>
                                      </div>

                                      <div className="flex-1 min-w-0">
                                        <span className="font-semibold text-on-surface block truncate">
                                          {type?.name ?? r.leave_type}
                                        </span>
                                        {r.reviewer_note && (r.status === "approved" || r.status === "rejected") && (
                                          <p
                                            className={`mt-0.5 text-xs leading-tight truncate ${
                                              r.status === "approved"
                                                ? "text-primary font-medium"
                                                : "text-[#BA1A1A] font-medium"
                                            }`}
                                            title={r.reviewer_note}
                                          >
                                            {r.reviewer_note}
                                          </p>
                                        )}
                                      </div>

                                      <div className="px-2 tabular-nums font-medium text-[#3D4A3F] whitespace-nowrap">
                                        {formatLeaveDate(r.start_date)} &ndash; {formatLeaveDate(r.end_date)}
                                      </div>

                                      <div className="w-12 px-2 font-semibold tabular-nums text-on-surface">
                                        {r.working_days}d
                                      </div>

                                      <div className="w-24 px-2">
                                        <span
                                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                            STATUS_BADGE[r.status] ?? "bg-surface-container text-on-surface"
                                          }`}
                                        >
                                          {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                                        </span>
                                      </div>

                                      <div className="w-20 px-2 text-right">
                                        {r.status === "pending" && (
                                          <form action={cancelLeaveRequest} className="inline">
                                            <input type="hidden" name="request_id" value={r.id} />
                                            <button
                                              type="submit"
                                              className="text-xs text-[#BA1A1A] hover:underline font-semibold cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </form>
                                        )}
                                        {(r.status === "rejected" || r.status === "cancelled") && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setLeavePrefill({
                                                leaveType: r.leave_type,
                                                startDate: r.start_date,
                                                endDate: r.end_date,
                                                handoverEmail: r.handover_email || "",
                                                reason: r.reason || "",
                                              });
                                              document.getElementById("leave-request-form-card")?.scrollIntoView({ behavior: "smooth" });
                                            }}
                                            className="text-xs text-primary hover:underline font-semibold cursor-pointer"
                                          >
                                            Resubmit
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {isExpanded && (
                                      <div className="bg-surface-container-low/80 px-6 py-3.5 border-t border-surface-container-high text-xs space-y-2">
                                        <div className="flex flex-wrap justify-between gap-2 text-[#3D4A3F]">
                                          <span>
                                            Relief: <strong className="text-on-surface">{handover ? handover.full_name : r.handover_email || "None"}</strong>
                                          </span>
                                          <span>
                                            Reviewer: <strong className="text-on-surface">{r.reviewed_by || "Line Manager"}</strong>
                                          </span>
                                        </div>
                                        {r.reason && (
                                          <p className="text-on-surface bg-surface p-2.5 rounded-lg border border-surface-container-high">
                                            {r.reason}
                                          </p>
                                        )}
                                        {r.reviewer_note && (
                                          <p className="text-on-surface bg-surface p-2.5 rounded-lg border border-surface-container-high">
                                            <span className="font-semibold">Remarks: </span>
                                            {r.reviewer_note}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: OVERTIME CLAIMS */}
        {activeTab === "overtime" && (
          <div className="flex flex-col w-full gap-8">
            {/* Top Summary Metric Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
              {/* Card 1: Approved Overtime */}
              <div className="flex flex-col bg-surface-container-low rounded-xl p-6 shadow-sm border border-surface-container-high/60 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />
                <div className="mb-4">
                  <span className="text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">
                    Approved Overtime
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-headline-lg text-on-surface tabular-nums">
                    {myOvertimeStats.totalHoursApproved.toFixed(1)}
                  </span>
                  <span className="text-body-lg text-on-surface-variant font-medium">
                    hrs
                  </span>
                </div>
                <div className="mt-3 text-body-sm text-primary">
                  <span>
                    {approvedOvertimeCount} approved claim{approvedOvertimeCount === 1 ? "" : "s"} ({currentYear})
                  </span>
                </div>
              </div>

              {/* Card 2: Pending Approvals */}
              <div className="flex flex-col bg-surface-container-low rounded-xl p-6 shadow-sm border border-surface-container-high/60 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#009dd3]/5 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />
                <div className="mb-4">
                  <span className="text-label-md text-on-surface-variant uppercase tracking-wider font-semibold">
                    Pending Approvals
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-headline-lg text-on-surface tabular-nums">
                    {myOvertimeStats.totalHoursPending.toFixed(1)}
                  </span>
                  <span className="text-body-lg text-on-surface-variant font-medium">
                    hrs
                  </span>
                </div>
                <div className="mt-3 text-body-sm text-on-surface-variant">
                  <span>
                    {pendingOvertimeCount} claim{pendingOvertimeCount === 1 ? "" : "s"} awaiting line manager sign-off
                  </span>
                </div>
              </div>
            </div>

            {/* Main Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full items-start">
              {/* Left Column: Quick Overtime Log Calculator */}
              <div className="lg:col-span-4">
                <OvertimeRequestForm
                  currentUserEmail={currentUserEmail}
                  currentUserName={currentMember.full_name || currentUserEmail}
                  prefillClaim={prefillOvertimeClaim}
                  onClearPrefill={() => setPrefillOvertimeClaim(null)}
                  onOpenVoucher={(rec) => setSelectedReceiptRecord(rec)}
                />
              </div>

              {/* Right Column: Clean, spacious Overtime Claims Ledger table */}
              <div className="lg:col-span-8 flex flex-col bg-surface-container-low rounded-xl p-6 lg:p-7 shadow-sm border border-surface-container-high/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="font-headline-md text-on-surface">
                      Overtime Log Ledger
                    </h2>
                    <p className="text-body-md text-on-surface-variant">
                      Track approval statuses and download overtime summaries
                    </p>
                  </div>

                  {/* Filter Tabs */}
                  <div className="flex items-center bg-surface-container p-1 rounded-xl gap-1 self-start sm:self-auto">
                    {(
                      [
                        { id: "all", label: "All Claims" },
                        { id: "approved", label: "Approved" },
                        { id: "pending", label: "Pending" },
                      ] as const
                    ).map((tab) => {
                      const isActive = overtimeStatusFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setOvertimeStatusFilter(tab.id);
                            setOvertimePage(1);
                          }}
                          className={`px-4 py-2 rounded-lg font-medium text-body-sm transition-all cursor-pointer ${
                            isActive
                              ? "bg-surface text-on-surface shadow-sm"
                              : "text-on-surface-variant hover:text-on-surface"
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Table Container with generous padding inside rows */}
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-surface-container text-label-md text-on-surface-variant uppercase tracking-wider">
                        <th className="py-4 px-4 font-semibold">Ref &amp; Date</th>
                        <th className="py-4 px-4 font-semibold">Project / Task</th>
                        <th className="py-4 px-4 font-semibold">Hours</th>
                        <th className="py-4 px-4 font-semibold">Status</th>
                        <th className="py-4 px-4 font-semibold text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container/50 text-body-md text-on-surface">
                      {paginatedOvertimeRecords.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-10 px-4 text-center text-body-md text-on-surface-variant"
                          >
                            No overtime claims match this filter.
                          </td>
                        </tr>
                      ) : (
                        paginatedOvertimeRecords.map((record) => {
                          const meta = parseOvertimeRecordMeta(record);
                          const isApproved = record.status === "approved";
                          const isPending = record.status === "pending";
                          const isRejected = record.status === "rejected";

                          return (
                            <tr
                              key={record.id}
                              className="hover:bg-surface-container/40 transition-colors"
                            >
                              <td className="py-5 px-4">
                                <div className="font-medium text-on-surface">
                                  {meta.refCode}
                                </div>
                                <div className="text-body-sm text-on-surface-variant">
                                  {meta.formattedDate}
                                </div>
                                {meta.timeRange && (
                                  <div className="text-[11px] font-medium text-primary mt-0.5 tabular-nums">
                                    {meta.timeRange}
                                  </div>
                                )}
                              </td>

                              <td className="py-5 px-4">
                                <div className="font-medium">
                                  {meta.projectTitle}
                                </div>
                                <div className="text-body-sm text-on-surface-variant">
                                  {meta.taskCategory}
                                </div>
                              </td>

                              <td className="py-5 px-4 tabular-nums">
                                <div className="font-medium text-on-surface">
                                  {Number(record.hours).toFixed(1)} hrs
                                </div>
                              </td>

                              <td className="py-5 px-4">
                                {isApproved ? (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-container/10 text-primary text-label-sm font-medium">
                                    <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                                    Approved
                                  </span>
                                ) : isPending ? (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#009dd3]/10 text-[#00668a] text-label-sm font-medium">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#00668a]" />
                                    Pending Approval
                                  </span>
                                ) : isRejected ? (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-on-error-container text-label-sm font-medium">
                                    <span className="w-1.5 h-1.5 rounded-full bg-error" />
                                    Declined
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-on-surface-variant text-label-sm font-medium">
                                    Cancelled
                                  </span>
                                )}
                              </td>

                              <td className="py-5 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPrefillOvertimeClaim(record);
                                      document
                                        .getElementById("overtime-claim-form-section")
                                        ?.scrollIntoView({ behavior: "smooth" });
                                    }}
                                    title="Reuse this shift's hours & rate in the Quick Log"
                                    className="px-2.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface text-label-sm font-medium transition-all cursor-pointer"
                                  >
                                    Repeat
                                  </button>
                                  {isApproved ? (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedReceiptRecord(record)}
                                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-body-sm font-medium transition-all cursor-pointer"
                                    >
                                      <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        viewBox="0 0 24 24"
                                        fill="currentColor"
                                        className="w-4 h-4"
                                      >
                                        <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                                      </svg>
                                      <span>Voucher</span>
                                    </button>
                                  ) : isPending ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedReceiptRecord(record)}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-body-sm font-medium transition-all cursor-pointer"
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          viewBox="0 0 24 24"
                                          fill="currentColor"
                                          className="w-4 h-4 text-[#00668a]"
                                        >
                                          <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" />
                                        </svg>
                                        <span>Voucher</span>
                                      </button>
                                      <form action={cancelOvertimeRequest} className="inline">
                                        <input
                                          type="hidden"
                                          name="record_id"
                                          value={record.id}
                                        />
                                        <button
                                          type="submit"
                                          title="Cancel pending claim"
                                          className="px-2 py-1 text-label-sm text-error hover:underline font-medium cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </form>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setSelectedReceiptRecord(record)}
                                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-body-sm font-medium transition-all cursor-pointer"
                                    >
                                      <span>Details</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination / Footer info */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6 mt-4 border-t border-surface-container text-body-sm text-on-surface-variant">
                  <span>
                    Showing {paginatedOvertimeRecords.length} of{" "}
                    {filteredOvertimeRecords.length} total entries
                  </span>
                  {totalOvertimePages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setOvertimePage((p) => Math.max(1, p - 1))
                        }
                        disabled={safeOvertimePage <= 1}
                        className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface transition-all cursor-pointer disabled:opacity-50"
                      >
                        Previous
                      </button>
                      {Array.from(
                        { length: totalOvertimePages },
                        (_, idx) => idx + 1
                      ).map((pageNum) => {
                        const isCurrent = safeOvertimePage === pageNum;
                        return (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => setOvertimePage(pageNum)}
                            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                              isCurrent
                                ? "bg-primary text-on-primary font-medium"
                                : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                            }`}
                          >
                            {pageNum}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          setOvertimePage((p) =>
                            Math.min(totalOvertimePages, p + 1)
                          )
                        }
                        disabled={safeOvertimePage >= totalOvertimePages}
                        className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface transition-all cursor-pointer disabled:opacity-50"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TEAM CALENDAR */}
        {activeTab === "calendar" && (
          <TeamCalendar
            teamMembers={teamMembers}
            leaveRequests={allLeaveRequests}
            leaveTypes={leaveTypes}
          />
        )}

        {/* TAB 4: ADMIN & METRICS (APPROVERS ONLY) */}
        {activeTab === "admin" && isApprover && (
          <AdminOverview
            teamMembers={teamMembers}
            leaveRequests={allLeaveRequests}
            leaveTypes={leaveTypes}
            overtimeRecords={allOvertimeRecords}
            currentYear={currentYear}
          />
        )}

        {/* TAB 5: TEAM MANAGEMENT (APPROVERS ONLY) */}
        {activeTab === "team" && isApprover && (
          <TeamManagement
            currentUserEmail={currentUserEmail}
            members={teamMembers}
          />
        )}

        {/* Change Password Modal */}
        <ChangePasswordModal
          isOpen={isPasswordModalOpen}
          onClose={() => setIsPasswordModalOpen(false)}
        />

        {/* Printable Overtime Receipt Modal */}
        <OvertimeReceiptModal
          record={selectedReceiptRecord}
          allRecords={myOvertimeRecords}
          employeeName={currentMember.full_name || currentUserEmail}
          onClose={() => setSelectedReceiptRecord(null)}
        />

        {/* Notification Center Modal */}
        {isNotificationCenterOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs animate-in fade-in">
            <div className="w-full max-w-lg rounded-xl bg-white p-6 border border-[#E5E7EB] shadow-lg flex flex-col max-h-[85vh]">
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#C4ECD0] text-[#003317]">
                    <BellIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-gray-900">Notifications</h3>
                      {allStaffNotices.length > 0 && (
                        <span className="rounded-md bg-white border border-[#E5E7EB] text-[#1A1C1C] text-[10px] font-bold px-2 py-0.5 shadow-2xs">
                          {allStaffNotices.length} active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500">
                      Manager decisions, authorization notes, and approval messages
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {allStaffNotices.length > 0 && (
                    <button
                      type="button"
                      onClick={trashAllNotices}
                      className="flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      title="Clear all notifications"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      <span>Trash All</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsNotificationCenterOpen(false)}
                    className="rounded-xl p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                  >
                    <XCircleIcon className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* Content List */}
              <div className="mt-4 overflow-y-auto space-y-3 flex-1 pr-1">
                {allStaffNotices.length === 0 ? (
                  <div className="py-12 text-center text-xs text-gray-500 space-y-2">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 border border-gray-100">
                      <CheckCircleIcon className="h-6 w-6 text-emerald-500" />
                    </div>
                    <p className="font-bold text-gray-800 text-sm">All caught up</p>
                    <p className="text-gray-400 max-w-xs mx-auto">
                      No active decision messages. You have cleared all manager notifications.
                    </p>
                  </div>
                ) : (
                  allStaffNotices.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-2xl p-4 border transition-all ${
                        n.status === "approved"
                          ? "bg-emerald-50/60 border-emerald-200/80 text-emerald-950"
                          : "bg-rose-50/60 border-rose-200/80 text-rose-950"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            n.status === "approved"
                              ? "bg-emerald-600 text-white"
                              : "bg-rose-600 text-white"
                          }`}>
                            {n.status === "approved" ? "Approved" : "Declined"}
                          </span>
                          <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-gray-700 border border-gray-200">
                            {n.type}
                          </span>
                          <span className="text-[10px] text-gray-500">
                            {n.reviewedAt ? n.reviewedAt.slice(0, 10) : ""}
                          </span>
                        </div>

                        {/* Trash Button */}
                        <button
                          type="button"
                          onClick={() => trashNotice(n.id)}
                          className="rounded-lg p-1.5 text-gray-400 hover:text-rose-600 hover:bg-white/80 transition cursor-pointer"
                          title="Trash this notification"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>

                      <p className="mt-2 text-xs font-bold text-gray-900">
                        {n.title}
                      </p>
                      <p className="text-[11px] text-gray-500">
                        {n.detail} &bull; Reviewed by {n.reviewedBy}
                      </p>

                      {/* Manager message body */}
                      <div className="mt-2.5 rounded-xl bg-white p-3 border border-black/5 text-xs">
                        <span className="block text-[10px] uppercase font-bold text-gray-400 mb-1">
                          Manager Message:
                        </span>
                        <p className="text-gray-800 font-medium leading-relaxed">
                          {n.note}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500">
                <span>Permanent records remain in your request tables</span>
                <button
                  type="button"
                  onClick={() => setIsNotificationCenterOpen(false)}
                  className="rounded-xl border border-gray-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Self-Service Profile Modal */}
        {isProfileModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-2xs animate-in fade-in">
            <div className="w-full max-w-md rounded-xl bg-white p-6 border border-[#E5E7EB] shadow-lg">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <UserIcon className="h-5 w-5 text-[#00A859]" />
                  <h3 className="text-base font-bold text-[#1A1C1C]">My Profile &amp; Entitlements</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsProfileModalOpen(false)}
                  className="text-[#6D7B6E] hover:text-[#1A1C1C] transition cursor-pointer"
                >
                  <XCircleIcon className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 space-y-4 text-xs">
                {/* Identity Card */}
                <div className="flex items-center gap-3 rounded-lg bg-[#F4F4F4] p-4 border border-[#E5E7EB]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#00A859] text-xl font-bold text-white shadow-xs shrink-0">
                    {(currentMember.full_name || currentUserEmail)[0].toUpperCase()}
                  </div>
                  <div>
                    <h4 className="font-bold text-[#1A1C1C] text-sm">
                      {currentMember.full_name || currentUserEmail}
                    </h4>
                    <p className="text-[#3D4A3F] text-[11px]">{currentUserEmail}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="rounded-md bg-[#C4ECD0] px-2 py-0.5 text-[10px] font-medium text-[#003317] border border-[#A8D0B5]">
                        {currentMember.role === "approver" ? "Approver / Manager" : "Team Member (Staff)"}
                      </span>
                      <span className="rounded-md bg-[#C4ECD0] px-2 py-0.5 text-[10px] font-medium text-[#003317] border border-[#A8D0B5]">
                        Active
                      </span>
                    </div>
                  </div>
                </div>

                {/* Department & Governance Details */}
                <div className="rounded-lg border border-[#E5E7EB] p-3.5 space-y-2 bg-white">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Department:</span>
                    <span className="text-gray-900 font-semibold">Safaricom Technology Team</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">Current Year Cycle:</span>
                    <span className="text-gray-900 font-bold">{currentYear}</span>
                  </div>
                </div>

                {/* Balances Quick Snapshot */}
                <div className="rounded-xl border border-gray-100 p-3.5 bg-gray-50/50 space-y-2">
                  <p className="font-bold text-gray-700">Leave Entitlements Summary</p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {myBalances.map((b) => (
                      <div key={b.leaveType.code} className="rounded-lg bg-white p-2 border border-gray-100">
                        <span className="text-gray-500 block text-[10px]">{b.leaveType.name}</span>
                        <strong className="text-gray-900 tabular-nums text-sm">{b.remaining}d</strong>
                        <span className="text-gray-400 text-[10px]"> /{b.entitled}d</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Overtime Snapshot */}
                <div className="rounded-xl border border-gray-100 p-3.5 bg-white space-y-1">
                  <p className="font-bold text-gray-700">Overtime Summary ({currentYear})</p>
                  <div className="flex justify-between items-center text-xs pt-1">
                    <span className="text-gray-500">Total Approved Hours:</span>
                    <strong className="tabular-nums text-gray-900">{myOvertimeStats.totalHoursApproved.toFixed(1)}h</strong>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-gray-500">Pending Approval Hours:</span>
                    <strong className="tabular-nums text-amber-700">{myOvertimeStats.totalHoursPending.toFixed(1)}h</strong>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileModalOpen(false);
                        setIsNotificationCenterOpen(true);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                    >
                      <BellIcon className="h-4 w-4 text-gray-500" />
                      <span>Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileModalOpen(false);
                        setIsPasswordModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition cursor-pointer"
                    >
                      <KeyIcon className="h-4 w-4 text-gray-500" />
                      <span>Change Password</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProfileModalOpen(false)}
                    className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-bold text-white hover:bg-black transition cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Sign-out Lazy Loader Overlay */}
        {isSigningOut && (
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#F9F9F9]/80 backdrop-blur-xs animate-in fade-in"
          >
            <div className="flex flex-col items-center gap-3.5 rounded-xl border border-[#E5E7EB] bg-white px-8 py-7 shadow-lg">
              <svg
                className="h-8 w-8 animate-spin text-[#00A859]"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="3.5"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                />
              </svg>
              <div className="text-center">
                <p className="text-sm font-semibold text-[#1A1C1C]">Signing you out…</p>
                <p className="mt-0.5 text-xs text-[#3D4A3F]">Ending your Safaricom session</p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
