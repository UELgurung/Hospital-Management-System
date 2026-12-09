import { request } from './axiosClient';

export const pharmacyApi = {
  summary: () => request({ method: 'GET', url: '/pharmacy/summary' }),
  listMedicines: (params) => request({ method: 'GET', url: '/pharmacy/medicines', params }),
  createMedicine: (payload) => request({ method: 'POST', url: '/pharmacy/medicines', data: payload }),
  updateMedicine: (id, payload) => request({ method: 'PATCH', url: `/pharmacy/medicines/${id}`, data: payload }),
  deactivateMedicine: (id) => request({ method: 'DELETE', url: `/pharmacy/medicines/${id}` }),
  listBatches: (id) => request({ method: 'GET', url: `/pharmacy/medicines/${id}/batches` }),
  receiveStock: (id, payload) => request({ method: 'POST', url: `/pharmacy/medicines/${id}/batches`, data: payload }),
  listDispenses: (params) => request({ method: 'GET', url: '/pharmacy/dispenses', params }),
  createDispense: (payload) => request({ method: 'POST', url: '/pharmacy/dispenses', data: payload }),
  cancelDispense: (id, reason) => request({ method: 'POST', url: `/pharmacy/dispenses/${id}/cancel`, data: { reason } }),
  queue: (params) => request({ method: 'GET', url: '/pharmacy/queue', params }),
};

export default pharmacyApi;
