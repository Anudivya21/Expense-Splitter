const BASE_URL = 'http://localhost:5000/api';

const getToken = () => localStorage.getItem('token');

const request = async (endpoint, options = {}) => {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Something went wrong');
  }
  return data;
};

export const api = {
  // Auth
  signup: (body) => request('/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  login: (body) => request('/auth/login', { method: 'POST', body: JSON.stringify(body) }),

  // Groups
  getGroups: () => request('/groups'),
  createGroup: (name) => request('/groups', { method: 'POST', body: JSON.stringify({ name }) }),
  addMember: (groupId, email) =>
    request(`/groups/${groupId}/members`, { method: 'POST', body: JSON.stringify({ email }) }),

  // Expenses
  getExpenses: (groupId) => request(`/expenses/${groupId}`),
  addExpense: (body) => request('/expenses', { method: 'POST', body: JSON.stringify(body) }),

  // Balances
  getBalances: (groupId) => request(`/balances/${groupId}`),
  settleUp: (body) => request('/balances/settle', { method: 'POST', body: JSON.stringify(body) }),
};