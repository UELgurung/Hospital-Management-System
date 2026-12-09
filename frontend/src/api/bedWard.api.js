import { request } from './axiosClient';

export const wardApi = {
  list: (params = {}) => request({ method: 'GET', url: '/wards', params: { limit: 100, ...params } }),
  create: (data) => request({ method: 'POST', url: '/wards', data }),
  update: (id, data) => request({ method: 'PATCH', url: `/wards/${id}`, data }),
  remove: (id) => request({ method: 'DELETE', url: `/wards/${id}` }),
};

export const bedApi = {
  list: (params = {}) => request({ method: 'GET', url: '/beds', params: { limit: 100, ...params } }),
  summary: () => request({ method: 'GET', url: '/beds/summary' }),
  create: (data) => request({ method: 'POST', url: '/beds', data }),
  update: (id, data) => request({ method: 'PATCH', url: `/beds/${id}`, data }),
  remove: (id) => request({ method: 'DELETE', url: `/beds/${id}` }),
};

export const admissionApi = {
  list: (params = {}) => request({ method: 'GET', url: '/admissions', params: { limit: 100, ...params } }),
  admit: (data) => request({ method: 'POST', url: '/admissions', data }),
  discharge: (id, data = {}) => request({ method: 'PATCH', url: `/admissions/${id}/discharge`, data }),
  transfer: (id, data) => request({ method: 'PATCH', url: `/admissions/${id}/transfer`, data }),
};
