"use client";

import { useCallback, useState } from "react";
import { Loader2, Trash2, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getMemberLabels } from "@/lib/i18n/members";
import { errors as errorMessages } from "@/lib/i18n/errors";
import { EXPECTED_PORTFOLIO_HEADER } from "@/lib/portfolio-context";
import { cn } from "@/lib/utils";
import { InviteMemberInput, UpdateMemberRoleInput } from "@/lib/validations/members";
import type { PortfolioRole } from "@/lib/csv/constants";

import { type Member, getRoleLabel } from "./members-types";

const labels = getMemberLabels();

type MembersManagementClientProps = {
  initialMembers: Member[];
  currentUserId: string;
  portfolioId: string;
};

type ActionState =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "success"; message: string };

const inputClass =
  "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-border-default bg-surface px-3 text-base text-text-primary sm:text-sm";
const labelClass = "block text-sm font-medium text-text-secondary";

export function MembersManagementClient({
  initialMembers,
  currentUserId,
  portfolioId,
}: MembersManagementClientProps) {
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"EDITOR" | "VIEWER">("EDITOR");
  const [adding, setAdding] = useState(false);
  const [action, setAction] = useState<ActionState>({ kind: "idle" });
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  const decoratedMembers = members.map((m) => ({
    ...m,
    is_self: m.user_id === currentUserId,
  }));

  const handleAdd = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setAction({ kind: "idle" });

      const parsed = InviteMemberInput.safeParse({ email, role });
      if (!parsed.success) {
        setAction({
          kind: "error",
          message: parsed.error.issues[0]?.message ?? labels.errorLoadMembers,
        });
        return;
      }

      setAdding(true);
      try {
        const res = await fetch("/api/v1/portfolio/members", {
          method: "POST",
          headers: { "Content-Type": "application/json", [EXPECTED_PORTFOLIO_HEADER]: portfolioId },
          body: JSON.stringify(parsed.data),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          const message = err.error?.message ?? labels.errorLoadMembers;
          setAction({ kind: "error", message });
          return;
        }

        const json = (await res.json()) as { data: Member };
        setMembers((prev) => [...prev, json.data]);
        setEmail("");
        setRole("EDITOR");
        setAction({ kind: "success", message: "Miembro agregado." });
      } catch {
        setAction({ kind: "error", message: errorMessages.unknown });
      } finally {
        setAdding(false);
      }
    },
    [email, portfolioId, role],
  );

  const handleChangeRole = useCallback(
    async (member: Member, newRole: PortfolioRole) => {
      setAction({ kind: "idle" });
      setBusyMemberId(member.user_id);

      const parsed = UpdateMemberRoleInput.safeParse({ role: newRole });
      if (!parsed.success) {
        setBusyMemberId(null);
        return;
      }

      try {
        const res = await fetch(
          `/api/v1/portfolio/members/${member.user_id}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", [EXPECTED_PORTFOLIO_HEADER]: portfolioId },
            body: JSON.stringify(parsed.data),
          },
        );

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setAction({
            kind: "error",
            message: err.error?.message ?? labels.errorLoadMembers,
          });
          return;
        }

        setMembers((prev) =>
          prev.map((m) =>
            m.user_id === member.user_id ? { ...m, role: newRole } : m,
          ),
        );
      } catch {
        setAction({ kind: "error", message: errorMessages.unknown });
      } finally {
        setBusyMemberId(null);
      }
    },
    [portfolioId],
  );

  const handleRemove = useCallback(async (member: Member) => {
    if (member.is_self) return;
    if (!confirm(labels.confirmRemove)) return;

    setAction({ kind: "idle" });
    setBusyMemberId(member.user_id);

    try {
      const res = await fetch(
        `/api/v1/portfolio/members/${member.user_id}`,
        { method: "DELETE", headers: { [EXPECTED_PORTFOLIO_HEADER]: portfolioId } },
      );

      if (!res.ok && res.status !== 204) {
        const err = await res.json().catch(() => ({}));
        setAction({
          kind: "error",
          message: err.error?.message ?? labels.errorLoadMembers,
        });
        return;
      }

      setMembers((prev) => prev.filter((m) => m.user_id !== member.user_id));
    } catch {
      setAction({ kind: "error", message: errorMessages.unknown });
    } finally {
      setBusyMemberId(null);
    }
  }, [portfolioId]);

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAdd}
        className="app-panel p-4 sm:p-6"
        noValidate
      >
        <h2 className="app-panel-title">
          {labels.addMemberTitle}
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          {labels.addMemberDescription}
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-start">
          <div className="min-w-0">
            <label htmlFor="member-email" className={labelClass}>
              {labels.emailLabel}
            </label>
            <input
              id="member-email"
              type="email"
              required
              placeholder={labels.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={adding}
              className={inputClass}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="member-role" className={labelClass}>
              {labels.roleLabel}
            </label>
            <select
              id="member-role"
              aria-describedby="member-role-description"
              value={role}
              onChange={(e) =>
                setRole(e.target.value as "EDITOR" | "VIEWER")
              }
              disabled={adding}
              className={inputClass}
            >
              <option value="EDITOR">{getRoleLabel("EDITOR")}</option>
              <option value="VIEWER">{getRoleLabel("VIEWER")}</option>
            </select>
            <p id="member-role-description" className="mt-1.5 text-sm text-text-muted">{labels.roleDescription[role]}</p>
          </div>
          <div className="md:pt-6">
            <Button type="submit" disabled={adding} className="w-full">
              {adding ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {labels.adding}
                </>
              ) : (
                <>
                  <UserPlus className="mr-2 h-4 w-4" />
                  {labels.addButton}
                </>
              )}
            </Button>
          </div>
        </div>
      </form>

      {action.kind === "error" && (
        <div
          role="alert"
          className="rounded-2xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-800"
        >
          {action.message}
        </div>
      )}

      <section className="app-panel">
        <h2 className="app-panel-title px-4 py-4 sm:px-6">{labels.currentMembers}</h2>
        <div role="region" aria-label={labels.currentMembers} tabIndex={0} className="overflow-x-auto rounded-b-2xl">
        <table className="w-full min-w-[17.5rem] table-fixed text-sm">
          <thead className="bg-surface-muted">
            <tr className="border-b border-border-subtle text-left text-xs font-semibold text-text-secondary">
              <th scope="col" className="px-3 py-3 sm:w-[46%] sm:px-6">{labels.tableHeaderMember}</th>
              <th scope="col" className="w-[34%] px-2 py-3 sm:w-auto sm:px-3">{labels.tableHeaderRole}</th>
              <th scope="col" className="w-[4.25rem] px-2 py-3 text-right sm:w-36 sm:px-6">
                {labels.tableHeaderActions}
              </th>
            </tr>
          </thead>
          <tbody>
            {decoratedMembers.map((member) => (
              <tr
                key={member.user_id}
                className="border-b border-border-subtle last:border-0"
              >
                <td className="px-3 py-3 sm:px-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="wrap-anywhere font-medium text-text-primary">
                      {member.email ?? member.user_id}
                    </span>
                    {member.is_self && (
                      <span
                        data-testid="you-badge"
                        className={cn(
                          "inline-flex items-center rounded-md bg-accent-soft px-2 py-0.5",
                          "text-xs font-semibold text-accent",
                        )}
                      >
                        {labels.tableYouBadge}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-2 py-3 sm:px-3">
                  {member.is_self ? (
                    <span className="text-sm text-text-secondary">
                      {getRoleLabel(member.role)}
                    </span>
                  ) : (
                    <select
                      aria-label={labels.roleLabel}
                      value={member.role}
                      disabled={busyMemberId === member.user_id}
                      onChange={(e) =>
                        handleChangeRole(
                          member,
                          e.target.value as PortfolioRole,
                        )
                      }
                      className="min-h-11 w-full min-w-0 rounded-lg border border-border-default bg-surface px-2 text-sm text-text-primary"
                    >
                      <option value="OWNER">{getRoleLabel("OWNER")}</option>
                      <option value="EDITOR">{getRoleLabel("EDITOR")}</option>
                      <option value="VIEWER">{getRoleLabel("VIEWER")}</option>
                    </select>
                  )}
                </td>
                <td className="px-2 py-3 text-right sm:px-6">
                  {member.is_self ? (
                    <span
                      className="text-xs text-text-subtle"
                      title={labels.youCannotRemoveYourself}
                    >
                      —
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="gap-1 px-1.5 sm:px-3"
                      disabled={busyMemberId === member.user_id}
                      onClick={() => handleRemove(member)}
                    >
                      <Trash2 className="hidden size-3.5 sm:block" aria-hidden="true" />
                      {labels.removeButton}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>
    </div>
  );
}
