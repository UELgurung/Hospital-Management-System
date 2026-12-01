import { request } from './axiosClient';

export const labApi = {
  summary: () => request({ method: 'GET', url: '/lab/summary' }),
  listTests: (params) => request({ method: 'GET', url: '/lab/tests', params }),
  createTest: (payload) => request({ method: 'POST', url: '/lab/tests', data: payload }),
  updateTest: (id, payload) => request({ method: 'PATCH', url: `/lab/tests/${id}`, data: payload }),
  deactivateTest: (id) => request({ method: 'DELETE', url: `/lab/tests/${id}` }),
  listOrders: (params) => request({ method: 'GET', url: '/lab/orders', params }),
  getOrder: (id) => request({ method: 'GET', url: `/lab/orders/${id}` }),
  createOrder: (payload) => request({ method: 'POST', url: '/lab/orders', data: payload }),
  updateStatus: (id, payload) => request({ method: 'PATCH', url: `/lab/orders/${id}/status`, data: payload }),
  recordResults: (id, results) => request({ method: 'PATCH', url: `/lab/orders/${id}/results`, data: { results } }),
};

export default labApi;
