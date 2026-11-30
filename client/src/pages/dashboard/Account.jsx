import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, KeyRound, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext.jsx';
import { errorMessage } from '../../api/client.js';
import { Avatar, Badge, Button, Card, Field, Input, PageHeader, Textarea } from '../../components/ui/index.jsx';

function ProfileCard() {
  const { user, educatorProfile, updateProfile } = useAuth();
  const isEducator = user.role === 'EDUCATOR';
  const [form, setForm] = useState({
    fullName: user.fullName,
    bio: educatorProfile?.bio ?? '',
    subjects: (educatorProfile?.subjects ?? []).join(', '),
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const body = { fullName: form.fullName.trim() };
    if (isEducator) {
      const subjects = form.subjects.split(',').map((s) => s.trim()).filter(Boolean);
      if (subjects.length === 0) return toast.error('Add at least one subject you teach');
      Object.assign(body, { bio: form.bio, subjects });
    }
    setSaving(true);
    try {
      await updateProfile(body);
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <UserRound className="size-4 text-zinc-500" /> Profile
        </h2>
        {isEducator && educatorProfile?.slug && (
          <Button as={Link} to={`/e/${educatorProfile.slug}`} variant="ghost" size="sm">
            Public profile <ArrowUpRight className="size-4" />
          </Button>
        )}
      </div>
      <div className="mb-5 flex items-center gap-3">
        <Avatar name={form.fullName || user.fullName} src={user.avatarUrl} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-sm text-zinc-500">{user.email}</p>
          <Badge tone="indigo" className="mt-1 capitalize">{user.role.toLowerCase()}</Badge>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name" hint={isEducator ? 'Shown on the leaderboard and your public profile' : undefined}>
          {(id) => <Input id={id} required minLength={2} maxLength={80} autoComplete="name" value={form.fullName} onChange={set('fullName')} />}
        </Field>
        {isEducator && (
          <>
            <Field label="Subjects you teach" hint="Comma-separated, e.g. Physics, Maths">
              {(id) => <Input id={id} value={form.subjects} onChange={set('subjects')} />}
            </Field>
            <Field label="Bio" hint="Up to 1,000 characters">
              {(id) => <Textarea id={id} rows={4} maxLength={1000} value={form.bio} onChange={set('bio')} />}
            </Field>
          </>
        )}
        <Button type="submit" loading={saving}>Save profile</Button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.newPassword.length < 8) return setError('New password must be at least 8 characters');
    if (form.newPassword !== form.confirm) return setError("The new passwords don't match");
    setSaving(true);
    try {
      await changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password changed. You were signed out on other devices.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6">
      <h2 className="mb-1 flex items-center gap-2 font-semibold">
        <KeyRound className="size-4 text-zinc-500" /> Change password
      </h2>
      <p className="mb-5 text-sm text-zinc-500">Changing it signs you out everywhere else.</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Current password">
          {(id) => <Input id={id} type="password" autoComplete="current-password" value={form.currentPassword} onChange={set('currentPassword')} />}
        </Field>
        <Field label="New password" hint="At least 8 characters">
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.newPassword} onChange={set('newPassword')} />}
        </Field>
        <Field label="Repeat new password">
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />}
        </Field>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Button type="submit" loading={saving} disabled={!form.currentPassword || !form.newPassword}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

export default function Account() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Account" subtitle="Your profile and sign-in details." />
      <div className="space-y-6">
        <ProfileCard />
        <PasswordCard />
      </div>
    </div>
  );
}
