'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  MAX_ADMINS_BY_PLAN,
  PERMISSION_GROUPS,
  type Permission,
} from '@tano/shared';
import { Lock, Plus, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PosShell } from '@/components/layout/pos-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DialogCancelButton, ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { Switch } from '@/components/ui/switch';
import { apiClient } from '@/core/api/api.client';
import { hasPermission, usePosStore } from '@/core/store/pos.store';
import { cn } from '@/lib/utils';

interface RoleItem {
  id: number;
  name: string;
  isSystem: boolean;
  permissions: Permission[];
}

interface ProfileItem {
  id: number;
  name: string;
  roleId: number;
  role: string;
  isActive: boolean;
}

export default function RolesPage() {
  const { profile, tenant } = usePosStore();
  const canManageRoles = hasPermission(profile, 'settings.roles');
  const canManageUsers = hasPermission(profile, 'settings.users');

  const [tab, setTab] = useState<'roles' | 'users'>('roles');
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftPermissions, setDraftPermissions] = useState<Permission[]>([]);
  const [savingRole, setSavingRole] = useState(false);

  const [newRoleOpen, setNewRoleOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');

  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [newUserOpen, setNewUserOpen] = useState(false);
  const [userName, setUserName] = useState('');
  const [userRoleId, setUserRoleId] = useState<number | ''>('');
  const [userPin, setUserPin] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  const [editingUser, setEditingUser] = useState<ProfileItem | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserRoleId, setEditUserRoleId] = useState<number | ''>('');
  const [editUserPin, setEditUserPin] = useState('');

  // Administrators are the owners: the plan caps how many profiles can hold that role, active or not.
  const adminRoleId = roles.find((r) => r.isSystem)?.id ?? null;
  const maxAdmins = MAX_ADMINS_BY_PLAN[tenant?.plan ?? 'standard'];
  const adminCount = profiles.filter((p) => p.roleId === adminRoleId).length;
  const adminsFull = adminRoleId !== null && adminCount >= maxAdmins;
  const adminLimitText = `Tu plan permite ${maxAdmins} ${maxAdmins === 1 ? 'administrador' : 'administradores'} y ${
    maxAdmins === 1 ? 'ya está asignado' : 'ya están asignados'
  }. Para sumar otro, contactá a Tano.`;

  const loadData = useCallback(async () => {
    if (!canManageRoles && !canManageUsers) return;
    try {
      const rolesRes = await apiClient.get<{ data: RoleItem[] }>('/api/roles');
      setRoles(rolesRes.data.data);
      setSelectedRoleId((prev) => prev ?? rolesRes.data.data[0]?.id ?? null);

      if (canManageUsers) {
        const profRes = await apiClient.get<{ data: ProfileItem[] }>(
          '/api/profiles?includeInactive=true',
        );
        setProfiles(profRes.data.data);
      }
    } catch {
      toast.error('No se pudieron cargar los roles y usuarios');
    }
  }, [canManageRoles, canManageUsers]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null;

  useEffect(() => {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftPermissions(selectedRole.permissions);
  }, [selectedRole]);

  const togglePermission = (perm: Permission) => {
    if (!selectedRole || selectedRole.isSystem) return;
    setDraftPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole || selectedRole.isSystem) return;
    setSavingRole(true);
    try {
      await apiClient.patch(`/api/roles/${selectedRole.id}`, {
        name: draftName.trim(),
        permissions: draftPermissions,
      });
      toast.success(`Rol "${draftName.trim()}" actualizado`);
      await loadData();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'No se pudo actualizar el rol';
      toast.error(msg);
    } finally {
      setSavingRole(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRoleName.trim();
    if (!trimmed) {
      toast.error('Ingresá un nombre para el rol');
      return;
    }
    try {
      const res = await apiClient.post<{ data: RoleItem }>('/api/roles', {
        name: trimmed,
        permissions: ['catalog.view'],
      });
      toast.success(`Rol "${trimmed}" creado`);
      setNewRoleName('');
      setNewRoleOpen(false);
      await loadData();
      setSelectedRoleId(res.data.data.id);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'No se pudo crear el rol';
      toast.error(msg);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim() || !userRoleId || !/^\d{4,6}$/.test(userPin)) {
      toast.error('Completá nombre, rol y un PIN de 4 a 6 dígitos');
      return;
    }
    setSavingUser(true);
    try {
      await apiClient.post('/api/profiles', {
        name: userName.trim(),
        roleId: Number(userRoleId),
        pin: userPin,
      });
      toast.success(`Usuario "${userName.trim()}" creado`);
      setUserName('');
      setUserPin('');
      setNewUserOpen(false);
      await loadData();
    } catch (err: unknown) {
      const data = (err as { response?: { data?: { error?: string; code?: string } } })?.response?.data;
      toast.error(data?.code === 'ADMIN_LIMIT_REACHED' ? adminLimitText : (data?.error ?? 'No se pudo crear el usuario'));
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || !editUserName.trim() || !editUserRoleId) return;
    if (editUserPin && !/^\d{4,6}$/.test(editUserPin)) {
      toast.error('El PIN debe tener entre 4 y 6 dígitos');
      return;
    }
    setSavingUser(true);
    try {
      await apiClient.patch(`/api/profiles/${editingUser.id}`, {
        name: editUserName.trim(),
        roleId: Number(editUserRoleId),
        ...(editUserPin ? { pin: editUserPin } : {}),
      });
      toast.success('Usuario actualizado');
      setEditingUser(null);
      setEditUserPin('');
      await loadData();
    } catch (err: unknown) {
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      toast.error(code === 'ADMIN_LIMIT_REACHED' ? adminLimitText : 'No se pudo actualizar el usuario');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleUserActive = async (item: ProfileItem) => {
    try {
      await apiClient.patch(`/api/profiles/${item.id}`, { isActive: !item.isActive });
      toast.success(item.isActive ? 'Usuario desactivado' : 'Usuario activado');
      await loadData();
    } catch {
      toast.error('No se pudo cambiar el estado del usuario');
    }
  };

  return (
    <PosShell
      title="Equipo y Roles"
      rightSlot={
        <div className="flex items-center gap-2">
          {canManageRoles && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setNewRoleName('');
                setNewRoleOpen(true);
              }}
              className="rounded-xl gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Nuevo Rol
            </Button>
          )}
          {canManageUsers && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setUserName('');
                setUserPin('');
                setUserRoleId(roles.find((r) => r.name === 'Cajero')?.id ?? roles[0]?.id ?? '');
                setNewUserOpen(true);
              }}
              className="rounded-xl gap-1.5"
            >
              <UserPlus className="h-4 w-4" />
              Nuevo Usuario
            </Button>
          )}
        </div>
      }
    >
      <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-6">
        {!canManageRoles && !canManageUsers ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center">
            <Lock className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-semibold">Sin acceso a configuración de equipo</p>
            <p className="text-xs text-muted-foreground">
              Tu rol actual no tiene permisos para gestionar roles o usuarios.
            </p>
          </div>
        ) : (
          <>
            <div className="flex gap-2 rounded-xl bg-secondary p-1 w-fit">
              {canManageRoles && (
                <button
                  type="button"
                  onClick={() => setTab('roles')}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors',
                    tab === 'roles'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Roles y Permisos
                </button>
              )}
              {canManageUsers && (
                <button
                  type="button"
                  onClick={() => setTab('users')}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors',
                    tab === 'users'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Users className="h-4 w-4" />
                  Usuarios ({profiles.length})
                </button>
              )}
            </div>

            {tab === 'roles' && canManageRoles && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <aside className="space-y-2 lg:col-span-4">
                  {roles.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRoleId(r.id)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition-colors',
                        selectedRoleId === r.id
                          ? 'border-primary bg-accent text-foreground'
                          : 'border-border bg-card hover:bg-secondary/60',
                      )}
                    >
                      <div>
                        <p className="text-sm font-bold">{r.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {r.permissions.length} permisos
                        </p>
                      </div>
                      {r.isSystem && (
                        <Badge variant="secondary" className="text-[10px]">
                          Sistema · Acceso total
                        </Badge>
                      )}
                    </button>
                  ))}
                </aside>

                <section className="rounded-2xl border border-border bg-card p-5 lg:col-span-8">
                  {selectedRole ? (
                    <form onSubmit={handleSaveRole} className="space-y-6">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div className="flex-1 space-y-1.5">
                          <Label htmlFor="role-name-input">Nombre del rol</Label>
                          <Input
                            id="role-name-input"
                            name="name"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            disabled={selectedRole.isSystem}
                            required
                          />
                        </div>
                        {!selectedRole.isSystem && (
                          <Button type="submit" disabled={savingRole}>
                            {savingRole ? 'Guardando...' : 'Guardar permisos'}
                          </Button>
                        )}
                      </div>

                      {selectedRole.isSystem && (
                        <p className="rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                          El rol Administrador siempre tiene acceso total y no se puede editar.
                        </p>
                      )}

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {PERMISSION_GROUPS.map((group) => (
                          <fieldset
                            key={group.group}
                            className="space-y-2.5 rounded-xl border border-border p-3.5"
                          >
                            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                              {group.group}
                            </legend>
                            {group.items.map((item) => {
                              const checked = draftPermissions.includes(item.key);
                              const inputId = `perm-${selectedRole.id}-${item.key}`;
                              return (
                                <div key={item.key} className="flex items-center gap-2.5">
                                  <input
                                    id={inputId}
                                    type="checkbox"
                                    checked={checked}
                                    disabled={selectedRole.isSystem}
                                    onChange={() => togglePermission(item.key)}
                                    className="h-4 w-4 accent-primary"
                                  />
                                  <label
                                    htmlFor={inputId}
                                    className="text-sm leading-snug text-foreground"
                                  >
                                    {item.label}
                                  </label>
                                </div>
                              );
                            })}
                          </fieldset>
                        ))}
                      </div>
                    </form>
                  ) : (
                    <p className="text-sm text-muted-foreground">Seleccioná un rol.</p>
                  )}
                </section>
              </div>
            )}

            {tab === 'users' && canManageUsers && (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="users-table-caption"
                className="overflow-x-auto rounded-2xl border border-border bg-card"
              >
                <table className="w-full text-left text-sm">
                  <caption id="users-table-caption" className="sr-only">
                    Usuarios operativos del negocio
                  </caption>
                  <thead className="border-b border-border bg-secondary/50 text-xs font-semibold uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Nombre</th>
                      <th className="px-4 py-3">Rol</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {profiles.map((item) => (
                      <tr key={item.id}>
                        <th className="px-4 py-3 font-semibold">{item.name}</th>
                        <td className="px-4 py-3">{item.role}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={item.isActive}
                              onCheckedChange={() => void handleToggleUserActive(item)}
                            />
                            <span className="text-xs text-muted-foreground">
                              {item.isActive ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingUser(item);
                              setEditUserName(item.name);
                              setEditUserRoleId(item.roleId);
                              setEditUserPin('');
                            }}
                          >
                            Editar / PIN
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal: Nuevo Rol */}
      <ResponsiveDialog
        open={newRoleOpen}
        onOpenChange={setNewRoleOpen}
        title="Nuevo Rol"
        description="Creá un rol personalizado y luego ajustá sus permisos."
        className="sm:max-w-sm"
        confirmClose={newRoleName.trim().length > 0}
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-role-name">Nombre *</Label>
            <Input
              id="new-role-name"
              name="name"
              required
              maxLength={60}
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="Ej: Bartender senior"
            />
          </div>
          <div className="flex justify-end gap-2">
            <DialogCancelButton />
            <Button type="submit">Crear Rol</Button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal: Nuevo Usuario */}
      <ResponsiveDialog
        open={newUserOpen}
        onOpenChange={setNewUserOpen}
        title="Nuevo Usuario Operativo"
        description="Ingresá con este usuario y su PIN en el POS."
        className="sm:max-w-sm"
        confirmClose={userName.trim().length > 0 || userPin.length > 0}
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-user-name">Nombre *</Label>
            <Input
              id="new-user-name"
              name="name"
              required
              maxLength={80}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="Ej: Sofía"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-user-role">Rol *</Label>
            <select
              id="new-user-role"
              name="roleId"
              value={userRoleId}
              onChange={(e) => setUserRoleId(Number(e.target.value))}
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id} disabled={r.isSystem && adminsFull}>
                  {r.name}
                  {r.isSystem && adminsFull ? ' (límite del plan)' : ''}
                </option>
              ))}
            </select>
            {adminsFull && <p className="text-xs text-muted-foreground">{adminLimitText}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-user-pin">PIN (4 a 6 dígitos) *</Label>
            <Input
              id="new-user-pin"
              name="pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              required
              value={userPin}
              onChange={(e) => setUserPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
            />
          </div>
          <div className="flex justify-end gap-2">
            <DialogCancelButton />
            <Button type="submit" disabled={savingUser}>
              {savingUser ? 'Creando...' : 'Crear Usuario'}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>

      {/* Modal: Editar Usuario */}
      <ResponsiveDialog
        open={Boolean(editingUser)}
        onOpenChange={(o) => !o && setEditingUser(null)}
        title={`Editar — ${editingUser?.name ?? ''}`}
        className="sm:max-w-sm"
        confirmClose={
          Boolean(editingUser) &&
          (editUserName !== editingUser?.name || editUserRoleId !== editingUser?.roleId || editUserPin.length > 0)
        }
      >
        <form onSubmit={handleSaveUserEdit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-user-name">Nombre *</Label>
            <Input
              id="edit-user-name"
              name="name"
              required
              maxLength={80}
              value={editUserName}
              onChange={(e) => setEditUserName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-user-role">Rol *</Label>
            <select
              id="edit-user-role"
              name="roleId"
              value={editUserRoleId}
              onChange={(e) => setEditUserRoleId(Number(e.target.value))}
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              {roles.map((r) => {
                const blocked = r.isSystem && adminsFull && editingUser?.roleId !== r.id;
                return (
                  <option key={r.id} value={r.id} disabled={blocked}>
                    {r.name}
                    {blocked ? ' (límite del plan)' : ''}
                  </option>
                );
              })}
            </select>
            {adminsFull && editingUser?.roleId !== adminRoleId && (
              <p className="text-xs text-muted-foreground">{adminLimitText}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-user-pin">Nuevo PIN (opcional, 4 a 6 dígitos)</Label>
            <Input
              id="edit-user-pin"
              name="pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={editUserPin}
              onChange={(e) => setEditUserPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Dejar vacío para mantener el actual"
            />
          </div>
          <div className="flex justify-end gap-2">
            <DialogCancelButton />
            <Button type="submit" disabled={savingUser}>
              {savingUser ? 'Guardando...' : 'Guardar'}
            </Button>
          </div>
        </form>
      </ResponsiveDialog>
    </PosShell>
  );
}
