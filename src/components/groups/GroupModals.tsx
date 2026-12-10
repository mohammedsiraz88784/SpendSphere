import React, { useEffect, useState } from 'react';
import { Check, Copy, Link2, ShieldCheck } from 'lucide-react';
import type {
  ExpenseGroup,
  GroupInvitation,
  GroupKind,
} from '../../types/finance';
import {
  buildInviteShareLink,
  evaluateInvitationEligibility,
  extractInviteToken,
  getRoleLabel,
  validateGroupForm,
  type GroupFormInput,
} from '../../utils/groupValidation';
import { formatMinorToMajorInput } from '../../utils/money';
import { lookupInvitationByToken } from '../../firebase/groupService';
import { Modal } from '../ui/Modal';

// ------------------------------------------------------------------
// 1. Create / Edit Group Modal
// ------------------------------------------------------------------

interface GroupEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingGroup: ExpenseGroup | null;
  onSaveGroup: (input: GroupFormInput) => Promise<void>;
}

export function GroupEditorModal({
  isOpen,
  onClose,
  editingGroup,
  onSaveGroup,
}: GroupEditorModalProps) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('Family Household');
  const [monthlyPoolTargetMajor, setMonthlyPoolTargetMajor] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(editingGroup?.name ?? '');
    setKind(editingGroup?.kind ?? 'Family Household');
    setMonthlyPoolTargetMajor(
      editingGroup && editingGroup.monthlyPoolTargetMinor > 0
        ? formatMinorToMajorInput(editingGroup.monthlyPoolTargetMinor)
        : ''
    );
    setDescription(editingGroup?.description ?? '');
    setErrors({});
    setSubmitError(null);
    setSaving(false);
  }, [isOpen, editingGroup]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const input: GroupFormInput = {
      name,
      kind,
      description,
      monthlyPoolTargetMajor,
    };
    const validation = validateGroupForm(input);
    if (!validation.ok) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await onSaveGroup(input);
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to save group right now.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => undefined : onClose}
      title={editingGroup ? 'Manage Group Settings' : 'Create a New Group'}
      subtitle={
        editingGroup
          ? 'Only the group owner can update group metadata and monthly target settings.'
          : 'Create a private family household or friends circle. You will automatically become the group owner.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {submitError}
          </div>
        )}

        <div>
          <label
            htmlFor="group-name"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Group Name <span className="text-red-600">*</span>
          </label>
          <input
            id="group-name"
            type="text"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Deshmukh Family or Goa Trip Crew"
            className={`w-full h-10 px-3 text-sm bg-white border rounded-lg text-slate-900 focus:border-[#0D6E52] ${
              errors.name ? 'border-red-400' : 'border-slate-300'
            }`}
          />
          {errors.name && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.name}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="group-kind"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Group Type
            </label>
            <select
              id="group-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as GroupKind)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
            >
              <option value="Family Household">Family Household</option>
              <option value="Friends Circle">Friends Circle</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="group-pool-target"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Monthly Pool Target (₹){' '}
              <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="group-pool-target"
              type="text"
              inputMode="decimal"
              value={monthlyPoolTargetMajor}
              onChange={(e) => setMonthlyPoolTargetMajor(e.target.value)}
              placeholder="e.g., 50000"
              className={`w-full h-10 px-3 text-sm bg-white border rounded-lg text-slate-900 tabular-figure focus:border-[#0D6E52] ${
                errors.monthlyPoolTargetMajor ? 'border-red-400' : 'border-slate-300'
              }`}
            />
            {errors.monthlyPoolTargetMajor && (
              <p role="alert" className="mt-1 text-xs text-red-700">
                {errors.monthlyPoolTargetMajor}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="group-description"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Notes or Location{' '}
            <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            id="group-description"
            type="text"
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g., Indiranagar household monthly shared bills"
            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
          />
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg cursor-pointer disabled:opacity-60"
          >
            {saving
              ? 'Saving...'
              : editingGroup
              ? 'Save Group Settings'
              : 'Create Group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------
// 2. Invite Member Modal (Owner Only)
// ------------------------------------------------------------------

interface InviteMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  group: ExpenseGroup | null;
  onCreateInvite: (options: {
    role: 'member' | 'viewer';
    invitedEmail?: string;
    expiresInDays: number;
    maxUses: number;
  }) => Promise<GroupInvitation>;
}

export function InviteMemberModal({
  isOpen,
  onClose,
  group,
  onCreateInvite,
}: InviteMemberModalProps) {
  const [role, setRole] = useState<'member' | 'viewer'>('member');
  const [invitedEmail, setInvitedEmail] = useState('');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [maxUses, setMaxUses] = useState(1);
  const [createdInvite, setCreatedInvite] = useState<GroupInvitation | null>(null);
  const [copiedField, setCopiedField] = useState<'link' | 'code' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setRole('member');
    setInvitedEmail('');
    setExpiresInDays(7);
    setMaxUses(1);
    setCreatedInvite(null);
    setCopiedField(null);
    setError(null);
    setCreating(false);
  }, [isOpen]);

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const invite = await onCreateInvite({
        role,
        invitedEmail: invitedEmail.trim() || undefined,
        expiresInDays,
        maxUses,
      });
      setCreatedInvite(invite);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate invitation.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async (text: string, field: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2500);
    } catch {
      // Clipboard API fallback ignored cleanly
    }
  };

  if (!group) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={creating ? () => undefined : onClose}
      title={`Invite to ${group.name}`}
      subtitle="Generate a cryptographically random, time-expiring invitation code or link. Invitations never grant Owner privileges."
    >
      {createdInvite ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 space-y-1">
            <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Secure Invitation Ready
            </p>
            <p className="text-xs text-emerald-800">
              Role: <strong>{getRoleLabel(createdInvite.role)}</strong> · Max uses:{' '}
              <strong>{createdInvite.maxUses}</strong> · Expires{' '}
              <strong>
                {new Date(createdInvite.expiresAt).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </strong>
              {createdInvite.invitedEmailLower
                ? ` · Restricted to ${createdInvite.invitedEmailLower}`
                : ''}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="invite-share-link"
              className="block text-xs font-medium text-slate-700"
            >
              Shareable Invitation Link
            </label>
            <div className="flex items-center gap-2">
              <input
                id="invite-share-link"
                type="text"
                readOnly
                value={buildInviteShareLink(createdInvite.token)}
                className="flex-1 h-9 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              />
              <button
                type="button"
                onClick={() =>
                  void handleCopy(buildInviteShareLink(createdInvite.token), 'link')
                }
                className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg whitespace-nowrap cursor-pointer"
              >
                {copiedField === 'link' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="invite-share-code"
              className="block text-xs font-medium text-slate-700"
            >
              Invitation Code
            </label>
            <div className="flex items-center gap-2">
              <input
                id="invite-share-code"
                type="text"
                readOnly
                value={createdInvite.token}
                className="flex-1 h-9 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              />
              <button
                type="button"
                onClick={() => void handleCopy(createdInvite.token, 'code')}
                className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {copiedField === 'code' ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleGenerate} className="space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="invite-role"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Assigned Role
            </label>
            <select
              id="invite-role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'member' | 'viewer')}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
            >
              <option value="member">Member — Can view and add/edit their own shared expenses</option>
              <option value="viewer">Viewer — Read-only access to shared group expenses</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="invite-email"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Restrict to Registered Email{' '}
              <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="invite-email"
              type="email"
              value={invitedEmail}
              onChange={(e) => setInvitedEmail(e.target.value)}
              placeholder="Leave blank for any registered user with the link/code"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:border-[#0D6E52]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              If specified, Firestore Rules require the recipient&apos;s verified email to match exactly.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="invite-expiry"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Expires In
              </label>
              <select
                id="invite-expiry"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52]"
              >
                <option value={1}>1 day</option>
                <option value={3}>3 days</option>
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="invite-max-uses"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Max Uses
              </label>
              <select
                id="invite-max-uses"
                value={invitedEmail.trim() ? 1 : maxUses}
                disabled={Boolean(invitedEmail.trim())}
                onChange={(e) => setMaxUses(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:border-[#0D6E52] disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value={1}>1 person (single-use)</option>
                <option value={3}>Up to 3 people</option>
                <option value={5}>Up to 5 people</option>
                <option value={10}>Up to 10 people</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Generating...' : 'Generate Secure Invite'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------
// 3. Join Group via Secure Invitation Modal
// ------------------------------------------------------------------

interface JoinGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialToken?: string;
  caller: {
    uid: string;
    email: string | null;
    emailVerified: boolean;
    alreadyMemberGroupIds: string[];
  };
  isLocalDemo?: boolean;
  onJoinGroup: (token: string) => Promise<void>;
}

export function JoinGroupModal({
  isOpen,
  onClose,
  initialToken = '',
  caller,
  isLocalDemo = false,
  onJoinGroup,
}: JoinGroupModalProps) {
  const [rawInput, setRawInput] = useState(initialToken);
  const [previewInvite, setPreviewInvite] = useState<GroupInvitation | null>(null);
  const [checking, setChecking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRawInput(initialToken);
    setPreviewInvite(null);
    setError(null);
    setChecking(false);
    setJoining(false);
  }, [isOpen, initialToken]);

  const handleInspect = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    if (isLocalDemo) {
      setError(
        'Joining external groups via invite token is disabled in local Demo Mode so real Firestore records are never touched. Exit Demo Mode and sign in with a real account to redeem an invite.'
      );
      return;
    }
    const token = extractInviteToken(rawInput);
    if (!token) {
      setError('Paste an invitation link or 32-character code.');
      return;
    }

    setChecking(true);
    setError(null);
    setPreviewInvite(null);
    try {
      const invite = await lookupInvitationByToken(token);
      const check = evaluateInvitationEligibility(invite, caller);
      if (!check.eligible || !invite) {
        setError(check.eligible ? 'Invalid invitation code.' : check.reason);
      } else {
        setPreviewInvite(invite);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify invitation code.'
      );
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (isOpen && initialToken && !isLocalDemo) {
      void handleInspect();
    }
  }, [isOpen, initialToken, isLocalDemo]);

  const handleConfirmJoin = async () => {
    if (!previewInvite) return;
    setJoining(true);
    setError(null);
    try {
      await onJoinGroup(previewInvite.token);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to join group with this invitation.'
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={joining ? () => undefined : onClose}
      title="Join a Group"
      subtitle="Paste an invitation link or secure code shared by a group owner."
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 leading-relaxed"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleInspect} className="space-y-3">
          <div>
            <label
              htmlFor="join-invite-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Invitation Link or Code
            </label>
            <div className="flex items-center gap-2">
              <input
                id="join-invite-input"
                type="text"
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setPreviewInvite(null);
                  setError(null);
                }}
                placeholder="Paste link or 32-character code"
                className="flex-1 h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0D6E52]"
              />
              <button
                type="submit"
                disabled={checking || joining}
                className="px-3.5 h-10 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {checking ? 'Checking...' : 'Verify'}
              </button>
            </div>
          </div>
        </form>

        {previewInvite && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
            <div>
              <p className="text-xs font-medium text-[#0D6E52]">
                Verified Invitation · {previewInvite.groupKind}
              </p>
              <h3 className="mt-0.5 text-base font-semibold text-slate-900">
                {previewInvite.groupName}
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Invited by{' '}
                <strong className="font-medium text-slate-900">
                  {previewInvite.createdByName}
                </strong>{' '}
                as{' '}
                <strong className="font-medium text-slate-900">
                  {getRoleLabel(previewInvite.role)}
                </strong>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Valid until{' '}
                {new Date(previewInvite.expiresAt).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={joining}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!previewInvite || joining}
            onClick={() => void handleConfirmJoin()}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0D6E52] hover:bg-[#0A5942] rounded-lg cursor-pointer disabled:opacity-50"
          >
            {joining ? 'Joining...' : 'Accept & Join Group'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
