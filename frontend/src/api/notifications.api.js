import { request } from './axiosClient';

export function pingInbox() {
  window.dispatchEvent(new Event('hms:inbox'));
}

export const notificationsApi = {
  list: (params) => request({ method: 'GET', url: '/notifications', params }),
  listAll: (params) => request({ method: 'GET', url: '/notifications/all', params }),
  unreadCount: () => request({ method: 'GET', url: '/notifications/unread-count' }),
  markRead: (id) => request({ method: 'PATCH', url: `/notifications/${id}/read` }),
  markUnread: (id) => request({ method: 'PATCH', url: `/notifications/${id}/unread` }),
  markAllRead: () => request({ method: 'POST', url: '/notifications/read-all' }),
  preferences: () => request({ method: 'GET', url: '/notifications/preferences' }),
  updatePreferences: (body) => request({ method: 'PATCH', url: '/notifications/preferences', data: body }),
};

export default notificationsApi;
