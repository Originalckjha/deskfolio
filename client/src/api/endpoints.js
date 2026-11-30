import { api } from './client.js';

const data = (p) => p.then((r) => r.data);

export const authApi = {
  register: (body) => data(api.post('/auth/register', body)),
  login: (body) => data(api.post('/auth/login', body)),
  me: () => data(api.get('/auth/me')),
  updateMe: (body) => data(api.patch('/auth/me', body)),
  changePassword: (body) => data(api.post('/auth/change-password', body)),
};

export const spacesApi = {
  create: (body) => data(api.post('/spaces', body)),
  mine: () => data(api.get('/spaces/my')),
  join: (joinCode) => data(api.post('/spaces/join', { joinCode })),
  get: (spaceId) => data(api.get(`/spaces/${spaceId}`)),
  update: (spaceId, body) => data(api.patch(`/spaces/${spaceId}`, body)),
  newJoinCode: (spaceId) => data(api.post(`/spaces/${spaceId}/join-code`)),
  students: (spaceId) => data(api.get(`/spaces/${spaceId}/students`)),
  removeStudent: (spaceId, studentId) => data(api.delete(`/spaces/${spaceId}/students/${studentId}`)),
  leave: (spaceId) => data(api.delete(`/spaces/${spaceId}/enrollment`)),
};

export const lockerApi = {
  list: (spaceId) => data(api.get(`/spaces/${spaceId}/locker`)),
  get: (id) => data(api.get(`/locker/${id}`)),
  /** `payload` is a plain object (note/link) or FormData (file upload). */
  create: (spaceId, payload, onUploadProgress) =>
    data(api.post(`/spaces/${spaceId}/locker`, payload, { onUploadProgress })),
  update: (id, body) => data(api.patch(`/locker/${id}`, body)),
  download: (id) => data(api.patch(`/locker/${id}/download`)),
  remove: (id) => data(api.delete(`/locker/${id}`)),
};

export const sessionsApi = {
  create: (spaceId, body) => data(api.post(`/spaces/${spaceId}/sessions`, body)),
  update: (id, body) => data(api.patch(`/sessions/${id}`, body)),
  remove: (id) => data(api.delete(`/sessions/${id}`)),
  history: (spaceId) => data(api.get(`/spaces/${spaceId}/history`)),
};

export const educatorsApi = {
  profile: (slug) => data(api.get(`/educators/${encodeURIComponent(slug)}`)),
  rate: (educatorId, body) => data(api.post(`/educators/${educatorId}/rate`, body)),
  leaderboard: (params) => data(api.get('/leaderboard', { params })),
  subjects: () => data(api.get('/leaderboard/subjects')),
};
