import { request } from './axiosClient';

export const staffApi = {
  list: (params) => request({ method: 'GET', url: '/staff', params }),
  getById: (id) => request({ method: 'GET', url: `/staff/${id}` }),
  create: (payload) => request({ method: 'POST', url: '/staff', data: payload }),
  update: (id, payload) => request({ method: 'PATCH', url: `/staff/${id}`, data: payload }),
  remove: (id) => request({ method: 'DELETE', url: `/staff/${id}` }),
};

export const attendanceApi = {
  /** Daily sheet: every active staff member with their record (or null). */
  daily: (params) => request({ method: 'GET', url: '/attendance', params }),
  summary: (from, to) => request({ method: 'GET', url: '/attendance/summary', params: { from, to } }),
  history: (staffId, params) => request({ method: 'GET', url: `/attendance/staff/${staffId}`, params }),
  mark: (payload) => request({ method: 'POST', url: '/attendance/mark', data: payload }),
  bulk: (payload) => request({ method: 'POST', url: '/attendance/bulk', data: payload }),
  checkIn: (staffId) => request({ method: 'POST', url: `/attendance/staff/${staffId}/check-in` }),
  checkOut: (staffId) => request({ method: 'POST', url: `/attendance/staff/${staffId}/check-out` }),
  remove: (id) => request({ method: 'DELETE', url: `/attendance/${id}` }),
};

export default staffApi;
