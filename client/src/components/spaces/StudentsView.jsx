import { UserMinus, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { spacesApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import { Avatar, Button, Card, EmptyState, ErrorState, PageSpinner, useConfirm } from '../ui/index.jsx';
import { formatDate } from '../../utils/format.js';

/** Owner-only list of enrolled students, with removal. */
export default function StudentsView({ spaceId, onChange }) {
  const list = useFetch(() => spacesApi.students(spaceId), [spaceId]);
  const [confirm, confirmModal] = useConfirm();

  const remove = (student) =>
    confirm({
      title: `Remove ${student.fullName}?`,
      body: (
        <>
          They lose access to this space's enrolled-only notes and classes right away. They can rejoin only with the
          current join code, so make a <span className="font-medium text-zinc-900">new code</span> if they shouldn't come
          back. Any rating they already gave you stays.
        </>
      ),
      confirmLabel: 'Remove student',
      danger: true,
      action: async () => {
        try {
          await spacesApi.removeStudent(spaceId, student._id);
          toast.success(`${student.fullName} removed`);
          list.reload();
          onChange?.();
        } catch (err) {
          toast.error(errorMessage(err));
          throw err;
        }
      },
    });

  if (list.loading && !list.data) return <PageSpinner />;
  if (list.error) return <ErrorState error={list.error} onRetry={list.reload} />;
  const { students } = list.data;

  return (
    <div>
      {students.length === 0 ? (
        <EmptyState icon={Users} title="No students yet">
          Share the join code. Students enter it on their dashboard to join.
        </EmptyState>
      ) : (
        <Card className="divide-y divide-zinc-100">
          {students.map((st) => (
            <div key={st._id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={st.fullName} src={st.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{st.fullName}</p>
                <p className="text-xs text-zinc-500">Joined {formatDate(st.joinedAt)}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => remove(st)} aria-label={`Remove ${st.fullName}`}>
                <UserMinus className="size-4" /> <span className="hidden sm:inline">Remove</span>
              </Button>
            </div>
          ))}
        </Card>
      )}
      {confirmModal}
    </div>
  );
}
