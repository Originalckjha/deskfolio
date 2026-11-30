import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, FolderLock, Globe, Lock, LogOut, Pencil, RefreshCw, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { spacesApi } from '../../api/endpoints.js';
import { errorMessage } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useAuth, dashboardPathFor } from '../../context/AuthContext.jsx';
import { Avatar, Badge, Button, Card, CopyButton, ErrorState, PageSpinner, Tabs, useConfirm } from '../../components/ui/index.jsx';
import { Stars } from '../../components/ui/StarRating.jsx';
import LockerView from '../../components/locker/LockerView.jsx';
import ClassesView from '../../components/sessions/ClassesView.jsx';
import StudentsView from '../../components/spaces/StudentsView.jsx';
import EditSpaceModal from '../../components/spaces/EditSpaceModal.jsx';
import NotFound from '../public/NotFound.jsx';

const TABS = ['locker', 'classes', 'students'];

export default function SpacePage() {
  const { spaceId } = useParams();
  const { user, status } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const res = useFetch(() => spacesApi.get(spaceId), [spaceId, user?.id]);
  const [editingSpace, setEditingSpace] = useState(false);
  const [confirm, confirmModal] = useConfirm();

  if (status === 'loading' || (res.loading && !res.data)) return <PageSpinner />;
  if (res.error?.response?.status === 404 || res.error?.response?.status === 400) return <NotFound what="space" />;
  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;

  const { space, educator, access, studentCount } = res.data;
  const isOwner = access.isOwner;
  const isMember = isOwner || access.isEnrolled || access.isAdmin;
  const requested = TABS.includes(params.get('tab')) ? params.get('tab') : 'locker';
  const tab = requested === 'students' && !isOwner ? 'locker' : requested;

  const newCode = () =>
    confirm({
      title: 'Make a new join code?',
      body: (
        <>
          The current code <span className="font-mono font-semibold text-zinc-900">{space.joinCode}</span> stops working
          immediately. Students who already joined stay in the space. Use this if the code was shared somewhere it
          shouldn't be.
        </>
      ),
      confirmLabel: 'Make new code',
      action: async () => {
        try {
          const { joinCode } = await spacesApi.newJoinCode(space._id);
          res.setData((d) => ({ ...d, space: { ...d.space, joinCode } }));
          toast.success(`New join code: ${joinCode}`);
        } catch (err) {
          toast.error(errorMessage(err));
          throw err;
        }
      },
    });

  const leave = () =>
    confirm({
      title: `Leave ${space.title}?`,
      body: "You'll lose access to its enrolled-only notes and classes. To come back you'll need the join code again. A rating you gave stays.",
      confirmLabel: 'Leave space',
      danger: true,
      action: async () => {
        try {
          await spacesApi.leave(space._id);
          toast.success(`You left ${space.title}`);
          navigate(dashboardPathFor(user), { replace: true });
        } catch (err) {
          toast.error(errorMessage(err));
          throw err;
        }
      },
    });

  return (
    <div>
      {user && (
        <Link to={dashboardPathFor(user)} className="mb-4 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900">
          <ArrowLeft className="size-4" /> Dashboard
        </Link>
      )}

      <Card className="mb-6 p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="indigo" className="capitalize">{space.subject}</Badge>
              {space.isPublic ? (
                <Badge tone="green"><Globe className="size-3" /> Public</Badge>
              ) : (
                <Badge><Lock className="size-3" /> Private</Badge>
              )}
              {access.isEnrolled && <Badge tone="sky">Enrolled</Badge>}
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">{space.title}</h1>
            {educator && (
              <Link to={`/e/${educator.slug}`} className="mt-3 inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-indigo-700">
                <Avatar name={educator.displayName} size="sm" />
                <span>
                  <span className="block font-medium text-zinc-900">{educator.displayName}</span>
                  {educator.totalReviews > 0 && (
                    <span className="flex items-center gap-1 text-xs">
                      <Stars value={educator.avgRating} size={11} /> {educator.avgRating.toFixed(1)} ({educator.totalReviews})
                    </span>
                  )}
                </span>
              </Link>
            )}
          </div>

          {isOwner && (
            <div className="flex flex-col gap-3 sm:flex-row md:flex-col md:items-end">
              <div className="flex items-center gap-2 rounded-lg bg-zinc-50 p-2 pl-3">
                <div className="mr-1">
                  <p className="text-[10px] font-medium tracking-wide text-zinc-400 uppercase">Join code</p>
                  <p className="font-mono text-lg font-semibold tracking-widest">{space.joinCode}</p>
                </div>
                <CopyButton text={space.joinCode} />
                <Button variant="ghost" size="sm" onClick={newCode} title="Make a new join code" aria-label="Make a new join code">
                  <RefreshCw className="size-4" />
                </Button>
              </div>
              <div className="flex items-center gap-3">
                <p className="flex items-center gap-1.5 text-sm text-zinc-500">
                  <Users className="size-4" /> {studentCount} student{studentCount === 1 ? '' : 's'}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setEditingSpace(true)}>
                  <Pencil className="size-4" /> Edit space
                </Button>
              </div>
            </div>
          )}

          {access.isEnrolled && (
            <Button variant="ghost" size="sm" onClick={leave} className="self-start text-zinc-500">
              <LogOut className="size-4" /> Leave space
            </Button>
          )}
        </div>
      </Card>

      {!user && (
        <p className="mb-4 rounded-lg border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-900">
          You're seeing this space's public notes.{' '}
          <Link to={`/login?next=/spaces/${spaceId}`} className="font-medium underline">Log in</Link> and join with the code to see everything.
        </p>
      )}

      <Tabs
        className="mb-5"
        value={tab}
        onChange={(t) => setParams(t === 'locker' ? {} : { tab: t }, { replace: true })}
        tabs={[
          { value: 'locker', label: 'Notes Locker', icon: FolderLock },
          { value: 'classes', label: 'Classes', icon: CalendarClock },
          ...(isOwner ? [{ value: 'students', label: 'Students', icon: Users, count: studentCount }] : []),
        ]}
      />

      {tab === 'locker' && <LockerView spaceId={spaceId} isOwner={isOwner} />}
      {tab === 'classes' && <ClassesView spaceId={spaceId} isOwner={isOwner} canView={isMember} />}
      {tab === 'students' && isOwner && <StudentsView spaceId={spaceId} onChange={res.reload} />}

      {editingSpace && (
        <EditSpaceModal
          space={space}
          onClose={() => setEditingSpace(false)}
          onSaved={(updated) => res.setData((d) => ({ ...d, space: { ...d.space, ...updated } }))}
        />
      )}
      {confirmModal}
    </div>
  );
}
