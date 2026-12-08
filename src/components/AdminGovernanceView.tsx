import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  DatabaseBackup,
  Download,
  FileCheck2,
  FolderOpen,
  History,
  KeyRound,
  Layers,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import { api } from '../api';
import { actionProgressBus } from '../context/ActionProgressContext';
import {
  BUILT_IN_ROLES,
  GHANA_EDUCATION_LEVELS,
  PERMISSION_ACTIONS,
  SCHOOL_TYPE_PROFILES,
  type SchoolTypeProfile,
  SYSTEM_MODULES,
  createEmptyPermissions,
  getRecommendedModulesForLevels,
} from '../ghanaConfig';
import type {
  AuditLogEntry,
  EducationLevelKey,
  ModuleKey,
  PermissionAction,
  PermissionMatrix,
  PortalUserRecord,
  School,
  SchoolBackupItem,
  SchoolBackupSettings,
  SchoolClass,
  SchoolRole,
  Student,
  Teacher,
  UserAccountStatus,
  UserRole,
} from '../types';
import { Modal } from './Modal';
import { TablePagination } from './TablePagination';

export type GovernanceTab = 'levels' | 'modules' | 'roles' | 'users' | 'backup' | 'audit';

interface AdminGovernanceViewProps {
  school: School;
  initialTab?: GovernanceTab;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  onSchoolUpdated: (school: School) => void;
  onClassesUpdated: () => void;
  onRefreshSession?: () => void;
}

