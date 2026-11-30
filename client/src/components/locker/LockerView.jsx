import { useState } from 'react';
import { ChevronDown, Folder, FolderLock, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { lockerApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import { Button, Card, EmptyState, ErrorState, PageSpinner, cx, useConfirm } from '../ui/index.jsx';
import { LockerItemRow } from './LockerItemRow.jsx';
import AddItemModal from './AddItemModal.jsx';

/** Folder-grouped Notes Locker for one space. Owners can add, edit and delete items. */
export default function LockerView({ spaceId, isOwner, onChange }) {
  const locker = useFetch(() => lockerApi.list(spaceId), [spaceId]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // full item (notes include their Markdown)
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [confirm, confirmModal] = useConfirm();

  const toggle = (name) =>
    setCollapsed((s) => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });

  const changed = () => {
    locker.reload();
    onChange?.();
  };

  const remove = (item) =>
    confirm({
      title: 'Delete this item?',
      body: (
        <>
          <span className="font-medium text-zinc-900">“{item.title}”</span> will be removed from the locker
          {item.itemType === 'FILE_UPLOAD' ? ' and its file deleted' : ''}. Classes linking to it lose the link. This can't be undone.
        </>
      ),
      confirmLabel: 'Delete',
      danger: true,
      action: async () => {
        try {
          await lockerApi.remove(item._id);
          toast.success('Deleted');
          changed();
        } catch (err) {
          toast.error(errorMessage(err));
          throw err;
        }
      },
    });

  const edit = async (item) => {
    if (item.itemType !== 'RICH_NOTE') return setEditing(item);
    try {
      // The list leaves out note text; load it before editing.
      const { item: full } = await lockerApi.get(item._id);
      setEditing(full);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (locker.loading && !locker.data) return <PageSpinner />;
  if (locker.error) return <ErrorState error={locker.error} onRetry={locker.reload} />;

  const { folders, totalItems } = locker.data;
  const folderNames = folders.map((f) => f.folderName);

  return (
    <div>
      {isOwner && (
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-zinc-500">{totalItems} item{totalItems === 1 ? '' : 's'}</p>
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add to locker
          </Button>
        </div>
      )}

      {folders.length === 0 ? (
        <EmptyState
          icon={FolderLock}
          title={isOwner ? 'Your locker is empty' : 'Nothing here yet'}
          action={isOwner && <Button onClick={() => setAdding(true)}><Plus className="size-4" /> Add your first note</Button>}
        >
          {isOwner
            ? 'Write a Markdown note, upload a PDF or slides, or save a useful link.'
            : 'Notes your educator shares with you will appear here.'}
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {folders.map((f) => {
            const isOpen = !collapsed.has(f.folderName);
            return (
              <Card key={f.folderName} className="overflow-hidden">
                <button
                  onClick={() => toggle(f.folderName)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center gap-2 bg-zinc-50/60 px-4 py-2.5 text-left text-sm font-medium"
                >
                  <ChevronDown className={cx('size-4 text-zinc-400 transition-transform', !isOpen && '-rotate-90')} />
                  <Folder className="size-4 text-amber-500" />
                  <span className="flex-1">{f.folderName}</span>
                  <span className="text-xs font-normal text-zinc-400">{f.count}</span>
                </button>
                {isOpen && (
                  <div className="divide-y divide-zinc-100 border-t border-zinc-100">
                    {f.items.map((item) => (
                      <LockerItemRow
                        key={item._id}
                        item={item}
                        showVisibility={isOwner}
                        onEdit={isOwner ? edit : undefined}
                        onDelete={isOwner ? remove : undefined}
                      />
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {isOwner && (
        <>
          <AddItemModal
            open={adding}
            onClose={() => setAdding(false)}
            spaceId={spaceId}
            folders={folderNames}
            onCreated={changed}
          />
          {editing && (
            <AddItemModal
              key={editing._id}
              open
              editItem={editing}
              spaceId={spaceId}
              folders={folderNames}
              onClose={() => setEditing(null)}
              onUpdated={changed}
            />
          )}
          {confirmModal}
        </>
      )}
    </div>
  );
}
