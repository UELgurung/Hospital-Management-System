import { request } from './axiosClient';

export const queueApi = {
  /** Role-aware list: patient -> own, doctor -> own queue, admin -> all. */
  list: (params = {}) => request({ method: 'GET', url: '/queue/tokens', params: { limit: 100, ...params } }),
  mine: () => request({ method: 'GET', url: '/queue/me' }),
  board: (params = {}) => request({ method: 'GET', url: '/queue/board', params }),
  issue: (data) => request({ method: 'POST', url: '/queue/tokens', data }),
  callNext: (data = {}) => request({ method: 'POST', url: '/queue/call-next', data }),
  call: (id, data = {}) => request({ method: 'PATCH', url: `/queue/tokens/${id}/call`, data }),
  recall: (id) => request({ method: 'PATCH', url: `/queue/tokens/${id}/recall` }),
  start: (id) => request({ method: 'PATCH', url: `/queue/tokens/${id}/start` }),
  complete: (id, data = {}) => request({ method: 'PATCH', url: `/queue/tokens/${id}/complete`, data }),
  skip: (id, data = {}) => request({ method: 'PATCH', url: `/queue/tokens/${id}/skip`, data }),
  requeue: (id) => request({ method: 'PATCH', url: `/queue/tokens/${id}/requeue` }),
  cancel: (id, data = {}) => request({ method: 'PATCH', url: `/queue/tokens/${id}/cancel`, data }),
};

export default queueApi;
