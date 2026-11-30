import { useState } from 'react';
import toast from 'react-hot-toast';
import { spacesApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { Button, Field, Input, Modal } from '../ui/index.jsx';

/** Edit a space's title, subject and public/private setting. Remount per open. */
export default function EditSpaceModal({ space, onClose, onSaved }) {
  const [form, setForm] = useState({ title: space.title, subject: space.subject, isPublic: space.isPublic });
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await spacesApi.update(space._id, form);
      toast.success('Space updated');
      onSaved(res.space);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit space"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="edit-space" loading={saving}>Save</Button>
        </>
      }
    >
      <form id="edit-space" onSubmit={submit} className="space-y-4">
        <Field label="Title">
          {(id) => <Input id={id} required minLength={2} maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}
        </Field>
        <Field label="Subject">
          {(id) => <Input id={id} required maxLength={40} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />}
        </Field>
        <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-indigo-600"
            checked={form.isPublic}
            onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
          />
          <span>
            <span className="block text-sm font-medium">Show on my public profile</span>
            <span className="text-xs text-zinc-500">
              Visitors can browse its Public notes. Private spaces are hidden from everyone except you and your students.
            </span>
          </span>
        </label>
      </form>
    </Modal>
  );
}