export function AdminGovernanceView({
  school,
  initialTab = 'levels',
  canCreate,
  canEdit,
  canDelete,
  canExport,
  onSchoolUpdated,
  onClassesUpdated,
  onRefreshSession,
}: AdminGovernanceViewProps) {
  const [tab, setTab] = useState<GovernanceTab>(initialTab);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Levels & Classes state
  const [selectedLevels, setSelectedLevels] = useState<EducationLevelKey[]>(school.educational_levels || ['primary']);
  const [syncModulesOnSave, setSyncModulesOnSave] = useState(true);
  const [selectedHostelPreset, setSelectedHostelPreset] = useState(Boolean(school.enabled_modules?.hostel));
  const [savingLevels, setSavingLevels] = useState(false);
  const [allClasses, setAllClasses] = useState<SchoolClass[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [classForm, setClassForm] = useState({
    level_key: (school.educational_levels?.[0] || 'primary') as EducationLevelKey,
    name: '',
    section: 'A',
    capacity: '40',
    class_teacher_id: '',
    is_active: 1,
  });

  // Modules state
  const [togglingModule, setTogglingModule] = useState<ModuleKey | null>(null);

  // Roles state
  const [roles, setRoles] = useState<SchoolRole[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);
  const [roleDraft, setRoleDraft] = useState<{
    name: string;
    description: string;
    permissions: PermissionMatrix;
  } | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  const [newRoleModalOpen, setNewRoleModalOpen] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({
    name: '',
    base_type: 'staff' as UserRole,
    staff_type: 'Teaching',
    description: '',
    clone_slug: 'teacher',
  });

  // Users & Overrides state
  const [users, setUsers] = useState<PortalUserRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [newUserModalOpen, setNewUserModalOpen] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    full_name: '',
    email: '',
    identifier_code: '',
    password: '',
    role_slug: 'teacher',
    linked_student_ids: [] as number[],
  });
  const [overrideUser, setOverrideUser] = useState<PortalUserRecord | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<PortalUserRecord['permission_overrides']>({});
  const [childrenUser, setChildrenUser] = useState<PortalUserRecord | null>(null);
  const [childrenDraft, setChildrenDraft] = useState<number[]>([]);

  // Audit & Backup state
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditModuleFilter, setAuditModuleFilter] = useState('All');
  const [auditActionFilter, setAuditActionFilter] = useState('All');
  const [auditQuery, setAuditQuery] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditLimit, setAuditLimit] = useState(25);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [restoringBackup, setRestoringBackup] = useState(false);

  // Full Backup & Restore Suite State
  const [backupSettings, setBackupSettings] = useState<SchoolBackupSettings | null>(null);
  const [savedBackups, setSavedBackups] = useState<SchoolBackupItem[]>([]);
  const [recoveryKeyHint, setRecoveryKeyHint] = useState('');
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [uploadingCloud, setUploadingCloud] = useState(false);
  const [savingBackupCfg, setSavingBackupCfg] = useState(false);
  const [sendingBackupEmail, setSendingBackupEmail] = useState(false);
  const [showAutoCfg, setShowAutoCfg] = useState(false);
  const [restoreFileObj, setRestoreFileObj] = useState<{ name: string; content: string } | null>(null);
  const [restoreKeyInput, setRestoreKeyInput] = useState('');
  const [restoreConfirmWord, setRestoreConfirmWord] = useState('');
  const [verifiedMap, setVerifiedMap] = useState<Record<number, { ok: boolean; message: string }>>({});

  useEffect(() => {
    setSelectedLevels(school.educational_levels || ['primary']);
  }, [school.educational_levels]);

  const loadClassesAndTeachers = useCallback(async () => {
    try {
      const [cls, tchr] = await Promise.all([
        api.getClasses(true),
        api.getTeachers().catch(() => [] as Teacher[]),
      ]);
      setAllClasses(cls);
      setTeachers(tchr);
    } catch {
      // handled cleanly by caller permissions
    }
  }, []);

  const loadRoles = useCallback(async () => {
    try {
      const list = await api.getRoles();
      setRoles(list);
      if (list.length > 0) {
        const target = list.find((r) => r.id === selectedRoleId) || list[0];
        setSelectedRoleId(target.id);
        setRoleDraft({
          name: target.name,
          description: target.description,
          permissions: structuredClone(target.permissions),
        });
      }
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load roles' });
    }
  }, [selectedRoleId]);

  const loadUsersAndStudents = useCallback(async () => {
    try {
      const [uList, sList, rList] = await Promise.all([
        api.getPortalUsers(),
        api.getStudents().catch(() => [] as Student[]),
        api.getRoles().catch(() => [] as SchoolRole[]),
      ]);
      setUsers(uList);
      setStudents(sList);
      if (rList.length > 0) setRoles(rList);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load portal accounts' });
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      const res = await api.getAuditLogsPaginated({
        module_key: auditModuleFilter,
        action: auditActionFilter,
        q: auditQuery,
        page: auditPage,
        limit: auditLimit,
      });
      setAuditLogs(res.items || []);
      setAuditTotal(res.total || 0);
      setAuditTotalPages(res.totalPages || 1);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load audit logs' });
    }
  }, [auditModuleFilter, auditActionFilter, auditQuery, auditPage, auditLimit]);

  const loadBackupCenter = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const res = await api.getAdminBackups();
      setBackupSettings(res.settings);
      setSavedBackups(res.history || []);
      setRecoveryKeyHint(res.recoveryKeyHint || '');
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load backup archive' });
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'levels') loadClassesAndTeachers();
    if (tab === 'roles') loadRoles();
    if (tab === 'users') loadUsersAndStudents();
    if (tab === 'backup') loadBackupCenter();
  }, [tab, loadClassesAndTeachers, loadRoles, loadUsersAndStudents, loadBackupCenter]);

  useEffect(() => {
    if (tab !== 'audit') return;
    const t = setTimeout(() => {
      loadAuditLogs();
    }, 150);
    return () => clearTimeout(t);
  }, [tab, loadAuditLogs]);

  function toggleLevelSelection(key: EducationLevelKey) {
    setSelectedLevels((prev) =>
      prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key]
    );
  }

  function applySchoolTypePreset(profile: SchoolTypeProfile) {
    setSelectedLevels(profile.levels);
    setSelectedHostelPreset(Boolean(profile.includeBoardingHostel));
    setSyncModulesOnSave(true);
  }

  async function handleSaveLevels() {
    setSavingLevels(true);
    setBanner(null);
    try {
      const recommended = getRecommendedModulesForLevels(selectedLevels, {
        includeHostel: selectedHostelPreset,
      });
      const updated = await api.updateSchoolLevels(selectedLevels, {
        sync_modules: syncModulesOnSave,
        ...(syncModulesOnSave ? { enabled_modules: recommended } : {}),
      });
      onSchoolUpdated(updated);
      await loadClassesAndTeachers();
      onClassesUpdated();
      onRefreshSession?.();
      setBanner({
        type: 'success',
        text: syncModulesOnSave
          ? `Educational levels and school-type modules updated (${Object.values(updated.enabled_modules).filter(Boolean).length}/26 modules opened). Historical records preserved.`
          : 'Educational levels updated safely. Classes and curriculum subjects synced without deleting historical records.',
      });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update levels' });
    } finally {
      setSavingLevels(false);
    }
  }

  function openCreateClass() {
    setEditingClass(null);
    setClassForm({
      level_key: (school.educational_levels?.[0] || 'primary') as EducationLevelKey,
      name: '',
      section: 'A',
      capacity: '40',
      class_teacher_id: '',
      is_active: 1,
    });
    setClassModalOpen(true);
  }

  function openEditClass(cls: SchoolClass) {
    setEditingClass(cls);
    setClassForm({
      level_key: cls.level_key,
      name: cls.name,
      section: cls.section,
      capacity: String(cls.capacity),
      class_teacher_id: cls.class_teacher_id ? String(cls.class_teacher_id) : '',
      is_active: cls.is_active,
    });
    setClassModalOpen(true);
  }

  async function handleSaveClass(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      if (editingClass) {
        await api.updateClass(editingClass.id, {
          name: classForm.name,
          section: classForm.section,
          capacity: Number(classForm.capacity || 40),
          class_teacher_id: classForm.class_teacher_id ? Number(classForm.class_teacher_id) : null,
          is_active: classForm.is_active,
        });
      } else {
        await api.createClass({
          level_key: classForm.level_key,
          name: classForm.name,
          section: classForm.section,
          capacity: Number(classForm.capacity || 40),
          class_teacher_id: classForm.class_teacher_id ? Number(classForm.class_teacher_id) : null,
        });
      }
      setClassModalOpen(false);
      await loadClassesAndTeachers();
      onClassesUpdated();
      setBanner({ type: 'success', text: editingClass ? 'Class updated.' : 'New class section created.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save class' });
    }
  }

  async function handleToggleClassActive(cls: SchoolClass) {
    setBanner(null);
    try {
      await api.updateClass(cls.id, {
        name: cls.name,
        section: cls.section,
        capacity: cls.capacity,
        class_teacher_id: cls.class_teacher_id,
        is_active: cls.is_active ? 0 : 1,
      });
      await loadClassesAndTeachers();
      onClassesUpdated();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to toggle class status' });
    }
  }

  async function handleToggleModule(modKey: ModuleKey, currentEnabled: boolean) {
    setTogglingModule(modKey);
    setBanner(null);
    try {
      const updated = await api.updateSchoolModule(modKey, !currentEnabled);
      onSchoolUpdated(updated);
      setBanner({
        type: 'success',
        text: `${SYSTEM_MODULES.find((m) => m.key === modKey)?.label || modKey} ${
          !currentEnabled ? 'enabled' : 'disabled (historical records preserved)'
        }.`,
      });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Module toggle blocked by dependency rule' });
    } finally {
      setTogglingModule(null);
    }
  }

  function handleSelectRole(roleId: number) {
    setSelectedRoleId(roleId);
    const target = roles.find((r) => r.id === roleId);
    if (target) {
      setRoleDraft({
        name: target.name,
        description: target.description,
        permissions: structuredClone(target.permissions),
      });
    }
  }

  function toggleRolePermission(modKey: ModuleKey, action: PermissionAction) {
    if (!roleDraft || !canEdit) return;
    setRoleDraft({
      ...roleDraft,
      permissions: {
        ...roleDraft.permissions,
        [modKey]: {
          ...roleDraft.permissions[modKey],
          [action]: !roleDraft.permissions[modKey]?.[action],
        },
      },
    });
  }

  function setModuleAllActions(modKey: ModuleKey, grant: boolean) {
    if (!roleDraft || !canEdit) return;
    const nextRow = { ...roleDraft.permissions[modKey] };
    for (const act of PERMISSION_ACTIONS) nextRow[act] = grant;
    setRoleDraft({
      ...roleDraft,
      permissions: { ...roleDraft.permissions, [modKey]: nextRow },
    });
  }

  async function handleSaveRole() {
    if (!roleDraft || !selectedRoleId) return;
    setSavingRole(true);
    setBanner(null);
    try {
      await api.updateRole(selectedRoleId, roleDraft);
      await loadRoles();
      onRefreshSession?.();
      setBanner({ type: 'success', text: `Permissions saved for role "${roleDraft.name}".` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save role permissions' });
    } finally {
      setSavingRole(false);
    }
  }

  async function handleCreateCustomRole(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const template = BUILT_IN_ROLES.find((r) => r.slug === newRoleForm.clone_slug);
      const permissions = template ? template.buildPermissions() : createEmptyPermissions();
      const created = await api.createRole({
        name: newRoleForm.name,
        base_type: newRoleForm.base_type,
        staff_type: newRoleForm.staff_type,
        description: newRoleForm.description,
        permissions,
      });
      setNewRoleModalOpen(false);
      setNewRoleForm({
        name: '',
        base_type: 'staff',
        staff_type: 'Teaching',
        description: '',
        clone_slug: 'teacher',
      });
      await loadRoles();
      setSelectedRoleId(created.id);
      setRoleDraft({
        name: created.name,
        description: created.description,
        permissions: structuredClone(created.permissions),
      });
      setBanner({ type: 'success', text: `Created custom role "${created.name}".` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create custom role' });
    }
  }

  async function handleDeleteRole(role: SchoolRole) {
    setBanner(null);
    try {
      await api.deleteRole(role.id);
      await loadRoles();
      setBanner({ type: 'success', text: `Custom role "${role.name}" deleted.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to delete role' });
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const selectedRole = roles.find((r) => r.slug === newUserForm.role_slug);
      const baseRole: UserRole = selectedRole?.base_type || 'staff';
      await api.createPortalUser({
        full_name: newUserForm.full_name,
        email: newUserForm.email,
        identifier_code: newUserForm.identifier_code,
        password: newUserForm.password,
        role: baseRole,
        role_slug: selectedRole?.slug || newUserForm.role_slug,
        custom_role_id: selectedRole && !selectedRole.is_system ? selectedRole.id : null,
        staff_type: selectedRole?.staff_type || 'Teaching',
        linked_student_id: newUserForm.linked_student_ids[0] || null,
        linked_student_ids: newUserForm.linked_student_ids,
      });
      setNewUserModalOpen(false);
      setNewUserForm({
        full_name: '',
        email: '',
        identifier_code: '',
        password: '',
        role_slug: roles[0]?.slug || 'teacher',
        linked_student_ids: [],
      });
      await loadUsersAndStudents();
      setBanner({ type: 'success', text: 'Portal account provisioned cleanly.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create portal account' });
    }
  }

  async function handleUpdateUserStatus(u: PortalUserRecord, status: UserAccountStatus) {
    setBanner(null);
    try {
      await api.updatePortalUser(u.id, { status });
      await loadUsersAndStudents();
      setBanner({ type: 'success', text: `Updated ${u.full_name} account status to ${status}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update status' });
    }
  }

  async function handleUnlockUser(u: PortalUserRecord) {
    setBanner(null);
    try {
      await api.updatePortalUser(u.id, { unlock: true });
      await loadUsersAndStudents();
      setBanner({ type: 'success', text: `Unlocked account for ${u.full_name}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to unlock account' });
    }
  }

  async function handleChangeUserRole(u: PortalUserRecord, slug: string) {
    const targetRole = roles.find((r) => r.slug === slug);
    setBanner(null);
    try {
      await api.updatePortalUser(u.id, {
        role_slug: slug,
        custom_role_id: targetRole && !targetRole.is_system ? targetRole.id : null,
      });
      await loadUsersAndStudents();
      onRefreshSession?.();
      setBanner({ type: 'success', text: `Assigned ${targetRole?.name || slug} to ${u.full_name}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to change user role' });
    }
  }

  async function handleSaveOverrides() {
    if (!overrideUser) return;
    setBanner(null);
    try {
      await api.updatePortalUser(overrideUser.id, { permission_overrides: overrideDraft });
      setOverrideUser(null);
      await loadUsersAndStudents();
      onRefreshSession?.();
      setBanner({ type: 'success', text: `Saved per-user permission overrides for ${overrideUser.full_name}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save overrides' });
    }
  }

  async function handleSaveChildrenLinks() {
    if (!childrenUser) return;
    setBanner(null);
    try {
      await api.updatePortalUser(childrenUser.id, { linked_student_ids: childrenDraft });
      setChildrenUser(null);
      await loadUsersAndStudents();
      setBanner({ type: 'success', text: `Updated linked student records for ${childrenUser.full_name}.` });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update child links' });
    }
  }

  async function handleDeleteUser(u: PortalUserRecord) {
    setBanner(null);
    try {
      await api.deletePortalUser(u.id);
      await loadUsersAndStudents();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to remove account' });
    }
  }

  async function handleDownloadBackup() {
    setBanner(null);
    const progId = actionProgressBus.start('Preparing Full Backup download...', 'Compressing school records');
    try {
      const data = await api.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${school.slug}_full_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      actionProgressBus.succeed(progId, 'Full Backup downloaded', 'Keep a copy in an external drive.');
      setBanner({ type: 'success', text: 'Full school JSON backup downloaded.' });
    } catch (err: unknown) {
      actionProgressBus.fail(progId, 'Backup download failed', err instanceof Error ? err.message : 'Unable to download backup.');
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to export backup' });
    }
  }

  async function handleCreateServerBackup(cloudSync = false) {
    if (cloudSync) setUploadingCloud(true);
    else setCreatingBackup(true);
    setBanner(null);
    try {
      const res = await api.createServerBackup({ backup_type: 'Manual', cloud_sync: cloudSync });
      await loadBackupCenter();
      setBanner({ type: 'success', text: res.message });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to create backup snapshot' });
    } finally {
      setCreatingBackup(false);
      setUploadingCloud(false);
    }
  }

  async function handleDownloadSavedBackup(item: SchoolBackupItem) {
    setBanner(null);
    const progId = actionProgressBus.start('Downloading backup archive...', item.file_name);
    try {
      const data = await api.downloadServerBackup(item.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.file_name;
      a.click();
      URL.revokeObjectURL(url);
      actionProgressBus.succeed(progId, 'Backup file downloaded', item.file_name);
    } catch (err: unknown) {
      actionProgressBus.fail(progId, 'Download failed', err instanceof Error ? err.message : 'Error reading snapshot');
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to download saved backup' });
    }
  }

  async function handleVerifyBackup(item: SchoolBackupItem) {
    setBanner(null);
    try {
      const res = await api.verifyServerBackup(item.id);
      setVerifiedMap((prev) => ({
        ...prev,
        [item.id]: {
          ok: res.verified,
          message: res.verified ? `SHA-256 Verified (${res.checksum.slice(0, 10)})` : 'Checksum mismatch',
        },
      }));
      setBanner({
        type: res.verified ? 'success' : 'error',
        text: res.verified
          ? `Backup ${item.file_name} passed SHA-256 integrity verification (${res.totalRecords} records).`
          : `Integrity verification failed for ${item.file_name}.`,
      });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Verification failed' });
    }
  }

  async function handleDownloadRecoveryKey() {
    setBanner(null);
    const progId = actionProgressBus.start('Generating Recovery Key...', 'HMAC-SHA256 school key');
    try {
      const res = await api.downloadBackupRecoveryKey();
      const body = [
        '============================================================',
        `SCHOOL BACKUP RECOVERY KEY — ${res.schoolName}`,
        '============================================================',
        `School Code : ${res.schoolSlug}`,
        `Issued At   : ${res.generatedAt}`,
        `Recovery Key: ${res.recoveryKey}`,
        '',
        'NOTE: Keep this recovery key safely in cloud storage or email.',
        '============================================================',
      ].join('\n');
      const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${res.schoolSlug}_recovery_key.key`;
      a.click();
      URL.revokeObjectURL(url);
      actionProgressBus.succeed(progId, 'Recovery Key downloaded', 'Store securely offline or in cloud.');
      setBanner({ type: 'success', text: 'Backup Recovery Key downloaded. Store it separately from backup files.' });
    } catch (err: unknown) {
      actionProgressBus.fail(progId, 'Key download failed', err instanceof Error ? err.message : 'Unable to fetch key');
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to download recovery key' });
    }
  }

  async function handleSaveBackupSettings(patch?: Partial<SchoolBackupSettings>) {
    if (!backupSettings && !patch) return;
    setSavingBackupCfg(true);
    setBanner(null);
    try {
      const payload = { ...(backupSettings || {}), ...(patch || {}) };
      const updated = await api.saveBackupSettings(payload);
      setBackupSettings(updated);
      setBanner({ type: 'success', text: 'Automatic, Cloud & Email backup settings saved.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update backup settings' });
    } finally {
      setSavingBackupCfg(false);
    }
  }

  async function handleEmailBackup(testOnly: boolean) {
    setSendingBackupEmail(true);
    setBanner(null);
    try {
      const res = await api.emailBackupNow({
        recipient_emails: backupSettings?.recipient_emails || '',
        test_only: testOnly,
      });
      await loadBackupCenter();
      setBanner({ type: 'success', text: res.message });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to dispatch email backup' });
    } finally {
      setSendingBackupEmail(false);
    }
  }

  async function handleRestoreBackupFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRestoreFileObj({ name: file.name, content: text });
    e.target.value = '';
  }

  async function handleRecoveryKeyFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const match = text.match(/Recovery Key:\s*(SBA-KEY-[A-Z0-9-]+|SBK-[A-Z0-9-]+)/i);
    setRestoreKeyInput(match ? match[1].trim() : text.trim());
    e.target.value = '';
  }

  async function handleExecuteRestore() {
    if (!restoreFileObj) {
      setBanner({ type: 'error', text: 'Choose a valid JSON backup file first.' });
      return;
    }
    if (restoreConfirmWord.trim() !== 'RESTORE') {
      setBanner({ type: 'error', text: 'Type RESTORE in uppercase to confirm replacing configuration.' });
      return;
    }
    setRestoringBackup(true);
    setBanner(null);
    try {
      const parsed = JSON.parse(restoreFileObj.content) as Record<string, unknown>;
      const res = await api.restoreBackup({
        ...parsed,
        ...(restoreKeyInput.trim() ? { recovery_key: restoreKeyInput.trim() } : {}),
      });
      onSchoolUpdated(res.school);
      onClassesUpdated();
      setRestoreFileObj(null);
      setRestoreConfirmWord('');
      setRestoreKeyInput('');
      await Promise.all([loadBackupCenter(), loadAuditLogs()]);
      setBanner({
        type: 'success',
        text: 'Backup restored cleanly! An automatic Pre-Restore safety snapshot was also archived.',
      });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Invalid backup file or recovery key' });
    } finally {
      setRestoringBackup(false);
    }
  }

  async function handleRestoreBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoringBackup(true);
    setBanner(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const res = await api.restoreBackup(parsed);
      onSchoolUpdated(res.school);
      onClassesUpdated();
      await Promise.all([loadAuditLogs(), loadBackupCenter()]);
      setBanner({ type: 'success', text: 'School configuration backup restored safely.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Invalid backup file' });
    } finally {
      setRestoringBackup(false);
      e.target.value = '';
    }
  }

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || null;
  const newUserSelectedRole = roles.find((r) => r.slug === newUserForm.role_slug);
  const categories = Array.from(new Set(SYSTEM_MODULES.map((m) => m.category)));

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          {(
            [
              { id: 'levels', label: 'Levels & Classes', icon: Layers },
              { id: 'modules', label: '26 Modules', icon: SlidersHorizontal },
              { id: 'roles', label: 'Roles & Permissions', icon: ShieldCheck },
              { id: 'users', label: 'Users & Overrides', icon: Users },
              { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup },
              { id: 'audit', label: 'Audit Logs', icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setBanner(null);
                  setTab(item.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-500 font-mono shrink-0">
          {school.educational_levels.length} level(s) ·{' '}
          {Object.values(school.enabled_modules).filter(Boolean).length}/26 modules active
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium flex items-center gap-2 border ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {banner.type === 'success' ? (
            <Check className="w-4 h-4 text-[#047857] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* TAB 1: GHANA EDUCATIONAL LEVELS & CLASSES */}
      {tab === 'levels' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Ghana Educational Levels Operated
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enabling a level automatically activates its classes and NaCCA subjects. Disabling a level hides
                  inactive classes while preserving all existing student, academic, and fee records.
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleSaveLevels}
                  disabled={savingLevels}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {savingLevels ? 'Updating...' : 'Save School Type & Levels'}
                </button>
              )}
            </div>

            {/* Quick School Type Presets */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    School Type Preset (Auto-Opens Relevant Modules)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Select your school type to automatically adjust which academic &amp; campus modules are open in navigation.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={syncModulesOnSave}
                    onChange={(e) => setSyncModulesOnSave(e.target.checked)}
                    className="accent-[#047857]"
                  />
                  <span>Sync modules automatically when saving</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {SCHOOL_TYPE_PROFILES.map((profile) => {
                  const matchesLevels =
                    profile.levels.length === selectedLevels.length &&
                    profile.levels.every((lv) => selectedLevels.includes(lv));
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => applySchoolTypePreset(profile)}
                      className={`text-left p-3 rounded-lg border transition-colors ${
                        matchesLevels
                          ? 'bg-emerald-50 border-[#047857] shadow-2xs'
                          : 'bg-white border-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">{profile.label}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{profile.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {GHANA_EDUCATION_LEVELS.map((lvl) => {
                const checked = selectedLevels.includes(lvl.key);
                return (
                  <label
                    key={lvl.key}
                    className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-50/50 border-[#047857]'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={checked}
                      onChange={() => toggleLevelSelection(lvl.key)}
                      className="mt-1 accent-[#047857]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{lvl.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{lvl.description}</p>
                      <p className="text-[11px] font-mono text-[#047857] mt-1.5">
                        Classes: {lvl.classes.join(', ')}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Configured School Classes &amp; Sections
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active classes populate Admissions, Student Roster, Subjects, Timetable, Homework, and Fee Structures.
                </p>
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={openCreateClass}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Class / Section</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Class Name</th>
                    <th className="py-2.5 px-4">Level</th>
                    <th className="py-2.5 px-4">Section</th>
                    <th className="py-2.5 px-4">Class Teacher</th>
                    <th className="py-2.5 px-4 text-right">Enrolled / Cap</th>
                    <th className="py-2.5 px-4">State</th>
                    {canEdit && <th className="py-2.5 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {allClasses.map((cls) => (
                    <tr key={cls.id} className={cls.is_active ? 'hover:bg-slate-50' : 'bg-slate-50/60 opacity-65'}>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{cls.name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 capitalize">{cls.level_key}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{cls.section}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">{cls.class_teacher_name || 'Unassigned'}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                        {cls.student_count ?? 0} / {cls.capacity}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium">
                        {cls.is_active ? (
                          <span className="text-emerald-700">Active</span>
                        ) : (
                          <span className="text-slate-500">Archived (Preserved)</span>
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditClass(cls)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleClassActive(cls)}
                              className="px-2.5 py-1 text-xs font-medium text-[#047857] hover:bg-emerald-50 rounded"
                            >
                              {cls.is_active ? 'Archive' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: 26 MODULES & DEPENDENCIES */}
      {tab === 'modules' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Modular Architecture &amp; Dependency Enforcement
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Enable only the modules your school operates. Disabling a module blocks API routes and removes navigation
              items while preserving all historical data intact. Prerequisites must remain active while dependent modules
              are enabled.
            </p>
          </div>

          {categories.map((cat) => {
            const mods = SYSTEM_MODULES.filter((m) => m.category === cat);
            return (
              <section key={cat} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">{cat}</h3>
                </div>
                <div className="divide-y divide-slate-200">
                  {mods.map((mod) => {
                    const enabled = school.enabled_modules[mod.key] !== false;
                    const depsLabels = mod.dependsOn
                      .map((dk) => SYSTEM_MODULES.find((m) => m.key === dk)?.label || dk)
                      .join(', ');
                    return (
                      <div
                        key={mod.key}
                        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/50"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-slate-900">{mod.label}</span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span
                              className={`text-xs font-medium ${
                                enabled ? 'text-[#047857]' : 'text-slate-500'
                              }`}
                            >
                              {enabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{mod.description}</p>
                          {depsLabels && (
                            <p className="text-[11px] text-slate-400 mt-1">
                              Requires: {depsLabels}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          disabled={!canEdit || togglingModule === mod.key || mod.key === 'school_settings'}
                          onClick={() => handleToggleModule(mod.key, enabled)}
                          className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                            enabled
                              ? 'bg-[#047857] border-[#047857] text-white hover:bg-[#065f46]'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {togglingModule === mod.key
                            ? 'Updating...'
                            : mod.key === 'school_settings'
                            ? 'Required Core'
                            : enabled
                            ? 'Enabled · Click to Disable'
                            : 'Disabled · Click to Enable'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 3: ROLES & 7-ACTION RBAC MATRIX */}
      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-900">School Roles</h2>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setNewRoleModalOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Custom Role</span>
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-200 max-h-[620px] overflow-y-auto">
              {roles.map((r) => {
                const active = r.id === selectedRoleId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleSelectRole(r.id)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-sm font-semibold ${active ? 'text-[#047857]' : 'text-slate-900'}`}>
                        {r.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {r.is_system ? 'Built-in' : 'Custom'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{r.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            {!selectedRole || !roleDraft ? (
              <div className="p-8 text-sm text-slate-500">Select a role to inspect and configure its 7-action permission matrix.</div>
            ) : (
              <>
                <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      {roleDraft.name}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Base access: {selectedRole.base_type} · Staff group: {selectedRole.staff_type}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!selectedRole.is_system && canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(selectedRole)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Role</span>
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={handleSaveRole}
                        disabled={savingRole}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap disabled:opacity-50"
                      >
                        {savingRole ? 'Saving...' : 'Save Permissions'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                      <tr className="text-xs font-medium text-slate-500">
                        <th className="py-2.5 px-4">Module</th>
                        {PERMISSION_ACTIONS.map((act) => (
                          <th key={act} className="py-2.5 px-2 text-center capitalize">
                            {act}
                          </th>
                        ))}
                        {canEdit && <th className="py-2.5 px-3 text-right">Row</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {SYSTEM_MODULES.map((mod) => {
                        const rowPerms = roleDraft.permissions[mod.key] || createEmptyPermissions()[mod.key];
                        return (
                          <tr key={mod.key} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                              {mod.label}
                            </td>
                            {PERMISSION_ACTIONS.map((act) => (
                              <td key={act} className="py-2.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  disabled={!canEdit}
                                  checked={Boolean(rowPerms?.[act])}
                                  onChange={() => toggleRolePermission(mod.key, act)}
                                  aria-label={`${mod.label} ${act}`}
                                  className="accent-[#047857] w-4 h-4 cursor-pointer"
                                />
                              </td>
                            ))}
                            {canEdit && (
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setModuleAllActions(mod.key, !rowPerms?.view)}
                                  className="text-[11px] font-medium text-[#047857] hover:underline"
                                >
                                  {rowPerms?.view ? 'Clear' : 'Grant All'}
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: PORTAL USERS, LOCKS, MULTI-CHILD LINKS & PER-USER OVERRIDES */}
      {tab === 'users' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Portal Accounts, Lockouts &amp; User Overrides
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Assign built-in or custom roles, suspend or deactivate access immediately, unlock accounts after 5 failed
                attempts, link parents to multiple children, or override individual module permissions.
              </p>
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={() => setNewUserModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Provision Portal User</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4">Portal Role</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Scope / Overrides</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {users.map((u) => {
                  const isLocked =
                    Boolean(u.locked_until && new Date(u.locked_until).getTime() > Date.now()) ||
                    u.failed_attempts >= 5;
                  const overrideCount = Object.keys(u.permission_overrides || {}).length;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{u.full_name}</p>
                        <p className="text-xs text-slate-500 font-mono">
                          {u.email} {u.identifier_code ? `· ${u.identifier_code}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-4">
                        {canEdit ? (
                          <select
                            value={u.role_slug}
                            onChange={(e) => handleChangeUserRole(u, e.target.value)}
                            className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md"
                          >
                            {roles.map((r) => (
                              <option key={r.id} value={r.slug}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-medium text-slate-800">{u.role_name}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {canEdit ? (
                            <select
                              value={u.status}
                              onChange={(e) => handleUpdateUserStatus(u, e.target.value as UserAccountStatus)}
                              className={`px-2 py-1 text-xs font-medium border rounded-md bg-white ${
                                u.status === 'Active'
                                  ? 'border-emerald-200 text-emerald-800'
                                  : 'border-red-200 text-red-700'
                              }`}
                            >
                              <option value="Active">Active</option>
                              <option value="Suspended">Suspended</option>
                              <option value="Deactivated">Deactivated</option>
                            </select>
                          ) : (
                            <span className="text-xs text-slate-700">{u.status}</span>
                          )}
                          {isLocked && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                              <Lock className="w-3.5 h-3.5" />
                              <span>Locked</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        <div>
                          {(u.role === 'parent' || u.role === 'student') && (
                            <span>
                              Linked students: <strong className="font-mono">{u.linked_student_ids.length}</strong>
                            </span>
                          )}
                          {overrideCount > 0 && (
                            <span className="ml-2 text-[#047857] font-medium">
                              · {overrideCount} module override(s)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {isLocked && canEdit && (
                            <button
                              type="button"
                              onClick={() => handleUnlockUser(u)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 rounded"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Unlock</span>
                            </button>
                          )}
                          {(u.role === 'parent' || u.role === 'student') && canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setChildrenUser(u);
                                setChildrenDraft(u.linked_student_ids || []);
                              }}
                              className="px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded"
                            >
                              Children
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideUser(u);
                                setOverrideDraft(structuredClone(u.permission_overrides || {}));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#047857] hover:bg-emerald-50 rounded"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Overrides</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              title="Remove account"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 5: BACKUP & RESTORE SUITE — Cream & White Unified Theme */}
      {tab === 'backup' && (
        <div className="space-y-5">
          {/* 1. Automatic Backup Banner Card */}
          <section className="bg-[#faf8f3] border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <RefreshCw className="w-5 h-5 stroke-[1.75] text-[#047857] shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-sm font-bold text-slate-900">Automatic Backup</h2>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                        backupSettings?.auto_backup_enabled !== false
                          ? 'bg-[#047857] border-[#047857] text-white'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {backupSettings?.auto_backup_enabled !== false
                        ? `ON — ${backupSettings?.backup_frequency || 'Every Day'}`
                        : 'PAUSED'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1.5 space-y-0.5">
                    <p>
                      <span className="font-semibold text-slate-800">Local Vault:</span>{' '}
                      {backupSettings?.last_backup_at
                        ? `Last backup at ${backupSettings.last_backup_at.replace('T', ' ').slice(0, 16)}`
                        : 'Ready for first snapshot'}{' '}
                      ({savedBackups.length} archived)
                    </p>
                    <p>
                      <span className="font-semibold text-slate-800">Cloud Sync:</span>{' '}
                      {backupSettings?.cloud_sync_enabled ? 'ON — Cloud Backup Enabled' : 'Manual cloud sync'}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-800">Email Dispatch:</span>{' '}
                      {backupSettings?.email_backup_enabled
                        ? `ON (${backupSettings.recipient_emails || school.email})`
                        : 'OFF — configure below'}
                    </p>
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 text-[11px] font-mono text-slate-700">
                    <FolderOpen className="w-3.5 h-3.5 text-[#047857] shrink-0" />
                    <span>Vault Folder: {backupSettings?.backup_folder_label || `${school.slug}_backups/`}</span>
                  </div>
                </div>
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowAutoCfg((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0"
                >
                  <Settings className="w-3.5 h-3.5 text-slate-700" />
                  <span>Configure</span>
                </button>
              )}
            </div>

            {showAutoCfg && backupSettings && (
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupSettings.auto_backup_enabled}
                    onChange={(e) => setBackupSettings({ ...backupSettings, auto_backup_enabled: e.target.checked })}
                    className="accent-[#047857]"
                  />
                  <span>Enable Automatic Schedule</span>
                </label>
                <select
                  value={backupSettings.backup_frequency}
                  onChange={(e) =>
                    setBackupSettings({
                      ...backupSettings,
                      backup_frequency: e.target.value as SchoolBackupSettings['backup_frequency'],
                    })
                  }
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
                >
                  <option value="Every Day">Every Day</option>
                  <option value="Every 12 Hours">Every 12 Hours</option>
                  <option value="Weekly">Weekly</option>
                </select>
                <button
                  type="button"
                  disabled={savingBackupCfg}
                  onClick={() => handleSaveBackupSettings()}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
                >
                  {savingBackupCfg ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            )}
          </section>

          {/* 2. Download Full Backup & Create Manual Backup Pair */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3">
                <Download className="w-5 h-5 stroke-[1.75] text-slate-800 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Download Full Backup</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Fresh verified school database backup right now — configuration, classes, modules, roles &amp; subjects. Keep a copy off-site.
                  </p>
                </div>
              </div>
              {canExport && (
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Full Backup</span>
                </button>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 stroke-[1.75] text-slate-800 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Create Manual Backup</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Save an encrypted-checksum snapshot of your school data directly inside Saved Backups history right now.
                  </p>
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={creatingBackup}
                  onClick={() => handleCreateServerBackup(false)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creatingBackup ? 'Creating Snapshot...' : 'Create Backup Now'}</span>
                </button>
              )}
            </div>
          </div>

          {/* 3. Restore Backup with Safety Snapshot & Type RESTORE Confirm */}
          <section className="bg-[#faf8f3] border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <DatabaseBackup className="w-5 h-5 stroke-[1.75] text-red-700 shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-sm font-bold text-slate-900">Restore Backup</h3>
                    <span className="text-[11px] font-semibold text-red-800 bg-white border border-red-200 px-2 py-0.5 rounded">
                      Replaces current configuration
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    A verified Pre-Restore safety snapshot of your current configuration is created automatically before overwriting anything. Encrypted school backups are strictly verified.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Upload className="w-4 h-4 text-slate-600 shrink-0" />
                <div className="text-xs min-w-0">
                  <span className="font-semibold text-slate-800 block">Choose Backup File (.json)</span>
                  <span className="text-slate-500 font-mono truncate block">
                    {restoreFileObj ? restoreFileObj.name : 'No file chosen'}
                  </span>
                </div>
              </div>
              <label className="px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-[#faf8f3] hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer">
                <span>Browse</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreBackupFileSelect}
                  className="hidden"
                />
              </label>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#047857]" />
                  <span>Recovery Key Verification (Optional on same computer, recommended for new device)</span>
                </span>
                <label className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-[#faf8f3] hover:bg-slate-100 border border-slate-200 rounded cursor-pointer">
                  <span>Load .key File</span>
                  <input type="file" accept=".key,.txt,text/plain" onChange={handleRecoveryKeyFileSelect} className="hidden" />
                </label>
              </div>
              <input
                type="text"
                value={restoreKeyInput}
                onChange={(e) => setRestoreKeyInput(e.target.value)}
                placeholder="Paste Recovery Key e.g. SBK-..."
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg text-slate-800"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="text"
                value={restoreConfirmWord}
                onChange={(e) => setRestoreConfirmWord(e.target.value)}
                placeholder="Type RESTORE to confirm"
                className="flex-1 px-3.5 py-2 text-xs font-mono border border-slate-300 bg-white rounded-lg text-slate-900"
              />
              {canEdit && (
                <button
                  type="button"
                  disabled={restoringBackup || !restoreFileObj || restoreConfirmWord.trim() !== 'RESTORE'}
                  onClick={handleExecuteRestore}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-45 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${restoringBackup ? 'animate-spin' : ''}`} />
                  <span>{restoringBackup ? 'Restoring Safely...' : 'Restore Now'}</span>
                </button>
              )}
            </div>
          </section>

          {/* 4. Backup Recovery Key Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <KeyRound className="w-5 h-5 stroke-[1.75] text-slate-800 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">Backup Recovery Key</h3>
                <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                  All school database backups are encrypted with your private school recovery key ({recoveryKeyHint || 'HMAC-SHA256'}).
                  Download it once and store it safely in cloud storage or email separately from your backup files.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadRecoveryKey}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-[#faf8f3] hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#047857]" />
              <span>Download Recovery Key</span>
            </button>
          </section>

          {/* 5. Cloud Sync Backup Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Cloud className="w-5 h-5 stroke-[1.75] text-slate-800 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Cloud Backup Sync</h3>
                  <p className="text-xs font-medium text-[#047857] mt-0.5">
                    {backupSettings?.cloud_sync_enabled ? 'Connected to Cloud Backup Vault' : 'Ready for Cloud Snapshot Sync'}
                  </p>
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={uploadingCloud}
                  onClick={() => handleCreateServerBackup(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>{uploadingCloud ? 'Syncing Snapshot...' : 'Upload Backup to Cloud'}</span>
                </button>
              )}
            </div>

            {backupSettings && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={backupSettings.cloud_sync_enabled}
                  onChange={(e) => handleSaveBackupSettings({ cloud_sync_enabled: e.target.checked })}
                  className="accent-[#047857]"
                />
                <span>Daily automatic backup to Cloud Storage (recommended)</span>
              </label>
            )}
          </section>

          {/* 6. Email Backup Card */}
          {backupSettings && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 stroke-[1.75] text-slate-800 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">Email Backup</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Automatically dispatch verified school backup summaries &amp; checksums to leadership emails every day or on demand.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Sender Email
                  </label>
                  <input
                    type="email"
                    value={backupSettings.sender_email}
                    onChange={(e) => setBackupSettings({ ...backupSettings, sender_email: e.target.value })}
                    placeholder="school@gmail.com"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Send Backup To
                  </label>
                  <input
                    type="text"
                    value={backupSettings.recipient_emails}
                    onChange={(e) => setBackupSettings({ ...backupSettings, recipient_emails: e.target.value })}
                    placeholder="owner@school.edu, head@school.edu"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Mail Server
                  </label>
                  <input
                    type="text"
                    value={backupSettings.mail_server}
                    onChange={(e) => setBackupSettings({ ...backupSettings, mail_server: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Port
                  </label>
                  <input
                    type="number"
                    value={backupSettings.mail_port}
                    onChange={(e) => setBackupSettings({ ...backupSettings, mail_port: Number(e.target.value || 587) })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-slate-800"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupSettings.email_backup_enabled}
                    onChange={(e) => setBackupSettings({ ...backupSettings, email_backup_enabled: e.target.checked })}
                    className="accent-[#047857]"
                  />
                  <span>Email the automatic backup every day</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingBackupCfg}
                    onClick={() => handleSaveBackupSettings()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-[#faf8f3] border border-slate-200 hover:bg-slate-100 rounded-lg disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5 text-[#047857]" />
                    <span>Save Settings</span>
                  </button>
                  <button
                    type="button"
                    disabled={sendingBackupEmail}
                    onClick={() => handleEmailBackup(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Test Email</span>
                  </button>
                  <button
                    type="button"
                    disabled={sendingBackupEmail}
                    onClick={() => handleEmailBackup(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{sendingBackupEmail ? 'Sending...' : 'Email Backup Now'}</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 7. Saved Backups Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#047857]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Saved Backups ({savedBackups.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={loadBackupCenter}
                disabled={loadingBackups}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingBackups ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#faf8f3] text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="py-2.5 px-4">#</th>
                    <th className="py-2.5 px-4">File Name &amp; Breakdown</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Size</th>
                    <th className="py-2.5 px-4 text-right">Download / Verify</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {savedBackups.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Click Create Backup Now above to generate your first verifiable school snapshot.
                      </td>
                    </tr>
                  ) : (
                    savedBackups.map((bk, idx) => {
                      const verified = verifiedMap[bk.id];
                      return (
                        <tr key={bk.id} className="hover:bg-[#faf8f3]/60">
                          <td className="py-3 px-4 font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-3 px-4 space-y-1">
                            <p className="font-mono font-semibold text-slate-900">{bk.file_name}</p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#faf8f3] text-slate-700 border border-slate-200 rounded">
                                {bk.backup_type}
                              </span>
                              {bk.cloud_synced && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#faf8f3] text-slate-700 border border-slate-200 rounded">
                                  Cloud Synced
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-[#047857] border border-emerald-200 rounded">
                                Checksummed
                              </span>
                              {verified && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-[#047857] text-white rounded">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>{verified.message}</span>
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500">{bk.record_summary}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                            {bk.created_at.replace('T', ' ').slice(0, 16)}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                            {(Math.max(1024, bk.size_bytes) / 1024).toFixed(1)} KB
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDownloadSavedBackup(bk)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#047857] bg-[#faf8f3] hover:bg-slate-100 border border-slate-200 rounded-md"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVerifyBackup(bk)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md"
                              >
                                <Search className="w-3.5 h-3.5" />
                                <span>Verify</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <DatabaseBackup className="w-4 h-4 text-[#047857]" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Tenant-Scoped Configuration Backup &amp; Restore
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Export or restore this school&apos;s educational levels, 26 module flags, classes, roles, fee structures,
                and subjects as verified JSON, or open the full Backup &amp; Restore vault.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setTab('backup')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
              >
                <DatabaseBackup className="w-4 h-4" />
                <span>Open Backup Center</span>
              </button>
              {canExport && (
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Export JSON Backup</span>
                </button>
              )}
              {canEdit && (
                <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg cursor-pointer whitespace-nowrap">
                  <Upload className="w-4 h-4" />
                  <span>{restoringBackup ? 'Restoring...' : 'Restore JSON Backup'}</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreBackup}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Immutable Security &amp; Activity Audit Trail
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={auditQuery}
                    onChange={(e) => {
                      setAuditQuery(e.target.value);
                      setAuditPage(1);
                    }}
                    placeholder="Search actor or summary..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <select
                  aria-label="Filter audit logs by module"
                  value={auditModuleFilter}
                  onChange={(e) => {
                    setAuditModuleFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="All">All Modules</option>
                  {SYSTEM_MODULES.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter audit logs by action"
                  value={auditActionFilter}
                  onChange={(e) => {
                    setAuditActionFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  <option value="All">All Actions</option>
                  <option value="CREATE">CREATE</option>
                  <option value="UPDATE">UPDATE</option>
                  <option value="DELETE">DELETE</option>
                  <option value="RECORD_PAYMENT">RECORD_PAYMENT</option>
                  <option value="LOGIN">LOGIN</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Module</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        No audit log events match your filter.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {log.created_at.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className="font-medium text-slate-900">{log.actor_name}</span>
                          <span className="text-slate-400"> · {log.actor_role}</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{log.module_key}</td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-[#047857] whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              page={auditPage}
              limit={auditLimit}
              total={auditTotal}
              totalPages={auditTotalPages}
              onPageChange={setAuditPage}
              onLimitChange={(nextLimit) => {
                setAuditLimit(nextLimit);
                setAuditPage(1);
              }}
              noun="audit events"
            />
          </section>
        </div>
      )}

      {/* MODAL: CREATE / EDIT CLASS */}
      <Modal
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        title={editingClass ? `Edit Class: ${editingClass.name}` : 'Create School Class / Section'}
      >
        <form onSubmit={handleSaveClass} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!editingClass && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Educational Level</label>
                <select
                  value={classForm.level_key}
                  onChange={(e) => setClassForm({ ...classForm, level_key: e.target.value as EducationLevelKey })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  {GHANA_EDUCATION_LEVELS.map((l) => (
                    <option key={l.key} value={l.key}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Name *</label>
              <input
                required
                type="text"
                value={classForm.name}
                onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                placeholder="e.g. Basic 4 or KG 1"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
              <input
                type="text"
                value={classForm.section}
                onChange={(e) => setClassForm({ ...classForm, section: e.target.value })}
                placeholder="A"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Capacity</label>
              <input
                type="number"
                min={5}
                max={200}
                value={classForm.capacity}
                onChange={(e) => setClassForm({ ...classForm, capacity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                value={classForm.class_teacher_id}
                onChange={(e) => setClassForm({ ...classForm, class_teacher_id: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.first_name} {t.last_name} ({t.designation})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setClassModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              {editingClass ? 'Save Class' : 'Create Class'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CREATE CUSTOM ROLE */}
      <Modal
        open={newRoleModalOpen}
        onClose={() => setNewRoleModalOpen(false)}
        title="Create Custom RBAC Role"
        subtitle="Define a school-specific role cloned from any starter template"
      >
        <form onSubmit={handleCreateCustomRole} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Role Name *</label>
              <input
                required
                type="text"
                value={newRoleForm.name}
                onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })}
                placeholder="e.g. Exam Officer or PTA Treasurer"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Base Portal Category</label>
              <select
                value={newRoleForm.base_type}
                onChange={(e) => setNewRoleForm({ ...newRoleForm, base_type: e.target.value as UserRole })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="staff">Staff</option>
                <option value="admin">Administrator</option>
                <option value="student">Student</option>
                <option value="parent">Parent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Starter Template</label>
              <select
                value={newRoleForm.clone_slug}
                onChange={(e) => setNewRoleForm({ ...newRoleForm, clone_slug: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {BUILT_IN_ROLES.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    Clone: {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={newRoleForm.description}
                onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setNewRoleModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Create Custom Role
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: PROVISION PORTAL USER */}
      <Modal
        open={newUserModalOpen}
        onClose={() => setNewUserModalOpen(false)}
        title="Provision Portal Account"
        subtitle="Create a login scoped to any built-in or custom school role"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Assign Role</label>
              <select
                value={newUserForm.role_slug}
                onChange={(e) => setNewUserForm({ ...newUserForm, role_slug: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.slug}>
                    {r.name} ({r.base_type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                required
                type="text"
                value={newUserForm.full_name}
                onChange={(e) => setNewUserForm({ ...newUserForm, full_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Portal ID Code</label>
              <input
                type="text"
                value={newUserForm.identifier_code}
                onChange={(e) => setNewUserForm({ ...newUserForm, identifier_code: e.target.value })}
                placeholder="e.g. ACC-201"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
              <input
                required
                type="email"
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 6 chars) *</label>
              <input
                required
                minLength={6}
                type="password"
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            {(newUserSelectedRole?.base_type === 'parent' || newUserSelectedRole?.base_type === 'student') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Linked Student Record(s)
                </label>
                <div className="border border-slate-200 rounded-lg max-h-40 overflow-y-auto divide-y divide-slate-200">
                  {students.map((s) => {
                    const checked = newUserForm.linked_student_ids.includes(s.id);
                    return (
                      <label key={s.id} className="px-3 py-2 flex items-center gap-2 text-xs cursor-pointer hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setNewUserForm((prev) => ({
                              ...prev,
                              linked_student_ids: checked
                                ? prev.linked_student_ids.filter((id) => id !== s.id)
                                : newUserSelectedRole.base_type === 'student'
                                ? [s.id]
                                : [...prev.linked_student_ids, s.id],
                            }));
                          }}
                          className="accent-[#047857]"
                        />
                        <span className="font-mono text-slate-500">{s.student_code}</span>
                        <span className="font-medium text-slate-900">
                          {s.first_name} {s.last_name}
                        </span>
                        <span className="text-slate-500">({s.grade_level})</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setNewUserModalOpen(false)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg">
              Create Portal User
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: MULTI-CHILD PARENT LINKS */}
      <Modal
        open={Boolean(childrenUser)}
        onClose={() => setChildrenUser(null)}
        title={childrenUser ? `Linked Children · ${childrenUser.full_name}` : 'Linked Students'}
        subtitle="Parents may access only the student records checked below"
      >
        <div className="space-y-4">
          <div className="border border-slate-200 rounded-lg max-h-64 overflow-y-auto divide-y divide-slate-200">
            {students.map((s) => {
              const checked = childrenDraft.includes(s.id);
              return (
                <label key={s.id} className="px-3.5 py-2.5 flex items-center gap-2.5 text-sm cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setChildrenDraft((prev) =>
                        checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                      )
                    }
                    className="accent-[#047857]"
                  />
                  <span className="font-mono text-xs text-slate-500">{s.student_code}</span>
                  <span className="font-medium text-slate-900">
                    {s.first_name} {s.last_name}
                  </span>
                  <span className="text-xs text-slate-500">{s.grade_level}</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setChildrenUser(null)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveChildrenLinks}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg"
            >
              Save Linked Children
            </button>
          </div>
        </div>
      </Modal>

      {/* MODAL: PER-USER PERMISSION OVERRIDES */}
      <Modal
        open={Boolean(overrideUser)}
        onClose={() => setOverrideUser(null)}
        title={overrideUser ? `Permission Overrides · ${overrideUser.full_name}` : 'Permission Overrides'}
        subtitle="Override inherited role permissions for this specific user (Inherit / Allow / Deny)"
      >
        <div className="space-y-4">
          <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Module</th>
                  {PERMISSION_ACTIONS.map((act) => (
                    <th key={act} className="py-2 px-1.5 text-center capitalize">
                      {act}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {SYSTEM_MODULES.map((mod) => (
                  <tr key={mod.key} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-medium text-slate-800 whitespace-nowrap">{mod.label}</td>
                    {PERMISSION_ACTIONS.map((act) => {
                      const val = overrideDraft[mod.key]?.[act];
                      const state = val === true ? 'allow' : val === false ? 'deny' : 'inherit';
                      return (
                        <td key={act} className="py-1.5 px-1 text-center">
                          <select
                            value={state}
                            onChange={(e) => {
                              const next = { ...overrideDraft };
                              const modOv = { ...(next[mod.key] || {}) };
                              if (e.target.value === 'allow') modOv[act] = true;
                              else if (e.target.value === 'deny') modOv[act] = false;
                              else delete modOv[act];
                              if (Object.keys(modOv).length === 0) delete next[mod.key];
                              else next[mod.key] = modOv;
                              setOverrideDraft(next);
                            }}
                            className={`px-1 py-0.5 text-[11px] border rounded bg-white ${
                              state === 'allow'
                                ? 'border-emerald-300 text-emerald-700 font-semibold'
                                : state === 'deny'
                                ? 'border-red-300 text-red-700 font-semibold'
                                : 'border-slate-200 text-slate-500'
                            }`}
                          >
                            <option value="inherit">Role</option>
                            <option value="allow">Allow</option>
                            <option value="deny">Deny</option>
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setOverrideUser(null)} className="px-4 py-2 text-xs text-slate-700">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveOverrides}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#047857] rounded-lg"
            >
              Save Overrides
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
